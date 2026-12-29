function computePermitStatus(validUntil, currentStatus = 'ACTIVE') {
  if (currentStatus === 'SUSPENDED') return 'SUSPENDED';
  const now = new Date();
  const expiry = new Date(validUntil);
  if (expiry < now) return 'EXPIRED';
  const daysLeft = (expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  if (daysLeft <= 30) return 'EXPIRING_SOON';
  return 'ACTIVE';
}

function isDocumentExpired(date) {
  return new Date(date).getTime() < Date.now();
}

module.exports = { computePermitStatus, isDocumentExpired };
