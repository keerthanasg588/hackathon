const mongoose = require('mongoose');

const tripPointSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false }
);

const tripSchema = new mongoose.Schema(
  {
    tripCode: { type: String, required: true, unique: true, uppercase: true },
    receiptCode: { type: String, unique: true, sparse: true, uppercase: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    pickup: { type: tripPointSchema, required: true },
    destination: { type: tripPointSchema, required: true },
    distanceKm: { type: Number, required: true },
    etaMinutes: { type: Number, required: true },
    fareRatePerKm: { type: Number, required: true },
    commissionPerKm: { type: Number, required: true, default: 3 },
    estimatedFare: { type: Number, required: true },
    finalFare: { type: Number },
    commissionAmount: { type: Number, required: true },
    driverNetAmount: { type: Number, required: true },
    mapMode: { type: String, enum: ['GOOGLE_MAPS', 'DEMO_MAP_MODE'], default: 'DEMO_MAP_MODE' },
    channel: { type: String, enum: ['WEB', 'WHATSAPP_DEMO'], default: 'WEB' },
    status: {
      type: String,
      enum: ['REQUESTED', 'ACCEPTED', 'STARTED', 'COMPLETED', 'CANCELLED'],
      default: 'REQUESTED',
      index: true,
    },
    bookingTime: { type: Date, default: Date.now },
    acceptedAt: { type: Date },
    startedAt: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Trip', tripSchema);
