import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  QrCode,
  IndianRupee,
  MapPin,
  AlertTriangle,
  Clock,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  RefreshCw,
  Star,
  Moon,
} from 'lucide-react';
import api, { checkBackendHealth } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function HomePage() {
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [fare, setFare] = useState(null);
  const [highlights, setHighlights] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  async function loadStatus() {
    setStatus('loading');
    setError('');
    try {
      const h = await checkBackendHealth();
      setHealth(h);
      try {
        const [fareRes, hiRes] = await Promise.all([
          api.get('/fares/active'),
          api.get('/public/highlights'),
        ]);
        setFare(fareRes.data.fareConfig);
        setHighlights(hiRes.data);
      } catch {
        setFare(null);
        setHighlights(null);
      }
      setStatus('ok');
    } catch (err) {
      setStatus('error');
      setError('Backend API is not reachable on http://localhost:5000.');
    }
  }

  useEffect(() => {
    loadStatus();
  }, []);

  const primaryCta = user
    ? user.role === 'PASSENGER'
      ? '/passenger'
      : user.role === 'DRIVER'
      ? '/driver'
      : '/police'
    : '/login';

  return (
    <div className="space-y-10">
      {/* Hero Section */}
      <section className="grid lg:grid-cols-5 gap-8 items-center bg-slate-950 text-white rounded-3xl p-8 sm:p-10 shadow-xl overflow-hidden relative">
        <div className="lg:col-span-3 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold px-3 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" /> Govt / Traffic Police Verified Platform
            </span>
            <span className="inline-flex items-center gap-1.5 bg-yellow-400/20 border border-yellow-400/40 text-yellow-300 text-xs font-semibold px-3 py-1 rounded-full">
              <MapPin className="w-3.5 h-3.5" /> Shivamogga City Bus Stand → Kuvempu University
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Know who is driving you. Know what you will pay. Know that the auto is authorized.
          </h1>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold px-5 py-3 rounded-xl transition"
            >
              <QrCode className="w-5 h-5" />
              SCAN → VERIFY → TRAVEL
            </Link>
            <Link
              to={primaryCta}
              className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold px-5 py-3 rounded-xl transition"
            >
              {user ? 'Open My Dashboard' : 'Login / Book a Ride'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Live System Status Card */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm uppercase tracking-wider text-slate-300">Live System Status</h2>
            <button
              type="button"
              onClick={loadStatus}
              className="text-xs inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg text-slate-200"
            >
              <RefreshCw className={`w-3 h-3 ${status === 'loading' ? 'animate-spin' : ''}`} />
              Check
            </button>
          </div>

          {status === 'loading' && (
            <div className="flex items-center gap-2 text-sm text-slate-300 py-3">
              <Loader2 className="w-4 h-4 animate-spin" /> Checking API & Atlas status...
            </div>
          )}

          {status === 'ok' && health && (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between bg-emerald-950/60 border border-emerald-700/60 px-3 py-2 rounded-lg">
                <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> Express REST API
                </span>
                <span className="text-emerald-200">ONLINE</span>
              </div>
              <div className="flex items-center justify-between bg-slate-800 px-3 py-2 rounded-lg">
                <span className="text-slate-400">MongoDB Atlas</span>
                <span className={health.database === 'CONNECTED' ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                  {health.database}
                </span>
              </div>
              <div className="flex items-center justify-between bg-slate-800 px-3 py-2 rounded-lg">
                <span className="text-slate-400">Approved Fare Rate</span>
                <span className="text-white font-bold">
                  ₹{Number(fare?.ratePerKm ?? 40).toFixed(2)}/km (Base ₹{Number(fare?.baseFare ?? 0).toFixed(2)} • {fare?.commissionPercent ?? 3}% Govt Comm.)
                </span>
              </div>
              <div className="flex items-center justify-between bg-slate-800 px-3 py-2 rounded-lg">
                <span className="text-slate-400">Night-Duty Limit</span>
                <span className="text-white font-semibold">{fare?.nightDutyLimitHours ?? 6} hrs max</span>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="flex items-start gap-2 bg-red-950/60 border border-red-700/60 p-3 rounded-lg text-xs text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
            Demo QR token ready: <span className="font-mono text-yellow-300">SVMG-QR-DEMO2026VERIFIED</span>
          </div>
        </div>
      </section>

      {/* Feature Pillars Mapped to Judging Criteria */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-sm">
          <IndianRupee className="w-6 h-6 text-emerald-700" />
          <h3 className="font-bold text-slate-900">Fair Fare & 3% Commission</h3>
          <p className="text-sm text-slate-600">
            DB-backed tariff: <strong>Base + (Distance × ₹/km) + Waiting</strong> with exact{' '}
            <strong>{fare?.commissionPercent ?? 3}% Govt Commission</strong> rounded to 2 decimals.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-sm">
          <QrCode className="w-6 h-6 text-amber-600" />
          <h3 className="font-bold text-slate-900">Opaque-Token QR Check</h3>
          <p className="text-sm text-slate-600">
            Zero personal data stored in the QR. Instant backend verification of Driver, Vehicle,
            RTO Permit, and active Trip.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-sm">
          <Clock className="w-6 h-6 text-indigo-600" />
          <h3 className="font-bold text-slate-900">Night-Duty & Expiry Locks</h3>
          <p className="text-sm text-slate-600">
            Automatically blocks unapproved drivers, expired licences/permits, and drivers exceeding
            the night-duty hour limit.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-sm">
          <MessageCircle className="w-6 h-6 text-green-600" />
          <h3 className="font-bold text-slate-900">WhatsApp & Safety Alerts</h3>
          <p className="text-sm text-slate-600">
            Clearly labelled Demo WhatsApp Booking flow plus simulated GPS/SOS alerts routed straight
            to Traffic Police.
          </p>
        </div>
      </section>

      {/* Live Passenger Ratings & Night Duty Section */}
      <section className="grid lg:grid-cols-2 gap-6">
        {/* Passenger Ratings */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-500 fill-amber-400" />
              Passenger Ratings
            </h2>
            <div className="text-right">
              <div className="text-2xl font-extrabold text-slate-900 leading-none">
                {highlights?.ratings?.totalRatings ? `${highlights.ratings.avgRating} / 5` : '—'}
              </div>
              <div className="text-xs text-slate-500">
                {highlights?.ratings?.totalRatings || 0} verified trip rating{highlights?.ratings?.totalRatings === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          {!highlights?.ratings?.recent?.length ? (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-5 text-center text-sm text-slate-500">
              No passenger ratings yet. Complete a verified trip to leave the first rating.
            </div>
          ) : (
            <div className="space-y-2.5">
              {highlights.ratings.recent.map((r) => (
                <div key={r.id} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {r.passengerName} <span className="font-mono text-slate-500">• {r.driverCode}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                      {Array.from({ length: r.score }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      ))}
                      <span className="ml-1 text-slate-700">{r.score}/5</span>
                    </span>
                  </div>
                  {r.comment && <p className="text-sm text-slate-600">“{r.comment}”</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Night Duty Safety */}
        <div className="bg-slate-950 text-white border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Moon className="w-5 h-5 text-yellow-400" />
              Night-Duty Safety Limit
            </h2>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                highlights?.nightDuty?.isNightNow
                  ? 'bg-indigo-500/30 border border-indigo-400/50 text-indigo-200'
                  : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
              }`}
            >
              {highlights?.nightDuty?.isNightNow ? 'NIGHT HOURS ACTIVE' : 'DAY HOURS'}
            </span>
          </div>

          <p className="text-sm text-slate-300">
            Drivers are automatically capped during night hours to prevent fatigue and keep
            late-night Shivamogga rides safe.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
              <div className="text-lg font-extrabold text-yellow-300">
                {String(highlights?.nightDuty?.startHour ?? fare?.nightDutyStartHour ?? 22).padStart(2, '0')}:00
              </div>
              <div className="text-[11px] text-slate-400">Starts</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
              <div className="text-lg font-extrabold text-yellow-300">
                {String(highlights?.nightDuty?.endHour ?? fare?.nightDutyEndHour ?? 5).padStart(2, '0')}:00
              </div>
              <div className="text-[11px] text-slate-400">Ends</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
              <div className="text-lg font-extrabold text-white">
                {highlights?.nightDuty?.limitHours ?? fare?.nightDutyLimitHours ?? 6} hrs
              </div>
              <div className="text-[11px] text-slate-400">Max Limit</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
              <div className="text-lg font-extrabold text-emerald-400">
                {highlights?.nightDuty?.compliantDrivers ?? 0}
              </div>
              <div className="text-[11px] text-slate-400">Eligible</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs text-slate-300">
            <span>
              Approved drivers within limit:{' '}
              <strong className="text-emerald-300">
                {highlights?.nightDuty?.compliantDrivers ?? 0} / {highlights?.nightDuty?.approvedDrivers ?? 0}
              </strong>
            </span>
            <span className="text-amber-300">
              Auto-blocked at limit: <strong>{highlights?.nightDuty?.limitReachedDrivers ?? 0}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Problem -> Solution + Fictional Demo Credentials */}
      <section className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            Real Shivamogga Problems Solved
          </h2>
          <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
            <li><strong>Overcharging & fare disputes</strong> → Pre-booking ₹40/km standardized fare & digital receipt.</li>
            <li><strong>Unverified autos & expired permits</strong> → Police/RTO approval queue & instant QR badge check.</li>
            <li><strong>Night-time fatigue & passenger safety</strong> → Night-duty hour limit, GPS/SOS alerts & 112 helpline.</li>
            <li><strong>Zero digital accountability</strong> → Ratings (1 per trip), complaints w/ evidence & audit trail.</li>
          </ul>
        </div>

        <div className="bg-slate-100 border border-slate-200 rounded-2xl p-6 space-y-3">
          <h2 className="text-xl font-bold text-slate-900">Fictional Demo Accounts (after seeding)</h2>
          <p className="text-xs text-slate-600">
            All seeded demo accounts use password: <code className="bg-white px-2 py-0.5 rounded border">Password@123</code>
          </p>
          <div className="grid sm:grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-white p-2.5 rounded-lg border">
              <div className="font-sans font-bold text-slate-700">Passenger</div>
              passenger@shivamoggaauto.demo
            </div>
            <div className="bg-white p-2.5 rounded-lg border">
              <div className="font-sans font-bold text-emerald-700">Driver 1 (Approved/Online)</div>
              driver1@shivamoggaauto.demo
            </div>
            <div className="bg-white p-2.5 rounded-lg border">
              <div className="font-sans font-bold text-amber-700">Driver 2 (Pending)</div>
              driver2@shivamoggaauto.demo
            </div>
            <div className="bg-white p-2.5 rounded-lg border">
              <div className="font-sans font-bold text-blue-700">Traffic Police (Seeded)</div>
              police@shivamoggaauto.demo
            </div>
            <div className="bg-white p-2.5 rounded-lg border sm:col-span-2">
              <div className="font-sans font-bold text-purple-700">Admin (Seeded)</div>
              admin@shivamoggaauto.demo
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
