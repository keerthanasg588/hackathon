import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PhoneCall, QrCode, LogOut, LayoutDashboard, Home } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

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
              SA
            </div>
            <div>
              <div className="font-bold text-base leading-tight">Shivamogga Smart Auto</div>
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
        Shivamogga Smart Auto-Rickshaw Management • Demo Map Mode • Demo / Simulated Payment • Prototype for Hackathon Demo
      </footer>
    </div>
  );
}
