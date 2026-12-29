const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    driverCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    photoUrl: { type: String, default: '' },
    licenceNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    licenceExpiry: { type: Date, required: true },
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
    isAvailable: { type: Boolean, default: false, index: true },
    nightDutyHoursToday: { type: Number, default: 0, min: 0 },
    nightDutyActive: { type: Boolean, default: false },
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    totalRatings: { type: Number, default: 0, min: 0 },
    lastKnownLat: { type: Number, default: 13.9301 },
    lastKnownLng: { type: Number, default: 75.5681 },
    lastLocationUpdatedAt: { type: Date, default: Date.now },
    isDemoLocation: { type: Boolean, default: true },
    rejectionReason: { type: String, default: '' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Driver', driverSchema);
