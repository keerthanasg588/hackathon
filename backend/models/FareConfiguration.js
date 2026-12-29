const mongoose = require('mongoose');

const fareConfigurationSchema = new mongoose.Schema(
  {
    ratePerKm: { type: Number, required: true, min: 1, default: 40 },
    commissionPercent: { type: Number, required: true, min: 0, max: 100, default: 3 },
    commissionPerKm: { type: Number, min: 0, default: 0 }, // Legacy optional field
    baseFare: { type: Number, default: 0, min: 0 },
    waitingRatePerMin: { type: Number, default: 0, min: 0 },
    nightDutyStartHour: { type: Number, default: 22, min: 0, max: 23 },
    nightDutyEndHour: { type: Number, default: 5, min: 0, max: 23 },
    nightDutyLimitHours: { type: Number, default: 6, min: 1, max: 12 },
    isActive: { type: Boolean, default: true, index: true },
    effectiveFrom: { type: Date, default: Date.now },
    notes: { type: String, default: 'Official approved fare tariff with 3% government commission' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('FareConfiguration', fareConfigurationSchema);
