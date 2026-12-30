const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

const {
  getActiveFare,
  getFareHistory,
  updateActiveFare,
  getStands,
  getPlaces,
  calculateFare,
  getPublicHighlights,
} = require('../controllers/fareController');
const { getCommissionReports, getDriverCommissionSummary } = require('../controllers/commissionController');

const {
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
} = require('../controllers/driverVehicleController');

const {
  getGpsInfo,
  searchDestinationPlaces,
  estimateBooking,
  createBooking,
  getMyBookings,
  getMyTrips,
  getAssignedTrips,
  getTripById,
  getTripLocation,
  acceptTrip,
  rejectTrip,
  startTrip,
  completeTrip,
  cancelTrip,
  getReceipt,
  triggerGpsAlert,
} = require('../controllers/bookingTripController');

const { getQRConfig, generateTripQR, getTripQR, verifyQRToken } = require('../controllers/qrController');

const {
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
} = require('../controllers/safetyController');

const {
  getPoliceDashboard,
  getAnalytics,
  listInspections,
  createInspection,
  listViolations,
  createViolation,
  updateViolation,
  listUsers,
  updateUserStatus,
  listAuditLogs,
} = require('../controllers/policeAdminController');

const router = express.Router();

// Public fare, stands, places, and QR verification (token-only, sanitized output)
router.get('/fares/active', getActiveFare);
router.post('/fares/calculate', calculateFare);
router.get('/fares/history', protect, authorize('POLICE', 'ADMIN'), getFareHistory);
router.put('/fares/active', protect, authorize('POLICE', 'ADMIN'), updateActiveFare);
router.get('/commissions/reports', protect, authorize('ADMIN', 'POLICE'), getCommissionReports);
router.get('/commissions/driver/summary', protect, authorize('DRIVER'), getDriverCommissionSummary);
router.get('/stands', getStands);
router.get('/places', getPlaces);
router.get('/public/highlights', getPublicHighlights);

// Driver routes
router.post('/drivers/profile', protect, authorize('DRIVER'), upsertDriverProfile);
router.get('/drivers/me', protect, authorize('DRIVER'), getMyDriver);
router.put('/drivers/availability', protect, authorize('DRIVER'), toggleAvailability);
router.put('/drivers/location', protect, authorize('DRIVER'), updateDriverLocation);
router.post('/drivers/documents', protect, authorize('DRIVER'), upload.single('file'), uploadDriverDocument);
router.post('/drivers/issues', protect, authorize('DRIVER'), reportDriverIssue);
router.get('/drivers', protect, authorize('POLICE', 'ADMIN'), listDrivers);
router.patch('/drivers/:id/status', protect, authorize('POLICE', 'ADMIN'), updateDriverStatus);

// Vehicle & permit routes
router.post('/vehicles', protect, authorize('DRIVER'), createVehicle);
router.get('/vehicles/me', protect, authorize('DRIVER'), getMyVehicles);
router.post('/vehicles/:id/documents', protect, authorize('DRIVER'), upload.single('file'), uploadVehicleDocument);
router.get('/vehicles', protect, authorize('POLICE', 'ADMIN'), listVehicles);
router.patch('/vehicles/:id/status', protect, authorize('POLICE', 'ADMIN'), updateVehicleStatus);
router.get('/permits', protect, authorize('POLICE', 'ADMIN'), listPermits);
router.patch('/permits/:id', protect, authorize('POLICE', 'ADMIN'), updatePermit);

// Booking & Trip routes
router.post('/bookings/gps-info', protect, getGpsInfo);
router.get('/places/search', protect, searchDestinationPlaces);
router.post('/bookings/estimate', protect, estimateBooking);
router.post('/bookings', protect, authorize('PASSENGER'), createBooking);
router.get('/bookings/my', protect, authorize('PASSENGER'), getMyBookings);

router.get('/trips/my', protect, authorize('PASSENGER'), getMyTrips);
router.get('/trips/assigned', protect, authorize('DRIVER'), getAssignedTrips);
router.get('/trips/:id', protect, getTripById);
router.get('/trips/:id/location', protect, getTripLocation);
router.patch('/trips/:id/accept', protect, authorize('DRIVER', 'POLICE', 'ADMIN'), acceptTrip);
router.patch('/trips/:id/reject', protect, authorize('DRIVER', 'POLICE', 'ADMIN'), rejectTrip);
router.patch('/trips/:id/start', protect, authorize('DRIVER', 'POLICE', 'ADMIN'), startTrip);
router.patch('/trips/:id/complete', protect, authorize('DRIVER', 'POLICE', 'ADMIN'), completeTrip);
router.patch('/trips/:id/cancel', protect, cancelTrip);
router.get('/trips/:id/receipt', protect, getReceipt);
router.post('/trips/:id/gps-alert', protect, triggerGpsAlert);

// QR Verification (SCAN → VERIFY → TRAVEL)
router.get('/qr/config', getQRConfig);
router.post('/qr/report-mismatch', reportQRMismatch);
router.post('/qr/generate/:tripId', protect, generateTripQR);
router.get('/qr/trip/:tripId', protect, getTripQR);
router.get('/qr/verify/:token', verifyQRToken);

// Ratings
router.post('/ratings', protect, authorize('PASSENGER'), createRating);
router.get('/ratings/trip/:tripId', protect, getTripRating);

// Complaints
router.post('/complaints', protect, authorize('PASSENGER'), createComplaint);
router.post('/complaints/:id/evidence', protect, upload.single('file'), uploadComplaintEvidence);
router.get('/complaints/my', protect, authorize('PASSENGER'), getMyComplaints);
router.get('/complaints', protect, authorize('POLICE', 'ADMIN'), listComplaints);
router.patch('/complaints/:id', protect, authorize('POLICE', 'ADMIN'), updateComplaint);
router.post('/complaints/:id/remarks', protect, authorize('POLICE', 'ADMIN'), addRemark);

// Police & Admin dashboards, inspections, violations, users & audit logs
router.get('/police/dashboard', protect, authorize('POLICE', 'ADMIN'), getPoliceDashboard);
router.get('/police/analytics', protect, authorize('POLICE', 'ADMIN'), getAnalytics);

router.get('/inspections', protect, authorize('POLICE', 'ADMIN'), listInspections);
router.post('/inspections', protect, authorize('POLICE', 'ADMIN'), createInspection);

router.get('/violations', protect, authorize('POLICE', 'ADMIN'), listViolations);
router.post('/violations', protect, authorize('POLICE', 'ADMIN'), createViolation);
router.patch('/violations/:id', protect, authorize('POLICE', 'ADMIN'), updateViolation);

router.get('/admin/users', protect, authorize('ADMIN', 'POLICE'), listUsers);
router.patch('/admin/users/:id', protect, authorize('ADMIN'), updateUserStatus);
router.get('/admin/audit-logs', protect, authorize('POLICE', 'ADMIN'), listAuditLogs);

module.exports = router;
