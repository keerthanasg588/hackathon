const mongoose = require('mongoose');

const officerRemarkSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['COMPLAINT', 'DRIVER', 'VEHICLE', 'INSPECTION', 'VIOLATION'],
      required: true,
      index: true,
    },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    officer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    remark: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('OfficerRemark', officerRemarkSchema);
