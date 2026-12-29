const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema(
  {
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicleCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    registrationNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    type: {
      type: String,
      enum: ['AUTO_RICKSHAW', 'E_AUTO'],
      default: 'AUTO_RICKSHAW',
    },
    model: { type: String, required: true, trim: true },
    year: { type: Number, min: 2005, max: 2030, default: 2023 },
    govtVerificationStatus: {
      type: String,
      enum: ['PENDING', 'VERIFIED', 'FLAGGED'],
      default: 'PENDING',
    },
    approvalStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'EXPIRED'],
      default: 'PENDING',
      index: true,
    },
    rejectionReason: { type: String, default: '' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Vehicle', vehicleSchema);
