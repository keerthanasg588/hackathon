import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  IndianRupee,
  RefreshCw,
} from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function PoliceDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('overview'); // overview | drivers | vehicles | permits | fares | complaints | violations | audit | users
  const [metrics, setMetrics] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [permits, setPermits] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [violations, setViolations] = useState([]);
  const [inspections, setInspections] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const [fareForm, setFareForm] = useState({
    ratePerKm: 40,
    commissionPerKm: 3,
    baseFare: 0,
    nightDutyLimitHours: 6,
    notes: '',
  });
  const [inspForm, setInspForm] = useState({ vehicleId: '', driverId: '', result: 'PASSED', notes: '' });
  const [vioForm, setVioForm] = useState({ driverId: '', vehicleId: '', type: 'OVERCHARGING', fineAmount: 500, notes: '' });
  const [cmpRemarks, setCmpRemarks] = useState({});
  const [refreshing, setRefreshing] = useState(false);

  async function loadAll() {
    setRefreshing(true);
    try {
      const [mRes, aRes, dRes, vRes, pRes, cRes, vioRes, iRes, lRes, uRes] = await Promise.all([
        api.get('/police/dashboard'),
        api.get('/police/analytics'),
        api.get('/drivers'),
        api.get('/vehicles'),
        api.get('/permits'),
        api.get('/complaints'),
        api.get('/violations'),
        api.get('/inspections'),
        api.get('/admin/audit-logs'),
        api.get('/admin/users'),
      ]);
      setMetrics(mRes.data.metrics);
      if (mRes.data.fareConfig) {
        setFareForm({
          ratePerKm: mRes.data.fareConfig.ratePerKm,
          commissionPerKm: mRes.data.fareConfig.commissionPerKm,
          baseFare: mRes.data.fareConfig.baseFare || 0,
          nightDutyLimitHours: mRes.data.fareConfig.nightDutyLimitHours || 6,
          notes: mRes.data.fareConfig.notes || '',
        });
      }
      setAnalytics(aRes.data.analytics);
      setDrivers(dRes.data.drivers || []);
      setVehicles(vRes.data.vehicles || []);
      setPermits(pRes.data.permits || []);
      setComplaints(cRes.data.complaints || []);
      setViolations(vioRes.data.violations || []);
      setInspections(iRes.data.inspections || []);
      setAuditLogs(lRes.data.logs || []);
      setUsers(uRes.data.users || []);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to load Police dashboard.' });
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function actDriver(id, approvalStatus) {
    try {
      await api.patch(`/drivers/${id}/status`, { approvalStatus });
      setNotice({ type: 'ok', text: `Driver status updated to ${approvalStatus}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Update failed.' });
    }
  }

  async function actVehicle(id, approvalStatus) {
    try {
      await api.patch(`/vehicles/${id}/status`, { approvalStatus });
      setNotice({ type: 'ok', text: `Vehicle status updated to ${approvalStatus}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Update failed.' });
    }
  }

  async function saveFare(e) {
    e.preventDefault();
    try {
      await api.put('/fares/active', fareForm);
      setNotice({ type: 'ok', text: 'Approved fare, commission, and night-duty limit updated in MongoDB Atlas!' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Fare update failed.' });
    }
  }

  async function updateComplaintStatus(id, status) {
    try {
      const customNote = (cmpRemarks[id] || '').trim();
      const resolution = status === 'RESOLVED' ? (customNote || 'Reviewed and resolved by Traffic Police.') : undefined;
      await api.patch(`/complaints/${id}`, { status, resolution, remark: customNote || `Status set to ${status}` });
      setCmpRemarks((prev) => ({ ...prev, [id]: '' }));
      setNotice({ type: 'ok', text: `Complaint moved to ${status}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to update complaint.' });
    }
  }

  async function updatePermitStatus(id, status) {
    try {
      const payload =
        status === 'ACTIVE'
          ? { status: 'ACTIVE', validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString() }
          : { status };
      await api.patch(`/permits/${id}`, payload);
      setNotice({ type: 'ok', text: status === 'ACTIVE' ? 'Permit renewed for 1 year.' : `Permit set to ${status}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Permit update failed.' });
    }
  }

  async function updateViolationStatus(id, status) {
    try {
      await api.patch(`/violations/${id}`, { status });
      setNotice({ type: 'ok', text: `Violation marked ${status}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Violation update failed.' });
    }
  }

  async function submitInspection(e) {
    e.preventDefault();
    try {
      await api.post('/inspections', inspForm);
      setNotice({ type: 'ok', text: 'Inspection recorded.' });
      setInspForm({ vehicleId: '', driverId: '', result: 'PASSED', notes: '' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to log inspection.' });
    }
  }

  async function submitViolation(e) {
    e.preventDefault();
    try {
      await api.post('/violations', vioForm);
      setNotice({ type: 'ok', text: 'Violation recorded.' });
      setVioForm({ driverId: '', vehicleId: '', type: 'OVERCHARGING', fineAmount: 500, notes: '' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to log violation.' });
    }
  }

  async function toggleUser(u) {
    try {
      await api.patch(`/admin/users/${u._id}`, { isActive: !u.isActive });
      setNotice({ type: 'ok', text: `User ${u.email} ${u.isActive ? 'deactivated' : 'reactivated'}.` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to update user.' });
    }
  }

  const tabs = [
    ['overview', 'Overview & Analytics'],
    ['drivers', `Drivers (${drivers.length})`],
    ['vehicles', `Vehicles (${vehicles.length})`],
    ['permits', `Permits (${permits.length})`],
    ['fares', 'Fares & Policy'],
    ['complaints', `Complaints (${complaints.length})`],
    ['violations', `Violations & Alerts (${violations.length})`],
    ['audit', 'Audit Log'],
    ...(user?.role === 'ADMIN' ? [['users', `Users (${users.length})`]] : []),
  ];

  const kpiList = metrics
    ? [
        ['Total Drivers', metrics.totalDrivers],
        ['Approved Drivers', metrics.approvedDrivers],
        ['Pending Drivers', metrics.pendingDrivers],
        ['Suspended / Expired', `${metrics.suspendedDrivers} / ${metrics.expiredDrivers}`],
        ['Total Vehicles', metrics.totalVehicles],
        ['Verified Vehicles', metrics.verifiedVehicles],
        ['Active / Available Autos', metrics.availableAutos],
        ['Bookings / Completed', `${metrics.totalBookings} / ${metrics.completedTrips}`],
        ['Open / Resolved Complaints', `${metrics.openComplaints} / ${metrics.resolvedComplaints}`],
        ['Permit Expiries', metrics.permitExpiries],
        ['Violations / GPS Alerts', `${metrics.violations} / ${metrics.gpsAlerts}`],
        ['Current Fare', `₹${metrics.currentFarePerKm}/km (₹${metrics.commissionPerKm} comm.)`],
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-700" />
            {user?.role === 'ADMIN' ? 'Admin & Traffic Police Command Center' : 'Traffic Police Dashboard'}
          </h1>
          <p className="text-sm text-slate-600">Approvals, RTO permits, standardized fares, complaints, GPS/SOS alerts & audit trail.</p>
        </div>
        <button onClick={loadAll} disabled={refreshing} className="inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-900 text-white px-4 py-2 rounded-xl disabled:opacity-60">
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === id ? 'bg-slate-950 text-yellow-400' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice.text && (
        <div
          className={`flex items-start gap-2 p-3 rounded-xl border text-sm ${
            notice.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5" /> : <AlertTriangle className="w-4 h-4 mt-0.5" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && metrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {kpiList.map(([label, val]) => (
              <div key={label} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">{val}</div>
              </div>
            ))}
          </div>

          {analytics && (
            <div className="grid lg:grid-cols-3 gap-4">
              <div className="bg-white border rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-sm">Revenue & Commission Summary</h3>
                <div className="text-sm space-y-1">
                  <div>Completed Trips: <strong>{analytics.revenue.trips}</strong></div>
                  <div>Gross Fare: <strong>₹{analytics.revenue.totalFare}</strong></div>
                  <div>Commission (₹{metrics.commissionPerKm}/km): <strong>₹{analytics.revenue.totalCommission}</strong></div>
                  <div className="text-emerald-700">Driver Net: <strong>₹{analytics.revenue.totalDriverNet}</strong></div>
                </div>
              </div>
              <div className="bg-white border rounded-2xl p-5 space-y-2">
                <h3 className="font-bold text-sm">Trips by Status</h3>
                {analytics.tripsByStatus.map((row) => (
                  <div key={row._id} className="flex justify-between text-xs">
                    <span>{row._id}</span>
                    <strong>{row.count}</strong>
                  </div>
                ))}
              </div>
              <div className="bg-white border rounded-2xl p-5 space-y-2">
                <h3 className="font-bold text-sm">Complaints by Category</h3>
                {analytics.complaintsByCategory.map((row) => (
                  <div key={row._id} className="flex justify-between text-xs">
                    <span>{row._id.replaceAll('_', ' ')}</span>
                    <strong>{row.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* DRIVERS */}
      {tab === 'drivers' && (
        <div className="space-y-3">
          {drivers.map((d) => (
            <div key={d._id} className="bg-white border rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3">
              <div className="space-y-0.5 text-sm">
                <div className="font-bold">{d.user?.name} <span className="font-mono text-xs text-slate-500">({d.driverCode})</span></div>
                <div className="text-xs text-slate-600">
                  Licence: <span className="font-mono">{d.licenceNumber}</span> • Expires: {new Date(d.licenceExpiry).toLocaleDateString()}
                  {d.licenceExpired && <span className="text-red-700 font-bold ml-1">[EXPIRED]</span>}
                </div>
                <div className="text-xs text-slate-500">Night duty today: {d.nightDutyHoursToday || 0} hrs</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={d.approvalStatus} />
                <button onClick={() => actDriver(d._id, 'APPROVED')} className="text-xs bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-semibold">Approve</button>
                <button onClick={() => actDriver(d._id, 'REJECTED')} className="text-xs bg-amber-600 text-white px-3 py-1.5 rounded-lg font-semibold">Reject</button>
                <button onClick={() => actDriver(d._id, 'SUSPENDED')} className="text-xs bg-red-700 text-white px-3 py-1.5 rounded-lg font-semibold">Suspend</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VEHICLES */}
      {tab === 'vehicles' && (
        <div className="space-y-3">
          {vehicles.map((v) => (
            <div key={v._id} className="bg-white border rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3">
              <div className="text-sm">
                <div className="font-mono font-bold">{v.registrationNumber} <span className="text-xs text-slate-500">({v.vehicleCode})</span></div>
                <div className="text-xs text-slate-600">{v.model} • {v.type} • Driver: {v.driver?.user?.name}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={v.approvalStatus} />
                <button onClick={() => actVehicle(v._id, 'APPROVED')} className="text-xs bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-semibold">Approve</button>
                <button onClick={() => actVehicle(v._id, 'SUSPENDED')} className="text-xs bg-red-700 text-white px-3 py-1.5 rounded-lg font-semibold">Suspend</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PERMITS */}
      {tab === 'permits' && (
        <div className="space-y-3">
          {permits.map((p) => (
            <div key={p._id} className="bg-white border rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3 text-sm">
              <div>
                <div className="font-mono font-bold">{p.permitNumber}</div>
                <div className="text-xs text-slate-600">
                  {p.vehicle?.registrationNumber} • Driver: {p.driver?.user?.name} • Valid until: {new Date(p.validUntil).toLocaleDateString()}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={p.status} />
                <button onClick={() => updatePermitStatus(p._id, 'ACTIVE')} className="text-xs bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                  Renew +1 Year
                </button>
                <button onClick={() => updatePermitStatus(p._id, 'SUSPENDED')} className="text-xs bg-red-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                  Suspend
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* FARES & POLICY */}
      {tab === 'fares' && (
        <form onSubmit={saveFare} className="max-w-xl bg-white border rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="font-bold text-lg flex items-center gap-2"><IndianRupee className="w-5 h-5" /> Approved Fare, Commission & Night-Duty Config</h2>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block font-medium mb-1">Approved Fare (₹/km)</label>
              <input type="number" required value={fareForm.ratePerKm} onChange={(e) => setFareForm({ ...fareForm, ratePerKm: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Commission (₹/km)</label>
              <input type="number" required value={fareForm.commissionPerKm} onChange={(e) => setFareForm({ ...fareForm, commissionPerKm: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Base Fare (₹)</label>
              <input type="number" value={fareForm.baseFare} onChange={(e) => setFareForm({ ...fareForm, baseFare: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Night-Duty Limit (hrs)</label>
              <input type="number" required value={fareForm.nightDutyLimitHours} onChange={(e) => setFareForm({ ...fareForm, nightDutyLimitHours: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Driver net earnings per km: <strong>₹{Number(fareForm.ratePerKm) - Number(fareForm.commissionPerKm)}/km</strong>
          </p>
          <input value={fareForm.notes} onChange={(e) => setFareForm({ ...fareForm, notes: e.target.value })} placeholder="Official order / note" className="w-full rounded-xl border px-3 py-2 text-sm" />
          <button type="submit" className="bg-slate-950 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">
            Save to MongoDB Atlas
          </button>
        </form>
      )}

      {/* COMPLAINTS */}
      {tab === 'complaints' && (
        <div className="space-y-3">
          {complaints.map((c) => (
            <div key={c._id} className="bg-white border rounded-2xl p-4 space-y-2 text-sm">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="font-mono font-bold">{c.complaintCode} — {c.category.replaceAll('_', ' ')}</div>
                <StatusBadge status={c.status} />
              </div>
              <p className="text-slate-700">{c.description}</p>
              <input
                type="text"
                value={cmpRemarks[c._id] || ''}
                onChange={(e) => setCmpRemarks((prev) => ({ ...prev, [c._id]: e.target.value }))}
                placeholder="Officer remark / resolution note (optional)"
                className="w-full rounded-lg border px-3 py-1.5 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => updateComplaintStatus(c._id, 'IN_REVIEW')} className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg">In Review</button>
                <button onClick={() => updateComplaintStatus(c._id, 'RESOLVED')} className="text-xs bg-emerald-700 text-white px-3 py-1.5 rounded-lg">Resolve</button>
                <button onClick={() => updateComplaintStatus(c._id, 'REJECTED')} className="text-xs bg-red-600 text-white px-3 py-1.5 rounded-lg">Reject</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIOLATIONS, GPS ALERTS & INSPECTIONS */}
      {tab === 'violations' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-4">
            <form onSubmit={submitViolation} className="bg-white border rounded-2xl p-5 space-y-3 text-sm">
              <h3 className="font-bold">Record Violation</h3>
              <select required value={vioForm.driverId} onChange={(e) => setVioForm({ ...vioForm, driverId: e.target.value })} className="w-full rounded-xl border px-3 py-2">
                <option value="">Select Driver</option>
                {drivers.map((d) => <option key={d._id} value={d._id}>{d.driverCode} — {d.user?.name}</option>)}
              </select>
              <select value={vioForm.type} onChange={(e) => setVioForm({ ...vioForm, type: e.target.value })} className="w-full rounded-xl border px-3 py-2">
                {['OVERCHARGING', 'EXPIRED_PERMIT', 'EXPIRED_LICENCE', 'NO_QR', 'NIGHT_DUTY_EXCEEDED', 'OTHER'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input type="number" value={vioForm.fineAmount} onChange={(e) => setVioForm({ ...vioForm, fineAmount: e.target.value })} placeholder="Fine (₹)" className="w-full rounded-xl border px-3 py-2" />
              <input value={vioForm.notes} onChange={(e) => setVioForm({ ...vioForm, notes: e.target.value })} placeholder="Notes" className="w-full rounded-xl border px-3 py-2" />
              <button type="submit" className="bg-red-700 text-white font-semibold px-4 py-2 rounded-xl text-xs">Log Violation</button>
            </form>

            <form onSubmit={submitInspection} className="bg-white border rounded-2xl p-5 space-y-3 text-sm">
              <h3 className="font-bold">Record Vehicle Inspection</h3>
              <select required value={inspForm.driverId} onChange={(e) => setInspForm({ ...inspForm, driverId: e.target.value })} className="w-full rounded-xl border px-3 py-2">
                <option value="">Select Driver</option>
                {drivers.map((d) => <option key={d._id} value={d._id}>{d.driverCode} — {d.user?.name}</option>)}
              </select>
              <select required value={inspForm.vehicleId} onChange={(e) => setInspForm({ ...inspForm, vehicleId: e.target.value })} className="w-full rounded-xl border px-3 py-2">
                <option value="">Select Vehicle</option>
                {vehicles.map((v) => <option key={v._id} value={v._id}>{v.registrationNumber}</option>)}
              </select>
              <select value={inspForm.result} onChange={(e) => setInspForm({ ...inspForm, result: e.target.value })} className="w-full rounded-xl border px-3 py-2">
                <option value="PASSED">PASSED</option>
                <option value="WARNING">WARNING</option>
                <option value="FAILED">FAILED</option>
              </select>
              <input value={inspForm.notes} onChange={(e) => setInspForm({ ...inspForm, notes: e.target.value })} placeholder="Inspection notes" className="w-full rounded-xl border px-3 py-2" />
              <button type="submit" className="bg-slate-950 text-white font-semibold px-4 py-2 rounded-xl text-xs">Save Inspection</button>
            </form>
          </div>

          <div className="space-y-2">
            <h3 className="font-bold text-sm">Violations & Simulated GPS / SOS Alerts</h3>
            {violations.map((v) => (
              <div key={v._id} className={`border rounded-xl p-3.5 text-sm flex flex-wrap justify-between gap-2 ${v.source === 'SIMULATED_GPS_ALERT' ? 'bg-red-50 border-red-300' : 'bg-white'}`}>
                <div>
                  <div className="font-bold">{v.type.replaceAll('_', ' ')} <span className="text-xs font-normal text-slate-500">({v.source})</span></div>
                  <div className="text-xs text-slate-700">{v.notes} • Fine: ₹{v.fineAmount}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={v.status} />
                  {v.status !== 'PAID' && (
                    <button onClick={() => updateViolationStatus(v._id, 'PAID')} className="text-xs bg-emerald-700 text-white px-2.5 py-1 rounded-lg">
                      Mark Paid
                    </button>
                  )}
                  {v.status !== 'DISMISSED' && (
                    <button onClick={() => updateViolationStatus(v._id, 'DISMISSED')} className="text-xs bg-slate-200 text-slate-800 px-2.5 py-1 rounded-lg">
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="font-bold text-sm">Recent Inspections ({inspections.length})</h3>
            {inspections.map((i) => (
              <div key={i._id} className="bg-white border rounded-xl p-3 text-xs flex justify-between">
                <span><strong>{i.vehicle?.registrationNumber}</strong> — {i.notes}</span>
                <StatusBadge status={i.result} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AUDIT LOG */}
      {tab === 'audit' && (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600 uppercase">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Role</th>
                <th className="p-3">Action</th>
                <th className="p-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {auditLogs.map((l) => (
                <tr key={l._id}>
                  <td className="p-3 font-mono">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="p-3">{l.actorRole}</td>
                  <td className="p-3 font-semibold">{l.action}</td>
                  <td className="p-3">{l.entityType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* USERS (ADMIN ONLY) */}
      {tab === 'users' && user?.role === 'ADMIN' && (
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u._id} className="bg-white border rounded-xl p-3.5 flex flex-wrap justify-between items-center text-sm">
              <div>
                <strong>{u.name}</strong> <span className="text-xs text-slate-500">({u.email} • {u.role})</span>
              </div>
              {u._id === user?.id ? (
                <span className="text-xs text-slate-400 font-semibold">Current Admin</span>
              ) : (
                <button
                  onClick={() => toggleUser(u)}
                  className={`text-xs font-semibold px-3 py-1 rounded-lg ${u.isActive ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}
                >
                  {u.isActive ? 'Deactivate' : 'Activate'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
