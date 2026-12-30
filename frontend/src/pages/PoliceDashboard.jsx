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
  const [fareHistory, setFareHistory] = useState([]);
  const [commPeriod, setCommPeriod] = useState('daily');
  const [commReport, setCommReport] = useState(null);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const [fareForm, setFareForm] = useState({
    baseFare: 0,
    ratePerKm: 40,
    waitingRatePerMin: 0,
    commissionPercent: 3,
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
      const [mRes, aRes, dRes, vRes, pRes, cRes, vioRes, iRes, lRes, uRes, rptRes, fhRes] = await Promise.all([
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
        api.get(`/commissions/reports?period=${commPeriod}`),
        api.get('/fares/history').catch(() => ({ data: { history: [] } })),
      ]);
      setMetrics(mRes.data.metrics);
      if (mRes.data.fareConfig) {
        setFareForm({
          baseFare: mRes.data.fareConfig.baseFare || 0,
          ratePerKm: mRes.data.fareConfig.ratePerKm,
          waitingRatePerMin: mRes.data.fareConfig.waitingRatePerMin || 0,
          commissionPercent: mRes.data.fareConfig.commissionPercent ?? 3,
          nightDutyLimitHours: mRes.data.fareConfig.nightDutyLimitHours || 6,
          notes: mRes.data.fareConfig.notes || '',
        });
      }
      setCommReport(rptRes.data);
      setAnalytics(aRes.data.analytics);
      setDrivers(dRes.data.drivers || []);
      setVehicles(vRes.data.vehicles || []);
      setPermits(pRes.data.permits || []);
      setComplaints(cRes.data.complaints || []);
      setViolations(vioRes.data.violations || []);
      setInspections(iRes.data.inspections || []);
      setAuditLogs(lRes.data.logs || []);
      setUsers(uRes.data.users || []);
      setFareHistory(fhRes.data.history || []);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to load Police dashboard.' });
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [commPeriod]);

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
    ['commissions', '3% Commission Reports'],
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
        ['Current Fare', `Base ₹${Number(metrics.baseFare || 0).toFixed(2)} + ₹${Number(metrics.currentFarePerKm || 0).toFixed(2)}/km (${metrics.commissionPercent ?? 3}%)`],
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
                  <div>Gross Fare: <strong>₹{Number(analytics.revenue.totalFare || 0).toFixed(2)}</strong></div>
                  <div>Govt Commission ({metrics.commissionPercent ?? 3}%): <strong>₹{Number(analytics.revenue.totalCommission || 0).toFixed(2)}</strong></div>
                  <div className="text-emerald-700">Driver Net: <strong>₹{Number(analytics.revenue.totalDriverNet || 0).toFixed(2)}</strong></div>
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
                <div className="font-bold flex flex-wrap items-center gap-2">
                  <span>{d.user?.name} <span className="font-mono text-xs text-slate-500">({d.driverCode})</span></span>
                  {d.repeatOffenderFlag && (
                    <span className="text-[10px] font-bold bg-red-100 text-red-800 border border-red-300 px-2 py-0.5 rounded-full">
                      ⚠ {d.complaintCount} Complaints ({d.overchargingCount} Fare)
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600">
                  Licence: <span className="font-mono">{d.licenceNumber}</span> • Expires: {new Date(d.licenceExpiry).toLocaleDateString()}
                  {d.licenceExpired && <span className="text-red-700 font-bold ml-1">[EXPIRED]</span>}
                </div>
                <div className="text-xs text-slate-500">Night duty today: {d.nightDutyHoursToday || 0} hrs</div>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 pt-0.5">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      d.isDemoLocation === false
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {d.isDemoLocation === false ? 'LIVE GPS' : 'DEMO GPS'}
                  </span>
                  <span className="font-mono text-[11px]">
                    {Number(d.lastKnownLat ?? 13.9301).toFixed(4)}, {Number(d.lastKnownLng ?? 75.5681).toFixed(4)}
                  </span>
                  <a
                    href={`https://www.google.com/maps?q=${Number(d.lastKnownLat ?? 13.9301)},${Number(d.lastKnownLng ?? 75.5681)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-700 font-semibold underline"
                  >
                    Open Map
                  </a>
                </div>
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
          <h2 className="font-bold text-lg flex items-center gap-2"><IndianRupee className="w-5 h-5" /> Approved Tariff & 3% Commission Policy</h2>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block font-medium mb-1">Approved Base Fare (₹)</label>
              <input type="number" step="0.01" min="0" required value={fareForm.baseFare} onChange={(e) => setFareForm({ ...fareForm, baseFare: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Per KM Rate (₹/km)</label>
              <input type="number" step="0.01" min="1" required value={fareForm.ratePerKm} onChange={(e) => setFareForm({ ...fareForm, ratePerKm: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Waiting Charge (₹/min)</label>
              <input type="number" step="0.01" min="0" value={fareForm.waitingRatePerMin} onChange={(e) => setFareForm({ ...fareForm, waitingRatePerMin: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Govt Commission (%)</label>
              <input type="number" step="0.01" min="0" max="100" required value={fareForm.commissionPercent} onChange={(e) => setFareForm({ ...fareForm, commissionPercent: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Night-Duty Limit (hrs)</label>
              <input type="number" min="1" max="12" required value={fareForm.nightDutyLimitHours} onChange={(e) => setFareForm({ ...fareForm, nightDutyLimitHours: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
            </div>
          </div>
          {(() => {
            const exFare = Number(fareForm.baseFare || 0) + 10 * Number(fareForm.ratePerKm || 0);
            const exComm = (exFare * Number(fareForm.commissionPercent || 0)) / 100;
            const exNet = exFare - exComm;
            return (
              <div className="bg-slate-50 border rounded-xl p-3 text-xs font-mono text-slate-700">
                10 km Preview: ₹{Number(fareForm.baseFare || 0).toFixed(2)} + (10 × ₹{Number(fareForm.ratePerKm || 0).toFixed(2)}) ={' '}
                <strong>₹{exFare.toFixed(2)}</strong> | {fareForm.commissionPercent}% Comm.: <strong>₹{exComm.toFixed(2)}</strong> | Driver Net:{' '}
                <strong className="text-emerald-700">₹{exNet.toFixed(2)}</strong>
              </div>
            );
          })()}
          <input value={fareForm.notes} onChange={(e) => setFareForm({ ...fareForm, notes: e.target.value })} placeholder="Official order / note" className="w-full rounded-xl border px-3 py-2 text-sm" />
          <button type="submit" className="bg-slate-950 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">
            Save to MongoDB Atlas
          </button>
        </form>
      )}
      {tab === 'fares' && fareHistory.length > 0 && (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <div className="px-4 py-3 border-b font-bold text-sm">Historical Fare Structures</div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600 uppercase">
              <tr>
                <th className="p-3">Effective From</th>
                <th className="p-3">Base</th>
                <th className="p-3">₹/km</th>
                <th className="p-3">Waiting/min</th>
                <th className="p-3">Comm. %</th>
                <th className="p-3">Status</th>
                <th className="p-3">Updated By</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {fareHistory.map((fh) => (
                <tr key={fh._id}>
                  <td className="p-3 font-mono">{new Date(fh.effectiveFrom || fh.createdAt).toLocaleString()}</td>
                  <td className="p-3">₹{Number(fh.baseFare || 0).toFixed(2)}</td>
                  <td className="p-3 font-semibold">₹{Number(fh.ratePerKm || 0).toFixed(2)}</td>
                  <td className="p-3">₹{Number(fh.waitingRatePerMin || 0).toFixed(2)}</td>
                  <td className="p-3">{fh.commissionPercent ?? 3}%</td>
                  <td className="p-3"><StatusBadge status={fh.isActive ? 'ACTIVE' : 'CANCELLED'} /></td>
                  <td className="p-3">{fh.updatedBy?.name || 'System Seed'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3% GOVERNMENT COMMISSION REPORTS */}
      {tab === 'commissions' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-lg">3% Government Commission & Transaction Reports</h2>
            <div className="flex gap-2">
              {['daily', 'weekly', 'monthly'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCommPeriod(p)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                    commPeriod === p ? 'bg-slate-950 text-yellow-400' : 'bg-white border text-slate-700'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {commReport?.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white border rounded-2xl p-4">
                <div className="text-xs text-slate-500">Completed Rides</div>
                <div className="text-xl font-extrabold">{commReport.summary.totalRidesCompleted}</div>
              </div>
              <div className="bg-white border rounded-2xl p-4">
                <div className="text-xs text-slate-500">Cancelled (₹0 Comm.)</div>
                <div className="text-xl font-extrabold text-slate-600">{commReport.summary.cancelledRidesNoCommission}</div>
              </div>
              <div className="bg-white border rounded-2xl p-4">
                <div className="text-xs text-slate-500">Total Ride Revenue</div>
                <div className="text-xl font-extrabold">₹{Number(commReport.summary.totalRevenue || 0).toFixed(2)}</div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <div className="text-xs text-amber-800 font-semibold">Total 3% Govt Commission</div>
                <div className="text-xl font-extrabold text-amber-900">₹{Number(commReport.summary.totalCommission || 0).toFixed(2)}</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                <div className="text-xs text-emerald-800 font-semibold">Total Driver Earnings</div>
                <div className="text-xl font-extrabold text-emerald-900">₹{Number(commReport.summary.totalDriverEarnings || 0).toFixed(2)}</div>
              </div>
            </div>
          )}

          <div className="bg-white border rounded-2xl overflow-x-auto">
            <div className="px-4 py-3 border-b font-bold text-sm capitalize">{commPeriod} Summary Report</div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 uppercase">
                <tr>
                  <th className="p-3">Period</th>
                  <th className="p-3">Completed Rides</th>
                  <th className="p-3">Total Revenue</th>
                  <th className="p-3">3% Commission</th>
                  <th className="p-3">Driver Earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!commReport?.reportRows?.length ? (
                  <tr><td colSpan={5} className="p-5 text-center text-slate-500">No completed ride commission records yet. Complete a ride to generate the first 3% ledger entry.</td></tr>
                ) : (
                  commReport.reportRows.map((row) => (
                    <tr key={row.period}>
                      <td className="p-3 font-mono font-bold">{row.period}</td>
                      <td className="p-3">{row.ridesCompleted}</td>
                      <td className="p-3">₹{Number(row.totalRevenue).toFixed(2)}</td>
                      <td className="p-3 font-semibold text-amber-800">₹{Number(row.totalCommission).toFixed(2)}</td>
                      <td className="p-3 font-semibold text-emerald-700">₹{Number(row.totalDriverEarnings).toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white border rounded-2xl overflow-x-auto">
            <div className="px-4 py-3 border-b font-bold text-sm">Individual Commission Records</div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 uppercase">
                <tr>
                  <th className="p-3">Txn ID</th>
                  <th className="p-3">Trip</th>
                  <th className="p-3">Driver</th>
                  <th className="p-3">Dist.</th>
                  <th className="p-3">Final Fare</th>
                  <th className="p-3">3% Comm.</th>
                  <th className="p-3">Driver Net</th>
                  <th className="p-3">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!commReport?.records?.length ? (
                  <tr><td colSpan={8} className="p-5 text-center text-slate-500">No individual commission transactions recorded yet.</td></tr>
                ) : (
                  commReport.records.map((r) => (
                    <tr key={r._id}>
                      <td className="p-3 font-mono">{r.transactionCode}</td>
                      <td className="p-3 font-mono font-semibold">{r.tripCode}</td>
                      <td className="p-3">{r.driver?.user?.name || 'Driver'}</td>
                      <td className="p-3">{r.distanceKm} km</td>
                      <td className="p-3 font-semibold">₹{Number(r.finalFare).toFixed(2)}</td>
                      <td className="p-3 text-amber-800 font-semibold">₹{Number(r.commissionAmount).toFixed(2)}</td>
                      <td className="p-3 text-emerald-700 font-semibold">₹{Number(r.driverNetAmount).toFixed(2)}</td>
                      <td className="p-3 font-mono">{new Date(r.completedAt).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPLAINTS */}
      {tab === 'complaints' && (
        <div className="space-y-3">
          {complaints.map((c) => (
            <div key={c._id} className="bg-white border rounded-2xl p-4 space-y-2 text-sm">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold">{c.complaintCode} — {c.category.replaceAll('_', ' ')}</span>
                  {c.source && c.source !== 'PASSENGER_PORTAL' && (
                    <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                      {c.source.replaceAll('_', ' ')}
                    </span>
                  )}
                  {c.suggestedCategory && c.suggestedCategory !== c.category && (
                    <span className="text-[10px] bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full">
                      Auto-tag (review): {c.suggestedCategory.replaceAll('_', ' ')}
                    </span>
                  )}
                </div>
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
