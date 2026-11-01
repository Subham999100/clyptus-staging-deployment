// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: OnboardingHeader
// Shared floating navbar across all onboarding steps
// Matching reference image: floating white card, rounded corners, subtle shadow
// ============================================================

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Logo } from '@/features/landing/components/shared/Logo';

export const OnboardingHeader: React.FC = () => {
  return (
    <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-2 relative z-30">
      <div className="bg-white rounded-2xl border border-[#DFE7F2] shadow-[0_2px_12px_rgba(16,26,51,0.04)] px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between">
        {/* Left: Clyptus Logo + Badge */}
        <div className="flex items-center gap-3 sm:gap-4">
          <Logo size="landing" />
          <span className="text-[11px] sm:text-xs font-semibold text-[#FF5A0A] px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FFF4EB] border border-[#FFE2D1] tracking-tight">
            Candidate Onboarding
          </span>
        </div>

        {/* Right: Security Status Indicator */}
        <div className="flex items-center gap-2 text-xs text-[#647A9B] font-medium">
          <ShieldCheck className="w-4 h-4 text-[#079B73] fill-[#079B73]/15 shrink-0" />
          <span className="hidden xs:inline sm:inline">All data auto-saved securely</span>
        </div>
      </div>
    </header>
  );
};
