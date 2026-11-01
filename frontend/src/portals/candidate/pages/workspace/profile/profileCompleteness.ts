// ============================================================
// Clyptus Job Portal - Candidate Portal
// calculateProfileCompleteness — the only place the profile page reads
// its completeness percentage and missing items from.
//
// The backend (CandidateScoringService, weights in COMPLETENESS_WEIGHTS)
// recalculates the breakdown on every save and every read, and every
// profile mutation refreshes the cached profile. Reading it here keeps
// this page and the Dashboard on the same number; nothing is hardcoded.
// ============================================================

import { CandidateFullProfile } from '../../../lib/types';
import { CompletenessSuggestion, getCompletenessSuggestions } from './profileSections';

export interface ProfileCompleteness {
  /** 0–100, rounded. */
  percent: number;
  isComplete: boolean;
  /** What is still missing, actionable items first. */
  missing: CompletenessSuggestion[];
}

export function calculateProfileCompleteness(profile: CandidateFullProfile | null | undefined): ProfileCompleteness {
  if (!profile) return { percent: 0, isComplete: false, missing: [] };

  const sections = Object.values(profile.completionBreakdown || {});
  // Prefer the per-section breakdown (fresh on every response); fall back to the stored total.
  const raw = sections.length > 0 ? sections.reduce((sum, s) => sum + (s?.score || 0), 0) : profile.completionScore ?? 0;
  const percent = Math.min(100, Math.max(0, Math.round(raw)));

  return {
    percent,
    isComplete: percent >= 100,
    missing: getCompletenessSuggestions(profile),
  };
}
