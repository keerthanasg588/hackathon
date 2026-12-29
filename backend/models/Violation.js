const mongoose = require('mongoose');

const violationSchema = new mongoose.Schema(
  {
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', index: true },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', index: true },
    officer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    type: {
      type: String,
      enum: [
        'OVERCHARGING',
        'EXPIRED_PERMIT',
        'EXPIRED_LICENCE',
        'GPS_ROUTE_DEVIATION',
        'SOS_ALERT',
        'NIGHT_DUTY_EXCEEDED',
        'NO_QR',
        'OTHER',
      ],
      required: true,
    },
    source: {
      type: String,
      enum: ['POLICE', 'SIMULATED_GPS_ALERT', 'SYSTEM'],
      default: 'POLICE',
    },
    fineAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['OPEN', 'UNDER_REVIEW', 'PAID', 'DISMISSED'],
      default: 'OPEN',
      index: true,
    },
    notes: { type: String, default: '', maxlength: 1000 },
    occurredAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Violation', violationSchema);
