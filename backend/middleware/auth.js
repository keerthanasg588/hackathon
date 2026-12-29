const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ ok: false, message: 'Authentication required. Please log in.' });
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return res.status(500).json({ ok: false, message: 'JWT_SECRET is not configured on the server.' });
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.id);
    if (!user || !user.isActive) {
      return res.status(401).json({ ok: false, message: 'Account not found or deactivated.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ ok: false, message: 'Invalid or expired session. Please log in again.' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        ok: false,
        message: 'Forbidden: you do not have permission to access this resource.',
      });
    }
    return next();
  };
}

module.exports = { protect, authorize };
