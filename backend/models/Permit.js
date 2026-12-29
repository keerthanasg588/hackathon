const mongoose = require('mongoose');

const permitSchema = new mongoose.Schema(
  {
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    permitNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    issuedBy: { type: String, default: 'RTO Shivamogga' },
    validFrom: { type: Date, default: Date.now },
    validUntil: { type: Date, required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Permit', permitSchema);
