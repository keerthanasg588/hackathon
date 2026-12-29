const FareConfiguration = require('../models/FareConfiguration');
const AutoStand = require('../models/AutoStand');
const Rating = require('../models/Rating');
const Driver = require('../models/Driver');
const { getActiveFareConfig, isNightHour } = require('../utils/fare');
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
      commissionPerKm,
      baseFare = 0,
      nightDutyStartHour = 22,
      nightDutyEndHour = 5,
      nightDutyLimitHours = 6,
      notes = 'Updated approved fare configuration',
    } = req.body;

    const rate = Number(ratePerKm);
    const comm = Number(commissionPerKm);
    const base = Number(baseFare);
    const startH = Number(nightDutyStartHour);
    const endH = Number(nightDutyEndHour);
    const limitH = Number(nightDutyLimitHours);

    if (!Number.isFinite(rate) || rate < 1) {
      return res.status(400).json({ ok: false, message: 'ratePerKm must be a positive number.' });
    }
    if (!Number.isFinite(comm) || comm < 0 || comm >= rate) {
      return res.status(400).json({
        ok: false,
        message: 'commissionPerKm must be >= 0 and less than ratePerKm.',
      });
    }
    if (!Number.isFinite(base) || base < 0) {
      return res.status(400).json({ ok: false, message: 'baseFare must be 0 or greater.' });
    }
    if (!Number.isInteger(startH) || startH < 0 || startH > 23 || !Number.isInteger(endH) || endH < 0 || endH > 23) {
      return res.status(400).json({ ok: false, message: 'Night-duty start and end hours must be integers between 0 and 23.' });
    }
    if (!Number.isFinite(limitH) || limitH < 1 || limitH > 12) {
      return res.status(400).json({ ok: false, message: 'nightDutyLimitHours must be between 1 and 12 hours.' });
    }

    await FareConfiguration.updateMany({ isActive: true }, { isActive: false });
    const fareConfig = await FareConfiguration.create({
      ratePerKm: rate,
      commissionPerKm: comm,
      baseFare: base,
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
      details: { ratePerKm: rate, commissionPerKm: comm, nightDutyLimitHours },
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

module.exports = { getActiveFare, getFareHistory, updateActiveFare, getStands, getPlaces, getPublicHighlights };
