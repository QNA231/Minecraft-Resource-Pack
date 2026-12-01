import React from 'react';

export default function PackForgeLogo({ className = 'w-9 h-9' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="PackForge logo"
    >
      <defs>
        <linearGradient id="pf-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162220" />
          <stop offset="100%" stopColor="#10151b" />
        </linearGradient>
        <linearGradient id="pf-top" x1="16" y1="12" x2="48" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
        <linearGradient id="pf-left" x1="14" y1="24" x2="32" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#065f46" />
        </linearGradient>
        <linearGradient id="pf-right" x1="32" y1="24" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
      </defs>

      {/* Rounded badge container */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#pf-bg)" stroke="#34d399" strokeOpacity="0.32" strokeWidth="1.5" />

      {/* Bottom stacked pack layer shadow */}
      <path d="M14 40L32 50L50 40" stroke="#10b981" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 45L32 55L50 45" stroke="#34d399" strokeOpacity="0.25" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

      {/* Main isometric forged cube */}
      <path d="M32 11L50 21L32 31L14 21L32 11Z" fill="url(#pf-top)" />
      <path d="M14 21L32 31V44L14 34V21Z" fill="url(#pf-left)" />
      <path d="M50 21L32 31V44L50 34V21Z" fill="url(#pf-right)" />

      {/* Subtle highlight edge & forge spark */}
      <path d="M32 11L50 21L32 31L14 21L32 11Z" stroke="#a7f3d0" strokeOpacity="0.6" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M32 31V44" stroke="#a7f3d0" strokeOpacity="0.45" strokeWidth="1" />
      <circle cx="48" cy="14" r="2.2" fill="#fbbf24" />
    </svg>
  );
}
