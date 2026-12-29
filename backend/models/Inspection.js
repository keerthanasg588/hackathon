const mongoose = require('mongoose');

const inspectionSchema = new mongoose.Schema(
  {
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    officer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    result: { type: String, enum: ['PASSED', 'WARNING', 'FAILED'], required: true },
    checklist: { type: String, default: 'Fare meter, QR sticker, permit, lights, brakes' },
    notes: { type: String, default: '', maxlength: 1000 },
    inspectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Inspection', inspectionSchema);
