const crypto = require('crypto');

function generateCode(prefix) {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${stamp}${rand}`;
}

// Opaque high-entropy token for QR codes — contains ZERO personal data.
function generateQRToken() {
  return `SVMG-QR-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
}

module.exports = { generateCode, generateQRToken };
