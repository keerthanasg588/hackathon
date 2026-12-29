const FareConfiguration = require('../models/FareConfiguration');
const AutoStand = require('../models/AutoStand');
const { getActiveFareConfig } = require('../utils/fare');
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

module.exports = { getActiveFare, getFareHistory, updateActiveFare, getStands, getPlaces };
