const mongoose = require('mongoose');

const messageEntrySchema = new mongoose.Schema(
  {
    direction: { type: String, enum: ['IN', 'OUT'], required: true },
    type: { type: String, default: 'text' },
    text: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    sentVia: { type: String, enum: ['META_CLOUD_API', 'LOCAL_SIMULATOR', 'TEMPLATE_FALLBACK'], default: 'LOCAL_SIMULATOR' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const whatsAppSessionSchema = new mongoose.Schema(
  {
    waId: { type: String, required: true, unique: true, index: true }, // normalized digits e.g. 919845001122
    linkedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    profileName: { type: String, default: '' },
    step: {
      type: String,
      enum: [
        'IDLE',
        'AWAITING_BOOK_BTN',
        'AWAITING_PICKUP',
        'AWAITING_DESTINATION',
        'AWAITING_CONFIRM',
        'TRIP_ACTIVE',
        'AWAITING_POST_TRIP_CHOICE',
        'AWAITING_RATING_SCORE',
        'AWAITING_COMPLAINT_TEXT',
      ],
      default: 'IDLE',
    },
    draftPickup: {
      label: { type: String, default: '' },
      lat: { type: Number },
      lng: { type: Number },
    },
    draftDestination: {
      label: { type: String, default: '' },
      lat: { type: Number },
      lng: { type: Number },
    },
    draftEstimate: { type: mongoose.Schema.Types.Mixed, default: null },
    activeTrip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
    lastCompletedTrip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
    lastUserMessageAt: { type: Date, default: null },
    channelMode: { type: String, enum: ['CLOUD_API', 'SIMULATOR'], default: 'CLOUD_API' },
    transcript: { type: [messageEntrySchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('WhatsAppSession', whatsAppSessionSchema);
