import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { QRCodeCanvas } from 'qrcode.react';
import {
  QrCode,
  ShieldCheck,
  ShieldX,
  Camera,
  CameraOff,
  Search,
  User,
  Car,
  FileBadge,
  Route,
  Calendar,
  Clock,
  IndianRupee,
  MapPin,
  ExternalLink,
  Loader2,
  PhoneCall,
} from 'lucide-react';
import api, { getBackendOrigin } from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';

function extractToken(raw) {
  const txt = String(raw || '').trim();
  const urlMatch = txt.match(/\/verify\/([A-Za-z0-9-]+)/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const tokMatch = txt.match(/(SVMG-QR-[A-Za-z0-9]+)/i);
  if (tokMatch) return tokMatch[1].toUpperCase();
  return txt.toUpperCase();
}

export default function QRVerifyPage() {
  const { token: urlToken } = useParams();
  const [tokenInput, setTokenInput] = useState(urlToken || '');
  const [result, setResult] = useState(null);
  const [qrConfig, setQrConfig] = useState({ publicBaseUrl: 'http://localhost:5173', mode: 'LOCALHOST', hint: '' });
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [mismatchText, setMismatchText] = useState('');
  const [mismatchSent, setMismatchSent] = useState('');
  const [mismatchErr, setMismatchErr] = useState('');
  const scannerRef = useRef(null);

  async function verifyToken(rawInput) {
    const clean = extractToken(rawInput);
    if (!clean) return;
    setTokenInput(clean);
    setLoading(true);
    setResult(null);
    setMismatchSent('');
    setMismatchErr('');
    try {
      const { data } = await api.get(`/qr/verify/${encodeURIComponent(clean)}`);
      setResult(data);
    } catch (err) {
      setResult({
        ok: false,
        isVerified: false,
        verificationStatus: 'VERIFICATION FAILED',
        message: err.response?.data?.message || 'Unable to verify this QR token.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api
      .get('/qr/config')
      .then(({ data }) => {
        if (data?.publicBaseUrl) setQrConfig(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (urlToken) {
      verifyToken(urlToken);
    }
    return () => {
      stopCamera();
    };
  }, [urlToken]);

  async function startCamera() {
    setCameraError('');
    try {
      const html5Qr = new Html5Qrcode('qr-reader-region');
      scannerRef.current = html5Qr;
      setScanning(true);
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          stopCamera();
          verifyToken(decodedText);
        },
        () => {}
      );
    } catch {
      setScanning(false);
      setCameraError('Camera unavailable or permission denied. Use your phone camera on the QR link or paste the token below.');
    }
  }

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setScanning(false);
  }

  async function submitMismatch(e) {
    e.preventDefault();
    if (!result?.token || mismatchText.trim().length < 5) return;
    setMismatchErr('');
    try {
      const { data } = await api.post('/qr/report-mismatch', {
        token: result.token,
        description: mismatchText.trim(),
      });
      setMismatchSent(`Mismatch report ${data.complaint.complaintCode} forwarded to Traffic Police.`);
      setMismatchText('');
    } catch (err) {
      setMismatchErr(err.response?.data?.message || 'Could not submit mismatch report.');
    }
  }

  const baseApi = getBackendOrigin();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Spotlight Header */}
      <div className="bg-slate-950 text-white rounded-3xl p-5 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 bg-yellow-400 text-slate-950 text-xs font-black px-3 py-1 rounded-full">
            <QrCode className="w-3.5 h-3.5" /> STANDOUT FEATURE
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">SCAN → VERIFY → TRAVEL</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            QR codes encode <strong>only a verification link with an opaque token</strong> — zero
            personal data inside the QR. Scanning with any phone camera opens ride details, date,
            time, destination, price, and RTO permit status instantly.
          </p>
        </div>
        <a
          href="tel:112"
          className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-xl text-sm shrink-0"
        >
          <PhoneCall className="w-4 h-4" /> SOS / 112
        </a>
      </div>

      {/* Scanner & Manual Input (clean — no sample/demo QR shown by default) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verifyToken(tokenInput);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Scan an auto QR or paste verification link / token"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-mono focus:ring-2 focus:ring-yellow-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 bg-slate-950 hover:bg-slate-800 text-white font-semibold px-5 py-2.5 rounded-xl transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Verify
          </button>
        </form>

        <div className="flex flex-wrap gap-2 items-center">
          {!scanning ? (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg"
            >
              <Camera className="w-4 h-4" /> Scan with Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 rounded-lg"
            >
              <CameraOff className="w-4 h-4" /> Stop Camera
            </button>
          )}
          <span className="text-xs text-slate-500">
            Trip QR codes are generated automatically after booking (open <strong>Show QR Code</strong> on your trip).
          </span>
        </div>

        {cameraError && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
            {cameraError}
          </p>
        )}
        <div
          id="qr-reader-region"
          className={scanning ? 'w-full max-w-sm mx-auto rounded-xl overflow-hidden border border-slate-300' : 'hidden'}
        />
      </div>

      {/* Verification Result */}
      {loading && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading verified ride details...
        </div>
      )}

      {result && !loading && (
        <div
          className={`rounded-3xl border-2 p-5 sm:p-6 space-y-5 shadow-md ${
            result.isVerified ? 'bg-emerald-50 border-emerald-500' : 'bg-red-50 border-red-500'
          }`}
        >
          {/* Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {result.isVerified ? (
                <ShieldCheck className="w-10 h-10 text-emerald-700 shrink-0" />
              ) : (
                <ShieldX className="w-10 h-10 text-red-700 shrink-0" />
              )}
              <div>
                <h2 className={`text-xl sm:text-2xl font-black ${result.isVerified ? 'text-emerald-900' : 'text-red-900'}`}>
                  {result.verificationStatus}
                </h2>
                <p className="text-xs text-slate-700">
                  {result.isVerified
                    ? 'Driver, vehicle, and RTO permit verified via secure backend lookup.'
                    : result.message || 'One or more checks failed. Do NOT board without verification.'}
                </p>
              </div>
            </div>
            {result.token && (
              <span className="text-xs font-mono bg-white px-3 py-1 rounded-full border">
                Scans: {result.scanCount}
              </span>
            )}
          </div>

          {result.trip && (
            <>
              {/* Mobile-First Highlight Card: RIDE DETAILS, DATE, TIME, DESTINATION & PRICE */}
              <div className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Ride Details • {result.trip.mapMode}
                    </div>
                    <div className="font-mono font-extrabold text-base sm:text-lg text-slate-900">
                      {result.trip.tripId}
                    </div>
                  </div>
                  <StatusBadge status={result.trip.status} />
                </div>

                {/* Big Price, Date, Time Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                      <IndianRupee className="w-3.5 h-3.5" />
                      Ride Price ({result.trip.finalFare != null ? 'Final' : 'Estimated'})
                    </div>
                    <div className="text-2xl font-black text-emerald-900">
                      ₹{Number(result.trip.finalFare ?? result.trip.estimatedFare ?? 0).toFixed(2)}
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      incl. {result.trip.commissionPercent ?? 3}% Govt Commission (₹
                      {Number(result.trip.commissionAmount || 0).toFixed(2)})
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> Date
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                      {result.trip.rideDate ||
                        (result.trip.bookingTime
                          ? new Date(result.trip.bookingTime).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—')}
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Time
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                      {result.trip.rideTime ||
                        (result.trip.bookingTime
                          ? new Date(result.trip.bookingTime).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            })
                          : '—')}
                    </div>
                  </div>
                </div>

                {/* Pickup & Destination */}
                <div className="bg-slate-950 text-white rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Pickup</div>
                      <div className="font-semibold">{result.trip.pickup}</div>
                    </div>
                  </div>
                  <div className="border-l-2 border-dashed border-yellow-400 ml-2 pl-4 py-1 text-xs text-yellow-300">
                    {result.trip.distanceKm} km • ~{result.trip.etaMinutes} min • ₹
                    {Number(result.trip.fareRatePerKm || 0).toFixed(2)}/km (Base ₹
                    {Number(result.trip.baseFare || 0).toFixed(2)})
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Destination</div>
                      <div className="font-bold text-base">{result.trip.destination}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Driver, Vehicle & Permit Cards */}
              {result.driver && (
                <div className="grid md:grid-cols-3 gap-4">
                  {/* DRIVER */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <User className="w-4 h-4" /> Driver
                    </h3>
                    <div className="flex items-center gap-3">
                      {result.driver.photoUrl ? (
                        <img
                          src={`${baseApi}${result.driver.photoUrl}`}
                          alt={result.driver.name}
                          className="w-12 h-12 rounded-full object-cover border"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-slate-900 text-yellow-400 flex items-center justify-center font-black">
                          {result.driver.name?.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="text-sm space-y-0.5 min-w-0">
                        <div className="font-bold text-slate-900 truncate">{result.driver.name}</div>
                        <div className="text-xs font-mono text-slate-600">{result.driver.driverId}</div>
                        <StatusBadge status={result.driver.verificationStatus} />
                        {result.driver.mapsUrl && (
                          <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`font-bold px-1.5 py-0.5 rounded ${
                                result.driver.isDemoLocation ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {result.driver.isDemoLocation ? 'DEMO GPS' : 'LIVE GPS'}
                            </span>
                            <a
                              href={result.driver.mapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-700 font-semibold underline"
                            >
                              <ExternalLink className="w-3 h-3" /> Map
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* VEHICLE */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1.5 text-sm">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Car className="w-4 h-4" /> Vehicle
                    </h3>
                    <div className="font-black text-lg font-mono text-slate-900">
                      {result.vehicle.registrationNumber}
                    </div>
                    <div className="text-xs text-slate-600">
                      {result.vehicle.model} • {result.vehicle.type.replaceAll('_', ' ')}
                    </div>
                    <StatusBadge status={result.vehicle.verificationStatus} />
                  </div>

                  {/* PERMIT */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1.5 text-sm">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <FileBadge className="w-4 h-4" /> RTO Permit
                    </h3>
                    <div className="font-bold font-mono text-slate-900">
                      {result.permit.permitNumber}
                    </div>
                    <div className="text-xs text-slate-600">
                      {result.permit.issuedBy} • Valid:{' '}
                      {result.permit.validity
                        ? new Date(result.permit.validity).toLocaleDateString('en-IN')
                        : 'N/A'}
                    </div>
                    <StatusBadge status={result.permit.status} />
                  </div>
                </div>
              )}

              {/* Show scannable QR + Print Sticker + Report Mismatch ONLY when a real trip verification result is active */}
              {result.token && (
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2 bg-slate-50 rounded-xl border shrink-0">
                      <QRCodeCanvas value={`${qrConfig.publicBaseUrl}/verify/${result.token}`} size={108} />
                    </div>
                    <div className="text-xs space-y-1.5 text-center sm:text-left">
                      <div className="font-bold text-slate-900">Shareable Trip Verification QR</div>
                      <div className="font-mono text-emerald-700 break-all">
                        {`${qrConfig.publicBaseUrl}/verify/${result.token}`}
                      </div>
                      <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="bg-slate-950 text-white font-semibold px-3 py-1 rounded-lg text-[11px]"
                        >
                          Print QR Sticker
                        </button>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={submitMismatch} className="bg-white rounded-2xl p-4 border border-amber-200 space-y-2 text-xs">
                    <div className="font-bold text-amber-900">Report Credential Mismatch</div>
                    <p className="text-slate-600">
                      Does the driver photo or auto number look different from this verified record?
                    </p>
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={mismatchText}
                      onChange={(e) => setMismatchText(e.target.value)}
                      placeholder="Describe the mismatch (e.g. different driver/auto number)..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="bg-red-700 hover:bg-red-800 text-white font-semibold px-3.5 py-1.5 rounded-lg"
                    >
                      Report to Traffic Police
                    </button>
                    {mismatchSent && <div className="text-emerald-700 font-semibold">{mismatchSent}</div>}
                    {mismatchErr && <div className="text-red-700 font-semibold">{mismatchErr}</div>}
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
