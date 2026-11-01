// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// ProgressRing — green circular progress with the percentage centred.
// ============================================================

import React from 'react';

export interface ProgressRingProps {
  /** 0–100; values outside are clamped. */
  value: number;
  /** Outer diameter in px. */
  size?: number;
  strokeWidth?: number;
  /** Accessible name; defaults to "Profile N% complete". */
  label?: string;
  className?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({ value, size = 96, strokeWidth = 8, label, className = '' }) => {
  const percent = Math.round(Math.min(100, Math.max(0, value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - percent / 100);

  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? `Profile ${percent}% complete`}
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={strokeWidth} className="stroke-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="stroke-success transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute text-[24px] font-bold text-ink" aria-hidden="true">
        {percent}%
      </span>
    </div>
  );
};

export default ProgressRing;
