const mongoose = require('mongoose');

const locationPointSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    bookingCode: { type: String, required: true, unique: true, uppercase: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    fareConfig: { type: mongoose.Schema.Types.ObjectId, ref: 'FareConfiguration', required: true },
    channel: { type: String, enum: ['WEB', 'WHATSAPP', 'WHATSAPP_DEMO'], default: 'WEB' },
    pickup: { type: locationPointSchema, required: true },
    destination: { type: locationPointSchema, required: true },
    distanceKm: { type: Number, required: true, min: 0.1 },
    etaMinutes: { type: Number, required: true, min: 1 },
    baseFare: { type: Number, default: 0 },
    fareRatePerKm: { type: Number, required: true },
    distanceCharge: { type: Number, default: 0 },
    waitingMinutes: { type: Number, default: 0 },
    waitingRatePerMin: { type: Number, default: 0 },
    waitingCharges: { type: Number, default: 0 },
    commissionPercent: { type: Number, default: 3 },
    commissionPerKm: { type: Number, default: 0 },
    estimatedFare: { type: Number, required: true },
    estimatedCommission: { type: Number, required: true },
    estimatedDriverNet: { type: Number, required: true },
    mapMode: { type: String, enum: ['GOOGLE_MAPS', 'DEMO_MAP_MODE'], default: 'DEMO_MAP_MODE' },
    paymentStatus: { type: String, enum: ['SIMULATED_PAID'], default: 'SIMULATED_PAID' },
    paymentRef: { type: String, required: true },
    status: {
      type: String,
      enum: ['ASSIGNED', 'ACCEPTED', 'REJECTED', 'STARTED', 'COMPLETED', 'CANCELLED'],
      default: 'ASSIGNED',
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Booking', bookingSchema);
