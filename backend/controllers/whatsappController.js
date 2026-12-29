const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Trip = require('../models/Trip');
const Booking = require('../models/Booking');
const Rating = require('../models/Rating');
const Driver = require('../models/Driver');
const Complaint = require('../models/Complaint');
const WhatsAppSession = require('../models/WhatsAppSession');
const WhatsAppWebhookEvent = require('../models/WhatsAppWebhookEvent');
const { SHIVAMOGGA_PLACES, estimateRoute, findKnownPlace } = require('../utils/maps');
const { getActiveFareConfig, calculateFareBreakdown } = require('../utils/fare');
const { generateCode } = require('../utils/codes');
const { logAudit } = require('../utils/audit');
const { createBookingForPassenger } = require('./bookingTripController');
const {
  getWhatsAppConfig,
  normalizePhoneDigits,
  verifyWebhookSignature,
  waBuilders,
} = require('../utils/whatsappClient');
const { sendSessionMessage, notifyTripStatusChange } = require('../utils/whatsappNotifier');

// Short ≤24-char titles required by Meta Interactive List Message spec
const DESTINATION_ROWS = [
  { id: 'DEST_KUVEMPU', title: 'Kuvempu University', fullLabel: 'Kuvempu University', description: 'Shankaraghatta Main Campus' },
  { id: 'DEST_RAILWAY', title: 'Railway Station', fullLabel: 'Shivamogga Railway Station', description: 'Station Road Exit 1' },
  { id: 'DEST_BUS_STAND', title: 'City Bus Stand', fullLabel: 'Shivamogga City Bus Stand', description: 'Central Bus Terminal' },
  { id: 'DEST_SAHYADRI', title: 'Sahyadri College', fullLabel: 'Sahyadri Science College', description: 'Vidya Nagar' },
  { id: 'DEST_MCGANN', title: 'McGann Hospital', fullLabel: 'McGann District Hospital', description: 'Sagar Road' },
  { id: 'DEST_GOPI', title: 'Gopi Circle', fullLabel: 'Gopi Circle', description: 'Town Hall Center' },
  { id: 'DEST_DURGIGUDI', title: 'Durgigudi', fullLabel: 'Durgigudi', description: 'Durgigudi Main Road' },
  { id: 'DEST_VINOBA', title: 'Vinoba Nagar', fullLabel: 'Vinoba Nagar', description: 'Residential Layout' },
  { id: 'DEST_JNNCE', title: 'JNNCE College', fullLabel: 'BH Road / JNNCE College', description: 'BH Road Campus' },
  { id: 'DEST_AIRPORT', title: 'Shivamogga Airport', fullLabel: 'Shivamogga Airport (Rashtrakavi Kuvempu)', description: 'Airport Terminal' },
];

async function findOrLinkUserByPhone(waId, profileName = '') {
  const digits = normalizePhoneDigits(waId);
  const last10 = digits.slice(-10);

  let user = await User.findOne({
    phone: { $regex: `${last10}$` },
  });

  if (!user) {
    // Only auto-create Passenger accounts for new WhatsApp callers (never POLICE/ADMIN/DRIVER).
    const randomPw = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
    user = await User.create({
      name: profileName?.trim() || `WhatsApp Rider ${last10.slice(-4)}`,
      email: `wa_${digits}@whatsapp.local`,
      phone: last10 || digits,
      passwordHash: randomPw,
      role: 'PASSENGER',
      isActive: true,
    });
  }
  return user;
}

async function getOrCreateSession(waId, profileName = '', channelMode = 'CLOUD_API', preferredUserId = null) {
  const cleanId = normalizePhoneDigits(waId);
  let session = await WhatsAppSession.findOne({ waId: cleanId });
  if (!session) {
    let linkedUser = null;
    if (preferredUserId) {
      linkedUser = await User.findById(preferredUserId);
    }
    if (!linkedUser) {
      linkedUser = await findOrLinkUserByPhone(cleanId, profileName);
    }
    session = await WhatsAppSession.create({
      waId: cleanId,
      linkedUser: linkedUser._id,
      profileName: profileName || linkedUser.name,
      channelMode,
      step: 'IDLE',
    });
  } else {
    if (preferredUserId && !session.linkedUser) session.linkedUser = preferredUserId;
    if (profileName) session.profileName = profileName;
    if (channelMode) session.channelMode = channelMode;
    await session.save();
  }
  return session;
}

async function sendDestinationList(session, pickupLabel) {
  const bodyText = `Pickup set: *${pickupLabel}*\n\nSelect your destination from the list below, or type any Shivamogga landmark.`;
  const listMsg = waBuilders.list(
    bodyText,
    'Choose Drop',
    [{ title: 'Shivamogga Landmarks', rows: DESTINATION_ROWS.map((r) => ({ id: r.id, title: r.title, description: r.description })) }],
    'Select Destination',
    'Standardized Govt Tariff • 3% Comm.'
  );
  await sendSessionMessage(
    session,
    listMsg,
    `${bodyText}\n[Interactive List: Choose Drop (${DESTINATION_ROWS.length} places)]`
  );
}

/**
 * Core conversation state machine shared by BOTH Meta Cloud API webhook
 * AND the clearly labelled Local Demo Chat Simulator.
 */
async function processIncomingMessage({ session, text = '', buttonId = '', listRowId = '', location = null, simulatorOnly = false }) {
  const cleanText = String(text || '').trim();
  const lower = cleanText.toLowerCase();
  const action = String(buttonId || listRowId || '').toUpperCase();

  // Record incoming user event + open/refresh 24-hour customer service window
  const incomingLabel = location
    ? `📍 Location shared: ${location.name || location.address || `${Number(location.latitude).toFixed(4)}, ${Number(location.longitude).toFixed(4)}`}`
    : cleanText || action;

  session.lastUserMessageAt = new Date();
  session.transcript.push({
    direction: 'IN',
    type: location ? 'location' : action ? 'interactive' : 'text',
    text: incomingLabel,
    payload: { text: cleanText, buttonId, listRowId, location },
    sentVia: simulatorOnly ? 'LOCAL_SIMULATOR' : 'META_CLOUD_API',
    at: new Date(),
  });
  if (session.transcript.length > 60) session.transcript = session.transcript.slice(-60);
  await session.save();

  const sendOpts = { simulatorOnly };

  // Global reset / greeting command
  if (['hi', 'hello', 'hey', 'start', 'menu'].includes(lower)) {
    session.step = 'AWAITING_BOOK_BTN';
    session.draftPickup = {};
    session.draftDestination = {};
    session.draftEstimate = null;
    await session.save();

    const welcome =
      `Welcome to *Auto_Booking*! 🛺\n` +
      `Verified Shivamogga autos with transparent Govt-approved fares & exact *3% commission*.\n\n` +
      `Tap *Book Auto* below to start.`;
    await sendSessionMessage(
      session,
      waBuilders.buttons(welcome, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Auto_Booking', 'Emergency Helpline: 112'),
      `${welcome}\n[Book Auto]`,
      sendOpts
    );
    return session;
  }

  // Global Cancel command
  if (action === 'CANCEL_BOOKING' || lower === 'cancel') {
    if (session.activeTrip) {
      const active = await Trip.findById(session.activeTrip);
      if (active && ['REQUESTED', 'ACCEPTED'].includes(active.status)) {
        active.status = 'CANCELLED';
        active.cancelledAt = new Date();
        active.commissionAmount = 0;
        active.driverNetAmount = 0;
        active.commissionRecorded = false;
        active.cancelReason = 'Cancelled by passenger via WhatsApp';
        await active.save();
        if (active.booking) {
          await Booking.findByIdAndUpdate(active.booking, { status: 'CANCELLED' });
        }
        await logAudit({
          actor: session.linkedUser,
          actorRole: 'PASSENGER',
          action: 'TRIP_CANCELLED',
          entityType: 'TRIP',
          entityId: active._id,
          details: { tripCode: active.tripCode, channel: 'WHATSAPP' },
        });
        session.activeTrip = null;
        session.step = 'AWAITING_BOOK_BTN';
        await session.save();

        const msg = `❌ Trip *${active.tripCode}* has been cancelled. Commission charged: *₹0.00*.`;
        await sendSessionMessage(
          session,
          waBuilders.buttons(msg, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Trip Cancelled'),
          `${msg}\n[Book Auto]`,
          sendOpts
        );
        return session;
      }
    }

    session.step = 'AWAITING_BOOK_BTN';
    session.draftPickup = {};
    session.draftDestination = {};
    session.draftEstimate = null;
    await session.save();

    const msg = `Booking cancelled. No payment or commission was charged. Tap *Book Auto* whenever you're ready.`;
    await sendSessionMessage(
      session,
      waBuilders.buttons(msg, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Cancelled'),
      `${msg}\n[Book Auto]`,
      sendOpts
    );
    return session;
  }

  // Handle "Book Auto" button (works from IDLE, AWAITING_BOOK_BTN, or AWAITING_POST_TRIP_CHOICE)
  if (action === 'BOOK_AUTO' || lower === 'book auto' || lower === 'book') {
    session.step = 'AWAITING_PICKUP';
    session.draftPickup = {};
    session.draftDestination = {};
    session.draftEstimate = null;
    await session.save();

    const reqText = 'Please share your *pickup location* using the button below (or type a Shivamogga landmark like *Shivamogga City Bus Stand*).';
    await sendSessionMessage(
      session,
      waBuilders.locationRequest(reqText),
      `${reqText}\n[Send Location]`,
      sendOpts
    );
    return session;
  }

  // Post-trip choice buttons (Rate / Complain)
  if (action === 'RATE_TRIP' || lower === 'rate' || lower === 'rate ride') {
    if (!session.lastCompletedTrip) {
      await sendSessionMessage(session, waBuilders.text('No recently completed trip found to rate. Send *Hi* to book an auto.'), 'No recently completed trip found to rate. Send "Hi" to book an auto.', sendOpts);
      return session;
    }
    session.step = 'AWAITING_RATING_SCORE';
    await session.save();
    await sendSessionMessage(
      session,
      waBuilders.text('Reply with a rating from *1 to 5* (optionally followed by a comment, e.g. `5 Smooth ride!`).'),
      'Reply with a rating from 1 to 5 (e.g. "5 Smooth ride!").',
      sendOpts
    );
    return session;
  }

  if (action === 'COMPLAIN_TRIP' || lower === 'complain' || lower === 'complaint') {
    if (!session.lastCompletedTrip) {
      await sendSessionMessage(session, waBuilders.text('No recent trip found. Send *Hi* to start.'), 'No recent trip found. Send "Hi" to start.', sendOpts);
      return session;
    }
    session.step = 'AWAITING_COMPLAINT_TEXT';
    await session.save();
    await sendSessionMessage(
      session,
      waBuilders.text('Please describe your issue in one message (e.g. overcharging, unsafe driving, misconduct). It will be filed directly with Shivamogga Traffic Police.'),
      'Please describe your complaint. It will be filed directly with Shivamogga Traffic Police.',
      sendOpts
    );
    return session;
  }

  // === STEP MACHINE ===
  if (session.step === 'AWAITING_PICKUP') {
    if (location && Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))) {
      const label = location.name || location.address || 'Shared GPS Pickup';
      session.draftPickup = { label, lat: Number(location.latitude), lng: Number(location.longitude) };
      session.step = 'AWAITING_DESTINATION';
      await session.save();
      await sendDestinationList(session, label);
      return session;
    }

    const matched = findKnownPlace(cleanText);
    if (matched) {
      session.draftPickup = { label: matched.label, lat: matched.lat, lng: matched.lng };
      session.step = 'AWAITING_DESTINATION';
      await session.save();
      await sendDestinationList(session, matched.label);
      return session;
    }

    await sendSessionMessage(
      session,
      waBuilders.locationRequest(
        "I couldn't recognize that pickup location. Please tap *Send Location* or type a valid Shivamogga landmark (e.g. *Shivamogga City Bus Stand*, *Gopi Circle*, *Railway Station*)."
      ),
      "I couldn't recognize that pickup location. Tap [Send Location] or type a landmark like 'Shivamogga City Bus Stand'.",
      sendOpts
    );
    return session;
  }

  if (session.step === 'AWAITING_DESTINATION') {
    let destObj = null;
    if (listRowId) {
      const row = DESTINATION_ROWS.find((r) => r.id === listRowId);
      if (row) destObj = findKnownPlace(row.fullLabel) || { label: row.fullLabel };
    }
    if (!destObj && cleanText) {
      destObj = findKnownPlace(cleanText);
    }

    if (!destObj) {
      await sendSessionMessage(
        session,
        waBuilders.text("Sorry, I didn't recognize that destination. Please choose from the list or type a Shivamogga landmark (e.g. *Kuvempu University*)."),
        "Sorry, I didn't recognize that destination. Choose from the list or type e.g. 'Kuvempu University'.",
        sendOpts
      );
      await sendDestinationList(session, session.draftPickup?.label || 'Pickup');
      return session;
    }

    try {
      const fareConfig = await getActiveFareConfig();
      const route = await estimateRoute(session.draftPickup, destObj);
      const fare = calculateFareBreakdown(route.distanceKm, fareConfig, { waitingMinutes: 0 });

      session.draftDestination = { label: route.destination.label, lat: route.destination.lat, lng: route.destination.lng };
      session.draftEstimate = { ...route, ...fare };
      session.step = 'AWAITING_CONFIRM';
      await session.save();

      const quoteText =
        `🧾 *Fare Estimate (${route.mapMode})*\n` +
        `Pickup: ${route.pickup.label}\n` +
        `Destination: ${route.destination.label}\n` +
        `Distance: *${fare.distanceKm} km* (~${route.etaMinutes} min)\n` +
        `Formula: ${fare.formula}\n` +
        `Estimated Fare: *₹${fare.estimatedFare.toFixed(2)}*\n` +
        `Govt Commission (${fare.commissionPercent}%): ₹${fare.estimatedCommission.toFixed(2)}\n` +
        `Driver Net: ₹${fare.estimatedDriverNet.toFixed(2)}\n\n` +
        `Tap *Confirm* for *Demo / Simulated Payment*, or *Cancel*.`;

      await sendSessionMessage(
        session,
        waBuilders.buttons(
          quoteText,
          [
            { id: 'CONFIRM_BOOKING', title: 'Confirm' },
            { id: 'CANCEL_BOOKING', title: 'Cancel' },
          ],
          'Confirm Prepaid Ride'
        ),
        `${quoteText}\n[Confirm] [Cancel]`,
        sendOpts
      );
    } catch (err) {
      await sendSessionMessage(
        session,
        waBuilders.text(`⚠️ ${err.message || 'Please pick a different destination.'}`),
        `⚠️ ${err.message || 'Please pick a different destination.'}`,
        sendOpts
      );
      await sendDestinationList(session, session.draftPickup?.label || 'Pickup');
    }
    return session;
  }

  if (session.step === 'AWAITING_CONFIRM') {
    if (action === 'CONFIRM_BOOKING' || lower === 'confirm' || lower === 'yes') {
      try {
        const bookingResult = await createBookingForPassenger({
          passengerId: session.linkedUser,
          actorRole: 'PASSENGER',
          pickup: session.draftPickup,
          destination: session.draftDestination,
          waitingMinutes: 0,
          channel: simulatorOnly ? 'WHATSAPP_DEMO' : 'WHATSAPP',
        });

        session.activeTrip = bookingResult.trip._id;
        session.step = 'TRIP_ACTIVE';
        await session.save();

        const confirmText =
          `✅ *Demo / Simulated Payment Received!*\n` +
          `Trip ID: *${bookingResult.trip.tripCode}*\n` +
          `Booking Ref: ${bookingResult.booking.paymentRef}\n` +
          `Estimated Fare: *₹${Number(bookingResult.trip.estimatedFare).toFixed(2)}*\n` +
          `Waiting for verified driver *${bookingResult.trip.driver?.user?.name}* to accept on the dashboard...\n\n` +
          `Type *Cancel* anytime before the ride starts (₹0.00 commission).`;

        await sendSessionMessage(
          session,
          waBuilders.buttons(confirmText, [{ id: 'CANCEL_BOOKING', title: 'Cancel Trip' }], 'Booking Confirmed'),
          `${confirmText}\n[Cancel Trip]`,
          sendOpts
        );
      } catch (err) {
        // E.g. No driver available (409)
        session.step = 'AWAITING_CONFIRM';
        await session.save();
        const errText = `⚠️ *Booking Unavailable:* ${err.message}`;
        await sendSessionMessage(
          session,
          waBuilders.buttons(
            errText,
            [
              { id: 'CONFIRM_BOOKING', title: 'Retry' },
              { id: 'CANCEL_BOOKING', title: 'Cancel' },
            ],
            'No Driver Available'
          ),
          `${errText}\n[Retry] [Cancel]`,
          sendOpts
        );
      }
      return session;
    }

    await sendSessionMessage(
      session,
      waBuilders.buttons(
        'Please tap *Confirm* to complete your Demo / Simulated Payment, or *Cancel* to abort.',
        [
          { id: 'CONFIRM_BOOKING', title: 'Confirm' },
          { id: 'CANCEL_BOOKING', title: 'Cancel' },
        ],
        'Action Needed'
      ),
      'Please tap [Confirm] or [Cancel] to proceed.',
      sendOpts
    );
    return session;
  }

  if (session.step === 'AWAITING_RATING_SCORE') {
    const match = cleanText.match(/^([1-5])(?:\s+(.*))?$/);
    if (!match) {
      await sendSessionMessage(
        session,
        waBuilders.text('Invalid rating. Please reply with a number from *1 to 5* (e.g. `5 Great driver`).'),
        'Invalid rating. Reply with a number from 1 to 5 (e.g. "5 Great driver").',
        sendOpts
      );
      return session;
    }
    const score = Number(match[1]);
    const comment = (match[2] || '').trim();
    const trip = await Trip.findById(session.lastCompletedTrip);
    if (!trip) {
      session.step = 'AWAITING_BOOK_BTN';
      await session.save();
      await sendSessionMessage(session, waBuilders.text('Trip not found. Send *Hi* to start again.'), 'Trip not found.', sendOpts);
      return session;
    }
    try {
      await Rating.create({
        trip: trip._id,
        passenger: session.linkedUser,
        driver: trip.driver,
        vehicle: trip.vehicle,
        score,
        comment,
      });
      const stats = await Rating.aggregate([
        { $match: { driver: trip.driver } },
        { $group: { _id: '$driver', avg: { $avg: '$score' }, count: { $sum: 1 } } },
      ]);
      if (stats[0]) {
        await Driver.findByIdAndUpdate(trip.driver, {
          avgRating: Number(stats[0].avg.toFixed(2)),
          totalRatings: stats[0].count,
        });
      }
      session.step = 'AWAITING_BOOK_BTN';
      await session.save();
      await sendSessionMessage(
        session,
        waBuilders.buttons(`🙏 Thank you for rating *${score}/5*! Your feedback helps keep Shivamogga safe.`, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Rating Saved'),
        `Thank you for rating ${score}/5! [Book Auto]`,
        sendOpts
      );
    } catch (err) {
      session.step = 'AWAITING_BOOK_BTN';
      await session.save();
      const dupMsg = err.code === 11000 ? 'This trip has already been rated (1 rating per trip).' : err.message;
      await sendSessionMessage(session, waBuilders.text(`ℹ️ ${dupMsg}`), `ℹ️ ${dupMsg}`, sendOpts);
    }
    return session;
  }

  if (session.step === 'AWAITING_COMPLAINT_TEXT') {
    if (cleanText.length < 5) {
      await sendSessionMessage(
        session,
        waBuilders.text('Please provide at least a short sentence describing the issue (min 5 characters).'),
        'Please describe the issue in at least 5 characters.',
        sendOpts
      );
      return session;
    }
    const trip = await Trip.findById(session.lastCompletedTrip);
    const category = /overcharg|fare|extra|money/i.test(cleanText)
      ? 'OVERCHARGING'
      : /unsafe|speed|rash/i.test(cleanText)
      ? 'UNSAFE_DRIVING'
      : /rude|misconduct/i.test(cleanText)
      ? 'MISCONDUCT'
      : 'OTHER';

    const cmp = await Complaint.create({
      complaintCode: generateCode('CMP'),
      passenger: session.linkedUser,
      trip: trip?._id,
      driver: trip?.driver,
      vehicle: trip?.vehicle,
      category,
      description: `[WhatsApp] ${cleanText}`,
      status: 'OPEN',
    });
    await logAudit({
      actor: session.linkedUser,
      actorRole: 'PASSENGER',
      action: 'COMPLAINT_CREATED',
      entityType: 'COMPLAINT',
      entityId: cmp._id,
      details: { complaintCode: cmp.complaintCode, category, channel: 'WHATSAPP' },
    });

    session.step = 'AWAITING_BOOK_BTN';
    await session.save();
    const reply = `🚨 Complaint *${cmp.complaintCode}* filed with Shivamogga Traffic Police (Category: ${category}).\nEmergency Helpline: *112*.`;
    await sendSessionMessage(
      session,
      waBuilders.buttons(reply, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Complaint Logged'),
      `${reply}\n[Book Auto]`,
      sendOpts
    );
    return session;
  }

  // Default fallback for wrong/unexpected input in IDLE, TRIP_ACTIVE, etc.
  const fallbackMsg =
    session.step === 'TRIP_ACTIVE'
      ? 'Your ride is currently active. Send *Cancel* to cancel (before trip start), or *Hi* for the menu. Emergency Helpline: *112*.'
      : "Sorry, I didn't understand that. Send *Hi* or tap *Book Auto* to book a verified Shivamogga auto.";
  await sendSessionMessage(
    session,
    waBuilders.buttons(fallbackMsg, [{ id: 'BOOK_AUTO', title: 'Book Auto' }], 'Auto_Booking Help'),
    `${fallbackMsg}\n[Book Auto]`,
    sendOpts
  );
  return session;
}

// GET /api/whatsapp/webhook — Meta verification handshake
function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const { verifyToken } = getWhatsAppConfig();

  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return res.status(200).send(String(challenge));
  }
  return res.status(403).send('Webhook verification failed.');
}

// POST /api/whatsapp/webhook — Official Meta incoming events
async function receiveWebhook(req, res) {
  const sigCheck = verifyWebhookSignature(req.rawBody, req.headers['x-hub-signature-256']);
  if (!sigCheck.valid) {
    console.warn('[WhatsApp Webhook Rejected]', sigCheck.reason);
    return res.status(401).json({ ok: false, message: sigCheck.reason });
  }

  const body = req.body;
  if (body?.object !== 'whatsapp_business_account') {
    return res.status(200).send('EVENT_IGNORED');
  }

  // Process entries safely, deduplicating by wamid
  const entries = body.entry || [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const contacts = value.contacts || [];
      const messages = value.messages || [];

      for (const msg of messages) {
        const eventId = msg.id;
        if (!eventId) continue;

        try {
          await WhatsAppWebhookEvent.create({
            eventId,
            waId: msg.from || '',
            eventType: msg.type || 'message',
            status: 'RECEIVED',
          });
        } catch (err) {
          if (err.code === 11000) {
            // Duplicate retry from Meta — ignore cleanly and return 200
            console.log('[WhatsApp Webhook] Duplicate event ignored:', eventId);
            continue;
          }
          throw err;
        }

        const profileName = contacts.find((c) => c.wa_id === msg.from)?.profile?.name || '';
        const session = await getOrCreateSession(msg.from, profileName, 'CLOUD_API');

        const text = msg.type === 'text' ? msg.text?.body : '';
        const buttonId = msg.type === 'interactive' && msg.interactive?.type === 'button_reply' ? msg.interactive.button_reply.id : '';
        const listRowId = msg.type === 'interactive' && msg.interactive?.type === 'list_reply' ? msg.interactive.list_reply.id : '';
        const location = msg.type === 'location' ? msg.location : null;

        await processIncomingMessage({ session, text, buttonId, listRowId, location, simulatorOnly: false });
        await WhatsAppWebhookEvent.updateOne({ eventId }, { status: 'PROCESSED' });
      }
    }
  }

  return res.status(200).send('EVENT_RECEIVED');
}

// === LOCAL DEMO CHAT SIMULATOR ENDPOINTS (authenticated Passenger backup) ===

async function getSimulatorStatus(req, res, next) {
  try {
    const cfg = getWhatsAppConfig();
    const waId = normalizePhoneDigits(req.user.phone || '919845001122');
    const session = await getOrCreateSession(waId, req.user.name, 'SIMULATOR', req.user._id);
    return res.json({
      ok: true,
      label: 'Local Demo Chat Simulator (Backup for Demo)',
      cloudApiConfigured: cfg.configured,
      templateName: cfg.templateTripUpdate,
      places: SHIVAMOGGA_PLACES,
      destinationRows: DESTINATION_ROWS,
      session,
    });
  } catch (error) {
    return next(error);
  }
}

async function simulateMessage(req, res, next) {
  try {
    const { text = '', buttonId = '', listRowId = '', location = null, simulateOutside24h = false } = req.body;
    const waId = normalizePhoneDigits(req.user.phone || '919845001122');
    const session = await getOrCreateSession(waId, req.user.name, 'SIMULATOR', req.user._id);

    if (simulateOutside24h && session.activeTrip) {
      session.lastUserMessageAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
      await session.save();
      const result = await notifyTripStatusChange(session.activeTrip, 'STARTED');
      const refreshed = await WhatsAppSession.findById(session._id);
      return res.json({ ok: true, templateTest: result, session: refreshed });
    }

    await processIncomingMessage({ session, text, buttonId, listRowId, location, simulatorOnly: true });
    const refreshed = await WhatsAppSession.findById(session._id);
    return res.json({ ok: true, session: refreshed });
  } catch (error) {
    return next(error);
  }
}

async function resetSimulator(req, res, next) {
  try {
    const waId = normalizePhoneDigits(req.user.phone || '919845001122');
    const session = await getOrCreateSession(waId, req.user.name, 'SIMULATOR', req.user._id);
    session.step = 'IDLE';
    session.draftPickup = {};
    session.draftDestination = {};
    session.draftEstimate = null;
    session.transcript = [];
    await session.save();
    return res.json({ ok: true, session });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  DESTINATION_ROWS,
  verifyWebhook,
  receiveWebhook,
  getSimulatorStatus,
  simulateMessage,
  resetSimulator,
};
