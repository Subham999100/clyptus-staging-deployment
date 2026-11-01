// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: CompanyMonogram
// Displays company logo if available, or company initials monogram
// No inbuilt/hardcoded SVGs - sourced from company data
// ============================================================

import React from 'react';
import { getCompanyInitials } from '../lib/format';

interface CompanyMonogramProps {
  name?: string | null;
  logoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
}

export const CompanyMonogram: React.FC<CompanyMonogramProps> = ({
  name = '',
  logoUrl,
  size = 'md',
  className = '',
}) => {
  const sizeClasses = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-14 h-14 text-base font-bold',
    xl: 'w-16 h-16 text-lg font-bold',
    '2xl': 'w-18 h-18 sm:w-20 sm:h-20 text-xl font-extrabold',
  }[size];

  // If real logoUrl is provided from company profile / database
  if (logoUrl && typeof logoUrl === 'string' && logoUrl.trim().length > 0) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0 shadow-2xs ${sizeClasses} ${className}`}
        title={name || 'Company'}
      >
        <img
          src={logoUrl}
          alt={name || 'Company logo'}
          className="w-full h-full object-contain p-1"
          onError={(e) => {
            // Hide broken image and fall back to initials text
            (e.currentTarget as HTMLElement).style.display = 'none';
          }}
        />
      </div>
    );
  }

  const initials = getCompanyInitials(name);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-slate-100 to-slate-200/80 border border-slate-200 text-slate-700 font-bold select-none shrink-0 shadow-2xs ${sizeClasses} ${className}`}
      aria-hidden="true"
      title={name || 'Company'}
    >
      {initials}
    </div>
  );
};
