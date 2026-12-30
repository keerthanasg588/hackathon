import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { PhoneCall, QrCode, LogOut, LayoutDashboard, Home, Share2, Copy, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState(
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  );
  const [shareHint, setShareHint] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .get('/qr/config')
      .then(({ data }) => {
        if (data?.publicBaseUrl) {
          setShareUrl(data.publicBaseUrl);
          setShareHint(data.hint || '');
        }
      })
      .catch(() => {});
  }, []);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const inp = document.createElement('input');
      inp.value = shareUrl;
      document.body.appendChild(inp);
      inp.select();
      document.execCommand('copy');
      document.body.removeChild(inp);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleNativeShare() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Auto_Booking — Scan • Verify • Travel',
          text: 'Book verified auto-rickshaws with transparent fares and instant QR verification.',
          url: shareUrl,
        });
      } catch {}
    } else {
      handleCopyLink();
    }
  }

  function dashboardPath() {
    if (!user) return '/login';
    if (user.role === 'PASSENGER') return '/passenger';
    if (user.role === 'DRIVER') return '/driver';
    return '/police';
  }

  function handleLogout() {
    logout();
    navigate('/');
  }

  const navClass = (path) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition ${
      location.pathname === path ? 'bg-yellow-400 text-slate-950' : 'text-slate-200 hover:bg-slate-800'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Persistent Emergency Helpline Banner */}
      <div className="bg-red-700 text-white text-xs sm:text-sm py-2 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <PhoneCall className="w-4 h-4 shrink-0" />
            Emergency Helpline: <a href="tel:112" className="underline font-bold">112</a> | Shivamogga Traffic Police (Demo):{' '}
            <strong>08182-222-100</strong>
          </span>
          <span className="bg-yellow-400 text-slate-950 font-bold px-2.5 py-0.5 rounded-full text-xs">
            DEMO MAP MODE
          </span>
        </div>
      </div>

      {/* Main Header */}
      <header className="bg-slate-950 text-white border-b border-yellow-400/20 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-yellow-400 text-slate-950 flex items-center justify-center font-black">
              AB
            </div>
            <div>
              <div className="font-bold text-base leading-tight">Auto_Booking</div>
              <div className="text-[11px] text-yellow-300 tracking-wider">SCAN • VERIFY • TRAVEL</div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-2">
            <Link to="/" className={navClass('/')}>
              <span className="inline-flex items-center gap-1"><Home className="w-3.5 h-3.5" />Home</span>
            </Link>
            <Link to="/verify" className={navClass('/verify')}>
              <span className="inline-flex items-center gap-1"><QrCode className="w-3.5 h-3.5" />Scan QR</span>
            </Link>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-600 text-white transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share App
            </button>
            {user ? (
              <>
                <Link to={dashboardPath()} className={navClass(dashboardPath())}>
                  <span className="inline-flex items-center gap-1">
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    {user.role === 'ADMIN' ? 'Admin / Police' : user.role.charAt(0) + user.role.slice(1).toLowerCase()}
                  </span>
                </Link>
                <span className="hidden sm:inline text-xs text-slate-400 pl-2">
                  {user.name} ({user.role})
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-800 hover:bg-red-700 text-white transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className={navClass('/login')}>Login</Link>
                <Link
                  to="/register"
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-yellow-400 text-slate-950 hover:bg-yellow-300 transition"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500">
        Auto_Booking • Demo Map Mode • Demo / Simulated Payment • Prototype for Hackathon Demo
      </footer>

      {/* Share App Link Modal */}
      {shareOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <Share2 className="w-5 h-5 text-emerald-700" />
                Share Auto_Booking
              </h3>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <QRCodeCanvas value={shareUrl} size={180} />
            </div>

            <div className="flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>

            {shareHint && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                {shareHint}
              </p>
            )}

            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 rounded-xl text-sm"
            >
              <Share2 className="w-4 h-4" />
              {copied ? 'Link Copied to Clipboard!' : 'Share App Link'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
