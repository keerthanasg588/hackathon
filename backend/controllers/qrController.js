const os = require('os');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
const QRVerification = require('../models/QRVerification');
const Trip = require('../models/Trip');
const Driver = require('../models/Driver');
const Permit = require('../models/Permit');
const { generateQRToken } = require('../utils/codes');
const { isDocumentExpired } = require('../utils/permits');
const { logAudit } = require('../utils/audit');

function getLanIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const isWifi = /wi-?fi|wlan/i.test(name);
        candidates.push({ address: addr.address, priority: isWifi ? 1 : 2 });
      }
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address || null;
}

function getQrBaseUrl() {
  const explicit = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return { baseUrl: explicit, mode: 'PUBLIC_URL' };

  const firstFrontend = (process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/+$/, '');
  if (firstFrontend && !firstFrontend.includes('localhost') && !firstFrontend.includes('127.0.0.1')) {
    return { baseUrl: firstFrontend, mode: 'FRONTEND_URL' };
  }

  const lanIp = getLanIPv4();
  if (lanIp) {
    return { baseUrl: `http://${lanIp}:5173`, mode: 'LAN_WIFI' };
  }

  return { baseUrl: firstFrontend || 'http://localhost:5173', mode: 'LOCALHOST' };
}

function extractOpaqueToken(input) {
  const raw = String(input || '').trim();
  const urlMatch = raw.match(/\/verify\/([A-Za-z0-9-]+)/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const tokenMatch = raw.match(/(SVMG-QR-[A-Za-z0-9]+)/i);
  if (tokenMatch) return tokenMatch[1].toUpperCase();
  return raw.toUpperCase();
}

function getQRConfig(req, res) {
  const info = getQrBaseUrl();
  return res.json({
    ok: true,
    publicBaseUrl: info.baseUrl,
    mode: info.mode,
    hint:
      info.mode === 'LAN_WIFI'
        ? 'Phone must be connected to the same Wi-Fi network as this laptop to open the QR link.'
        : info.mode === 'LOCALHOST'
        ? 'Set PUBLIC_APP_URL in backend/.env (or use ngrok/Cloudflare Tunnel) so mobile phones can open this QR.'
        : 'Public URL configured for mobile QR scanning.',
  });
}

async function generateTripQR(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.tripId)) {
      return res.status(400).json({ ok: false, message: 'Invalid trip ID.' });
    }
    const trip = await Trip.findById(req.params.tripId);
    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });

    const driver = await Driver.findById(trip.driver);
    const isPassenger = String(trip.passenger) === String(req.user._id);
    const isDriver = driver && String(driver.user) === String(req.user._id);
    const isPrivileged = ['POLICE', 'ADMIN'].includes(req.user.role);
    if (!isPassenger && !isDriver && !isPrivileged) {
      return res.status(403).json({ ok: false, message: 'Not authorized to generate QR for this trip.' });
    }

    let qr = await QRVerification.findOne({ trip: trip._id, isActive: true });
    if (!qr) {
      const permit = await Permit.findOne({ vehicle: trip.vehicle }).sort({ validUntil: -1 });
      qr = await QRVerification.create({
        token: generateQRToken(),
        trip: trip._id,
        driver: trip.driver,
        vehicle: trip.vehicle,
        permit: permit?._id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        isActive: true,
      });
    }

    // Encode a mobile-scannable verification URL containing ONLY the opaque token — zero personal data inside the QR.
    const { baseUrl } = getQrBaseUrl();
    const verifyUrl = `${baseUrl}/verify/${qr.token}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 300, margin: 2 });

    return res.json({
      ok: true,
      token: qr.token,
      verifyUrl,
      qrDataUrl,
      scanCount: qr.scanCount,
      expiresAt: qr.expiresAt,
    });
  } catch (error) {
    return next(error);
  }
}

async function getTripQR(req, res, next) {
  return generateTripQR(req, res, next);
}

async function verifyQRToken(req, res, next) {
  try {
    const rawToken = extractOpaqueToken(req.params.token);
    if (!rawToken || rawToken.length < 8) {
      return res.status(400).json({
        ok: false,
        verificationStatus: 'VERIFICATION FAILED',
        message: 'Invalid verification token format.',
      });
    }

    const qr = await QRVerification.findOne({ token: rawToken })
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'vehicleCode registrationNumber type model approvalStatus govtVerificationStatus')
      .populate('permit', 'permitNumber validUntil status issuedBy')
      .populate('trip');

    if (!qr || !qr.isActive) {
      return res.status(404).json({
        ok: false,
        verificationStatus: 'VERIFICATION FAILED',
        message: 'QR verification token not found or inactive. Do NOT board unverified autos.',
      });
    }

    if (new Date(qr.expiresAt) < new Date()) {
      return res.status(400).json({
        ok: false,
        verificationStatus: 'VERIFICATION FAILED',
        message: 'This QR verification token has expired.',
      });
    }

    qr.scanCount += 1;
    qr.lastScannedAt = new Date();
    await qr.save();

    const driverApproved =
      qr.driver?.approvalStatus === 'APPROVED' && !isDocumentExpired(qr.driver.licenceExpiry);
    const vehicleApproved = qr.vehicle?.approvalStatus === 'APPROVED';
    const permitValid =
      qr.permit &&
      ['ACTIVE', 'EXPIRING_SOON'].includes(qr.permit.status) &&
      !isDocumentExpired(qr.permit.validUntil);

    const tripCancelled = qr.trip?.status === 'CANCELLED';
    const isFullyVerified = Boolean(driverApproved && vehicleApproved && permitValid && !tripCancelled);

    await logAudit({
      actor: req.user?._id || null,
      actorRole: req.user?.role || 'PUBLIC_SCAN',
      action: isFullyVerified ? 'QR_VERIFIED' : 'QR_VERIFICATION_FAILED',
      entityType: 'QR_VERIFICATION',
      entityId: qr._id,
      details: { tripCode: qr.trip?.tripCode, driverCode: qr.driver?.driverCode, scanCount: qr.scanCount, tripCancelled },
    });

    const rideDateObj = qr.trip?.bookingTime ? new Date(qr.trip.bookingTime) : null;
    const { baseUrl } = getQrBaseUrl();

    // Strictly sanitized public/authorized verification payload (NO phone, email, password, or licence doc).
    return res.json({
      ok: true,
      verificationStatus: isFullyVerified ? 'VERIFIED TRIP' : 'VERIFICATION FAILED',
      isVerified: isFullyVerified,
      message: tripCancelled
        ? 'This trip has been CANCELLED. Do NOT board this auto using this QR.'
        : !isFullyVerified
        ? 'Driver approval, vehicle approval, or RTO permit check failed.'
        : undefined,
      token: qr.token,
      verifyUrl: `${baseUrl}/verify/${qr.token}`,
      scanCount: qr.scanCount,
      lastScannedAt: qr.lastScannedAt,
      driver: {
        name: qr.driver?.user?.name || 'Unknown',
        photoUrl: qr.driver?.photoUrl || '',
        driverId: qr.driver?.driverCode || '',
        verificationStatus: driverApproved ? 'APPROVED • GOVT VERIFIED' : qr.driver?.approvalStatus || 'INVALID',
        avgRating: qr.driver?.avgRating || 0,
        lastKnownLat: Number(qr.driver?.lastKnownLat ?? 13.9301),
        lastKnownLng: Number(qr.driver?.lastKnownLng ?? 75.5681),
        isDemoLocation: qr.driver?.isDemoLocation !== false,
        lastLocationUpdatedAt: qr.driver?.lastLocationUpdatedAt || null,
        mapsUrl: `https://www.google.com/maps?q=${Number(qr.driver?.lastKnownLat ?? 13.9301)},${Number(qr.driver?.lastKnownLng ?? 75.5681)}`,
      },
      vehicle: {
        registrationNumber: qr.vehicle?.registrationNumber || '',
        type: qr.vehicle?.type || '',
        model: qr.vehicle?.model || '',
        vehicleId: qr.vehicle?.vehicleCode || '',
        verificationStatus: vehicleApproved ? 'APPROVED • GOVT VERIFIED' : qr.vehicle?.approvalStatus || 'INVALID',
      },
      permit: {
        permitNumber: qr.permit?.permitNumber || 'N/A',
        issuedBy: qr.permit?.issuedBy || 'RTO Shivamogga',
        validity: qr.permit?.validUntil || null,
        status: permitValid ? qr.permit?.status : 'EXPIRED / INVALID',
      },
      trip: {
        tripId: qr.trip?.tripCode || '',
        pickup: qr.trip?.pickup?.label || '',
        destination: qr.trip?.destination?.label || '',
        distanceKm: qr.trip?.distanceKm || 0,
        etaMinutes: qr.trip?.etaMinutes || 0,
        fareRatePerKm: qr.trip?.fareRatePerKm || 40,
        baseFare: qr.trip?.baseFare || 0,
        distanceCharge: qr.trip?.distanceCharge ?? (qr.trip?.distanceKm || 0) * (qr.trip?.fareRatePerKm || 40),
        waitingMinutes: qr.trip?.waitingMinutes || 0,
        waitingCharges: qr.trip?.waitingCharges || 0,
        commissionPercent: Number.isFinite(Number(qr.trip?.commissionPercent)) ? Number(qr.trip.commissionPercent) : 3,
        commissionAmount: qr.trip?.commissionAmount || 0,
        estimatedFare: qr.trip?.estimatedFare || 0,
        finalFare: qr.trip?.finalFare ?? null,
        bookingTime: qr.trip?.bookingTime || null,
        startedAt: qr.trip?.startedAt || null,
        completedAt: qr.trip?.completedAt || null,
        rideDate: rideDateObj ? rideDateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
        rideTime: rideDateObj ? rideDateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '—',
        status: qr.trip?.status || '',
        mapMode: qr.trip?.mapMode || 'DEMO_MAP_MODE',
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getQRConfig, generateTripQR, getTripQR, verifyQRToken, extractOpaqueToken };
