const mongoose = require('mongoose');

const autoStandSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    area: { type: String, required: true, trim: true },
    landmark: { type: String, default: '' },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    capacity: { type: Number, default: 20, min: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AutoStand', autoStandSchema);
