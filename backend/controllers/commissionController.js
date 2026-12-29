const CommissionRecord = require('../models/CommissionRecord');
const Driver = require('../models/Driver');
const Trip = require('../models/Trip');
const { roundMoney } = require('../utils/fare');

function getPeriodKey(dateInput, period) {
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  if (period === 'monthly') {
    return `${year}-${month}`;
  }
  if (period === 'weekly') {
    const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
    return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  }
  return `${year}-${month}-${day}`;
}

async function getCommissionReports(req, res, next) {
  try {
    const rawPeriod = String(req.query.period || 'daily').toLowerCase();
    const period = ['daily', 'weekly', 'monthly'].includes(rawPeriod) ? rawPeriod : 'daily';

    const records = await CommissionRecord.find()
      .populate('passenger', 'name')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'registrationNumber model')
      .sort({ completedAt: -1 })
      .limit(200);

    let totalRevenue = 0;
    let totalCommission = 0;
    let totalDriverEarnings = 0;
    const groupedMap = new Map();

    for (const r of records) {
      totalRevenue = roundMoney(totalRevenue + r.finalFare);
      totalCommission = roundMoney(totalCommission + r.commissionAmount);
      totalDriverEarnings = roundMoney(totalDriverEarnings + r.driverNetAmount);

      const key = getPeriodKey(r.completedAt, period);
      const bucket = groupedMap.get(key) || {
        period: key,
        ridesCompleted: 0,
        totalRevenue: 0,
        totalCommission: 0,
        totalDriverEarnings: 0,
      };
      bucket.ridesCompleted += 1;
      bucket.totalRevenue = roundMoney(bucket.totalRevenue + r.finalFare);
      bucket.totalCommission = roundMoney(bucket.totalCommission + r.commissionAmount);
      bucket.totalDriverEarnings = roundMoney(bucket.totalDriverEarnings + r.driverNetAmount);
      groupedMap.set(key, bucket);
    }

    const reportRows = Array.from(groupedMap.values()).sort((a, b) => (a.period < b.period ? 1 : -1));

    const cancelledRidesCount = await Trip.countDocuments({ status: 'CANCELLED' });

    return res.json({
      ok: true,
      period,
      summary: {
        totalRidesCompleted: records.length,
        cancelledRidesNoCommission: cancelledRidesCount,
        totalRevenue,
        totalCommission,
        totalDriverEarnings,
        commissionPercent: 3,
      },
      reportRows,
      records,
    });
  } catch (error) {
    return next(error);
  }
}

async function getDriverCommissionSummary(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return res.json({
        ok: true,
        summary: {
          completedRides: 0,
          totalRideFare: 0,
          totalCommissionDeducted: 0,
          totalDriverNetEarnings: 0,
          commissionPercent: 3,
        },
        history: [],
      });
    }

    const records = await CommissionRecord.find({ driver: driver._id })
      .populate('vehicle', 'registrationNumber model')
      .populate('passenger', 'name')
      .sort({ completedAt: -1 })
      .limit(100);

    let totalRideFare = 0;
    let totalCommissionDeducted = 0;
    let totalDriverNetEarnings = 0;

    for (const r of records) {
      totalRideFare = roundMoney(totalRideFare + r.finalFare);
      totalCommissionDeducted = roundMoney(totalCommissionDeducted + r.commissionAmount);
      totalDriverNetEarnings = roundMoney(totalDriverNetEarnings + r.driverNetAmount);
    }

    return res.json({
      ok: true,
      summary: {
        completedRides: records.length,
        totalRideFare,
        totalCommissionDeducted,
        totalDriverNetEarnings,
        commissionPercent: 3,
      },
      history: records,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getCommissionReports, getDriverCommissionSummary };
