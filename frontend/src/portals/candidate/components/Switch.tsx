// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: Switch — accessible on/off toggle (role="switch")
// ============================================================

import React from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name; use labelledBy instead when a visible label exists. */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
  id?: string;
  /** sm: compact inline control (header); md: default. */
  size?: 'sm' | 'md';
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  labelledBy,
  describedBy,
  disabled = false,
  id,
  size = 'md',
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={labelledBy ? undefined : label}
    aria-labelledby={labelledBy}
    aria-describedby={describedBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex ${size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'} shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:cursor-not-allowed disabled:opacity-60 ${
      checked ? 'bg-brand' : 'bg-line-strong'
    }`}
  >
    <span
      aria-hidden="true"
      className={`inline-block rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
        size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
      } ${checked ? (size === 'sm' ? 'translate-x-[18px]' : 'translate-x-[22px]') : 'translate-x-0.5'}`}
    />
  </button>
);

export default Switch;
