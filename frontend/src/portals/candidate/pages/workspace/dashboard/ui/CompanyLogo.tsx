// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// CompanyLogo — the logo URL from the API, or a coloured circle with the
// company initial when there is no URL or the image fails to load.
// ============================================================

import React, { useEffect, useState } from 'react';

type LogoSize = 'sm' | 'md' | 'lg';

const SIZES: Record<LogoSize, string> = {
  sm: 'w-8 h-8 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-12 h-12 text-lg',
};

const FALLBACK_TONES = [
  'bg-brand-soft text-action',
  'bg-info-soft text-info',
  'bg-violet-soft text-violet',
  'bg-success-soft text-success',
  'bg-amber-soft text-amber',
];

/** Same company, same colour, on every render. */
function toneFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return FALLBACK_TONES[Math.abs(hash) % FALLBACK_TONES.length];
}

export interface CompanyLogoProps {
  name: string;
  logoUrl?: string | null;
  size?: LogoSize;
  className?: string;
}

export const CompanyLogo: React.FC<CompanyLogoProps> = ({ name, logoUrl, size = 'md', className = '' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoUrl]);

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${SIZES[size]} shrink-0 rounded-[8px] object-contain bg-surface ${className}`}
      />
    );
  }

  const initial = name.trim().charAt(0).toUpperCase() || '?';
  // The company name is always shown next to the logo, so the fallback is decorative
  return (
    <span
      aria-hidden="true"
      className={`${SIZES[size]} ${toneFor(name)} shrink-0 rounded-full inline-flex items-center justify-center font-bold select-none ${className}`}
    >
      {initial}
    </span>
  );
};

export default CompanyLogo;
