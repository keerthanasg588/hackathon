const mongoose = require('mongoose');

// QR payload contains ONLY the opaque token — never personal/sensitive data.
const qrVerificationSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    permit: { type: mongoose.Schema.Types.ObjectId, ref: 'Permit' },
    expiresAt: { type: Date, required: true },
    isActive: { type: Boolean, default: true },
    scanCount: { type: Number, default: 0 },
    lastScannedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('QRVerification', qrVerificationSchema);
