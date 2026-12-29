require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');

const User = require('../models/User');
const Driver = require('../models/Driver');
const Vehicle = require('../models/Vehicle');
const Permit = require('../models/Permit');
const FareConfiguration = require('../models/FareConfiguration');
const AutoStand = require('../models/AutoStand');
const Booking = require('../models/Booking');
const Trip = require('../models/Trip');
const QRVerification = require('../models/QRVerification');
const Rating = require('../models/Rating');
const Complaint = require('../models/Complaint');
const Inspection = require('../models/Inspection');
const Violation = require('../models/Violation');
const OfficerRemark = require('../models/OfficerRemark');
const AuditLog = require('../models/AuditLog');

// Idempotent fictional Shivamogga demo data seed (never drops/resets existing user data)
async function upsertUser({ name, email, phone, password, role }) {
  let user = await User.findOne({ email });
  if (!user) {
    const passwordHash = await bcrypt.hash(password, 10);
    user = await User.create({ name, email, phone, passwordHash, role, isActive: true });
  }
  return user;
}

async function seed() {
  const result = await connectDB();
  if (!result.connected) {
    console.error('[Seed] Cannot seed without a live MongoDB Atlas connection. Update backend/.env MONGODB_URI first.');
    process.exit(1);
  }

  // 1. Seeded accounts (fictional only)
  const admin = await upsertUser({
    name: 'Kiran Deshpande (Admin)',
    email: 'admin@shivamoggaauto.demo',
    phone: '9000000001',
    password: 'Password@123',
    role: 'ADMIN',
  });
  const police = await upsertUser({
    name: 'Inspector Raghavendra Rao',
    email: 'police@shivamoggaauto.demo',
    phone: '9000000002',
    password: 'Password@123',
    role: 'POLICE',
  });
  const passenger = await upsertUser({
    name: 'Ananya Hegde',
    email: 'passenger@shivamoggaauto.demo',
    phone: '9845001122',
    password: 'Password@123',
    role: 'PASSENGER',
  });
  const driverUser1 = await upsertUser({
    name: 'Mahesh Naik',
    email: 'driver1@shivamoggaauto.demo',
    phone: '9845002233',
    password: 'Password@123',
    role: 'DRIVER',
  });
  const driverUser2 = await upsertUser({
    name: 'Suresh Gowda',
    email: 'driver2@shivamoggaauto.demo',
    phone: '9845003344',
    password: 'Password@123',
    role: 'DRIVER',
  });
  const driverUser3 = await upsertUser({
    name: 'Basavaraj Patil',
    email: 'driver3@shivamoggaauto.demo',
    phone: '9845004455',
    password: 'Password@123',
    role: 'DRIVER',
  });

  // 2. Active Fare Configuration (₹40/km, ₹3/km commission, 6-hour night-duty limit)
  let fareConfig = await FareConfiguration.findOne({ isActive: true });
  if (!fareConfig) {
    fareConfig = await FareConfiguration.create({
      ratePerKm: 40,
      commissionPerKm: 3,
      baseFare: 0,
      nightDutyStartHour: 22,
      nightDutyEndHour: 5,
      nightDutyLimitHours: 6,
      isActive: true,
      notes: 'Official Shivamogga demo standardized fare: ₹40/km (₹3/km commission, ₹37/km driver net)',
      updatedBy: police._id,
    });
  }

  // 3. Shivamogga Auto Stands
  const standsData = [
    { name: 'Shivamogga City Bus Stand', area: 'Central', landmark: 'Main Platform Gate', lat: 13.9301, lng: 75.5681, capacity: 45 },
    { name: 'Kuvempu University Gate', area: 'Shankaraghatta', landmark: 'Main Arch', lat: 13.7336, lng: 75.6352, capacity: 25 },
    { name: 'Shivamogga Railway Station', area: 'Station Road', landmark: 'Exit 1', lat: 13.9339, lng: 75.5762, capacity: 35 },
    { name: 'Gopi Circle', area: 'Town Hall', landmark: 'Circle North', lat: 13.9299, lng: 75.5685, capacity: 20 },
    { name: 'McGann District Hospital', area: 'Sagar Road', landmark: 'Emergency Gate', lat: 13.9277, lng: 75.5579, capacity: 22 },
    { name: 'Sahyadri Science College', area: 'Vidya Nagar', landmark: 'College Gate', lat: 13.9331, lng: 75.5425, capacity: 18 },
  ];
  for (const s of standsData) {
    await AutoStand.updateOne({ name: s.name }, { $setOnInsert: s }, { upsert: true });
  }

  // 4. Drivers: 1 APPROVED & ONLINE, 1 PENDING, 1 EXPIRED (demonstrates blocking + expiry alert!)
  const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const soonDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000);
  const lastMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  let driver1 = await Driver.findOne({ driverCode: 'DRV-SHV-001' });
  if (!driver1) {
    driver1 = await Driver.create({
      user: driverUser1._id,
      driverCode: 'DRV-SHV-001',
      photoUrl: '',
      licenceNumber: 'KA14-2020-001122',
      licenceExpiry: nextYear,
      govtVerificationStatus: 'VERIFIED',
      approvalStatus: 'APPROVED',
      isAvailable: true,
      nightDutyHoursToday: 2.5,
      avgRating: 4.8,
      totalRatings: 1,
      approvedBy: police._id,
      approvedAt: new Date(),
    });
  }

  let driver2 = await Driver.findOne({ driverCode: 'DRV-SHV-002' });
  if (!driver2) {
    driver2 = await Driver.create({
      user: driverUser2._id,
      driverCode: 'DRV-SHV-002',
      photoUrl: '',
      licenceNumber: 'KA14-2022-003344',
      licenceExpiry: nextYear,
      govtVerificationStatus: 'PENDING',
      approvalStatus: 'PENDING',
      isAvailable: false,
      nightDutyHoursToday: 0,
    });
  }

  let driver3 = await Driver.findOne({ driverCode: 'DRV-SHV-003' });
  if (!driver3) {
    driver3 = await Driver.create({
      user: driverUser3._id,
      driverCode: 'DRV-SHV-003',
      photoUrl: '',
      licenceNumber: 'KA14-2016-005566',
      licenceExpiry: lastMonth,
      govtVerificationStatus: 'FLAGGED',
      approvalStatus: 'EXPIRED',
      isAvailable: false,
      nightDutyHoursToday: 6.5,
      rejectionReason: 'Driving licence expired. Renewal required.',
    });
  }

  // 5. Vehicles & Permits
  let veh1 = await Vehicle.findOne({ vehicleCode: 'VEH-SHV-001' });
  if (!veh1) {
    veh1 = await Vehicle.create({
      driver: driver1._id,
      vehicleCode: 'VEH-SHV-001',
      registrationNumber: 'KA-14-A-4091',
      type: 'AUTO_RICKSHAW',
      model: 'Bajaj RE Compact CNG',
      year: 2023,
      govtVerificationStatus: 'VERIFIED',
      approvalStatus: 'APPROVED',
      approvedBy: police._id,
      approvedAt: new Date(),
    });
  }
  let permit1 = await Permit.findOne({ permitNumber: 'PRM-RTO-SHV-101' });
  if (!permit1) {
    permit1 = await Permit.create({
      vehicle: veh1._id,
      driver: driver1._id,
      permitNumber: 'PRM-RTO-SHV-101',
      issuedBy: 'RTO Shivamogga',
      validFrom: new Date('2025-01-01'),
      validUntil: nextYear,
      status: 'ACTIVE',
    });
  }

  let veh2 = await Vehicle.findOne({ vehicleCode: 'VEH-SHV-002' });
  if (!veh2) {
    veh2 = await Vehicle.create({
      driver: driver2._id,
      vehicleCode: 'VEH-SHV-002',
      registrationNumber: 'KA-14-B-7724',
      type: 'E_AUTO',
      model: 'Mahindra Treo Auto',
      year: 2024,
      govtVerificationStatus: 'PENDING',
      approvalStatus: 'PENDING',
    });
  }
  if (!(await Permit.findOne({ permitNumber: 'PRM-RTO-SHV-102' }))) {
    await Permit.create({
      vehicle: veh2._id,
      driver: driver2._id,
      permitNumber: 'PRM-RTO-SHV-102',
      issuedBy: 'RTO Shivamogga',
      validFrom: new Date('2025-02-01'),
      validUntil: soonDate,
      status: 'EXPIRING_SOON',
    });
  }

  let veh3 = await Vehicle.findOne({ vehicleCode: 'VEH-SHV-003' });
  if (!veh3) {
    veh3 = await Vehicle.create({
      driver: driver3._id,
      vehicleCode: 'VEH-SHV-003',
      registrationNumber: 'KA-14-C-1189',
      type: 'AUTO_RICKSHAW',
      model: 'Piaggio Ape City',
      year: 2019,
      govtVerificationStatus: 'FLAGGED',
      approvalStatus: 'EXPIRED',
    });
  }
  if (!(await Permit.findOne({ permitNumber: 'PRM-RTO-SHV-103' }))) {
    await Permit.create({
      vehicle: veh3._id,
      driver: driver3._id,
      permitNumber: 'PRM-RTO-SHV-103',
      issuedBy: 'RTO Shivamogga',
      validFrom: new Date('2022-01-01'),
      validUntil: lastMonth,
      status: 'EXPIRED',
    });
  }

  // 6. Demo Completed Trip + Receipt + QR + Rating (City Bus Stand → Kuvempu University)
  let demoTrip = await Trip.findOne({ tripCode: 'TRP-SHV-DEMO1' });
  if (!demoTrip) {
    const distanceKm = 28.4;
    const estFare = Math.round(distanceKm * fareConfig.ratePerKm);
    const estComm = Math.round(distanceKm * fareConfig.commissionPerKm);
    const booking = await Booking.create({
      bookingCode: 'BKG-SHV-DEMO1',
      passenger: passenger._id,
      driver: driver1._id,
      vehicle: veh1._id,
      fareConfig: fareConfig._id,
      channel: 'WEB',
      pickup: { label: 'Shivamogga City Bus Stand', lat: 13.9301, lng: 75.5681 },
      destination: { label: 'Kuvempu University', lat: 13.7336, lng: 75.6352 },
      distanceKm,
      etaMinutes: 46,
      fareRatePerKm: 40,
      commissionPerKm: 3,
      estimatedFare: estFare,
      estimatedCommission: estComm,
      estimatedDriverNet: estFare - estComm,
      mapMode: 'DEMO_MAP_MODE',
      paymentStatus: 'SIMULATED_PAID',
      paymentRef: 'DEMO-PAY-SEED01',
      status: 'COMPLETED',
    });

    demoTrip = await Trip.create({
      tripCode: 'TRP-SHV-DEMO1',
      receiptCode: 'RCPT-SHV-DEMO1',
      booking: booking._id,
      passenger: passenger._id,
      driver: driver1._id,
      vehicle: veh1._id,
      pickup: booking.pickup,
      destination: booking.destination,
      distanceKm,
      etaMinutes: 46,
      fareRatePerKm: 40,
      commissionPerKm: 3,
      estimatedFare: estFare,
      finalFare: estFare,
      commissionAmount: estComm,
      driverNetAmount: estFare - estComm,
      mapMode: 'DEMO_MAP_MODE',
      channel: 'WEB',
      status: 'COMPLETED',
      bookingTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
      acceptedAt: new Date(Date.now() - 115 * 60 * 1000),
      startedAt: new Date(Date.now() - 110 * 60 * 1000),
      completedAt: new Date(Date.now() - 60 * 60 * 1000),
    });

    await QRVerification.create({
      token: 'SVMG-QR-DEMO2026VERIFIED',
      trip: demoTrip._id,
      driver: driver1._id,
      vehicle: veh1._id,
      permit: permit1._id,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      isActive: true,
      scanCount: 2,
      lastScannedAt: new Date(),
    });

    await Rating.create({
      trip: demoTrip._id,
      passenger: passenger._id,
      driver: driver1._id,
      vehicle: veh1._id,
      score: 5,
      comment: 'Smooth ride, exact ₹40/km fare shown on receipt and QR verified instantly!',
    });
  }

  // 7. Sample Complaint, Inspection, Violation, Remark & Audit Log
  if (!(await Complaint.findOne({ complaintCode: 'CMP-SHV-DEMO1' }))) {
    const cmp = await Complaint.create({
      complaintCode: 'CMP-SHV-DEMO1',
      passenger: passenger._id,
      driver: driver3._id,
      vehicle: veh3._id,
      category: 'OVERCHARGING',
      description: 'Requested ₹60 extra above the approved ₹40/km rate near Gopi Circle (demo complaint).',
      status: 'IN_REVIEW',
      assignedOfficer: police._id,
    });
    await OfficerRemark.create({
      entityType: 'COMPLAINT',
      entityId: cmp._id,
      officer: police._id,
      remark: 'Driver licence expired; flagged for RTO inspection.',
    });
  }

  if ((await Inspection.countDocuments()) === 0) {
    await Inspection.create({
      vehicle: veh1._id,
      driver: driver1._id,
      officer: police._id,
      result: 'PASSED',
      notes: 'QR sticker visible, permit active, approved fare card displayed.',
    });
  }

  if ((await Violation.countDocuments()) === 0) {
    await Violation.create({
      driver: driver3._id,
      vehicle: veh3._id,
      officer: police._id,
      type: 'EXPIRED_PERMIT',
      source: 'SYSTEM',
      fineAmount: 1000,
      status: 'OPEN',
      notes: 'Auto permit PRM-RTO-SHV-103 expired; blocked from passenger assignments.',
    });
  }

  if ((await AuditLog.countDocuments()) === 0) {
    await AuditLog.create({
      actor: admin._id,
      actorRole: 'ADMIN',
      action: 'DEMO_SEED_COMPLETED',
      entityType: 'SYSTEM',
      details: { farePerKm: 40, commissionPerKm: 3, route: 'Shivamogga City Bus Stand -> Kuvempu University' },
    });
  }

  console.log('\n[Seed] Fictional Shivamogga demo data ready!');
  console.log('Demo Accounts (all passwords: Password@123):');
  console.log('  PASSENGER : passenger@shivamoggaauto.demo');
  console.log('  DRIVER 1  : driver1@shivamoggaauto.demo (APPROVED & ONLINE)');
  console.log('  DRIVER 2  : driver2@shivamoggaauto.demo (PENDING approval)');
  console.log('  DRIVER 3  : driver3@shivamoggaauto.demo (EXPIRED licence/permit)');
  console.log('  POLICE    : police@shivamoggaauto.demo');
  console.log('  ADMIN     : admin@shivamoggaauto.demo');
  console.log('  DEMO QR   : SVMG-QR-DEMO2026VERIFIED\n');

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('[Seed] Error:', err);
  process.exit(1);
});
