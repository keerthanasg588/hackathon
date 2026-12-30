const Driver = require('../models/Driver');
const Vehicle = require('../models/Vehicle');
const DriverDocument = require('../models/DriverDocument');
const VehicleDocument = require('../models/VehicleDocument');
const Permit = require('../models/Permit');
const OfficerRemark = require('../models/OfficerRemark');
const Complaint = require('../models/Complaint');
const { generateCode } = require('../utils/codes');
const { computePermitStatus, isDocumentExpired } = require('../utils/permits');
const { getActiveFareConfig, isNightHour } = require('../utils/fare');
const { logAudit } = require('../utils/audit');

async function upsertDriverProfile(req, res, next) {
  try {
    const { licenceNumber, licenceExpiry, photoUrl } = req.body;
    if (!licenceNumber || !licenceExpiry) {
      return res.status(400).json({ ok: false, message: 'Licence number and expiry date are required.' });
    }

    const expiryDate = new Date(licenceExpiry);
    if (Number.isNaN(expiryDate.getTime())) {
      return res.status(400).json({ ok: false, message: 'Invalid licence expiry date.' });
    }

    const safePhotoUrl =
      photoUrl && /^(\/uploads\/|https?:\/\/)/i.test(String(photoUrl).trim())
        ? String(photoUrl).trim()
        : '';

    let driver = await Driver.findOne({ user: req.user._id });
    if (driver) {
      driver.licenceNumber = String(licenceNumber).toUpperCase().trim();
      driver.licenceExpiry = expiryDate;
      if (safePhotoUrl) driver.photoUrl = safePhotoUrl;
      if (isDocumentExpired(expiryDate)) {
        driver.approvalStatus = 'EXPIRED';
        driver.isAvailable = false;
      } else if (driver.approvalStatus === 'REJECTED' || driver.approvalStatus === 'EXPIRED') {
        driver.approvalStatus = 'PENDING';
      }
      await driver.save();
    } else {
      driver = await Driver.create({
        user: req.user._id,
        driverCode: generateCode('DRV-SHV'),
        licenceNumber: String(licenceNumber).toUpperCase().trim(),
        licenceExpiry: expiryDate,
        photoUrl: safePhotoUrl,
        approvalStatus: isDocumentExpired(expiryDate) ? 'EXPIRED' : 'PENDING',
        govtVerificationStatus: 'PENDING',
      });
    }

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DRIVER_PROFILE_SAVED',
      entityType: 'DRIVER',
      entityId: driver._id,
      details: { driverCode: driver.driverCode, approvalStatus: driver.approvalStatus },
    });

    return res.json({ ok: true, driver });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ ok: false, message: 'Licence number is already registered.' });
    }
    return next(error);
  }
}

async function getMyDriver(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id }).populate('user', 'name email phone');
    if (!driver) {
      return res.json({ ok: true, driver: null, documents: [], vehicles: [], permits: [], fareConfig: await getActiveFareConfig() });
    }
    const [documents, vehicles, permits, fareConfig] = await Promise.all([
      DriverDocument.find({ driver: driver._id }).sort({ createdAt: -1 }),
      Vehicle.find({ driver: driver._id }).sort({ createdAt: -1 }),
      Permit.find({ driver: driver._id }).sort({ validUntil: 1 }),
      getActiveFareConfig(),
    ]);
    return res.json({ ok: true, driver, documents, vehicles, permits, fareConfig });
  } catch (error) {
    return next(error);
  }
}

async function toggleAvailability(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return res.status(404).json({ ok: false, message: 'Please submit your driver profile first.' });
    }

    const desired = Boolean(req.body.isAvailable);
    const fareConfig = await getActiveFareConfig();

    if (desired) {
      if (driver.approvalStatus !== 'APPROVED') {
        return res.status(403).json({
          ok: false,
          message: `Cannot go online while status is ${driver.approvalStatus}. Police approval is required.`,
        });
      }
      if (isDocumentExpired(driver.licenceExpiry)) {
        driver.approvalStatus = 'EXPIRED';
        driver.isAvailable = false;
        await driver.save();
        return res.status(403).json({
          ok: false,
          message: 'Your driving licence has expired. Renew and request Police verification.',
        });
      }
      const vehicle = await Vehicle.findOne({ driver: driver._id, approvalStatus: 'APPROVED' });
      if (!vehicle) {
        return res.status(403).json({
          ok: false,
          message: 'You need an APPROVED vehicle with a valid permit before going online.',
        });
      }
      const permit = await Permit.findOne({ vehicle: vehicle._id }).sort({ validUntil: -1 });
      if (!permit || isDocumentExpired(permit.validUntil) || permit.status === 'SUSPENDED') {
        return res.status(403).json({
          ok: false,
          message: 'Your vehicle permit is missing, expired, or suspended.',
        });
      }
      const nightNow = isNightHour(fareConfig);
      if ((nightNow || driver.nightDutyActive) && driver.nightDutyHoursToday >= fareConfig.nightDutyLimitHours) {
        return res.status(403).json({
          ok: false,
          message: `Night-duty limit (${fareConfig.nightDutyLimitHours} hrs) reached. Rest required for passenger safety.`,
        });
      }
    }

    driver.isAvailable = desired;
    if (typeof req.body.nightDutyActive === 'boolean') {
      driver.nightDutyActive = req.body.nightDutyActive;
    }
    await driver.save();

    return res.json({ ok: true, driver });
  } catch (error) {
    return next(error);
  }
}

async function uploadDriverDocument(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return res.status(404).json({ ok: false, message: 'Create driver profile before uploading documents.' });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, message: 'Please attach a document file (JPG, PNG, WEBP, or PDF).' });
    }
    const docType = String(req.body.docType || 'LICENCE').toUpperCase();
    const fileUrl = `/uploads/${req.file.filename}`;

    const doc = await DriverDocument.create({
      driver: driver._id,
      docType,
      fileName: req.file.originalname,
      fileUrl,
      mimeType: req.file.mimetype,
    });

    if (docType === 'PHOTO') {
      driver.photoUrl = fileUrl;
      await driver.save();
    }

    return res.status(201).json({ ok: true, document: doc });
  } catch (error) {
    return next(error);
  }
}

async function createVehicle(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return res.status(404).json({ ok: false, message: 'Please complete your driver profile first.' });
    }
    const { registrationNumber, type = 'AUTO_RICKSHAW', model, year = 2023, permitNumber, permitExpiry } = req.body;
    if (!registrationNumber || !model || !permitNumber || !permitExpiry) {
      return res.status(400).json({
        ok: false,
        message: 'Registration number, model, permit number, and permit expiry are required.',
      });
    }

    const expiry = new Date(permitExpiry);
    if (Number.isNaN(expiry.getTime())) {
      return res.status(400).json({ ok: false, message: 'Invalid permit expiry date.' });
    }

    const vehicle = await Vehicle.create({
      driver: driver._id,
      vehicleCode: generateCode('VEH-SHV'),
      registrationNumber: String(registrationNumber).toUpperCase().trim(),
      type: ['AUTO_RICKSHAW', 'E_AUTO'].includes(String(type).toUpperCase())
        ? String(type).toUpperCase()
        : 'AUTO_RICKSHAW',
      model: String(model).trim(),
      year: Number(year) || 2023,
      approvalStatus: isDocumentExpired(expiry) ? 'EXPIRED' : 'PENDING',
      govtVerificationStatus: 'PENDING',
    });

    const permit = await Permit.create({
      vehicle: vehicle._id,
      driver: driver._id,
      permitNumber: String(permitNumber).toUpperCase().trim(),
      validFrom: new Date(),
      validUntil: expiry,
      status: computePermitStatus(expiry),
    });

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'VEHICLE_REGISTERED',
      entityType: 'VEHICLE',
      entityId: vehicle._id,
      details: { registrationNumber: vehicle.registrationNumber, permitNumber: permit.permitNumber },
    });

    return res.status(201).json({ ok: true, vehicle, permit });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ ok: false, message: 'Registration number or permit number already exists.' });
    }
    return next(error);
  }
}

async function getMyVehicles(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return res.json({ ok: true, vehicles: [] });
    const vehicles = await Vehicle.find({ driver: driver._id }).sort({ createdAt: -1 });
    const enriched = await Promise.all(
      vehicles.map(async (v) => {
        const [permit, documents] = await Promise.all([
          Permit.findOne({ vehicle: v._id }).sort({ validUntil: -1 }),
          VehicleDocument.find({ vehicle: v._id }).sort({ createdAt: -1 }),
        ]);
        return { ...v.toObject(), permit, documents };
      })
    );
    return res.json({ ok: true, vehicles: enriched });
  } catch (error) {
    return next(error);
  }
}

async function uploadVehicleDocument(req, res, next) {
  try {
    const driver = await Driver.findOne({ user: req.user._id });
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle || !driver || String(vehicle.driver) !== String(driver._id)) {
      return res.status(403).json({ ok: false, message: 'Not authorized to upload documents for this vehicle.' });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, message: 'Please attach a document file.' });
    }
    const doc = await VehicleDocument.create({
      vehicle: vehicle._id,
      docType: String(req.body.docType || 'RC').toUpperCase(),
      fileName: req.file.originalname,
      fileUrl: `/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
    });
    return res.status(201).json({ ok: true, document: doc });
  } catch (error) {
    return next(error);
  }
}

async function listDrivers(req, res, next) {
  try {
    const filter = {};
    if (req.query.status) filter.approvalStatus = String(req.query.status).toUpperCase();
    const drivers = await Driver.find(filter)
      .populate('user', 'name email phone isActive')
      .sort({ createdAt: -1 });

    const enriched = await Promise.all(
      drivers.map(async (d) => {
        const [vehicles, documents, permits, complaintCount, overchargingCount] = await Promise.all([
          Vehicle.find({ driver: d._id }),
          DriverDocument.find({ driver: d._id }),
          Permit.find({ driver: d._id }),
          Complaint.countDocuments({ driver: d._id, source: { $ne: 'DRIVER_ISSUE' } }),
          Complaint.countDocuments({ driver: d._id, category: { $in: ['OVERCHARGING', 'FARE_DISPUTE'] } }),
        ]);
        return {
          ...d.toObject(),
          licenceExpired: isDocumentExpired(d.licenceExpiry),
          complaintCount,
          overchargingCount,
          repeatOffenderFlag: complaintCount >= 2 || overchargingCount >= 2,
          vehicles,
          documents,
          permits,
        };
      })
    );
    return res.json({ ok: true, drivers: enriched });
  } catch (error) {
    return next(error);
  }
}

async function updateDriverStatus(req, res, next) {
  try {
    const { approvalStatus, govtVerificationStatus, rejectionReason = '', remark } = req.body;
    const allowed = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'EXPIRED'];
    if (!allowed.includes(String(approvalStatus).toUpperCase())) {
      return res.status(400).json({ ok: false, message: 'Invalid approval status.' });
    }

    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ ok: false, message: 'Driver not found.' });

    const nextStatus = String(approvalStatus).toUpperCase();
    if (nextStatus === 'APPROVED' && isDocumentExpired(driver.licenceExpiry)) {
      return res.status(400).json({
        ok: false,
        message: 'Cannot approve driver with an expired driving licence.',
      });
    }

    driver.approvalStatus = nextStatus;
    driver.govtVerificationStatus =
      govtVerificationStatus || (nextStatus === 'APPROVED' ? 'VERIFIED' : nextStatus === 'SUSPENDED' ? 'FLAGGED' : driver.govtVerificationStatus);
    driver.rejectionReason = rejectionReason;
    if (nextStatus === 'APPROVED') {
      driver.approvedBy = req.user._id;
      driver.approvedAt = new Date();
    } else {
      driver.isAvailable = false;
    }
    await driver.save();

    if (remark) {
      await OfficerRemark.create({
        entityType: 'DRIVER',
        entityId: driver._id,
        officer: req.user._id,
        remark: String(remark).trim(),
      });
    }

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DRIVER_STATUS_UPDATED',
      entityType: 'DRIVER',
      entityId: driver._id,
      details: { driverCode: driver.driverCode, approvalStatus: nextStatus, rejectionReason },
    });

    return res.json({ ok: true, driver });
  } catch (error) {
    return next(error);
  }
}

async function listVehicles(req, res, next) {
  try {
    const filter = {};
    if (req.query.status) filter.approvalStatus = String(req.query.status).toUpperCase();
    const vehicles = await Vehicle.find(filter)
      .populate({ path: 'driver', populate: { path: 'user', select: 'name phone' } })
      .sort({ createdAt: -1 });
    const enriched = await Promise.all(
      vehicles.map(async (v) => {
        const [permit, documents] = await Promise.all([
          Permit.findOne({ vehicle: v._id }).sort({ validUntil: -1 }),
          VehicleDocument.find({ vehicle: v._id }),
        ]);
        return { ...v.toObject(), permit, documents };
      })
    );
    return res.json({ ok: true, vehicles: enriched });
  } catch (error) {
    return next(error);
  }
}

async function updateVehicleStatus(req, res, next) {
  try {
    const { approvalStatus, govtVerificationStatus, rejectionReason = '' } = req.body;
    const allowed = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'EXPIRED'];
    const nextStatus = String(approvalStatus || '').toUpperCase();
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({ ok: false, message: 'Invalid vehicle approval status.' });
    }
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ ok: false, message: 'Vehicle not found.' });

    vehicle.approvalStatus = nextStatus;
    vehicle.govtVerificationStatus =
      govtVerificationStatus || (nextStatus === 'APPROVED' ? 'VERIFIED' : nextStatus === 'SUSPENDED' ? 'FLAGGED' : vehicle.govtVerificationStatus);
    vehicle.rejectionReason = rejectionReason;
    if (nextStatus === 'APPROVED') {
      vehicle.approvedBy = req.user._id;
      vehicle.approvedAt = new Date();
    }
    await vehicle.save();

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'VEHICLE_STATUS_UPDATED',
      entityType: 'VEHICLE',
      entityId: vehicle._id,
      details: { registrationNumber: vehicle.registrationNumber, approvalStatus: nextStatus },
    });

    return res.json({ ok: true, vehicle });
  } catch (error) {
    return next(error);
  }
}

async function listPermits(req, res, next) {
  try {
    const permits = await Permit.find()
      .populate('vehicle', 'vehicleCode registrationNumber model approvalStatus')
      .populate({ path: 'driver', populate: { path: 'user', select: 'name phone' } })
      .sort({ validUntil: 1 });
    return res.json({ ok: true, permits });
  } catch (error) {
    return next(error);
  }
}

async function updatePermit(req, res, next) {
  try {
    const permit = await Permit.findById(req.params.id);
    if (!permit) return res.status(404).json({ ok: false, message: 'Permit not found.' });

    if (req.body.validUntil) {
      const d = new Date(req.body.validUntil);
      if (Number.isNaN(d.getTime())) {
        return res.status(400).json({ ok: false, message: 'Invalid permit validity date.' });
      }
      permit.validUntil = d;
    }
    const allowedPermitStatuses = ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'SUSPENDED'];
    if (req.body.status && !allowedPermitStatuses.includes(String(req.body.status).toUpperCase())) {
      return res.status(400).json({ ok: false, message: 'Invalid permit status.' });
    }
    const nextStatus = req.body.status
      ? String(req.body.status).toUpperCase()
      : computePermitStatus(permit.validUntil);
    permit.status = nextStatus === 'ACTIVE' ? computePermitStatus(permit.validUntil) : nextStatus;
    await permit.save();

    await logAudit({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'PERMIT_UPDATED',
      entityType: 'PERMIT',
      entityId: permit._id,
      details: { permitNumber: permit.permitNumber, status: permit.status, validUntil: permit.validUntil },
    });

    return res.json({ ok: true, permit });
  } catch (error) {
    return next(error);
  }
}

async function updateDriverLocation(req, res, next) {
  try {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return res.status(400).json({ ok: false, message: 'Valid latitude (-90 to 90) is required.' });
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ ok: false, message: 'Valid longitude (-180 to 180) is required.' });
    }

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return res.status(404).json({ ok: false, message: 'Driver profile not found.' });
    }

    const isDemo = Boolean(req.body.isDemoLocation);
    driver.lastKnownLat = Number(lat.toFixed(6));
    driver.lastKnownLng = Number(lng.toFixed(6));
    driver.lastLocationUpdatedAt = new Date();
    driver.isDemoLocation = isDemo;
    await driver.save();

    return res.json({
      ok: true,
      location: {
        lat: driver.lastKnownLat,
        lng: driver.lastKnownLng,
        updatedAt: driver.lastLocationUpdatedAt,
        isDemoLocation: driver.isDemoLocation,
        mapsUrl: `https://www.google.com/maps?q=${driver.lastKnownLat},${driver.lastKnownLng}`,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  upsertDriverProfile,
  getMyDriver,
  toggleAvailability,
  updateDriverLocation,
  uploadDriverDocument,
  createVehicle,
  getMyVehicles,
  uploadVehicleDocument,
  listDrivers,
  updateDriverStatus,
  listVehicles,
  updateVehicleStatus,
  listPermits,
  updatePermit,
};
