const FareConfiguration = require('../models/FareConfiguration');

async function getActiveFareConfig() {
  let config = await FareConfiguration.findOne({ isActive: true }).sort({ effectiveFrom: -1, createdAt: -1 });
  if (!config) {
    config = await FareConfiguration.create({
      ratePerKm: Number(process.env.SEED_FARE_PER_KM) || 40,
      commissionPerKm: Number(process.env.SEED_COMMISSION_PER_KM) || 3,
      baseFare: 0,
      nightDutyStartHour: 22,
      nightDutyEndHour: 5,
      nightDutyLimitHours: Number(process.env.SEED_NIGHT_DUTY_LIMIT_HOURS) || 6,
      isActive: true,
      notes: 'Default Shivamogga Traffic Police fare configuration',
    });
  }
  return config;
}

function calculateFareBreakdown(distanceKm, fareConfig) {
  const safeDist = Math.max(0.5, Number(distanceKm));
  const ratePerKm = Number(fareConfig.ratePerKm);
  const commissionPerKm = Number(fareConfig.commissionPerKm);
  const baseFare = Number(fareConfig.baseFare || 0);

  const estimatedFare = Math.round(baseFare + safeDist * ratePerKm);
  const estimatedCommission = Math.round(safeDist * commissionPerKm);
  const estimatedDriverNet = Math.max(0, estimatedFare - estimatedCommission);

  return {
    distanceKm: Number(safeDist.toFixed(1)),
    ratePerKm,
    commissionPerKm,
    baseFare,
    estimatedFare,
    estimatedCommission,
    estimatedDriverNet,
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

module.exports = { getActiveFareConfig, calculateFareBreakdown, isNightHour };
