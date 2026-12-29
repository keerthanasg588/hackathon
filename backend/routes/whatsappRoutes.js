const express = require('express');
const { protect } = require('../middleware/auth');
const {
  verifyWebhook,
  receiveWebhook,
  getSimulatorStatus,
  simulateMessage,
  resetSimulator,
} = require('../controllers/whatsappController');

const router = express.Router();

// Official Meta WhatsApp Cloud API Webhook (public, protected by verify token + X-Hub-Signature-256)
router.get('/webhook', verifyWebhook);
router.post('/webhook', receiveWebhook);

// Clearly labelled Local Demo Chat Simulator endpoints (reuses exact same chat state machine)
router.get('/simulator', protect, getSimulatorStatus);
router.post('/simulate', protect, simulateMessage);
router.post('/simulator/reset', protect, resetSimulator);

module.exports = router;
