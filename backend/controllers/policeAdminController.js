const User = require('../models/User');
const Driver = require('../models/Driver');
const Vehicle = require('../models/Vehicle');
const Permit = require('../models/Permit');
const Booking = require('../models/Booking');
const Trip = require('../models/Trip');
const Complaint = require('../models/Complaint');
const Inspection = require('../models/Inspection');
const Violation = require('../models/Violation');
const AuditLog = require('../models/AuditLog');
const { getActiveFareConfig, roundMoney } = require('../utils/fare');
const { logAudit } = require('../utils/audit');

async function getPoliceDashboard(req, res, next) {
  try {
    const now = new Date();
    const soon = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const [
      totalDrivers,
      approvedDrivers,
      pendingDrivers,
      suspendedDrivers,
      expiredDrivers,
      activeDrivers,
      totalVehicles,
      verifiedVehicles,
      totalBookings,
      completedTrips,
      totalComplaints,
      openComplaints,
      resolvedComplaints,
      permitExpiries,
      violations,
      gpsAlerts,
      inspections,
      fareConfig,
    ] = await Promise.all([
      Driver.countDocuments(),
      Driver.countDocuments({ approvalStatus: 'APPROVED' }),
      Driver.countDocuments({ approvalStatus: 'PENDING' }),
      Driver.countDocuments({ approvalStatus: 'SUSPENDED' }),
      Driver.countDocuments({ $or: [{ approvalStatus: 'EXPIRED' }, { licenceExpiry: { $lt: now } }] }),
      Driver.countDocuments({ approvalStatus: 'APPROVED', isAvailable: true }),
      Vehicle.countDocuments(),
      Vehicle.countDocuments({ approvalStatus: 'APPROVED' }),
      Booking.countDocuments(),
      Trip.countDocuments({ status: 'COMPLETED' }),
      Complaint.countDocuments(),
      Complaint.countDocuments({ status: { $in: ['OPEN', 'IN_REVIEW'] } }),
      Complaint.countDocuments({ status: 'RESOLVED' }),
      Permit.countDocuments({ $or: [{ validUntil: { $lt: soon } }, { status: { $in: ['EXPIRING_SOON', 'EXPIRED'] } }] }),
      Violation.countDocuments(),
      Violation.countDocuments({ source: 'SIMULATED_GPS_ALERT' }),
      Inspection.countDocuments(),
      getActiveFareConfig(),
    ]);

    return res.json({
      ok: true,
      metrics: {
        totalDrivers,
        approvedDrivers,
        pendingDrivers,
        suspendedDrivers,
        expiredDrivers,
        activeDrivers,
        availableAutos: activeDrivers,
        totalVehicles,
        verifiedVehicles,
        totalBookings,
        completedTrips,
        totalComplaints,
        openComplaints,
        resolvedComplaints,
        permitExpiries,
        violations,
        gpsAlerts,
        inspections,
        currentFarePerKm: fareConfig.ratePerKm,
        baseFare: fareConfig.baseFare || 0,
        waitingRatePerMin: fareConfig.waitingRatePerMin || 0,
        commissionPercent: fareConfig.commissionPercent ?? 3,
        commissionPerKm: fareConfig.commissionPerKm || 0,
        nightDutyLimitHours: fareConfig.nightDutyLimitHours,
      },
      fareConfig,
    });
  } catch (error) {
    return next(error);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const [tripsByStatus, complaintsByCategory, revenueAgg] = await Promise.all([
      Trip.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
      Trip.aggregate([
        { $match: { status: 'COMPLETED' } },
        {
          $group: {
            _id: null,
            totalFare: { $sum: { $ifNull: ['$finalFare', '$estimatedFare'] } },
            totalCommission: { $sum: '$commissionAmount' },
            totalDriverNet: { $sum: '$driverNetAmount' },
            trips: { $sum: 1 },
          },
        },
      ]),
    ]);

    return res.json({
      ok: true,
      analytics: {
        tripsByStatus,
        complaintsByCategory,
        revenue: revenueAgg[0]
          ? {
              totalFare: roundMoney(revenueAgg[0].totalFare),
              totalCommission: roundMoney(revenueAgg[0].totalCommission),
              totalDriverNet: roundMoney(revenueAgg[0].totalDriverNet),
              trips: revenueAgg[0].trips,
            }
          : { totalFare: 0, totalCommission: 0, totalDriverNet: 0, trips: 0 },
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function listInspections(req, res, next) {
  try {
    const inspections = await Inspection.find()
      .populate('vehicle', 'vehicleCode registrationNumber model')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('officer', 'name')
      .sort({ inspectedAt: -1 });
    return res.json({ ok: true, inspections });
  } catch (error) {
    return next(error);
  }
}

async function createInspection(req, res, next) {
  try {
    const { vehicleId, driverId, result, checklist, notes = '' } = req.body;
    if (!vehicleId || !driverId || !result) {
      return res.status(400).json({ ok: false, message: 'vehicleId, driverId, and result are required.' });
    }
    const cleanResult = String(result).toUpperCase();
    if (!['PASSED', 'WARNING', 'FAILED'].includes(cleanResult)) {
      return res.status(400).json({ ok: false, message: 'Inspection result must be PASSED, WARNING, or FAILED.' });
    }
    const inspection = await Inspection.create({
      vehicle: vehicleId,
      driver: driverId,
      officer: req.user._id,
      result: cleanResult,
      checklist: checklist || 'Fare meter, QR sticker, permit, lights, brakes',
      notes: String(notes).trim(),
    });
    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'INSPECTION_RECORDED',
      entityType: 'INSPECTION',
      entityId: inspection._id,
      details: { result: inspection.result },
    });
    return res.status(201).json({ ok: true, inspection });
  } catch (error) {
    return next(error);
  }
}

async function listViolations(req, res, next) {
  try {
    const violations = await Violation.find()
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'vehicleCode registrationNumber')
      .populate('trip', 'tripCode')
      .populate('officer', 'name')
      .sort({ occurredAt: -1 });
    return res.json({ ok: true, violations });
  } catch (error) {
    return next(error);
  }
}

async function createViolation(req, res, next) {
  try {
    const { driverId, vehicleId, tripId, type, fineAmount = 0, notes = '' } = req.body;
    if (!driverId || !type) {
      return res.status(400).json({ ok: false, message: 'driverId and violation type are required.' });
    }
    const cleanType = String(type).toUpperCase();
    const allowedTypes = [
      'OVERCHARGING',
      'EXPIRED_PERMIT',
      'EXPIRED_LICENCE',
      'GPS_ROUTE_DEVIATION',
      'SOS_ALERT',
      'NIGHT_DUTY_EXCEEDED',
      'NO_QR',
      'OTHER',
    ];
    if (!allowedTypes.includes(cleanType)) {
      return res.status(400).json({ ok: false, message: 'Invalid violation type.' });
    }
    const violation = await Violation.create({
      driver: driverId,
      vehicle: vehicleId || undefined,
      trip: tripId || undefined,
      officer: req.user._id,
      type: cleanType,
      source: 'POLICE',
      fineAmount: Math.max(0, Number(fineAmount) || 0),
      status: 'OPEN',
      notes: String(notes).trim(),
    });
    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'VIOLATION_RECORDED',
      entityType: 'VIOLATION',
      entityId: violation._id,
      details: { type: violation.type, fineAmount: violation.fineAmount },
    });
    return res.status(201).json({ ok: true, violation });
  } catch (error) {
    return next(error);
  }
}

async function updateViolation(req, res, next) {
  try {
    const violation = await Violation.findById(req.params.id);
    if (!violation) return res.status(404).json({ ok: false, message: 'Violation not found.' });
    if (req.body.status) {
      const nextStatus = String(req.body.status).toUpperCase();
      if (!['OPEN', 'UNDER_REVIEW', 'PAID', 'DISMISSED'].includes(nextStatus)) {
        return res.status(400).json({ ok: false, message: 'Invalid violation status.' });
      }
      violation.status = nextStatus;
    }
    if (typeof req.body.notes === 'string') violation.notes = req.body.notes.trim();
    await violation.save();
    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'VIOLATION_UPDATED',
      entityType: 'VIOLATION',
      entityId: violation._id,
      details: { status: violation.status },
    });
    return res.json({ ok: true, violation });
  } catch (error) {
    return next(error);
  }
}

async function listUsers(req, res, next) {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    return res.json({ ok: true, users });
  } catch (error) {
    return next(error);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });
    if (String(user._id) === String(req.user._id) && req.body.isActive === false) {
      return res.status(400).json({ ok: false, message: 'You cannot deactivate your own Admin account.' });
    }
    if (typeof req.body.isActive === 'boolean') user.isActive = req.body.isActive;
    await user.save();
    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'USER_STATUS_UPDATED',
      entityType: 'USER',
      entityId: user._id,
      details: { isActive: user.isActive },
    });
    return res.json({ ok: true, user });
  } catch (error) {
    return next(error);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const logs = await AuditLog.find()
      .populate('actor', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100);
    return res.json({ ok: true, logs });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getPoliceDashboard,
  getAnalytics,
  listInspections,
  createInspection,
  listViolations,
  createViolation,
  updateViolation,
  listUsers,
  updateUserStatus,
  listAuditLogs,
};
