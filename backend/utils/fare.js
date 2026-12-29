const FareConfiguration = require('../models/FareConfiguration');

const DEFAULT_COMMISSION_PERCENT = 3;

// Proper financial rounding to two decimal places.
function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

async function getActiveFareConfig() {
  let config = await FareConfiguration.findOne({ isActive: true }).sort({ effectiveFrom: -1, createdAt: -1 });
  if (!config) {
    config = await FareConfiguration.create({
      ratePerKm: Number(process.env.SEED_FARE_PER_KM) || 40,
      commissionPercent: DEFAULT_COMMISSION_PERCENT,
      baseFare: Number(process.env.SEED_BASE_FARE) || 0,
      waitingRatePerMin: Number(process.env.SEED_WAITING_RATE_PER_MIN) || 0,
      nightDutyStartHour: 22,
      nightDutyEndHour: 5,
      nightDutyLimitHours: Number(process.env.SEED_NIGHT_DUTY_LIMIT_HOURS) || 6,
      isActive: true,
      notes: 'Official approved fare tariff with 3% government commission',
    });
  }
  return config;
}

/**
 * Official Fair Fare Formula:
 *   Total Ride Fare       = Base Fare + (Distance × Per KM Rate) + Waiting Charges
 *   Government Commission = Total Ride Fare × 3 / 100   (exact 3%)
 *   Driver's Net Amount   = Total Ride Fare − Government Commission
 * All currency values are rounded cleanly to 2 decimal places.
 */
function calculateFareBreakdown(distanceKm, fareConfig, options = {}) {
  const safeDist = Math.max(0.1, Number(Number(distanceKm).toFixed(2)));
  const ratePerKm = roundMoney(fareConfig.ratePerKm);
  const baseFare = roundMoney(fareConfig.baseFare || 0);
  const waitingRatePerMin = roundMoney(fareConfig.waitingRatePerMin || 0);
  const waitingMinutes = Math.max(0, Number(options.waitingMinutes || 0));
  const commissionPercent = Number.isFinite(Number(fareConfig.commissionPercent))
    ? Number(fareConfig.commissionPercent)
    : DEFAULT_COMMISSION_PERCENT;

  const distanceCharge = roundMoney(safeDist * ratePerKm);
  const waitingCharges = roundMoney(
    options.waitingCharges !== undefined ? Number(options.waitingCharges) : waitingMinutes * waitingRatePerMin
  );

  const estimatedFare = roundMoney(baseFare + distanceCharge + waitingCharges);
  const estimatedCommission = roundMoney((estimatedFare * commissionPercent) / 100);
  const estimatedDriverNet = roundMoney(estimatedFare - estimatedCommission);

  return {
    distanceKm: safeDist,
    baseFare,
    ratePerKm,
    distanceCharge,
    waitingMinutes,
    waitingRatePerMin,
    waitingCharges,
    commissionPercent,
    commissionPerKm: 0,
    estimatedFare,
    estimatedCommission,
    estimatedDriverNet,
    formula: `₹${baseFare.toFixed(2)} + (${safeDist} km × ₹${ratePerKm.toFixed(2)}) + ₹${waitingCharges.toFixed(2)} = ₹${estimatedFare.toFixed(2)}`,
    commissionFormula: `₹${estimatedFare.toFixed(2)} × ${commissionPercent}% = ₹${estimatedCommission.toFixed(2)}`,
  };
}

function isNightHour(config, date = new Date()) {
  const hour = date.getHours();
  const start = Number(config.nightDutyStartHour ?? 22);
  const end = Number(config.nightDutyEndHour ?? 5);
  if (start > end) {
    return hour >= start || hour < end;
  }
  return hour >= start && hour < end;
}

module.exports = {
  DEFAULT_COMMISSION_PERCENT,
  roundMoney,
  getActiveFareConfig,
  calculateFareBreakdown,
  isNightHour,
};
