import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Car,
  FileBadge,
  Power,
  Clock,
  Upload,
  Play,
  Flag,
  XCircle,
  Navigation,
  ExternalLink,
} from 'lucide-react';
import api from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';

export default function DriverDashboard() {
  const [driver, setDriver] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [permits, setPermits] = useState([]);
  const [fareConfig, setFareConfig] = useState(null);
  const [trips, setTrips] = useState([]);
  const [commSummary, setCommSummary] = useState(null);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const [profileForm, setProfileForm] = useState({ licenceNumber: '', licenceExpiry: '' });
  const [vehicleForm, setVehicleForm] = useState({
    registrationNumber: '',
    type: 'AUTO_RICKSHAW',
    model: 'Bajaj RE Compact CNG',
    year: 2024,
    permitNumber: '',
    permitExpiry: '',
  });
  const [docType, setDocType] = useState('LICENCE');
  const [docFile, setDocFile] = useState(null);
  const [vehDocType, setVehDocType] = useState('RC');
  const [vehDocId, setVehDocId] = useState('');
  const [vehDocFile, setVehDocFile] = useState(null);
  const [issueText, setIssueText] = useState('');
  const [gpsTracking, setGpsTracking] = useState(false);
  const watchIdRef = useRef(null);
  const lastSentRef = useRef(0);

  async function loadAll() {
    try {
      const [dRes, vRes, tRes, cRes] = await Promise.all([
        api.get('/drivers/me'),
        api.get('/vehicles/me'),
        api.get('/trips/assigned'),
        api.get('/commissions/driver/summary'),
      ]);
      setDriver(dRes.data.driver);
      setDocuments(dRes.data.documents || []);
      setPermits(dRes.data.permits || []);
      setFareConfig(dRes.data.fareConfig);
      setVehicles(vRes.data.vehicles || []);
      setTrips(tRes.data.trips || []);
      setCommSummary(cRes.data);
      if (dRes.data.driver) {
        setProfileForm({
          licenceNumber: dRes.data.driver.licenceNumber || '',
          licenceExpiry: dRes.data.driver.licenceExpiry ? dRes.data.driver.licenceExpiry.slice(0, 10) : '',
        });
      }
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to load driver data.' });
    }
  }

  useEffect(() => {
    loadAll();
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  async function pushLocation(lat, lng, isDemoLocation = false) {
    try {
      const { data } = await api.put('/drivers/location', { lat, lng, isDemoLocation });
      setDriver((prev) =>
        prev
          ? {
              ...prev,
              lastKnownLat: data.location.lat,
              lastKnownLng: data.location.lng,
              lastLocationUpdatedAt: data.location.updatedAt,
              isDemoLocation: data.location.isDemoLocation,
            }
          : prev
      );
      setNotice({
        type: 'ok',
        text: isDemoLocation
          ? `Demo GPS location saved (${data.location.lat.toFixed(4)}, ${data.location.lng.toFixed(4)}).`
          : `Live GPS location updated (${data.location.lat.toFixed(4)}, ${data.location.lng.toFixed(4)}).`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to update GPS location.' });
    }
  }

  function shareLiveGpsOnce() {
    if (!navigator.geolocation) {
      setNotice({ type: 'error', text: 'Geolocation is not supported by this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => pushLocation(pos.coords.latitude, pos.coords.longitude, false),
      () =>
        setNotice({
          type: 'error',
          text: 'GPS permission denied or unavailable. Enable location access in your browser.',
        }),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function toggleLiveTracking() {
    if (gpsTracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsTracking(false);
      setNotice({ type: 'ok', text: 'Live GPS tracking stopped.' });
      return;
    }
    if (!navigator.geolocation) {
      setNotice({ type: 'error', text: 'Geolocation is not supported by this browser.' });
      return;
    }
    setGpsTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentRef.current >= 8000) {
          lastSentRef.current = now;
          pushLocation(pos.coords.latitude, pos.coords.longitude, false);
        }
      },
      () => {
        setGpsTracking(false);
        setNotice({ type: 'error', text: 'Could not read live GPS. Permission denied or unavailable.' });
      },
      { enableHighAccuracy: true }
    );
  }

  async function saveProfile(e) {
    e.preventDefault();
    try {
      await api.post('/drivers/profile', profileForm);
      setNotice({ type: 'ok', text: 'Driver profile saved and submitted for Traffic Police verification.' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to save profile.' });
    }
  }

  async function uploadDoc(e) {
    e.preventDefault();
    if (!docFile) return;
    try {
      const fd = new FormData();
      fd.append('docType', docType);
      fd.append('file', docFile);
      await api.post('/drivers/documents', fd);
      setNotice({ type: 'ok', text: `${docType} document uploaded.` });
      setDocFile(null);
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Upload failed.' });
    }
  }

  async function uploadVehicleDoc(e) {
    e.preventDefault();
    const targetId = vehDocId || vehicles[0]?._id;
    if (!targetId || !vehDocFile) return;
    try {
      const fd = new FormData();
      fd.append('docType', vehDocType);
      fd.append('file', vehDocFile);
      await api.post(`/vehicles/${targetId}/documents`, fd);
      setNotice({ type: 'ok', text: `Vehicle ${vehDocType} document uploaded.` });
      setVehDocFile(null);
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Vehicle document upload failed.' });
    }
  }

  async function registerVehicle(e) {
    e.preventDefault();
    try {
      await api.post('/vehicles', vehicleForm);
      setNotice({ type: 'ok', text: 'Vehicle and RTO permit registered for Police verification.' });
      setVehicleForm({
        registrationNumber: '',
        type: 'AUTO_RICKSHAW',
        model: 'Bajaj RE Compact CNG',
        year: 2024,
        permitNumber: '',
        permitExpiry: '',
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to register vehicle.' });
    }
  }

  async function toggleOnline() {
    if (!driver) return;
    try {
      await api.put('/drivers/availability', { isAvailable: !driver.isAvailable });
      setNotice({
        type: 'ok',
        text: !driver.isAvailable ? 'You are now ONLINE and eligible for verified bookings.' : 'You are now OFFLINE.',
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Cannot change availability.' });
    }
  }

  async function submitOperationalIssue(e) {
    e.preventDefault();
    if (issueText.trim().length < 5) return;
    try {
      const { data } = await api.post('/drivers/issues', { description: issueText.trim() });
      setNotice({ type: 'ok', text: `Operational issue ${data.issue.complaintCode} reported to Traffic Police.` });
      setIssueText('');
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Could not report operational issue.' });
    }
  }

  async function tripAction(tripId, action) {
    try {
      const { data } = await api.patch(`/trips/${tripId}/${action}`);
      if (data?.trip) {
        setTrips((prev) =>
          prev.map((t) => (t._id === tripId ? { ...t, ...data.trip, passenger: t.passenger, vehicle: t.vehicle } : t))
        );
      }
      setNotice({ type: 'ok', text: `Trip ${action} successful.` });
      loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || `Action ${action} failed.` });
    }
  }

  const limitHours = fareConfig?.nightDutyLimitHours ?? 6;
  const nightPct = Math.min(100, Math.round(((driver?.nightDutyHoursToday || 0) / limitHours) * 100));
  const licenceExpired = driver && new Date(driver.licenceExpiry) < new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Driver Dashboard</h1>
          <p className="text-sm text-slate-600">
            Official locked tariff: <strong>Base ₹{Number(fareConfig?.baseFare ?? 0).toFixed(2)} + ₹{Number(fareConfig?.ratePerKm ?? 40).toFixed(2)}/km</strong>{' '}
            • Govt Commission: <strong>{fareConfig?.commissionPercent ?? 3}%</strong> (drivers cannot edit fares)
          </p>
        </div>
        {driver && (
          <button
            type="button"
            onClick={toggleOnline}
            className={`inline-flex items-center gap-2 font-bold px-5 py-2.5 rounded-xl transition ${
              driver.isAvailable
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-yellow-400'
            }`}
          >
            <Power className="w-4 h-4" />
            {driver.isAvailable ? 'ONLINE (Accepting Rides)' : 'OFFLINE — Go Online'}
          </button>
        )}
      </div>

      {notice.text && (
        <div
          className={`flex items-start gap-2 p-3.5 rounded-xl border text-sm ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Status + Night-Duty Limit Cards */}
      {driver && (
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
            <div className="text-xs text-slate-500 font-semibold uppercase">Approval & Govt Status</div>
            <div className="font-mono font-bold text-slate-900">{driver.driverCode}</div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge status={driver.approvalStatus} />
              <StatusBadge status={driver.govtVerificationStatus} />
            </div>
            {licenceExpired && (
              <div className="text-xs text-red-700 font-semibold pt-1">
                ⚠ Driving licence EXPIRED — bookings blocked!
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="text-xs text-slate-500 font-semibold uppercase flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Night-Duty Limit
            </div>
            <div className="text-lg font-extrabold">
              {driver.nightDutyHoursToday || 0} / {limitHours} hrs
            </div>
            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full ${nightPct >= 100 ? 'bg-red-600' : nightPct >= 75 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                style={{ width: `${nightPct}%` }}
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
            <div className="text-xs text-slate-500 font-semibold uppercase flex items-center gap-1">
              <FileBadge className="w-3.5 h-3.5" /> Permit Notifications
            </div>
            {permits.length === 0 ? (
              <div className="text-xs text-slate-500">No permit registered yet.</div>
            ) : (
              permits.map((p) => (
                <div key={p._id} className="flex items-center justify-between text-xs gap-2">
                  <span className="font-mono font-semibold">{p.permitNumber}</span>
                  <StatusBadge status={p.status} />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Live GPS Location Sharing Card */}
      {driver && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-base flex items-center gap-1.5 text-slate-900">
                <Navigation className="w-4 h-4 text-blue-700" />
                GPS Location Sharing
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  driver.isDemoLocation === false
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border-amber-200'
                }`}
              >
                {driver.isDemoLocation === false ? 'LIVE GPS' : 'DEMO GPS DATA'}
              </span>
            </div>
            <div className="text-xs font-mono text-slate-700">
              Lat: {Number(driver.lastKnownLat ?? 13.9301).toFixed(5)} • Lng:{' '}
              {Number(driver.lastKnownLng ?? 75.5681).toFixed(5)}
              {driver.lastLocationUpdatedAt && (
                <span className="font-sans text-slate-500 ml-2">
                  Updated: {new Date(driver.lastLocationUpdatedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={shareLiveGpsOnce}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-2 rounded-xl"
            >
              <Navigation className="w-3.5 h-3.5" /> Share My Live GPS
            </button>
            <button
              type="button"
              onClick={toggleLiveTracking}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl ${
                gpsTracking
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-emerald-700 hover:bg-emerald-800 text-white'
              }`}
            >
              {gpsTracking ? 'Stop Live Tracking' : 'Start Live Tracking'}
            </button>
            <a
              href={`https://www.google.com/maps?q=${Number(driver.lastKnownLat ?? 13.9301)},${Number(driver.lastKnownLng ?? 75.5681)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 border text-slate-800 px-3 py-2 rounded-xl"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Map
            </a>
          </div>
        </div>
      )}

      {/* Driver Earnings Summary (3% Govt Commission) */}
      {commSummary?.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div className="text-xs text-slate-500">Completed Rides</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{commSummary.summary.completedRides}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div className="text-xs text-slate-500">Total Ride Fare</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">₹{Number(commSummary.summary.totalRideFare || 0).toFixed(2)}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div className="text-xs text-slate-500">Govt Commission ({commSummary.summary.commissionPercent}%)</div>
            <div className="text-xl font-extrabold text-amber-700 mt-1">− ₹{Number(commSummary.summary.totalCommissionDeducted || 0).toFixed(2)}</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-sm">
            <div className="text-xs text-emerald-700 font-semibold">Driver Net Earnings</div>
            <div className="text-xl font-extrabold text-emerald-800 mt-1">₹{Number(commSummary.summary.totalDriverNetEarnings || 0).toFixed(2)}</div>
          </div>
        </div>
      )}

      {/* Assigned Trips */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="font-bold text-lg">Booking Requests & Trip History</h2>
        {trips.length === 0 ? (
          <p className="text-sm text-slate-500">No assigned trips yet.</p>
        ) : (
          <div className="space-y-3">
            {trips.map((t) => (
              <div key={t._id} className="border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="font-mono font-bold text-sm">{t.tripCode} — {t.passenger?.name}</div>
                  <StatusBadge status={t.status} />
                </div>
                <div className="text-sm text-slate-700">
                  {t.pickup?.label} → {t.destination?.label} ({t.distanceKm} km)
                </div>
                <div className="text-xs text-slate-600">
                  {t.status === 'CANCELLED' ? (
                    <span>Cancelled — <strong>₹0.00 commission</strong> (no charge on cancelled rides)</span>
                  ) : (
                    <>
                      Total Fare ({t.finalFare != null ? 'Final' : 'Est.'}):{' '}
                      <strong>₹{Number(t.finalFare ?? t.estimatedFare ?? 0).toFixed(2)}</strong> • Govt Commission ({t.commissionPercent ?? 3}%):{' '}
                      <strong>₹{Number(t.commissionAmount || 0).toFixed(2)}</strong> •{' '}
                      <strong className="text-emerald-700">Your Net: ₹{Number(t.driverNetAmount || 0).toFixed(2)}</strong>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {t.status === 'REQUESTED' && (
                    <>
                      <button onClick={() => tripAction(t._id, 'accept')} className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-700 text-white px-3 py-1.5 rounded-lg">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button onClick={() => tripAction(t._id, 'reject')} className="inline-flex items-center gap-1 text-xs font-semibold bg-red-600 text-white px-3 py-1.5 rounded-lg">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                  {t.status === 'ACCEPTED' && (
                    <button onClick={() => tripAction(t._id, 'start')} className="inline-flex items-center gap-1 text-xs font-semibold bg-indigo-700 text-white px-3 py-1.5 rounded-lg">
                      <Play className="w-3.5 h-3.5" /> Start Trip
                    </button>
                  )}
                  {t.status === 'STARTED' && (
                    <button onClick={() => tripAction(t._id, 'complete')} className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-700 text-white px-3 py-1.5 rounded-lg">
                      <Flag className="w-3.5 h-3.5" /> Complete Trip
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Onboarding Forms: Driver Profile, Documents & Vehicle */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
          <form onSubmit={saveProfile} className="space-y-3">
            <h2 className="font-bold text-lg">Driver Licence Profile</h2>
            <input
              required
              placeholder="Licence Number (e.g. KA14-2024-009988)"
              value={profileForm.licenceNumber}
              onChange={(e) => setProfileForm({ ...profileForm, licenceNumber: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div>
              <label className="block text-xs text-slate-500 mb-1">Licence Expiry Date</label>
              <input
                type="date"
                required
                value={profileForm.licenceExpiry}
                onChange={(e) => setProfileForm({ ...profileForm, licenceExpiry: e.target.value })}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="w-full bg-slate-950 text-white font-semibold py-2.5 rounded-xl text-sm">
              Save Driver Profile
            </button>
          </form>

          {driver && (
            <form onSubmit={submitOperationalIssue} className="space-y-3 border-t pt-4">
              <h3 className="font-bold text-sm">Report Operational Issue to Traffic Police</h3>
              <textarea
                rows={2}
                required
                minLength={5}
                value={issueText}
                onChange={(e) => setIssueText(e.target.value)}
                placeholder="Report traffic block, stand issue, breakdown, or passenger dispute..."
                className="w-full rounded-xl border px-3 py-2 text-xs"
              />
              <button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white font-semibold px-4 py-2 rounded-xl text-xs">
                Submit Issue
              </button>
            </form>
          )}

          {driver && (
            <form onSubmit={uploadDoc} className="space-y-3 border-t pt-4">
              <h3 className="font-bold text-sm flex items-center gap-1.5"><Upload className="w-4 h-4" /> Upload Photo / Licence Doc</h3>
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
                <option value="PHOTO">Driver Photo</option>
                <option value="LICENCE">Driving Licence</option>
                <option value="ID_PROOF">Government ID Proof</option>
                <option value="BADGE">Auto Badge</option>
              </select>
              <input type="file" accept="image/*,.pdf" required onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="text-xs" />
              <button type="submit" className="bg-emerald-700 text-white font-semibold px-4 py-2 rounded-xl text-sm">
                Upload Document
              </button>
              {documents.length > 0 && (
                <div className="text-xs text-slate-600 space-y-1">
                  {documents.map((d) => (
                    <div key={d._id}>{d.docType}: {d.fileName} ({d.status})</div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <form onSubmit={registerVehicle} className="space-y-3">
            <h2 className="font-bold text-lg flex items-center gap-2"><Car className="w-5 h-5" /> Register Vehicle & Permit</h2>
            <input
              required
              placeholder="Vehicle Reg No. (e.g. KA-14-D-5511)"
              value={vehicleForm.registrationNumber}
              onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNumber: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select value={vehicleForm.type} onChange={(e) => setVehicleForm({ ...vehicleForm, type: e.target.value })} className="rounded-xl border px-3 py-2 text-sm">
                <option value="AUTO_RICKSHAW">Auto Rickshaw</option>
                <option value="E_AUTO">E-Auto</option>
              </select>
              <input
                required
                placeholder="Model"
                value={vehicleForm.model}
                onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                className="rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <input
              required
              placeholder="RTO Permit Number (e.g. PRM-RTO-SHV-205)"
              value={vehicleForm.permitNumber}
              onChange={(e) => setVehicleForm({ ...vehicleForm, permitNumber: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div>
              <label className="block text-xs text-slate-500 mb-1">Permit Expiry Date</label>
              <input
                type="date"
                required
                value={vehicleForm.permitExpiry}
                onChange={(e) => setVehicleForm({ ...vehicleForm, permitExpiry: e.target.value })}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="w-full bg-slate-950 text-white font-semibold py-2.5 rounded-xl text-sm">
              Register Vehicle & Permit
            </button>
          </form>

          {vehicles.length > 0 && (
            <div className="border-t pt-3 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-500">Registered Vehicles</h3>
              {vehicles.map((v) => (
                <div key={v._id} className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-lg border">
                  <div>
                    <div className="font-mono font-bold">{v.registrationNumber}</div>
                    <div className="text-slate-500">
                      {v.model} • {v.vehicleCode} • Docs: {v.documents?.length || 0}
                    </div>
                  </div>
                  <StatusBadge status={v.approvalStatus} />
                </div>
              ))}
              <form onSubmit={uploadVehicleDoc} className="space-y-2 border-t pt-3">
                <h4 className="text-xs font-bold flex items-center gap-1"><Upload className="w-3.5 h-3.5" /> Upload Vehicle Document</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select value={vehDocId || vehicles[0]._id} onChange={(e) => setVehDocId(e.target.value)} className="rounded-lg border px-2 py-1.5 text-xs">
                    {vehicles.map((v) => <option key={v._id} value={v._id}>{v.registrationNumber}</option>)}
                  </select>
                  <select value={vehDocType} onChange={(e) => setVehDocType(e.target.value)} className="rounded-lg border px-2 py-1.5 text-xs">
                    <option value="RC">RC Book</option>
                    <option value="PERMIT">RTO Permit</option>
                    <option value="INSURANCE">Insurance</option>
                    <option value="FITNESS">Fitness Cert</option>
                  </select>
                </div>
                <input type="file" accept="image/*,.pdf" required onChange={(e) => setVehDocFile(e.target.files?.[0] || null)} className="text-xs" />
                <button type="submit" className="bg-emerald-700 text-white font-semibold px-3 py-1.5 rounded-lg text-xs">
                  Upload Vehicle Doc
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
