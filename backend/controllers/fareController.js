const FareConfiguration = require('../models/FareConfiguration');
const AutoStand = require('../models/AutoStand');
const Rating = require('../models/Rating');
const Driver = require('../models/Driver');
const { getActiveFareConfig, calculateFareBreakdown, isNightHour, roundMoney } = require('../utils/fare');
const { SHIVAMOGGA_PLACES } = require('../utils/maps');
const { logAudit } = require('../utils/audit');

async function getActiveFare(req, res, next) {
  try {
    const config = await getActiveFareConfig();
    return res.json({ ok: true, fareConfig: config });
  } catch (error) {
    return next(error);
  }
}

async function getFareHistory(req, res, next) {
  try {
    const history = await FareConfiguration.find()
      .populate('updatedBy', 'name role')
      .sort({ createdAt: -1 })
      .limit(20);
    return res.json({ ok: true, history });
  } catch (error) {
    return next(error);
  }
}

async function updateActiveFare(req, res, next) {
  try {
    const {
      ratePerKm,
      commissionPercent = 3,
      baseFare = 0,
      waitingRatePerMin = 0,
      nightDutyStartHour = 22,
      nightDutyEndHour = 5,
      nightDutyLimitHours = 6,
      notes = 'Updated approved fare tariff',
    } = req.body;

    const rate = Number(ratePerKm);
    const commPct = Number(commissionPercent);
    const base = Number(baseFare);
    const waitRate = Number(waitingRatePerMin);
    const startH = Number(nightDutyStartHour);
    const endH = Number(nightDutyEndHour);
    const limitH = Number(nightDutyLimitHours);

    if (!Number.isFinite(rate) || rate < 1) {
      return res.status(400).json({ ok: false, message: 'ratePerKm must be a positive number.' });
    }
    if (!Number.isFinite(commPct) || commPct < 0 || commPct > 100) {
      return res.status(400).json({
        ok: false,
        message: 'commissionPercent must be between 0 and 100.',
      });
    }
    if (!Number.isFinite(base) || base < 0) {
      return res.status(400).json({ ok: false, message: 'baseFare must be 0 or greater.' });
    }
    if (!Number.isFinite(waitRate) || waitRate < 0) {
      return res.status(400).json({ ok: false, message: 'waitingRatePerMin must be 0 or greater.' });
    }
    if (!Number.isInteger(startH) || startH < 0 || startH > 23 || !Number.isInteger(endH) || endH < 0 || endH > 23) {
      return res.status(400).json({ ok: false, message: 'Night-duty start and end hours must be integers between 0 and 23.' });
    }
    if (!Number.isFinite(limitH) || limitH < 1 || limitH > 12) {
      return res.status(400).json({ ok: false, message: 'nightDutyLimitHours must be between 1 and 12 hours.' });
    }

    await FareConfiguration.updateMany({ isActive: true }, { isActive: false });
    const fareConfig = await FareConfiguration.create({
      ratePerKm: roundMoney(rate),
      commissionPercent: roundMoney(commPct),
      commissionPerKm: 0,
      baseFare: roundMoney(base),
      waitingRatePerMin: roundMoney(waitRate),
      nightDutyStartHour: startH,
      nightDutyEndHour: endH,
      nightDutyLimitHours: limitH,
      isActive: true,
      effectiveFrom: new Date(),
      notes: String(notes).trim(),
      updatedBy: req.user._id,
    });

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'FARE_CONFIG_UPDATED',
      entityType: 'FARE_CONFIGURATION',
      entityId: fareConfig._id,
      details: { ratePerKm: fareConfig.ratePerKm, baseFare: fareConfig.baseFare, waitingRatePerMin: fareConfig.waitingRatePerMin, commissionPercent: fareConfig.commissionPercent, nightDutyLimitHours: limitH },
    });

    return res.status(201).json({ ok: true, fareConfig });
  } catch (error) {
    return next(error);
  }
}

async function getStands(req, res, next) {
  try {
    const stands = await AutoStand.find({ isActive: true }).sort({ name: 1 });
    return res.json({ ok: true, stands });
  } catch (error) {
    return next(error);
  }
}

function getPlaces(req, res) {
  return res.json({ ok: true, places: SHIVAMOGGA_PLACES });
}

async function calculateFare(req, res, next) {
  try {
    const distanceKm = Number(req.body.distanceKm);
    const waitingMinutes = Number(req.body.waitingMinutes || 0);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return res.status(400).json({ ok: false, message: 'Please provide a valid distance greater than 0 km.' });
    }
    if (!Number.isFinite(waitingMinutes) || waitingMinutes < 0) {
      return res.status(400).json({ ok: false, message: 'Waiting minutes must be 0 or greater.' });
    }

    const fareConfig = await getActiveFareConfig();
    const breakdown = calculateFareBreakdown(distanceKm, fareConfig, { waitingMinutes });

    return res.json({
      ok: true,
      fareType: 'ESTIMATED',
      tariff: {
        baseFare: fareConfig.baseFare || 0,
        ratePerKm: fareConfig.ratePerKm,
        waitingRatePerMin: fareConfig.waitingRatePerMin || 0,
        commissionPercent: fareConfig.commissionPercent ?? 3,
      },
      breakdown,
    });
  } catch (error) {
    return next(error);
  }
}

async function getPublicHighlights(req, res, next) {
  try {
    const fareConfig = await getActiveFareConfig();
    const limitHours = Number(fareConfig.nightDutyLimitHours || 6);

    const [ratingAgg, recentRaw, approvedCount, compliantCount, limitReachedCount] = await Promise.all([
      Rating.aggregate([
        {
          $group: {
            _id: null,
            avgRating: { $avg: '$score' },
            totalRatings: { $sum: 1 },
          },
        },
      ]),
      Rating.find()
        .populate('passenger', 'name')
        .populate('driver', 'driverCode')
        .sort({ createdAt: -1 })
        .limit(4),
      Driver.countDocuments({ approvalStatus: 'APPROVED' }),
      Driver.countDocuments({
        approvalStatus: 'APPROVED',
        nightDutyHoursToday: { $lt: limitHours },
      }),
      Driver.countDocuments({
        nightDutyHoursToday: { $gte: limitHours },
      }),
    ]);

    const recentRatings = recentRaw.map((r) => ({
      id: r._id,
      score: r.score,
      comment: r.comment || '',
      passengerName: (r.passenger?.name || 'Passenger').split(' ')[0],
      driverCode: r.driver?.driverCode || 'DRV',
      createdAt: r.createdAt,
    }));

    return res.json({
      ok: true,
      ratings: {
        avgRating: ratingAgg[0] ? Number(ratingAgg[0].avgRating.toFixed(1)) : 0,
        totalRatings: ratingAgg[0]?.totalRatings || 0,
        recent: recentRatings,
      },
      nightDuty: {
        startHour: Number(fareConfig.nightDutyStartHour ?? 22),
        endHour: Number(fareConfig.nightDutyEndHour ?? 5),
        limitHours,
        isNightNow: isNightHour(fareConfig),
        approvedDrivers: approvedCount,
        compliantDrivers: compliantCount,
        limitReachedDrivers: limitReachedCount,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getActiveFare, getFareHistory, updateActiveFare, getStands, getPlaces, calculateFare, getPublicHighlights };
