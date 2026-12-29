import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import {
  MapPin,
  Navigation,
  IndianRupee,
  QrCode,
  Receipt,
  Star,
  AlertTriangle,
  MessageCircle,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  X,
  Upload,
} from 'lucide-react';
import api from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';

export default function PassengerDashboard() {
  const [tab, setTab] = useState('book'); // book | whatsapp | trips | complaints
  const [places, setPlaces] = useState([]);
  const [fareConfig, setFareConfig] = useState(null);
  const [pickup, setPickup] = useState('Shivamogga City Bus Stand');
  const [destination, setDestination] = useState('Kuvempu University');
  const [pickupCoords, setPickupCoords] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [waMessage, setWaMessage] = useState('Book Shivamogga City Bus Stand to Kuvempu University');

  const [trips, setTrips] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Modals / inline panels
  const [qrModal, setQrModal] = useState(null);
  const [receiptModal, setReceiptModal] = useState(null);
  const [ratingTrip, setRatingTrip] = useState(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const [cmpForm, setCmpForm] = useState({ tripId: '', category: 'OVERCHARGING', description: '' });
  const [cmpFile, setCmpFile] = useState(null);

  const baseApi = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api$/, '');

  async function loadBase() {
    try {
      const [pRes, fRes, tRes, cRes] = await Promise.all([
        api.get('/places'),
        api.get('/fares/active'),
        api.get('/trips/my'),
        api.get('/complaints/my'),
      ]);
      setPlaces(pRes.data.places || []);
      setFareConfig(fRes.data.fareConfig);
      setTrips(tRes.data.trips || []);
      setComplaints(cRes.data.complaints || []);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to load dashboard data.' });
    }
  }

  useEffect(() => {
    loadBase();
  }, []);

  function useCurrentGPS() {
    if (!navigator.geolocation) {
      setNotice({ type: 'error', text: 'GPS is not supported in this browser. Pick a landmark manually.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPickupCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPickup('Shivamogga City Bus Stand');
        setNotice({
          type: 'ok',
          text: `GPS captured (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}) — using DEMO MAP MODE for route calculation.`,
        });
      },
      () => {
        setNotice({ type: 'error', text: 'Location permission denied. Select a Shivamogga pickup landmark manually.' });
      }
    );
  }

  async function handleEstimate(customPickup, customDest) {
    setLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const pPayload =
        pickupCoords && !customPickup
          ? { label: pickup, lat: pickupCoords.lat, lng: pickupCoords.lng }
          : customPickup || pickup;
      const { data } = await api.post('/bookings/estimate', {
        pickup: pPayload,
        destination: customDest || destination,
      });
      setEstimate(data.estimate);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to estimate fare.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleBook(channel = 'WEB', customPickup, customDest) {
    setLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const pPayload =
        pickupCoords && !customPickup
          ? { label: pickup, lat: pickupCoords.lat, lng: pickupCoords.lng }
          : customPickup || pickup;
      const { data } = await api.post('/bookings', {
        pickup: pPayload,
        destination: customDest || destination,
        channel,
      });
      setNotice({
        type: 'ok',
        text: `${channel === 'WHATSAPP_DEMO' ? 'Demo WhatsApp Booking' : 'Prepaid Booking'} confirmed! Trip ${data.trip.tripCode} assigned to verified driver ${data.trip.driver?.user?.name}.`,
      });
      setEstimate(null);
      await loadBase();
      setTab('trips');
      setQrModal({ tripCode: data.trip.tripCode, token: data.qrToken });
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Booking failed.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleWhatsAppParseAndBook(e) {
    e.preventDefault();
    const cleaned = waMessage.replace(/book/i, '').trim();
    const parts = cleaned.split(/\s+to\s+/i);
    if (parts.length < 2) {
      setNotice({ type: 'error', text: 'Use format: "Book <Pickup> to <Destination>"' });
      return;
    }
    const p = parts[0].trim();
    const d = parts[1].trim();
    setPickup(p);
    setDestination(d);
    await handleBook('WHATSAPP_DEMO', p, d);
  }

  async function openReceipt(tripId) {
    try {
      const { data } = await api.get(`/trips/${tripId}/receipt`);
      setReceiptModal(data.receipt);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Receipt unavailable.' });
    }
  }

  async function sendGpsAlert(tripId, type) {
    try {
      await api.post(`/trips/${tripId}/gps-alert`, { type });
      setNotice({
        type: 'ok',
        text: `Simulated GPS Alert (${type === 'SOS_ALERT' ? 'SOS' : 'Route Deviation'}) logged to Traffic Police dashboard.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Could not trigger alert.' });
    }
  }

  async function cancelTrip(tripId) {
    try {
      await api.patch(`/trips/${tripId}/cancel`, { reason: 'Cancelled by passenger' });
      setNotice({ type: 'ok', text: 'Trip cancelled successfully.' });
      await loadBase();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Could not cancel trip.' });
    }
  }

  async function submitRating(e) {
    e.preventDefault();
    try {
      await api.post('/ratings', {
        tripId: ratingTrip._id,
        score: Number(ratingScore),
        comment: ratingComment,
      });
      setNotice({ type: 'ok', text: 'Thank you! Your rating was recorded (duplicate ratings blocked).' });
      setRatingTrip(null);
      setRatingComment('');
      await loadBase();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to submit rating.' });
    }
  }

  async function submitComplaint(e) {
    e.preventDefault();
    try {
      const { data } = await api.post('/complaints', cmpForm);
      if (cmpFile) {
        const fd = new FormData();
        fd.append('file', cmpFile);
        await api.post(`/complaints/${data.complaint._id}/evidence`, fd);
      }
      setNotice({ type: 'ok', text: `Complaint ${data.complaint.complaintCode} submitted to Traffic Police.` });
      setCmpForm({ tripId: '', category: 'OVERCHARGING', description: '' });
      setCmpFile(null);
      await loadBase();
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Complaint submission failed.' });
    }
  }

  const tabBtn = (id, label) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
        tab === id ? 'bg-slate-950 text-yellow-400' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Passenger Dashboard</h1>
          <p className="text-sm text-slate-600">
            Active approved fare: <strong>₹{fareConfig?.ratePerKm ?? 40}/km</strong> (₹
            {fareConfig?.commissionPerKm ?? 3}/km commission) • <strong>DEMO MAP MODE</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tabBtn('book', 'Book Ride')}
          {tabBtn('whatsapp', 'WhatsApp Demo Bot')}
          {tabBtn('trips', `My Trips (${trips.length})`)}
          {tabBtn('complaints', `Complaints (${complaints.length})`)}
        </div>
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

      {/* BOOK RIDE TAB */}
      {tab === 'book' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg">Prepaid Auto Booking</h2>
              <span className="text-[11px] font-bold bg-yellow-100 text-amber-900 border border-yellow-300 px-2.5 py-0.5 rounded-full">
                DEMO MAP MODE
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-medium text-slate-700">Pickup Location</label>
                  <button
                    type="button"
                    onClick={useCurrentGPS}
                    className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1 hover:underline"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Use GPS
                  </button>
                </div>
                <select
                  value={pickup}
                  onChange={(e) => {
                    setPickup(e.target.value);
                    setPickupCoords(null);
                    setEstimate(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                >
                  {places.map((p) => (
                    <option key={p.label} value={p.label}>{p.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Destination</label>
                <select
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    setEstimate(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                >
                  {places.map((p) => (
                    <option key={p.label} value={p.label}>{p.label}</option>
                  ))}
                </select>
              </div>

              {pickup === destination && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                  Pickup and destination must be different locations.
                </p>
              )}

              <button
                type="button"
                disabled={loading || pickup === destination}
                onClick={() => handleEstimate()}
                className="w-full bg-slate-950 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Calculate Route & Transparent Fare
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <MapPin className="w-5 h-5 text-emerald-700" />
              Route & Fare Breakdown
            </h2>

            {!estimate ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-500">
                Click <strong>Calculate Route & Transparent Fare</strong> to preview road distance,
                ETA, and the ₹{fareConfig?.ratePerKm ?? 40}/km fare stored in MongoDB Atlas.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs">
                  <strong>{estimate.mapMode}:</strong> {estimate.routeNote}
                </div>

                {/* Simple visual route preview */}
                <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span className="font-medium">{estimate.pickup.label}</span>
                  </div>
                  <div className="border-l-2 border-dashed border-yellow-400 ml-1 pl-4 py-1 text-xs text-yellow-300">
                    {estimate.distanceKm} km road distance • ~{estimate.etaMinutes} min ETA
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                    <span className="font-medium">{estimate.destination.label}</span>
                  </div>
                </div>

                <dl className="space-y-2 text-sm border-t border-slate-100 pt-3">
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Approved Fare Rate</dt>
                    <dd className="font-semibold">₹{estimate.ratePerKm}/km</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Platform / Govt Commission</dt>
                    <dd className="font-medium">₹{estimate.commissionPerKm}/km (₹{estimate.estimatedCommission})</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Driver Net Earnings</dt>
                    <dd className="font-medium text-emerald-700">₹{estimate.estimatedDriverNet}</dd>
                  </div>
                  <div className="flex justify-between text-lg font-extrabold border-t pt-2">
                    <dt className="flex items-center gap-1"><IndianRupee className="w-4 h-4" /> Estimated Total</dt>
                    <dd className="text-slate-950">₹{estimate.estimatedFare}</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleBook('WEB')}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Booking — Demo / Simulated Payment (₹{estimate.estimatedFare})
                </button>
                <p className="text-[11px] text-center text-slate-500">
                  Clearly labelled <strong>Demo / Simulated Payment</strong> — no real money is charged.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* WHATSAPP DEMO BOT TAB */}
      {tab === 'whatsapp' && (
        <div className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-green-600" />
              WhatsApp Booking Interface
            </h2>
            <span className="text-xs font-bold bg-green-100 text-green-800 px-2.5 py-0.5 rounded-full">
              Demo WhatsApp Bot Simulation
            </span>
          </div>
          <p className="text-sm text-slate-600">
            This clearly labelled simulation lets judges test conversational auto booking — it calls
            our <strong>real Express REST booking API</strong> and assigns a verified driver in MongoDB Atlas.
          </p>
          <form onSubmit={handleWhatsAppParseAndBook} className="space-y-3">
            <textarea
              rows={3}
              value={waMessage}
              onChange={(e) => setWaMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-3 text-sm font-mono"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={loading}
                className="bg-green-700 hover:bg-green-800 text-white font-semibold px-5 py-2.5 rounded-xl text-sm inline-flex items-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Send to Simulated Bot & Book
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(waMessage)}`}
                target="_blank"
                rel="noreferrer"
                className="border border-green-600 text-green-700 hover:bg-green-50 font-semibold px-4 py-2.5 rounded-xl text-sm"
              >
                Open Real wa.me Draft
              </a>
            </div>
          </form>
        </div>
      )}

      {/* TRIPS TAB */}
      {tab === 'trips' && (
        <div className="space-y-4">
          {trips.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
              No trips yet. Book your first verified auto from the <strong>Book Ride</strong> tab.
            </div>
          ) : (
            trips.map((t) => (
              <div key={t._id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{t.tripCode}</span>{' '}
                    <span className="text-xs text-slate-500">• {t.channel === 'WHATSAPP_DEMO' ? 'WhatsApp Demo' : 'Web'} • {t.mapMode}</span>
                  </div>
                  <StatusBadge status={t.status} />
                </div>

                <div className="grid sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-slate-500">Route</div>
                    <div className="font-medium">{t.pickup?.label} → {t.destination?.label}</div>
                    <div className="text-xs text-slate-500">{t.distanceKm} km • ~{t.etaMinutes} min</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Verified Driver & Auto</div>
                    <div className="font-medium">{t.driver?.user?.name || 'Driver'} ({t.driver?.driverCode})</div>
                    <div className="text-xs font-mono text-slate-600">{t.vehicle?.registrationNumber} • {t.vehicle?.model}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Fare Breakdown</div>
                    <div className="font-bold text-emerald-700 text-base">
                      ₹{t.finalFare ?? t.estimatedFare}{' '}
                      <span className="text-[11px] text-slate-500 font-normal">({t.finalFare ? 'Final' : 'Est.'})</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      ₹{t.fareRatePerKm}/km (₹{t.commissionAmount} commission)
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  {t.qrToken && (
                    <>
                      <button
                        type="button"
                        onClick={() => setQrModal({ tripCode: t.tripCode, token: t.qrToken })}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-yellow-400 hover:bg-yellow-300 text-slate-950 px-3 py-1.5 rounded-lg"
                      >
                        <QrCode className="w-3.5 h-3.5" /> Show QR Code
                      </button>
                      <Link
                        to={`/verify/${t.qrToken}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-900 text-white px-3 py-1.5 rounded-lg"
                      >
                        Verify Trip
                      </Link>
                    </>
                  )}
                  {t.status === 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => openReceipt(t._id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-700 text-white px-3 py-1.5 rounded-lg"
                    >
                      <Receipt className="w-3.5 h-3.5" /> Digital Receipt
                    </button>
                  )}
                  {t.status === 'COMPLETED' && !t.rating && (
                    <button
                      type="button"
                      onClick={() => setRatingTrip(t)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold bg-blue-600 text-white px-3 py-1.5 rounded-lg"
                    >
                      <Star className="w-3.5 h-3.5" /> Rate Trip
                    </button>
                  )}
                  {t.rating && (
                    <span className="text-xs bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-lg font-medium">
                      Rated {t.rating.score}/5 ★
                    </span>
                  )}
                  {['REQUESTED', 'ACCEPTED'].includes(t.status) && (
                    <button
                      type="button"
                      onClick={() => cancelTrip(t._id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-3 py-1.5 rounded-lg"
                    >
                      Cancel Trip
                    </button>
                  )}
                  {['REQUESTED', 'ACCEPTED', 'STARTED'].includes(t.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => sendGpsAlert(t._id, 'GPS_ROUTE_DEVIATION')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1.5 rounded-lg"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" /> Simulated GPS Deviation
                      </button>
                      <button
                        type="button"
                        onClick={() => sendGpsAlert(t._id, 'SOS_ALERT')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-red-600 text-white px-3 py-1.5 rounded-lg"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" /> Simulated SOS Alert
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* COMPLAINTS TAB */}
      {tab === 'complaints' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={submitComplaint} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="font-bold text-lg">File a Safety or Fare Complaint</h2>
            <div>
              <label className="block text-sm font-medium mb-1">Related Trip (optional)</label>
              <select
                value={cmpForm.tripId}
                onChange={(e) => setCmpForm({ ...cmpForm, tripId: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">General / No specific trip</option>
                {trips.map((t) => (
                  <option key={t._id} value={t._id}>{t.tripCode} — {t.pickup?.label} → {t.destination?.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <select
                value={cmpForm.category}
                onChange={(e) => setCmpForm({ ...cmpForm, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {['OVERCHARGING', 'FARE_DISPUTE', 'MISCONDUCT', 'SERVICE_REFUSAL', 'UNSAFE_DRIVING', 'SUSPICIOUS_ACTIVITY', 'OTHER'].map((c) => (
                  <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Description</label>
              <textarea
                required
                rows={3}
                value={cmpForm.description}
                onChange={(e) => setCmpForm({ ...cmpForm, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                placeholder="Describe what happened..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 flex items-center gap-1">
                <Upload className="w-4 h-4" /> Evidence (JPG/PNG/PDF, optional)
              </label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => setCmpFile(e.target.files?.[0] || null)} className="text-xs" />
            </div>
            <button type="submit" className="w-full bg-red-700 hover:bg-red-800 text-white font-semibold py-2.5 rounded-xl">
              Submit Complaint
            </button>
          </form>

          <div className="space-y-3">
            <h2 className="font-bold text-lg">My Complaints</h2>
            {complaints.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                No complaints submitted.
              </div>
            ) : (
              complaints.map((c) => (
                <div key={c._id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-bold">{c.complaintCode}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="text-xs font-semibold text-slate-600">{c.category.replaceAll('_', ' ')}</div>
                  <p className="text-slate-700">{c.description}</p>
                  {c.resolution && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-2 rounded-lg text-xs">
                      <strong>Resolution:</strong> {c.resolution}
                    </div>
                  )}
                  {c.evidence?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {c.evidence.map((ev) => (
                        <a key={ev._id} href={`${baseApi}${ev.fileUrl}`} target="_blank" rel="noreferrer" className="text-xs text-blue-700 underline">
                          {ev.fileName}
                        </a>
                      ))}
                    </div>
                  )}
                  {c.remarks?.map((r) => (
                    <div key={r._id} className="text-xs bg-slate-50 border p-2 rounded">
                      <strong>Officer:</strong> {r.remark}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* QR Modal */}
      {qrModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Trip QR Token</h3>
              <button type="button" onClick={() => setQrModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="flex justify-center p-4 bg-slate-50 rounded-2xl border">
              <QRCodeCanvas value={qrModal.token} size={200} />
            </div>
            <div className="font-mono text-sm font-bold bg-slate-100 py-2 rounded-lg">{qrModal.token}</div>
            <p className="text-xs text-slate-500">Contains ONLY an opaque token — zero personal data.</p>
            <Link
              to={`/verify/${qrModal.token}`}
              onClick={() => setQrModal(null)}
              className="block w-full bg-emerald-700 text-white font-semibold py-2.5 rounded-xl text-sm"
            >
              Open Verification Screen
            </Link>
          </div>
        </div>
      )}

      {/* Digital Receipt Modal */}
      {receiptModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-extrabold text-lg">Digital Trip Receipt</h3>
                <p className="text-xs font-mono text-slate-500">{receiptModal.receiptId}</p>
              </div>
              <button type="button" onClick={() => setReceiptModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <dl className="text-sm space-y-1.5">
              <div className="flex justify-between"><dt className="text-slate-500">Trip ID</dt><dd className="font-mono font-bold">{receiptModal.tripId}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Driver</dt><dd>{receiptModal.driverName} ({receiptModal.driverCode})</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Vehicle</dt><dd className="font-mono">{receiptModal.vehicleNumber}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Pickup</dt><dd className="text-right">{receiptModal.pickup}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Destination</dt><dd className="text-right">{receiptModal.destination}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Distance</dt><dd>{receiptModal.distanceKm} km</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Fare Rate</dt><dd>₹{receiptModal.fareRatePerKm}/km</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Commission</dt><dd>₹{receiptModal.commissionPerKm}/km (₹{receiptModal.commissionAmount})</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Driver Net</dt><dd>₹{receiptModal.driverNetAmount}</dd></div>
              <div className="flex justify-between text-base font-extrabold border-t pt-2"><dt>Final Fare</dt><dd className="text-emerald-700">₹{receiptModal.finalFare}</dd></div>
              <div className="text-xs text-slate-500 pt-2">
                <div>Payment: <strong>{receiptModal.paymentLabel}</strong> ({receiptModal.paymentRef})</div>
                <div>Booked: {new Date(receiptModal.bookingTime).toLocaleString()}</div>
                <div>Completed: {new Date(receiptModal.completedAt).toLocaleString()}</div>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {ratingTrip && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={submitRating} className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Rate Trip {ratingTrip.tripCode}</h3>
              <button type="button" onClick={() => setRatingTrip(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Score (1 to 5)</label>
              <select value={ratingScore} onChange={(e) => setRatingScore(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Star{n > 1 ? 's' : ''}</option>)}
              </select>
            </div>
            <textarea
              rows={3}
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder="Share feedback..."
              className="w-full rounded-xl border p-3 text-sm"
            />
            <button type="submit" className="w-full bg-blue-600 text-white font-semibold py-2.5 rounded-xl">
              Submit Rating
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
