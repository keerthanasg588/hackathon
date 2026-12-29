import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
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
  Loader2,
  PhoneCall,
} from 'lucide-react';
import api from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';

export default function QRVerifyPage() {
  const { token: urlToken } = useParams();
  const [tokenInput, setTokenInput] = useState(urlToken || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const scannerRef = useRef(null);

  async function verifyToken(rawToken) {
    const clean = String(rawToken || '').trim();
    if (!clean) return;
    setLoading(true);
    setResult(null);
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
    if (urlToken) {
      setTokenInput(urlToken);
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
          setTokenInput(decodedText);
          stopCamera();
          verifyToken(decodedText);
        },
        () => {}
      );
    } catch (err) {
      setScanning(false);
      setCameraError('Camera unavailable or permission denied. Use the token input or demo button below.');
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

  const baseApi = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api$/, '');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Spotlight Header */}
      <div className="bg-slate-950 text-white rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 bg-yellow-400 text-slate-950 text-xs font-black px-3 py-1 rounded-full">
            <QrCode className="w-3.5 h-3.5" /> STANDOUT FEATURE
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">SCAN → VERIFY → TRAVEL</h1>
          <p className="text-sm text-slate-300">
            QR codes store <strong>only an opaque verification token</strong> — never personal data.
            The backend verifies driver identity, RTO permit validity, and approved fare in real time.
          </p>
        </div>
        <a
          href="tel:112"
          className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-xl text-sm shrink-0"
        >
          <PhoneCall className="w-4 h-4" /> SOS / 112
        </a>
      </div>

      {/* Scanner & Manual Input */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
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
            placeholder="Paste or scan QR token (e.g. SVMG-QR-DEMO2026VERIFIED)"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-mono focus:ring-2 focus:ring-yellow-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 bg-slate-950 hover:bg-slate-800 text-white font-semibold px-5 py-2.5 rounded-xl transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Verify Token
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
          <button
            type="button"
            onClick={() => {
              setTokenInput('SVMG-QR-DEMO2026VERIFIED');
              verifyToken('SVMG-QR-DEMO2026VERIFIED');
            }}
            className="text-xs font-semibold bg-yellow-100 hover:bg-yellow-200 border border-yellow-400 text-slate-900 px-3 py-2 rounded-lg"
          >
            Try Verified Demo QR
          </button>
          <button
            type="button"
            onClick={() => {
              setTokenInput('SVMG-QR-FAKE00000000');
              verifyToken('SVMG-QR-FAKE00000000');
            }}
            className="text-xs font-semibold bg-red-50 hover:bg-red-100 border border-red-300 text-red-700 px-3 py-2 rounded-lg"
          >
            Test Invalid QR
          </button>
        </div>

        {cameraError && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">{cameraError}</p>}
        <div id="qr-reader-region" className={scanning ? 'w-full max-w-sm mx-auto rounded-xl overflow-hidden border border-slate-300' : 'hidden'} />
      </div>

      {/* Verification Result */}
      {loading && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Contacting backend verification service...
        </div>
      )}

      {result && !loading && (
        <div
          className={`rounded-3xl border-2 p-6 space-y-6 shadow-md ${
            result.isVerified
              ? 'bg-emerald-50 border-emerald-500'
              : 'bg-red-50 border-red-500'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {result.isVerified ? (
                <ShieldCheck className="w-10 h-10 text-emerald-700" />
              ) : (
                <ShieldX className="w-10 h-10 text-red-700" />
              )}
              <div>
                <h2 className={`text-2xl font-black ${result.isVerified ? 'text-emerald-900' : 'text-red-900'}`}>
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

          {result.driver && (
            <div className="grid md:grid-cols-2 gap-4">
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
                      className="w-14 h-14 rounded-full object-cover border"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-slate-900 text-yellow-400 flex items-center justify-center font-black text-lg">
                      {result.driver.name?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="text-sm space-y-0.5">
                    <div className="font-bold text-slate-900">{result.driver.name}</div>
                    <div className="text-xs font-mono text-slate-600">{result.driver.driverId}</div>
                    <StatusBadge status={result.driver.verificationStatus} />
                  </div>
                </div>
              </div>

              {/* VEHICLE */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1.5 text-sm">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Car className="w-4 h-4" /> Vehicle
                </h3>
                <div className="font-black text-lg font-mono text-slate-900">{result.vehicle.registrationNumber}</div>
                <div className="text-xs text-slate-600">
                  {result.vehicle.model} • {result.vehicle.type.replaceAll('_', ' ')} • ID: {result.vehicle.vehicleId}
                </div>
                <StatusBadge status={result.vehicle.verificationStatus} />
              </div>

              {/* PERMIT */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1.5 text-sm">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileBadge className="w-4 h-4" /> RTO Permit
                </h3>
                <div className="font-bold font-mono text-slate-900">{result.permit.permitNumber}</div>
                <div className="text-xs text-slate-600">
                  Issued by: {result.permit.issuedBy} • Valid until:{' '}
                  {result.permit.validity ? new Date(result.permit.validity).toLocaleDateString() : 'N/A'}
                </div>
                <StatusBadge status={result.permit.status} />
              </div>

              {/* TRIP */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1.5 text-xs">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Route className="w-4 h-4" /> Trip & Fare ({result.trip.mapMode})
                </h3>
                <div className="font-mono font-bold text-slate-900 text-sm">{result.trip.tripId}</div>
                <div><strong>Pickup:</strong> {result.trip.pickup}</div>
                <div><strong>Destination:</strong> {result.trip.destination}</div>
                <div><strong>Distance / ETA:</strong> {result.trip.distanceKm} km • ~{result.trip.etaMinutes} min</div>
                <div>
                  <strong>Approved Rate:</strong> ₹{Number(result.trip.fareRatePerKm || 0).toFixed(2)}/km • Base: ₹{Number(result.trip.baseFare || 0).toFixed(2)} • Govt Commission: {result.trip.commissionPercent ?? 3}%
                </div>
                <div className="text-sm font-bold text-emerald-700">
                  Fare: ₹{Number(result.trip.finalFare ?? result.trip.estimatedFare ?? 0).toFixed(2)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({result.trip.finalFare != null ? 'Final' : 'Estimated'})
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <StatusBadge status={result.trip.status} />
                  <span className="text-slate-500">
                    {result.trip.bookingTime ? new Date(result.trip.bookingTime).toLocaleString() : ''}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
