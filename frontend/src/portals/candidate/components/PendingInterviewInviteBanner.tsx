// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: PendingInterviewInviteBanner
// Reminds a signed-in candidate about an AI interview link they opened
// before logging in / registering (registration ignores ?next=).
// ============================================================

import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { clearPendingInterviewInvite, getPendingInterviewInvite, interviewInvitePath } from '../lib/pendingInvite';

export const PendingInterviewInviteBanner: React.FC = () => {
  const location = useLocation();
  const [token, setToken] = useState<string | null>(() => getPendingInterviewInvite());

  // Re-read on navigation: the invite page clears it once accepted, declined or unavailable.
  useEffect(() => {
    setToken(getPendingInterviewInvite());
  }, [location.pathname]);

  if (!token) return null;

  return (
    <div role="status" className="mb-6 flex items-center gap-3 rounded-2xl border border-[#F5C9A8] bg-[#FFF1E6] px-4 py-3 text-sm text-[#1B1A17]">
      <Sparkles className="w-4 h-4 flex-shrink-0 text-[#C2410C]" />
      <span className="flex-1">You have a pending AI interview invitation.</span>
      <Link to={interviewInvitePath(token)} className="font-semibold text-[#C2410C] hover:text-[#9A3412]">
        Continue
      </Link>
      <button
        type="button"
        aria-label="Dismiss interview reminder"
        onClick={() => {
          clearPendingInterviewInvite();
          setToken(null);
        }}
        className="p-1 rounded-lg text-[#8C827A] hover:text-[#1B1A17]"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
