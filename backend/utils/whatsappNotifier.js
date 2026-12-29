const WhatsAppSession = require('../models/WhatsAppSession');
const Trip = require('../models/Trip');
const QRVerification = require('../models/QRVerification');
const {
  getWhatsAppConfig,
  isWithin24HourWindow,
  postToGraphAPI,
  waBuilders,
} = require('./whatsappClient');

/**
 * Records an outbound message in the session transcript AND dispatches via
 * Meta WhatsApp Cloud API when in CLOUD_API mode and credentials are set.
 */
async function sendSessionMessage(session, messagePayload, displayText, options = {}) {
  const cfg = getWhatsAppConfig();
  const isCloud = session.channelMode === 'CLOUD_API' && cfg.configured && !options.simulatorOnly;
  let sentVia = 'LOCAL_SIMULATOR';
  let graphResult = null;

  if (options.isTemplateFallback) {
    sentVia = 'TEMPLATE_FALLBACK';
  } else if (isCloud) {
    sentVia = 'META_CLOUD_API';
  }

  if (isCloud) {
    graphResult = await postToGraphAPI(session.waId, messagePayload);
    if (!graphResult.ok && !graphResult.skipped) {
      console.warn('[WhatsApp Outbound Failed]', session.waId, graphResult.error);
    }
  }

  session.transcript.push({
    direction: 'OUT',
    type: messagePayload.type || 'text',
    text: displayText || '',
    payload: messagePayload,
    sentVia,
    at: new Date(),
  });

  // Keep transcript compact for demo reliability
  if (session.transcript.length > 60) {
    session.transcript = session.transcript.slice(-60);
  }
  await session.save();

  return { sentVia, graphResult };
}

/**
 * Sends a trip update to the passenger's WhatsApp session (both Cloud API
 * when configured AND visible inside the Local Demo Chat Simulator).
 * Enforces the 24-hour customer service window using approved Utility templates outside it.
 */
async function notifyTripStatusChange(tripId, status, extra = {}) {
  try {
    const trip = await Trip.findById(tripId)
      .populate('passenger', 'name phone')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name phone' } })
      .populate('vehicle', 'registrationNumber model vehicleCode');

    if (!trip) return null;

    // Find WhatsApp session linked to this trip or passenger
    let session = await WhatsAppSession.findOne({
      $or: [{ activeTrip: trip._id }, { linkedUser: trip.passenger?._id }],
    }).sort({ updatedAt: -1 });

    if (!session) return null;

    const cfg = getWhatsAppConfig();
    const within24h = isWithin24HourWindow(session.lastUserMessageAt);
    const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim();
    const qr = await QRVerification.findOne({ trip: trip._id });
    const verifyUrl = qr ? `${frontendBase}/verify/${qr.token}` : `${frontendBase}/verify`;

    const driverName = trip.driver?.user?.name || 'Verified Driver';
    const autoNo = trip.vehicle?.registrationNumber || 'AUTO';
    const fareAmt = Number(trip.finalFare ?? trip.estimatedFare ?? 0).toFixed(2);
    const commAmt = Number(trip.commissionAmount ?? 0).toFixed(2);
    const driverNet = Number(trip.driverNetAmount ?? 0).toFixed(2);

    // OUTSIDE 24-HOUR WINDOW -> Must use Meta-approved Utility Template
    if (!within24h) {
      const summaryText =
        `[TEMPLATE: ${cfg.templateTripUpdate}] Trip ${trip.tripCode} status: ${status}. ` +
        `Destination: ${trip.destination?.label}. Fare: ₹${fareAmt}. ` +
        `(24h customer service window closed — sent via approved Utility template.)`;
      const tmpl = waBuilders.template(cfg.templateTripUpdate, cfg.templateLang, [
        trip.tripCode,
        status,
        trip.destination?.label || 'Destination',
        `Rs.${fareAmt}`,
      ]);
      await sendSessionMessage(session, tmpl, summaryText, { isTemplateFallback: true });
      return { usedTemplate: true, status };
    }

    // INSIDE 24-HOUR WINDOW -> Free-form, interactive & location pin messages allowed
    if (status === 'ACCEPTED') {
      const msgText =
        `✅ *Driver Accepted Your Auto!*\n` +
        `Trip ID: *${trip.tripCode}*\n` +
        `Destination: ${trip.destination?.label}\n` +
        `Estimated Fare: *₹${fareAmt}* (incl. ${trip.commissionPercent ?? 3}% Govt Comm.)\n` +
        `Driver: *${driverName}*\n` +
        `Auto No.: *${autoNo}* (${trip.vehicle?.model || 'Auto'})\n` +
        `Verify Auto & QR: ${verifyUrl}`;

      await sendSessionMessage(session, waBuilders.text(msgText, true), msgText);

      // Driver's last known location pin (honestly labelled as DEMO DATA when not real GPS)
      const isDemo = trip.driver?.isDemoLocation !== false;
      const dLat = Number(trip.driver?.lastKnownLat ?? 13.9301);
      const dLng = Number(trip.driver?.lastKnownLng ?? 75.5681);
      const driverPinLabel = isDemo
        ? `${driverName} (${autoNo}) — DEMO GPS DATA`
        : `${driverName} (${autoNo}) — Last Known GPS`;
      await sendSessionMessage(
        session,
        waBuilders.locationPin({
          latitude: dLat,
          longitude: dLng,
          name: driverPinLabel,
          address: isDemo
            ? 'DEMO DATA: Simulated Shivamogga driver position (not live GPS).'
            : 'Driver last reported location',
        }),
        `📍 Driver Location Pin: ${driverPinLabel} (${dLat.toFixed(4)}, ${dLng.toFixed(4)})`
      );

      // Destination location pin
      const destLat = Number(trip.destination?.lat ?? 13.7336);
      const destLng = Number(trip.destination?.lng ?? 75.6352);
      await sendSessionMessage(
        session,
        waBuilders.locationPin({
          latitude: destLat,
          longitude: destLng,
          name: `Destination: ${trip.destination?.label || 'Drop Point'}`,
          address: `${trip.distanceKm} km from ${trip.pickup?.label || 'Pickup'}`,
        }),
        `📍 Destination Pin: ${trip.destination?.label} (${destLat.toFixed(4)}, ${destLng.toFixed(4)})`
      );

      session.step = 'TRIP_ACTIVE';
      session.activeTrip = trip._id;
      await session.save();
    } else if (status === 'STARTED') {
      const startText =
        `🛺 *Trip Started!*\n` +
        `Trip ID: *${trip.tripCode}*\n` +
        `Driver *${driverName}* (${autoNo}) is now heading to *${trip.destination?.label}*.\n` +
        `Verify live: ${verifyUrl}\n` +
        `Emergency Helpline: *112*`;
      await sendSessionMessage(session, waBuilders.text(startText, true), startText);
      session.step = 'TRIP_ACTIVE';
      await session.save();
    } else if (status === 'COMPLETED') {
      const receiptText =
        `🏁 *Trip Completed — Digital Receipt*\n` +
        `Receipt ID: *${trip.receiptCode || 'RCPT'}*\n` +
        `Trip ID: *${trip.tripCode}*\n` +
        `Route: ${trip.pickup?.label} → ${trip.destination?.label}\n` +
        `Distance: ${trip.distanceKm} km\n` +
        `Base: ₹${Number(trip.baseFare || 0).toFixed(2)} | Rate: ₹${Number(trip.fareRatePerKm || 0).toFixed(2)}/km | Waiting: ₹${Number(trip.waitingCharges || 0).toFixed(2)}\n` +
        `Final Fare: *₹${fareAmt}* (Demo / Simulated Payment)\n` +
        `Govt Commission (${trip.commissionPercent ?? 3}%): ₹${commAmt} | Driver Net: ₹${driverNet}\n` +
        `Driver: ${driverName} (${autoNo})`;

      await sendSessionMessage(session, waBuilders.text(receiptText), receiptText);

      const postButtons = waBuilders.buttons(
        'How was your ride? Tap below to rate your driver or raise a complaint.',
        [
          { id: 'RATE_TRIP', title: 'Rate Ride' },
          { id: 'COMPLAIN_TRIP', title: 'Complain' },
          { id: 'BOOK_AUTO', title: 'Book Again' },
        ],
        'Post-Trip Feedback'
      );
      await sendSessionMessage(session, postButtons, 'Post-Trip Feedback: [Rate Ride] [Complain] [Book Again]');

      session.step = 'AWAITING_POST_TRIP_CHOICE';
      session.lastCompletedTrip = trip._id;
      session.activeTrip = null;
      await session.save();
    } else if (status === 'CANCELLED') {
      const reason = extra.reason || trip.cancelReason || 'Cancelled';
      const isDriverReject = /reject/i.test(reason) || extra.byDriver;
      const cancelText =
        (isDriverReject
          ? `⚠️ *Driver Rejected Request (${trip.tripCode})*\n`
          : `❌ *Trip Cancelled (${trip.tripCode})*\n`) +
        `Reason: ${reason}\n` +
        `Commission charged: *₹0.00* (Demo / Simulated Payment refunded in demo).`;

      await sendSessionMessage(
        session,
        waBuilders.buttons(cancelText, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Ride Update'),
        `${cancelText}\n[Book Auto]`
      );

      session.step = 'AWAITING_BOOK_BTN';
      session.activeTrip = null;
      await session.save();
    }

    return { usedTemplate: false, status };
  } catch (err) {
    console.warn('[WhatsApp Notifier Warning]', err.message);
    return null;
  }
}

module.exports = { sendSessionMessage, notifyTripStatusChange };
