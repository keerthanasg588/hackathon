import React from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center gap-2 text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin" />
        Checking session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="max-w-xl mx-auto my-16 p-6 bg-red-50 border border-red-200 rounded-2xl text-red-800 text-center space-y-2">
        <ShieldAlert className="w-10 h-10 mx-auto text-red-600" />
        <h2 className="text-xl font-bold">Access Denied</h2>
        <p className="text-sm">
          Your role (<strong>{user.role}</strong>) does not have permission to open this dashboard.
        </p>
      </div>
    );
  }

  return children;
}
