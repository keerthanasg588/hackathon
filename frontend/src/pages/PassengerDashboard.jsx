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
  ShieldAlert,
  Loader2,
  CheckCircle2,
  X,
  Upload,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react';
import api from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import RouteMap from '../components/RouteMap.jsx';
import AutoStandMap from '../components/AutoStandMap.jsx';

export default function PassengerDashboard() {
  const [tab, setTab] = useState('book'); // book | stands | calculator | trips | complaints
  const [places, setPlaces] = useState([]);
  const [stands, setStands] = useState([]);
  const [fareConfig, setFareConfig] = useState(null);
  const [pickup, setPickup] = useState('Shivamogga City Bus Stand');
  const [destination, setDestination] = useState('Kuvempu University');
  const [waitingMinutes, setWaitingMinutes] = useState(0);
  const [calcDistance, setCalcDistance] = useState(10);
  const [calcWaiting, setCalcWaiting] = useState(0);
  const [calcResult, setCalcResult] = useState(null);
  const [pickupCoords, setPickupCoords] = useState(null);
  const [gpsInfo, setGpsInfo] = useState(null);
  const [gpsCapturing, setGpsCapturing] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gpsPermission, setGpsPermission] = useState('prompt'); // prompt | granted | denied | unsupported
  const [destCoords, setDestCoords] = useState(null);
  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState([]);
  const [searchingDest, setSearchingDest] = useState(false);
  const [estimate, setEstimate] = useState(null);

  const [trips, setTrips] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Modals / inline panels
  const [qrModal, setQrModal] = useState(null);
  const [qrBaseUrl, setQrBaseUrl] = useState('http://localhost:5173');
  const [qrHint, setQrHint] = useState('');
  const [receiptModal, setReceiptModal] = useState(null);
  const [gpsModal, setGpsModal] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [ratingTrip, setRatingTrip] = useState(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const [cmpForm, setCmpForm] = useState({ tripId: '', category: 'OVERCHARGING', description: '' });
  const [cmpFile, setCmpFile] = useState(null);

  const baseApi = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api$/, '');

  async function loadBase() {
    try {
      const [pRes, sRes, fRes, tRes, cRes, qRes] = await Promise.all([
        api.get('/places'),
        api.get('/stands').catch(() => ({ data: { stands: [] } })),
        api.get('/fares/active'),
        api.get('/trips/my'),
        api.get('/complaints/my'),
        api.get('/qr/config').catch(() => ({ data: {} })),
      ]);
      setPlaces(pRes.data.places || []);
      setStands(sRes.data.stands || []);
      setFareConfig(fRes.data.fareConfig);
      setTrips(tRes.data.trips || []);
      setComplaints(cRes.data.complaints || []);
      if (qRes.data?.publicBaseUrl) {
        setQrBaseUrl(qRes.data.publicBaseUrl);
        setQrHint(qRes.data.hint || '');
      }
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to load dashboard data.' });
    }
  }

  useEffect(() => {
    loadBase();
    if (!navigator.geolocation) {
      setGpsPermission('unsupported');
      return;
    }
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          setGpsPermission(res.state);
          res.onchange = () => setGpsPermission(res.state);
        })
        .catch(() => {});
    }
  }, []);

  async function refreshGpsDistance(coords, destTarget) {
    try {
      const { data } = await api.post('/bookings/gps-info', {
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy || 0,
        destination: destTarget,
      });
      setGpsInfo(data.gps);
      return data.gps;
    } catch {
      return null;
    }
  }

  function useCurrentGPS(forceRefresh = false) {
    if (!navigator.geolocation) {
      setGpsPermission('unsupported');
      setGpsError('Geolocation is not supported in this browser. Please select or type a pickup location manually.');
      return;
    }
    // Avoid repeatedly requesting permission if already denied — show instructions + Retry button
    if (gpsPermission === 'denied' && !forceRefresh) {
      setGpsError(
        'Location permission is currently blocked. In Windows: Settings → Privacy & security → Location → turn ON Location services & Let desktop apps access your location. In Chrome/Edge: click the lock/info icon next to localhost:5173 → Location → Allow, then click Retry GPS.'
      );
      return;
    }
    setGpsCapturing(true);
    setGpsError('');
    setEstimate(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsPermission('granted');
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy || 0,
        };
        const info = await refreshGpsDistance(coords, destCoords || destination);
        const label = info?.detectedLabel || `GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
        const nextPickup = { label, lat: coords.lat, lng: coords.lng, isGps: true };
        setPickupCoords(nextPickup);
        setGpsCapturing(false);

        if (info?.insideShivamogga) {
          setNotice({
            type: 'ok',
            text: `GPS captured (${label}). Fetching actual OpenStreetMap road distance to ${destCoords?.label || destination}...`,
          });
          if (!info.destinationDistance?.exceedsAutoLimit) {
            await handleEstimate(nextPickup, destCoords || destination);
          }
        } else {
          setNotice({
            type: 'error',
            text: `Your device GPS (${label}) is ${info?.distanceFromShivamoggaKm ?? '?'} km away from Shivamogga. Pick a nearby destination within ${info?.maxAutoTripKm ?? 60} km or switch Pickup to a Shivamogga landmark.`,
          });
        }
      },
      (err) => {
        setGpsCapturing(false);
        if (err?.code === 1) {
          setGpsPermission('denied');
          setGpsError(
            'Location permission denied. 1) Windows: Win + I → Privacy & security → Location → turn ON Location services & Let desktop apps access your location. 2) Browser (Chrome/Edge): click the lock/info icon beside http://localhost:5173 → set Location to Allow → click Retry GPS.'
          );
        } else if (err?.code === 2) {
          setGpsError(
            'GPS position is unavailable. Check that Windows Location Services and Wi-Fi are turned ON, then click Retry GPS.'
          );
        } else if (err?.code === 3) {
          setGpsError('Location request timed out. Please check your connection and click Retry GPS.');
        } else {
          setGpsError('Could not fetch GPS location due to a network or device error. Click Retry GPS or enter Pickup manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: gpsPermission === 'granted' ? 60000 : 0 }
    );
  }

  async function searchDestination(e) {
    if (e) e.preventDefault();
    const q = destQuery.trim();
    if (q.length < 2) return;
    setSearchingDest(true);
    try {
      const params = new URLSearchParams({ q });
      if (pickupCoords) {
        params.set('lat', String(pickupCoords.lat));
        params.set('lng', String(pickupCoords.lng));
      }
      const { data } = await api.get(`/places/search?${params.toString()}`);
      setDestResults(data.places || []);
    } catch {
      setDestResults([]);
    } finally {
      setSearchingDest(false);
    }
  }

  async function selectCustomDestination(place) {
    const destObj = { label: place.label, lat: place.lat, lng: place.lng, isGps: true };
    setDestCoords(destObj);
    setDestResults([]);
    setDestQuery(place.label);
    setEstimate(null);
    if (pickupCoords) {
      await refreshGpsDistance(pickupCoords, destObj);
    }
    await handleEstimate(pickupCoords || pickup, destObj);
  }

  function switchPickupToShivamogga(label = 'Shivamogga City Bus Stand') {
    setPickup(label);
    setPickupCoords(null);
    setGpsInfo(null);
    setDestCoords(null);
    setDestQuery('');
    setDestResults([]);
    setEstimate(null);
    setNotice({ type: 'ok', text: `Switched pickup to ${label} (local Shivamogga fare).` });
  }

  async function handleEstimate(customPickup, customDest) {
    setLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const pPayload =
        customPickup ||
        (pickupCoords ? { label: pickupCoords.label, lat: pickupCoords.lat, lng: pickupCoords.lng, isGps: true } : pickup);
      const dPayload = customDest || destCoords || destination;
      const { data } = await api.post('/bookings/estimate', {
        pickup: pPayload,
        destination: dPayload,
        waitingMinutes: Number(waitingMinutes || 0),
      });
      setEstimate(data.estimate);
    } catch (err) {
      setEstimate(null);
      setNotice({ type: 'error', text: err.response?.data?.message || 'Failed to estimate fare.' });
    } finally {
      setLoading(false);
    }
  }

  async function runFareCalculator(e) {
    e.preventDefault();
    setLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const { data } = await api.post('/fares/calculate', {
        distanceKm: Number(calcDistance),
        waitingMinutes: Number(calcWaiting || 0),
      });
      setCalcResult(data);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Fare calculation failed.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleBook(channel = 'WEB', customPickup, customDest) {
    setLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const pPayload =
        customPickup ||
        (pickupCoords ? { label: pickupCoords.label, lat: pickupCoords.lat, lng: pickupCoords.lng, isGps: true } : pickup);
      const dPayload = customDest || destCoords || destination;
      const { data } = await api.post('/bookings', {
        pickup: pPayload,
        destination: dPayload,
        waitingMinutes: Number(waitingMinutes || 0),
        channel,
      });
      setNotice({
        type: 'ok',
        text: `Prepaid Booking confirmed! Trip ${data.trip.tripCode} assigned to verified driver ${data.trip.driver?.user?.name}.`,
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

  async function openReceipt(tripId) {
    try {
      const { data } = await api.get(`/trips/${tripId}/receipt`);
      setReceiptModal(data.receipt);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Receipt unavailable.' });
    }
  }

  async function openGpsModal(tripId) {
    setGpsLoading(true);
    try {
      const { data } = await api.get(`/trips/${tripId}/location`);
      setGpsModal({ tripId, ...data });
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Unable to load GPS location.' });
    } finally {
      setGpsLoading(false);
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
            Active tariff: <strong>Base ₹{Number(fareConfig?.baseFare ?? 0).toFixed(2)} + ₹{Number(fareConfig?.ratePerKm ?? 40).toFixed(2)}/km</strong>{' '}
            • <strong>{fareConfig?.commissionPercent ?? 3}% Govt Commission</strong> • <strong>DEMO MAP MODE</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tabBtn('book', 'Book Ride')}
          {tabBtn('stands', `Auto Stands (${stands.length})`)}
          {tabBtn('calculator', 'Fare Calculator')}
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
                    disabled={gpsCapturing}
                    onClick={useCurrentGPS}
                    className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1 hover:underline disabled:opacity-60"
                  >
                    {gpsCapturing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                    {gpsCapturing ? 'Detecting GPS...' : 'Use GPS'}
                  </button>
                </div>

                {!pickupCoords ? (
                  <select
                    value={pickup}
                    onChange={(e) => {
                      setPickup(e.target.value);
                      setPickupCoords(null);
                      setGpsInfo(null);
                      setEstimate(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  >
                    {places.map((p) => (
                      <option key={p.label} value={p.label}>{p.label}</option>
                    ))}
                  </select>
                ) : (
                  <div className="rounded-xl border border-blue-300 bg-blue-50/70 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-blue-950">{pickupCoords.label}</span>
                      <button
                        type="button"
                        onClick={() => switchPickupToShivamogga('Shivamogga City Bus Stand')}
                        className="text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 px-2 py-0.5 rounded-lg hover:bg-slate-100"
                      >
                        Switch to Landmark
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-900">
                      <span className="font-mono">
                        {pickupCoords.lat.toFixed(5)}, {pickupCoords.lng.toFixed(5)}
                        {gpsInfo?.accuracyMeters ? ` (±${gpsInfo.accuracyMeters} m)` : ''}
                      </span>
                      <a
                        href={`https://www.google.com/maps?q=${pickupCoords.lat},${pickupCoords.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        <ExternalLink className="w-3 h-3" /> Open GPS Pin
                      </a>
                    </div>
                    {gpsInfo?.destinationDistance && (
                      <div className="bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-800">
                        GPS Distance to <strong>{gpsInfo.destinationDistance.destinationLabel}</strong>:{' '}
                        <strong>{gpsInfo.destinationDistance.straightLineKm} km</strong> straight-line (~
                        <strong>{gpsInfo.destinationDistance.estimatedRoadKm} km</strong> by road)
                      </div>
                    )}
                    {gpsInfo && !gpsInfo.insideShivamogga && (
                      <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-lg p-2.5 space-y-1.5 text-[11px]">
                        <div>
                          <strong>Outside Shivamogga ({gpsInfo.distanceFromShivamoggaKm} km away):</strong>{' '}
                          Desktop Wi-Fi/IP GPS often places you in another city, causing huge fares for Shivamogga destinations.
                        </div>
                        <button
                          type="button"
                          onClick={() => switchPickupToShivamogga(gpsInfo.nearestShivamoggaPlace?.label || 'Shivamogga City Bus Stand')}
                          className="bg-amber-900 text-white font-semibold px-2.5 py-1 rounded-md text-[11px]"
                        >
                          Use Nearest Shivamogga Stand ({gpsInfo.nearestShivamoggaPlace?.label})
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {gpsError && (
                <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-xs space-y-2">
                  <div>{gpsError}</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => useCurrentGPS(true)}
                      className="inline-flex items-center gap-1 bg-red-700 hover:bg-red-800 text-white font-semibold px-3 py-1.5 rounded-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Retry GPS
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGpsError('');
                        switchPickupToShivamogga('Shivamogga City Bus Stand');
                      }}
                      className="bg-white border border-red-300 text-red-800 font-semibold px-3 py-1.5 rounded-lg"
                    >
                      Enter Pickup Manually
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Destination</label>
                <select
                  value={destCoords ? '__CUSTOM__' : destination}
                  onChange={async (e) => {
                    if (e.target.value === '__CUSTOM__') return;
                    const nextDest = e.target.value;
                    setDestCoords(null);
                    setDestQuery('');
                    setDestResults([]);
                    setDestination(nextDest);
                    setEstimate(null);
                    if (pickupCoords) {
                      await refreshGpsDistance(pickupCoords, nextDest);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                >
                  {destCoords && <option value="__CUSTOM__">{destCoords.label}</option>}
                  {places.map((p) => (
                    <option key={p.label} value={p.label}>{p.label}</option>
                  ))}
                </select>

                {/* Search any destination near GPS or Shivamogga */}
                <div className="mt-2 space-y-1.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={destQuery}
                      onChange={(e) => setDestQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          searchDestination();
                        }
                      }}
                      placeholder={
                        pickupCoords
                          ? 'Search nearby destination from your GPS...'
                          : 'Or search any Shivamogga place...'
                      }
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={searchingDest || destQuery.trim().length < 2}
                      onClick={() => searchDestination()}
                      className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold px-3 py-1.5 rounded-xl disabled:opacity-50"
                    >
                      {searchingDest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      Find
                    </button>
                  </div>
                  {destResults.length > 0 && (
                    <div className="border border-slate-200 rounded-xl bg-slate-50 divide-y max-h-40 overflow-y-auto">
                      {destResults.map((place, idx) => (
                        <button
                          key={`${place.label}-${idx}`}
                          type="button"
                          onClick={() => selectCustomDestination(place)}
                          className="w-full text-left px-3 py-2 hover:bg-yellow-50 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium text-slate-800">{place.label}</span>
                          {place.approxRoadKm != null && (
                            <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                              ~{place.approxRoadKm} km
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Waiting Time (minutes, ₹{Number(fareConfig?.waitingRatePerMin ?? 0).toFixed(2)}/min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={waitingMinutes}
                  onChange={(e) => {
                    setWaitingMinutes(e.target.value);
                    setEstimate(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              {!pickupCoords && !destCoords && pickup === destination && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                  Pickup and destination must be different locations.
                </p>
              )}

              <button
                type="button"
                disabled={loading || (!pickupCoords && !destCoords && pickup === destination)}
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
                  <strong>{estimate.isRealGps ? 'LIVE GPS + OpenStreetMap' : 'DEMO MAP MODE + OpenStreetMap'}:</strong>{' '}
                  {estimate.routeNote}
                </div>

                <RouteMap
                  pickup={estimate.pickup}
                  destination={estimate.destination}
                  coordinates={estimate.coordinates || []}
                  isRealGps={Boolean(estimate.isRealGps)}
                  distanceKm={estimate.distanceKm}
                  etaMinutes={estimate.etaMinutes}
                />

                <dl className="space-y-2 text-sm border-t border-slate-100 pt-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-700 space-y-1">
                    <div className="font-sans font-bold text-slate-900">How this fare is calculated (ESTIMATED):</div>
                    <div>{estimate.formula}</div>
                    <div>Govt Commission ({estimate.commissionPercent ?? 3}% deducted from driver): {estimate.commissionFormula}</div>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Base Fare (Approved)</dt>
                    <dd className="font-semibold">₹{Number(estimate.baseFare || 0).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Actual Road Distance Charge ({Number(estimate.distanceKm).toFixed(2)} km × ₹{Number(estimate.ratePerKm).toFixed(2)}/km)</dt>
                    <dd className="font-semibold">₹{Number(estimate.distanceCharge || 0).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Waiting Charges ({estimate.waitingMinutes || 0} min)</dt>
                    <dd className="font-semibold">₹{Number(estimate.waitingCharges || 0).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between border-t pt-2">
                    <dt className="text-slate-700 font-semibold">Total Ride Fare</dt>
                    <dd className="font-bold">₹{Number(estimate.estimatedFare).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between text-xs text-amber-800">
                    <dt>Government Commission ({estimate.commissionPercent ?? 3}% deducted from driver, NOT added)</dt>
                    <dd className="font-semibold">− ₹{Number(estimate.estimatedCommission).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between text-xs text-emerald-700">
                    <dt>Driver&apos;s Net Earnings</dt>
                    <dd className="font-semibold">₹{Number(estimate.estimatedDriverNet).toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between text-lg font-extrabold border-t pt-2">
                    <dt className="flex items-center gap-1"><IndianRupee className="w-4 h-4" /> Final Payable Amount</dt>
                    <dd className="text-slate-950">₹{Number(estimate.estimatedFare).toFixed(2)}</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleBook('WEB')}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Booking — Demo / Simulated Payment (₹{Number(estimate.estimatedFare).toFixed(2)})
                </button>
                <p className="text-[11px] text-center text-slate-500">
                  Clearly labelled <strong>Demo / Simulated Payment</strong> — no real money is charged.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AUTO STAND LOCATOR TAB */}
      {tab === 'stands' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-lg text-slate-900">Registered Shivamogga Auto Stands</h2>
              <p className="text-xs text-slate-600">Select any authorised prepaid auto stand to book directly.</p>
            </div>
          </div>
          <AutoStandMap
            stands={stands}
            onSelectStand={(stand) => {
              setPickupCoords(null);
              setGpsInfo(null);
              setPickup(stand.name);
              setEstimate(null);
              setTab('book');
              setNotice({ type: 'ok', text: `Selected pickup stand: ${stand.name}. Choose your destination to calculate fare.` });
            }}
          />
        </div>
      )}

      {/* FAIR FARE CALCULATOR TAB */}
      {tab === 'calculator' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={runFareCalculator} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="font-bold text-lg">Fair Auto-Rickshaw Fare Calculator</h2>
            <p className="text-xs text-slate-600">
              Uses the official administrator-configured tariff stored in MongoDB Atlas:{' '}
              <strong>Base ₹{Number(fareConfig?.baseFare ?? 0).toFixed(2)} + (Distance × ₹{Number(fareConfig?.ratePerKm ?? 40).toFixed(2)}/km) + Waiting (₹{Number(fareConfig?.waitingRatePerMin ?? 0).toFixed(2)}/min)</strong>
            </p>
            <div>
              <label className="block text-sm font-medium mb-1">Distance (km)</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                value={calcDistance}
                onChange={(e) => setCalcDistance(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Waiting Time (minutes)</label>
              <input
                type="number"
                min="0"
                value={calcWaiting}
                onChange={(e) => setCalcWaiting(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-slate-950 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl"
            >
              Calculate Official Fare & 3% Commission
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="font-bold text-lg">Transparent Formula Breakdown</h2>
            {!calcResult ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-500">
                Enter distance and waiting minutes, then click <strong>Calculate Official Fare & 3% Commission</strong>.
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs font-mono text-emerald-900 space-y-1">
                  <div className="font-sans font-bold">Total Ride Fare ({calcResult.fareType}):</div>
                  <div>{calcResult.breakdown.formula}</div>
                  <div>Govt Commission ({calcResult.breakdown.commissionPercent}%): {calcResult.breakdown.commissionFormula}</div>
                </div>
                <dl className="space-y-1.5">
                  <div className="flex justify-between"><dt className="text-slate-600">Base Fare</dt><dd>₹{calcResult.breakdown.baseFare.toFixed(2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-600">Distance Charge</dt><dd>₹{calcResult.breakdown.distanceCharge.toFixed(2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-600">Waiting Charges</dt><dd>₹{calcResult.breakdown.waitingCharges.toFixed(2)}</dd></div>
                  <div className="flex justify-between font-bold border-t pt-2"><dt>Estimated Ride Fare</dt><dd>₹{calcResult.breakdown.estimatedFare.toFixed(2)}</dd></div>
                  <div className="flex justify-between text-amber-800"><dt>Government Commission ({calcResult.breakdown.commissionPercent}%)</dt><dd>₹{calcResult.breakdown.estimatedCommission.toFixed(2)}</dd></div>
                  <div className="flex justify-between text-emerald-700 font-bold"><dt>Driver Net Amount</dt><dd>₹{calcResult.breakdown.estimatedDriverNet.toFixed(2)}</dd></div>
                </dl>
              </div>
            )}
          </div>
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
                    <span className="text-xs text-slate-500">• {t.mapMode}</span>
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
                      ₹{Number(t.finalFare ?? t.estimatedFare ?? 0).toFixed(2)}{' '}
                      <span className="text-[11px] text-slate-500 font-normal">({t.finalFare != null ? 'Final' : 'Estimated'})</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {t.status === 'CANCELLED'
                        ? 'Cancelled — ₹0.00 commission'
                        : `${t.commissionPercent ?? 3}% Govt Comm.: ₹${Number(t.commissionAmount || 0).toFixed(2)}`}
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
                  <button
                    type="button"
                    onClick={() => openGpsModal(t._id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 rounded-lg"
                  >
                    <Navigation className="w-3.5 h-3.5" /> GPS Location
                  </button>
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

      {/* QR Modal — encodes mobile-scannable verification URL (opaque token only, zero PII) */}
      {qrModal && (() => {
        const verifyUrl = `${qrBaseUrl}/verify/${qrModal.token}`;
        return (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-lg">Scan to Verify Ride</h3>
                <button type="button" onClick={() => setQrModal(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="flex justify-center p-4 bg-slate-50 rounded-2xl border">
                <QRCodeCanvas value={verifyUrl} size={210} />
              </div>
              <div className="space-y-1">
                <div className="font-mono text-xs font-bold bg-slate-100 py-1.5 px-2 rounded-lg">
                  {qrModal.token}
                </div>
                <a
                  href={verifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-[11px] font-mono text-emerald-700 underline break-all"
                >
                  {verifyUrl}
                </a>
              </div>
              <p className="text-xs text-slate-600">
                Scan with <strong>any mobile phone camera</strong> to view Ride Details, Date, Time,
                Destination, Price &amp; Driver Permit. Contains only an opaque token (zero PII).
              </p>
              {qrHint && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                  {qrHint}
                </p>
              )}
              <Link
                to={`/verify/${qrModal.token}`}
                onClick={() => setQrModal(null)}
                className="block w-full bg-emerald-700 text-white font-semibold py-2.5 rounded-xl text-sm"
              >
                Open Verification Screen
              </Link>
            </div>
          </div>
        );
      })()}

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
              <div className="flex justify-between"><dt className="text-slate-500">Base Fare</dt><dd>₹{Number(receiptModal.baseFare || 0).toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Distance Charge (₹{Number(receiptModal.fareRatePerKm || 0).toFixed(2)}/km)</dt><dd>₹{Number(receiptModal.distanceCharge || 0).toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Waiting Charges ({receiptModal.waitingMinutes || 0} min)</dt><dd>₹{Number(receiptModal.waitingCharges || 0).toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Govt Commission ({receiptModal.commissionPercent ?? 3}%)</dt><dd>₹{Number(receiptModal.commissionAmount || 0).toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Driver Net</dt><dd>₹{Number(receiptModal.driverNetAmount || 0).toFixed(2)}</dd></div>
              <div className="flex justify-between text-base font-extrabold border-t pt-2"><dt>Final Fare ({receiptModal.fareType || 'FINAL'})</dt><dd className="text-emerald-700">₹{Number(receiptModal.finalFare || 0).toFixed(2)}</dd></div>
              <div className="text-xs text-slate-500 pt-2">
                <div>Payment: <strong>{receiptModal.paymentLabel}</strong> ({receiptModal.paymentRef})</div>
                <div>Booked: {new Date(receiptModal.bookingTime).toLocaleString()}</div>
                <div>Completed: {new Date(receiptModal.completedAt).toLocaleString()}</div>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Live GPS Location Modal */}
      {gpsModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-extrabold text-lg flex items-center gap-1.5">
                  <Navigation className="w-5 h-5 text-blue-700" />
                  GPS Location
                </h3>
                <p className="text-xs font-mono text-slate-500">{gpsModal.tripCode}</p>
              </div>
              <button type="button" onClick={() => setGpsModal(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  {gpsModal.driver.name} ({gpsModal.driver.vehicleNumber})
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    gpsModal.driver.isDemoLocation
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {gpsModal.driver.label}
                </span>
              </div>
              <div className="font-mono text-xs text-slate-700">
                Lat: {Number(gpsModal.driver.lat).toFixed(5)} • Lng: {Number(gpsModal.driver.lng).toFixed(5)}
              </div>
              <div className="text-[11px] text-slate-500">
                Last updated: {new Date(gpsModal.driver.updatedAt).toLocaleString()}
              </div>
              <a
                href={gpsModal.driver.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-blue-700 text-white px-3.5 py-2 rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Driver Pin in Google Maps
              </a>
            </div>

            <div className="text-xs space-y-1.5 bg-slate-50 border rounded-xl p-3">
              <div><strong>Pickup:</strong> {gpsModal.pickup.label} ({Number(gpsModal.pickup.lat).toFixed(4)}, {Number(gpsModal.pickup.lng).toFixed(4)})</div>
              <div><strong>Destination:</strong> {gpsModal.destination.label} ({Number(gpsModal.destination.lat).toFixed(4)}, {Number(gpsModal.destination.lng).toFixed(4)})</div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={gpsModal.routeMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-emerald-700 text-white px-3 py-2.5 rounded-xl"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Full Route Map
              </a>
              <button
                type="button"
                disabled={gpsLoading}
                onClick={() => openGpsModal(gpsModal.tripId)}
                className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-200 hover:bg-slate-300 text-slate-900 px-3 py-2.5 rounded-xl"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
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
