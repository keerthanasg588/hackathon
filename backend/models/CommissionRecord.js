const mongoose = require('mongoose');

// One unique immutable commission ledger record per COMPLETED ride.
// Cancelled rides NEVER create a CommissionRecord.
const commissionRecordSchema = new mongoose.Schema(
  {
    transactionCode: { type: String, required: true, unique: true, uppercase: true },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, unique: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    fareConfig: { type: mongoose.Schema.Types.ObjectId, ref: 'FareConfiguration' },
    tripCode: { type: String, required: true },
    receiptCode: { type: String, default: '' },
    pickupLabel: { type: String, required: true },
    destinationLabel: { type: String, required: true },
    distanceKm: { type: Number, required: true },
    baseFare: { type: Number, required: true, default: 0 },
    ratePerKm: { type: Number, required: true },
    distanceCharge: { type: Number, required: true },
    waitingMinutes: { type: Number, required: true, default: 0 },
    waitingRatePerMin: { type: Number, required: true, default: 0 },
    waitingCharges: { type: Number, required: true, default: 0 },
    estimatedFare: { type: Number, required: true },
    finalFare: { type: Number, required: true },
    commissionPercent: { type: Number, required: true, default: 3 },
    commissionAmount: { type: Number, required: true },
    driverNetAmount: { type: Number, required: true },
    completedAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CommissionRecord', commissionRecordSchema);
