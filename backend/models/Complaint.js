const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema(
  {
    complaintCode: { type: String, required: true, unique: true, uppercase: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', index: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
    category: {
      type: String,
      enum: [
        'OVERCHARGING',
        'FARE_DISPUTE',
        'MISCONDUCT',
        'SERVICE_REFUSAL',
        'UNSAFE_DRIVING',
        'SUSPICIOUS_ACTIVITY',
        'OTHER',
      ],
      required: true,
    },
    description: { type: String, required: true, trim: true, maxlength: 1500 },
    status: {
      type: String,
      enum: ['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'],
      default: 'OPEN',
      index: true,
    },
    assignedOfficer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolution: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Complaint', complaintSchema);
