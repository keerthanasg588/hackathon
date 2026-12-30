const Rating = require('../models/Rating');
const Trip = require('../models/Trip');
const Driver = require('../models/Driver');
const Complaint = require('../models/Complaint');
const ComplaintEvidence = require('../models/ComplaintEvidence');
const OfficerRemark = require('../models/OfficerRemark');
const QRVerification = require('../models/QRVerification');
const { generateCode } = require('../utils/codes');
const { logAudit } = require('../utils/audit');

function autoCategorizeComplaint(text) {
  const s = String(text || '').toLowerCase();
  if (/mismatch|different driver|wrong photo|fake qr|sticker/.test(s)) return 'QR_MISMATCH';
  if (/overcharg|extra|too much|double|inflated/.test(s)) return 'OVERCHARGING';
  if (/fare|receipt|price|meter|commission|dispute/.test(s)) return 'FARE_DISPUTE';
  if (/refus|denied|won't go|rejected ride|service refusal/.test(s)) return 'SERVICE_REFUSAL';
  if (/rash|speed|unsafe|accident|drunk|signal|brake/.test(s)) return 'UNSAFE_DRIVING';
  if (/rude|shout|abuse|misconduct|harass|behaviour|behavior/.test(s)) return 'MISCONDUCT';
  if (/suspicious|threat|scary|harass|danger|follow/.test(s)) return 'SUSPICIOUS_ACTIVITY';
  return 'OTHER';
}

async function createRating(req, res, next) {
  try {
    const { tripId, score, comment = '' } = req.body;
    const numericScore = Number(score);
    if (!tripId || !Number.isFinite(numericScore) || numericScore < 1 || numericScore > 5) {
      return res.status(400).json({ ok: false, message: 'Valid tripId and rating score (1–5) are required.' });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) return res.status(404).json({ ok: false, message: 'Trip not found.' });
    if (String(trip.passenger) !== String(req.user._id)) {
      return res.status(403).json({ ok: false, message: 'You can only rate your own trips.' });
    }
    if (trip.status !== 'COMPLETED') {
      return res.status(400).json({ ok: false, message: 'You can only rate a completed trip.' });
    }

    const rating = await Rating.create({
      trip: trip._id,
      passenger: req.user._id,
      driver: trip.driver,
      vehicle: trip.vehicle,
      score: numericScore,
      comment: String(comment).trim(),
    });

    const stats = await Rating.aggregate([
      { $match: { driver: trip.driver } },
      { $group: { _id: '$driver', avg: { $avg: '$score' }, count: { $sum: 1 } } },
    ]);
    if (stats[0]) {
      await Driver.findByIdAndUpdate(trip.driver, {
        avgRating: Number(stats[0].avg.toFixed(2)),
        totalRatings: stats[0].count,
      });
    }

    return res.status(201).json({ ok: true, rating });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ ok: false, message: 'This trip has already been rated.' });
    }
    return next(error);
  }
}

async function getTripRating(req, res, next) {
  try {
    const rating = await Rating.findOne({ trip: req.params.tripId });
    return res.json({ ok: true, rating });
  } catch (error) {
    return next(error);
  }
}

async function createComplaint(req, res, next) {
  try {
    const { tripId, category, description } = req.body;
    if (!category || !description) {
      return res.status(400).json({ ok: false, message: 'Category and description are required.' });
    }

    let trip = null;
    if (tripId) {
      trip = await Trip.findById(tripId);
      if (!trip) return res.status(404).json({ ok: false, message: 'Referenced trip not found.' });
    }

    const cleanDesc = String(description).trim();
    const suggestedCategory = autoCategorizeComplaint(cleanDesc);
    const chosenCategory = String(category).toUpperCase();

    const complaint = await Complaint.create({
      complaintCode: generateCode('CMP'),
      passenger: req.user._id,
      trip: trip?._id,
      driver: trip?.driver,
      vehicle: trip?.vehicle,
      source: 'PASSENGER_PORTAL',
      reporterRole: req.user.role || 'PASSENGER',
      category: chosenCategory,
      suggestedCategory,
      description: cleanDesc,
      status: 'OPEN',
    });

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'COMPLAINT_CREATED',
      entityType: 'COMPLAINT',
      entityId: complaint._id,
      details: { complaintCode: complaint.complaintCode, category: complaint.category, suggestedCategory },
    });

    return res.status(201).json({ ok: true, complaint, suggestedCategory });
  } catch (error) {
    return next(error);
  }
}

async function reportQRMismatch(req, res, next) {
  try {
    const { token, description } = req.body;
    if (!token || !description || String(description).trim().length < 5) {
      return res.status(400).json({ ok: false, message: 'QR token and a short description of the mismatch (min 5 chars) are required.' });
    }
    const cleanToken = String(token).trim().toUpperCase();
    const qr = await QRVerification.findOne({ token: cleanToken });
    if (!qr) {
      return res.status(404).json({ ok: false, message: 'QR token not found.' });
    }
    const complaint = await Complaint.create({
      complaintCode: generateCode('CMP'),
      passenger: req.user?._id || undefined,
      trip: qr.trip,
      driver: qr.driver,
      vehicle: qr.vehicle,
      source: 'QR_MISMATCH',
      reporterRole: req.user?.role || 'PUBLIC_SCAN',
      category: 'QR_MISMATCH',
      suggestedCategory: 'QR_MISMATCH',
      description: `[QR Mismatch on ${cleanToken}] ${String(description).trim()}`,
      status: 'OPEN',
    });

    await logAudit({
      actor: req.user?._id || null,
      actorRole: req.user?.role || 'PUBLIC_SCAN',
      action: 'QR_MISMATCH_REPORTED',
      entityType: 'COMPLAINT',
      entityId: complaint._id,
      details: { complaintCode: complaint.complaintCode, token: cleanToken },
    });

    return res.status(201).json({ ok: true, complaint });
  } catch (error) {
    return next(error);
  }
}

async function reportDriverIssue(req, res, next) {
  try {
    const { description, tripId } = req.body;
    if (!description || String(description).trim().length < 5) {
      return res.status(400).json({ ok: false, message: 'Please describe the operational issue (min 5 chars).' });
    }
    const Driver = require('../models/Driver');
    const driver = await Driver.findOne({ user: req.user._id });
    let trip = null;
    if (tripId) {
      trip = await Trip.findById(tripId);
    }
    const complaint = await Complaint.create({
      complaintCode: generateCode('ISS'),
      passenger: req.user._id,
      trip: trip?._id,
      driver: driver?._id,
      vehicle: trip?.vehicle,
      source: 'DRIVER_ISSUE',
      reporterRole: 'DRIVER',
      category: 'OPERATIONAL_ISSUE',
      suggestedCategory: autoCategorizeComplaint(description),
      description: `[Driver Issue] ${String(description).trim()}`,
      status: 'OPEN',
    });

    await logAudit({
      actor: req.user._id,
      actorRole: 'DRIVER',
      action: 'DRIVER_ISSUE_REPORTED',
      entityType: 'COMPLAINT',
      entityId: complaint._id,
      details: { complaintCode: complaint.complaintCode },
    });

    return res.status(201).json({ ok: true, issue: complaint });
  } catch (error) {
    return next(error);
  }
}

async function uploadComplaintEvidence(req, res, next) {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ ok: false, message: 'Complaint not found.' });
    if (String(complaint.passenger) !== String(req.user._id) && !['POLICE', 'ADMIN'].includes(req.user.role)) {
      return res.status(403).json({ ok: false, message: 'Not authorized to upload evidence.' });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, message: 'Please attach an evidence file.' });
    }

    const evidence = await ComplaintEvidence.create({
      complaint: complaint._id,
      fileName: req.file.originalname,
      fileUrl: `/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
      uploadedBy: req.user._id,
    });
    return res.status(201).json({ ok: true, evidence });
  } catch (error) {
    return next(error);
  }
}

async function enrichComplaints(complaints) {
  return Promise.all(
    complaints.map(async (c) => {
      const [evidence, remarks] = await Promise.all([
        ComplaintEvidence.find({ complaint: c._id }),
        OfficerRemark.find({ entityType: 'COMPLAINT', entityId: c._id })
          .populate('officer', 'name role')
          .sort({ createdAt: -1 }),
      ]);
      return { ...c.toObject(), evidence, remarks };
    })
  );
}

async function getMyComplaints(req, res, next) {
  try {
    const complaints = await Complaint.find({ passenger: req.user._id })
      .populate('trip', 'tripCode pickup destination')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'registrationNumber')
      .populate('assignedOfficer', 'name')
      .sort({ createdAt: -1 });
    return res.json({ ok: true, complaints: await enrichComplaints(complaints) });
  } catch (error) {
    return next(error);
  }
}

async function listComplaints(req, res, next) {
  try {
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status).toUpperCase();
    const complaints = await Complaint.find(filter)
      .populate('passenger', 'name phone email')
      .populate('trip', 'tripCode pickup destination')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name' } })
      .populate('vehicle', 'registrationNumber')
      .populate('assignedOfficer', 'name')
      .sort({ createdAt: -1 });
    return res.json({ ok: true, complaints: await enrichComplaints(complaints) });
  } catch (error) {
    return next(error);
  }
}

async function updateComplaint(req, res, next) {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ ok: false, message: 'Complaint not found.' });

    if (req.body.status) {
      const status = String(req.body.status).toUpperCase();
      if (!['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ ok: false, message: 'Invalid complaint status.' });
      }
      complaint.status = status;
    }
    if (typeof req.body.resolution === 'string') complaint.resolution = req.body.resolution.trim();
    complaint.assignedOfficer = req.user._id;
    await complaint.save();

    if (req.body.remark) {
      await OfficerRemark.create({
        entityType: 'COMPLAINT',
        entityId: complaint._id,
        officer: req.user._id,
        remark: String(req.body.remark).trim(),
      });
    }

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'COMPLAINT_UPDATED',
      entityType: 'COMPLAINT',
      entityId: complaint._id,
      details: { complaintCode: complaint.complaintCode, status: complaint.status },
    });

    return res.json({ ok: true, complaint });
  } catch (error) {
    return next(error);
  }
}

async function addRemark(req, res, next) {
  try {
    if (!req.body.remark) {
      return res.status(400).json({ ok: false, message: 'Remark text is required.' });
    }
    const remark = await OfficerRemark.create({
      entityType: 'COMPLAINT',
      entityId: req.params.id,
      officer: req.user._id,
      remark: String(req.body.remark).trim(),
    });
    return res.status(201).json({ ok: true, remark });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createRating,
  getTripRating,
  createComplaint,
  reportQRMismatch,
  reportDriverIssue,
  uploadComplaintEvidence,
  getMyComplaints,
  listComplaints,
  updateComplaint,
  addRemark,
};
