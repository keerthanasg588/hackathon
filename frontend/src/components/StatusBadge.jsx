import React from 'react';

const STYLE_MAP = {
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  VERIFIED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  RESOLVED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PASSED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PAID: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  SIMULATED_PAID: 'bg-emerald-100 text-emerald-800 border-emerald-200',

  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  EXPIRING_SOON: 'bg-amber-100 text-amber-800 border-amber-200',
  WARNING: 'bg-amber-100 text-amber-800 border-amber-200',
  IN_REVIEW: 'bg-blue-100 text-blue-800 border-blue-200',
  UNDER_REVIEW: 'bg-blue-100 text-blue-800 border-blue-200',
  REQUESTED: 'bg-amber-100 text-amber-800 border-amber-200',
  ACCEPTED: 'bg-blue-100 text-blue-800 border-blue-200',
  STARTED: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  OPEN: 'bg-red-100 text-red-800 border-red-200',

  REJECTED: 'bg-red-100 text-red-800 border-red-200',
  EXPIRED: 'bg-red-100 text-red-800 border-red-200',
  SUSPENDED: 'bg-red-100 text-red-800 border-red-200',
  FLAGGED: 'bg-red-100 text-red-800 border-red-200',
  FAILED: 'bg-red-100 text-red-800 border-red-200',
  CANCELLED: 'bg-slate-200 text-slate-700 border-slate-300',
  DISMISSED: 'bg-slate-200 text-slate-700 border-slate-300',
};

export default function StatusBadge({ status }) {
  const key = String(status || 'UNKNOWN').toUpperCase();
  let classes = STYLE_MAP[key];
  if (!classes) {
    if (key.includes('APPROVED') || key.includes('VERIFIED') || key.includes('ACTIVE')) {
      classes = 'bg-emerald-100 text-emerald-800 border-emerald-200';
    } else if (key.includes('EXPIRED') || key.includes('INVALID') || key.includes('FAIL') || key.includes('SUSPEND') || key.includes('REJECT')) {
      classes = 'bg-red-100 text-red-800 border-red-200';
    } else if (key.includes('PENDING') || key.includes('EXPIRING') || key.includes('WARN')) {
      classes = 'bg-amber-100 text-amber-800 border-amber-200';
    } else {
      classes = 'bg-slate-100 text-slate-700 border-slate-200';
    }
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${classes}`}>
      {key.replaceAll('_', ' ')}
    </span>
  );
}
