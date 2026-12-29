const mongoose = require('mongoose');

// Unique index on eventId (Meta wamid) guarantees duplicate webhook retries are ignored.
const whatsAppWebhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    waId: { type: String, default: '' },
    eventType: { type: String, default: 'message' },
    status: { type: String, enum: ['RECEIVED', 'PROCESSED', 'DUPLICATE', 'FAILED'], default: 'RECEIVED' },
    note: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('WhatsAppWebhookEvent', whatsAppWebhookEventSchema);
