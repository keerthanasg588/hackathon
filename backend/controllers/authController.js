const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Driver = require('../models/Driver');
const Vehicle = require('../models/Vehicle');
const { logAudit } = require('../utils/audit');

function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

async function register(req, res, next) {
  try {
    const { name, email, phone, password, role = 'PASSENGER' } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ ok: false, message: 'Name, email, phone, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ ok: false, message: 'Password must be at least 6 characters.' });
    }

    const normalizedRole = String(role).toUpperCase();
    // Security rule: POLICE and ADMIN accounts are seeded only — never allow public signup.
    if (!['PASSENGER', 'DRIVER'].includes(normalizedRole)) {
      return res.status(403).json({
        ok: false,
        message: 'Public registration is allowed only for Passenger or Driver accounts.',
      });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(409).json({ ok: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      phone: String(phone).trim(),
      passwordHash,
      role: normalizedRole,
    });

    await logAudit({
      actor: user._id,
      actorRole: user.role,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: user._id,
      details: { email: user.email, role: user.role },
    });

    const token = signToken(user);
    return res.status(201).json({
      ok: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ ok: false, message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+passwordHash');
    if (!user || !user.isActive) {
      return res.status(401).json({ ok: false, message: 'Invalid email or password.' });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ ok: false, message: 'Invalid email or password.' });
    }

    let driver = null;
    if (user.role === 'DRIVER') {
      driver = await Driver.findOne({ user: user._id });
    }

    await logAudit({
      actor: user._id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user._id,
    });

    const token = signToken(user);
    return res.json({
      ok: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      driver,
    });
  } catch (error) {
    return next(error);
  }
}

async function me(req, res, next) {
  try {
    let driver = null;
    let vehicles = [];
    if (req.user.role === 'DRIVER') {
      driver = await Driver.findOne({ user: req.user._id });
      if (driver) {
        vehicles = await Vehicle.find({ driver: driver._id });
      }
    }

    return res.json({
      ok: true,
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
        role: req.user.role,
      },
      driver,
      vehicles,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { register, login, me };
