const mongoose = require('mongoose');
const Driver = require('../models/Driver');
const Vehicle = require('../models/Vehicle');
const Permit = require('../models/Permit');
const Booking = require('../models/Booking');
const Trip = require('../models/Trip');
const QRVerification = require('../models/QRVerification');
const Rating = require('../models/Rating');
const Violation = require('../models/Violation');
const { estimateRoute } = require('../utils/maps');
const { getActiveFareConfig, calculateFareBreakdown, isNightHour } = require('../utils/fare');
const { generateCode, generateQRToken } = require('../utils/codes');
const { isDocumentExpired } = require('../utils/permits');
const { logAudit } = require('../utils/audit');

const VALID_TRANSITIONS = {
  REQUESTED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['STARTED', 'CANCELLED'],
  STARTED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

async function findEligibleDriver(fareConfig, enforceNight = false) {
  const nightNow = enforceNight || isNightHour(fareConfig);
  const drivers = await Driver.find({
    approvalStatus: 'APPROVED',
    isAvailable: true,
    licenceExpiry: { $gt: new Date() },
  }).sort({ avgRating: -1, updatedAt: 1 });

  for (const driver of drivers) {
    if (nightNow && driver.nightDutyHoursToday >= fareConfig.nightDutyLimitHours) {
      continue;
    }
    const vehicle = await Vehicle.findOne({ driver: driver._id, approvalStatus: 'APPROVED' });
    if (!vehicle) continue;
    const permit = await Permit.findOne({
      vehicle: vehicle._id,
      status: { $in: ['ACTIVE', 'EXPIRING_SOON'] },
      validUntil: { $gt: new Date() },
    }).sort({ validUntil: -1 });
    if (!permit || isDocumentExpired(permit.validUntil)) continue;
    return { driver, vehicle, permit };
  }
  return null;
}

async function estimateBooking(req, res, next) {
  try {
    const { pickup, destination } = req.body;
    if (!pickup || !destination) {
      return res.status(400).json({ ok: false, message: 'Pickup and destination are required.' });
    }
    const fareConfig = await getActiveFareConfig();
    const route = await estimateRoute(pickup, destination);
    const fare = calculateFareBreakdown(route.distanceKm, fareConfig);

    return res.json({
      ok: true,
      estimate: {
        ...route,
        ...fare,
        nightDutyActiveNow: isNightHour(fareConfig),
        nightDutyLimitHours: fareConfig.nightDutyLimitHours,
        fareConfigId: fareConfig._id,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function createBooking(req, res, next) {
  try {
    const { pickup, destination, channel = 'WEB', simulatedNightBooking = false } = req.body;
    if (!pickup || !destination) {
      return res.status(400).json({ ok: false, message: 'Pickup and destination are required.' });
    }

    const fareConfig = await getActiveFareConfig();
    const route = await estimateRoute(pickup, destination);
    const fare = calculateFareBreakdown(route.distanceKm, fareConfig);

    const match = await findEligibleDriver(fareConfig, Boolean(simulatedNightBooking));
    if (!match) {
      return res.status(409).json({
        ok: false,
        message:
          'No verified, available driver with valid licence/permit (and within night-duty limit) is online right now. Ask a Police-approved driver to go online.',
      });
    }

    const { driver, vehicle, permit } = match;
    const bookingCode = generateCode('BKG');
    const tripCode = generateCode('TRP');
    const paymentRef = generateCode('DEMO-PAY');
    const qrToken = generateQRToken();

    const safeChannel = channel === 'WHATSAPP_DEMO' ? 'WHATSAPP_DEMO' : 'WEB';

    const booking = await Booking.create({
      bookingCode,
      passenger: req.user._id,
      driver: driver._id,
      vehicle: vehicle._id,
      fareConfig: fareConfig._id,
      channel: safeChannel,
      pickup: route.pickup,
      destination: route.destination,
      distanceKm: fare.distanceKm,
      etaMinutes: route.etaMinutes,
      fareRatePerKm: fare.ratePerKm,
      commissionPerKm: fare.commissionPerKm,
      estimatedFare: fare.estimatedFare,
      estimatedCommission: fare.estimatedCommission,
      estimatedDriverNet: fare.estimatedDriverNet,
      mapMode: route.mapMode,
      paymentStatus: 'SIMULATED_PAID',
      paymentRef,
      status: 'ASSIGNED',
    });

    const trip = await Trip.create({
      tripCode,
      booking: booking._id,
      passenger: req.user._id,
      driver: driver._id,
      vehicle: vehicle._id,
      pickup: route.pickup,
      destination: route.destination,
      distanceKm: fare.distanceKm,
      etaMinutes: route.etaMinutes,
      fareRatePerKm: fare.ratePerKm,
      commissionPerKm: fare.commissionPerKm,
      estimatedFare: fare.estimatedFare,
      commissionAmount: fare.estimatedCommission,
      driverNetAmount: fare.estimatedDriverNet,
      mapMode: route.mapMode,
      channel: safeChannel,
      status: 'REQUESTED',
      bookingTime: new Date(),
    });

    const qr = await QRVerification.create({
      token: qrToken,
      trip: trip._id,
      driver: driver._id,
      vehicle: vehicle._id,
      permit: permit._id,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isActive: true,
    });

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: safeChannel === 'WHATSAPP_DEMO' ? 'WHATSAPP_DEMO_BOOKING_CREATED' : 'BOOKING_CREATED',
      entityType: 'TRIP',
      entityId: trip._id,
      details: {
        tripCode,
        bookingCode,
        estimatedFare: fare.estimatedFare,
        commission: fare.estimatedCommission,
        mapMode: route.mapMode,
      },
    });

    const populatedTrip = await Trip.findById(trip._id)
      .populate('passenger', 'name phone')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name phone' } })
      .populate('vehicle')
      .populate('booking');

    return res.status(201).json({
      ok: true,
      booking,
      trip: populatedTrip,
      qrToken: qr.token,
      permitNumber: permit.permitNumber,
    });
  } catch (error) {
    return next(error);
  }
}

async function getMyBookings(req, res, next) {
  try {
    const bookings = await Booking.find({ passenger: req.user._id })
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'vehicleCode registrationNumber model')
      .sort({ createdAt: -1 });
    return res.json({ ok: true, bookings });
  } catch (error) {
    return next(error);
  }
}

async function getMyTrips(req, res, next) {
  try {
    const trips = await Trip.find({ passenger: req.user._id })
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'vehicleCode registrationNumber model type')
      .populate('booking', 'bookingCode paymentRef paymentStatus')
      .sort({ createdAt: -1 });

    const enriched = await Promise.all(
      trips.map(async (t) => {
        const [qr, rating] = await Promise.all([
          QRVerification.findOne({ trip: t._id }).select('token scanCount'),
          Rating.findOne({ trip: t._id }).select('score comment createdAt'),
        ]);
        return { ...t.toObject(), qrToken: qr?.token || null, rating: rating || null };
      })
    );
    return res.json({ ok: true, trips: enriched });
  } catch (error) {
    return next(error);
  }
}

async function getAssignedTrips(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return res.json({ ok: true, trips: [] });
    const trips = await Trip.find({ driver: driver._id })
      .populate('passenger', 'name phone')
      .populate('vehicle', 'vehicleCode registrationNumber model')
      .populate('booking', 'bookingCode paymentRef paymentStatus')
      .sort({ createdAt: -1 });

    const enriched = await Promise.all(
      trips.map(async (t) => {
        const qr = await QRVerification.findOne({ trip: t._id }).select('token scanCount');
        return { ...t.toObject(), qrToken: qr?.token || null };
      })
    );
    return res.json({ ok: true, trips: enriched });
  } catch (error) {
    return next(error);
  }
}

async function getTripById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ ok: false, message: 'Invalid trip ID.' });
    }
    const trip = await Trip.findById(req.params.id)
      .populate('passenger', 'name email phone')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name phone' } })
      .populate('vehicle')
      .populate('booking');

    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });

    const isOwner = String(trip.passenger._id) === String(req.user._id);
    const isDriverOwner = String(trip.driver?.user?._id) === String(req.user._id);
    const isPrivileged = ['POLICE', 'ADMIN'].includes(req.user.role);

    if (!isOwner && !isDriverOwner && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Not authorized to view this trip.' });
    }

    const [qr, rating] = await Promise.all([
      QRVerification.findOne({ trip: trip._id }).select('token scanCount lastScannedAt'),
      Rating.findOne({ trip: trip._id }),
    ]);

    return res.json({ ok: true, trip, qr, rating });
  } catch (error) {
    return next(error);
  }
}

async function handleTransition(req, res, next, targetStatus, actorMode) {
  try {
    const trip = await Trip.findById(req.params.id).populate('booking');
    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });

    const driver = await Driver.findById(trip.driver);
    const isPassengerOwner = String(trip.passenger) === String(req.user._id);
    const isDriverOwner = driver && String(driver.user) === String(req.user._id);
    const isPrivileged = ['POLICE', 'ADMIN'].includes(req.user.role);

    if (actorMode === 'DRIVER' && !isDriverOwner && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Only the assigned driver can perform this action.' });
    }
    if (actorMode === 'ANY_OWNER' && !isPassengerOwner && !isDriverOwner && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Not authorized to modify this trip.' });
    }

    const allowedNext = VALID_TRANSITIONS[trip.status] || [];
    if (!allowedNext.includes(targetStatus)) {
      return res.status(400).json({
        ok: false,
        message: `Invalid trip state transition: cannot move from ${trip.status} to ${targetStatus}.`,
      });
    }

    trip.status = targetStatus;
    if (targetStatus === 'ACCEPTED') trip.acceptedAt = new Date();
    if (targetStatus === 'STARTED') trip.startedAt = new Date();
    if (targetStatus === 'COMPLETED') {
      trip.completedAt = new Date();
      trip.finalFare = trip.estimatedFare;
      trip.receiptCode = trip.receiptCode || generateCode('RCPT');

      const fareConfig = await getActiveFareConfig();
      if (driver && isNightHour(fareConfig)) {
        const addedHours = Number(Math.max(0.25, trip.etaMinutes / 60).toFixed(2));
        driver.nightDutyHoursToday = Number((driver.nightDutyHoursToday + addedHours).toFixed(2));
        if (driver.nightDutyHoursToday >= fareConfig.nightDutyLimitHours) {
          driver.isAvailable = false;
        }
        await driver.save();
      }
    }
    if (targetStatus === 'CANCELLED') {
      trip.cancelledAt = new Date();
      trip.cancelReason = req.body.reason || (actorMode === 'DRIVER' ? 'Rejected by driver' : 'Cancelled by user');
    }

    await trip.save();

    if (trip.booking) {
      await Booking.findByIdAndUpdate(trip.booking._id || trip.booking, {
        status: targetStatus === 'CANCELLED' && actorMode === 'DRIVER' ? 'REJECTED' : targetStatus,
      });
    }

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: `TRIP_${targetStatus}`,
      entityType: 'TRIP',
      entityId: trip._id,
      details: { tripCode: trip.tripCode, finalFare: trip.finalFare, reason: trip.cancelReason },
    });

    return res.json({ ok: true, trip });
  } catch (error) {
    return next(error);
  }
}

async function getReceipt(req, res, next) {
  try {
    const trip = await Trip.findById(req.params.id)
      .populate('passenger', 'name email phone')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'vehicleCode registrationNumber model type')
      .populate('booking', 'bookingCode paymentRef paymentStatus');

    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });
    if (trip.status !== 'COMPLETED') {
      return res.status(400).json({ ok: false, message: 'Digital receipt is available only after trip completion.' });
    }

    const isOwner = String(trip.passenger._id) === String(req.user._id);
    const isDriverOwner = String(trip.driver?.user?._id) === String(req.user._id);
    const isPrivileged = ['POLICE', 'ADMIN'].includes(req.user.role);
    if (!isOwner && !isDriverOwner && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Not authorized to view this receipt.' });
    }

    return res.json({
      ok: true,
      receipt: {
        receiptId: trip.receiptCode,
        tripId: trip.tripCode,
        bookingId: trip.booking?.bookingCode,
        paymentRef: trip.booking?.paymentRef,
        paymentLabel: 'Demo / Simulated Payment',
        passengerName: trip.passenger?.name,
        driverName: trip.driver?.user?.name,
        driverCode: trip.driver?.driverCode,
        vehicleNumber: trip.vehicle?.registrationNumber,
        vehicleModel: trip.vehicle?.model,
        pickup: trip.pickup?.label,
        destination: trip.destination?.label,
        distanceKm: trip.distanceKm,
        fareRatePerKm: trip.fareRatePerKm,
        commissionPerKm: trip.commissionPerKm,
        commissionAmount: trip.commissionAmount,
        driverNetAmount: trip.driverNetAmount,
        finalFare: trip.finalFare ?? trip.estimatedFare,
        mapMode: trip.mapMode,
        channel: trip.channel,
        bookingTime: trip.bookingTime,
        startedAt: trip.startedAt,
        completedAt: trip.completedAt,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function triggerGpsAlert(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ ok: false, message: 'Invalid trip ID.' });
    }
    const trip = await Trip.findById(req.params.id);
    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });

    const driver = await Driver.findById(trip.driver);
    const isPassengerOwner = String(trip.passenger) === String(req.user._id);
    const isDriverOwner = driver && String(driver.user) === String(req.user._id);
    const isPrivileged = ['POLICE', 'ADMIN'].includes(req.user.role);
    if (!isPassengerOwner && !isDriverOwner && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Not authorized to trigger an alert for this trip.' });
    }

    if (trip.status === 'CANCELLED') {
      return res.status(400).json({ ok: false, message: 'Cannot trigger a GPS alert on a cancelled trip.' });
    }

    const alertType = req.body.type === 'GPS_ROUTE_DEVIATION' ? 'GPS_ROUTE_DEVIATION' : 'SOS_ALERT';
    const notes =
      req.body.notes ||
      (alertType === 'SOS_ALERT'
        ? 'Simulated GPS Alert: Passenger triggered SOS emergency alert.'
        : 'Simulated GPS Alert: Auto deviated from expected Shivamogga corridor.');

    const violation = await Violation.create({
      driver: trip.driver,
      vehicle: trip.vehicle,
      trip: trip._id,
      type: alertType,
      source: 'SIMULATED_GPS_ALERT',
      fineAmount: 0,
      status: 'OPEN',
      notes,
    });

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: `SIMULATED_${alertType}`,
      entityType: 'VIOLATION',
      entityId: violation._id,
      details: { tripCode: trip.tripCode, notes },
    });

    return res.status(201).json({ ok: true, alert: violation, label: 'Simulated GPS Alert' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  estimateBooking,
  createBooking,
  getMyBookings,
  getMyTrips,
  getAssignedTrips,
  getTripById,
  acceptTrip: (req, res, next) => handleTransition(req, res, next, 'ACCEPTED', 'DRIVER'),
  rejectTrip: (req, res, next) => handleTransition(req, res, next, 'CANCELLED', 'DRIVER'),
  startTrip: (req, res, next) => handleTransition(req, res, next, 'STARTED', 'DRIVER'),
  completeTrip: (req, res, next) => handleTransition(req, res, next, 'COMPLETED', 'DRIVER'),
  cancelTrip: (req, res, next) => handleTransition(req, res, next, 'CANCELLED', 'ANY_OWNER'),
  getReceipt,
  triggerGpsAlert,
};
