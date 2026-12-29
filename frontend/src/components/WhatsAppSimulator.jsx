import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  Send,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import api from '../services/api.js';

export default function WhatsAppSimulator({ onTripChanged }) {
  const [session, setSession] = useState(null);
  const [meta, setMeta] = useState({ cloudApiConfigured: false, places: [], destinationRows: [], templateName: '' });
  const [input, setInput] = useState('');
  const [pickupPick, setPickupPick] = useState('Shivamogga City Bus Stand');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  async function loadSimulator() {
    setError('');
    try {
      const { data } = await api.get('/whatsapp/simulator');
      setSession(data.session);
      setMeta({
        cloudApiConfigured: data.cloudApiConfigured,
        places: data.places || [],
        destinationRows: data.destinationRows || [],
        templateName: data.templateName || 'trip_status_update',
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load WhatsApp simulator.');
    }
  }

  useEffect(() => {
    loadSimulator();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.transcript?.length]);

  async function sendPayload(payload) {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/whatsapp/simulate', payload);
      setSession(data.session);
      setInput('');
      if (onTripChanged) onTripChanged();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send message.');
    } finally {
      setLoading(false);
    }
  }

  async function resetChat() {
    setLoading(true);
    try {
      const { data } = await api.post('/whatsapp/simulator/reset');
      setSession(data.session);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reset chat.');
    } finally {
      setLoading(false);
    }
  }

  function shareSelectedPickup() {
    const place = meta.places.find((p) => p.label === pickupPick);
    if (!place) return;
    sendPayload({
      location: {
        latitude: place.lat,
        longitude: place.lng,
        name: place.label,
        address: 'Shivamogga (Shared via Simulator)',
      },
    });
  }

  const transcript = session?.transcript || [];
  const lastOut = [...transcript].reverse().find((m) => m.direction === 'OUT');
  const activeButtons = lastOut?.payload?.interactive?.type === 'button'
    ? lastOut.payload.interactive.action?.buttons || []
    : [];
  const activeListRows = lastOut?.payload?.interactive?.type === 'list'
    ? lastOut.payload.interactive.action?.sections?.[0]?.rows || []
    : [];
  const awaitingLocation = lastOut?.payload?.interactive?.type === 'location_request_message';

  return (
    <div className="max-w-3xl bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="bg-emerald-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm flex flex-wrap items-center gap-2">
              Auto_Booking WhatsApp
              <span className="text-[10px] font-bold bg-yellow-400 text-slate-950 px-2 py-0.5 rounded-full">
                LOCAL DEMO CHAT SIMULATOR
              </span>
            </div>
            <div className="text-[11px] text-emerald-100">
              {meta.cloudApiConfigured
                ? 'Meta Cloud API configured • Backup simulator active'
                : 'Cloud API keys not set in .env • Running backup simulator using real backend logic'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSimulator}
            className="text-xs inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 px-2.5 py-1.5 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Updates
          </button>
          <button
            type="button"
            onClick={resetChat}
            className="text-xs inline-flex items-center gap-1 bg-white/15 hover:bg-red-600 px-2.5 py-1.5 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Step & 24h status bar */}
      <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 text-slate-600">
        <span>
          Current Step: <strong className="font-mono text-slate-900">{session?.step || 'IDLE'}</strong>
        </span>
        <span>
          Phone Linked: <strong className="font-mono">{session?.waId || '—'}</strong> • Template: <code className="bg-white px-1 rounded border">{meta.templateName}</code>
        </span>
      </div>

      {error && (
        <div className="m-3 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Chat Transcript */}
      <div className="bg-[#efeae2] p-4 space-y-3 h-[380px] overflow-y-auto">
        {transcript.length === 0 && (
          <div className="bg-white/90 rounded-xl p-4 text-center text-xs text-slate-600 max-w-md mx-auto shadow-sm space-y-2">
            <p className="font-bold text-slate-800">Backup Demo Simulator Ready</p>
            <p>
              Reuses the exact same Express backend, MongoDB Atlas models, 3% commission fare engine,
              driver matching, and QR verification as Meta&apos;s official WhatsApp Cloud API webhook.
            </p>
            <button
              type="button"
              onClick={() => sendPayload({ text: 'Hi' })}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2 rounded-lg text-xs"
            >
              Send &ldquo;Hi&rdquo; to Start
            </button>
          </div>
        )}

        {transcript.map((m, idx) => {
          const isIn = m.direction === 'IN';
          const isLocPin = m.type === 'location' && m.direction === 'OUT' && m.payload?.location;
          const verifyMatch = m.text?.match(/https?:\/\/[^\s]+\/verify\/([A-Z0-9-]+)/i);

          return (
            <div key={idx} className={`flex ${isIn ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-sm whitespace-pre-wrap break-words ${
                  isIn ? 'bg-[#d9fdd3] text-slate-900' : 'bg-white text-slate-900'
                }`}
              >
                {m.sentVia === 'TEMPLATE_FALLBACK' && (
                  <div className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded mb-1 inline-block">
                    Outside 24h Window • Approved Template
                  </div>
                )}

                {isLocPin ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <MapPin className="w-4 h-4 shrink-0" />
                      {m.payload.location.name}
                    </div>
                    <div className="text-xs text-slate-600">{m.payload.location.address}</div>
                    <div className="font-mono text-[11px] bg-slate-100 rounded px-2 py-1 inline-block">
                      {Number(m.payload.location.latitude).toFixed(4)}, {Number(m.payload.location.longitude).toFixed(4)}
                    </div>
                  </div>
                ) : (
                  <div>{m.text}</div>
                )}

                {verifyMatch && (
                  <Link
                    to={`/verify/${verifyMatch[1]}`}
                    className="mt-2 inline-flex items-center gap-1 bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Open Verification Link
                  </Link>
                )}

                <div className="text-[10px] text-slate-400 text-right mt-1">
                  {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {!isIn && m.sentVia === 'LOCAL_SIMULATOR' && ' • SIM'}
                  {!isIn && m.sentVia === 'META_CLOUD_API' && ' • CLOUD API'}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Contextual Interactive Controls */}
      <div className="bg-slate-50 border-t border-slate-200 p-3 space-y-2">
        {awaitingLocation && (
          <div className="flex flex-wrap items-center gap-2 bg-white border border-emerald-200 rounded-xl p-2.5">
            <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
            <select
              value={pickupPick}
              onChange={(e) => setPickupPick(e.target.value)}
              className="flex-1 min-w-[180px] rounded-lg border px-2.5 py-1.5 text-xs"
            >
              {meta.places.map((p) => (
                <option key={p.label} value={p.label}>{p.label}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={shareSelectedPickup}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-3 py-1.5 rounded-lg text-xs"
            >
              Share Pickup Location
            </button>
          </div>
        )}

        {activeButtons.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeButtons.map((b) => (
              <button
                key={b.reply.id}
                type="button"
                disabled={loading}
                onClick={() => sendPayload({ buttonId: b.reply.id, text: b.reply.title })}
                className="bg-white hover:bg-emerald-50 border border-emerald-600 text-emerald-800 font-semibold px-3.5 py-1.5 rounded-full text-xs transition"
              >
                {b.reply.title}
              </button>
            ))}
          </div>
        )}

        {activeListRows.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {activeListRows.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={loading}
                onClick={() => sendPayload({ listRowId: r.id, text: r.title })}
                className="bg-white hover:bg-yellow-100 border border-slate-300 text-slate-800 font-medium px-2.5 py-1 rounded-lg text-xs transition"
              >
                {r.title}
              </button>
            ))}
          </div>
        )}

        {/* Free text composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) sendPayload({ text: input.trim() });
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Type "Hi", a landmark, "Cancel", or rating "5 Smooth ride!"...'
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 text-sm disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
