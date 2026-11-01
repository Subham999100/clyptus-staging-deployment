// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Small labels: StatusPill (application status), MatchPill ("95% Match"),
// SkillChip (grey skill tag) and NewBadge (pink "New").
// ============================================================

import React from 'react';
import { ApplicationStage } from '../../../../lib/types';

export type PillTone = 'info' | 'amber' | 'success' | 'red' | 'violet' | 'neutral';

const TONES: Record<PillTone, string> = {
  info: 'bg-info-soft text-info',
  amber: 'bg-amber-soft text-amber',
  success: 'bg-success-soft text-success',
  red: 'bg-red-soft text-red',
  violet: 'bg-violet-soft text-violet',
  neutral: 'bg-chip text-muted',
};

const PILL = 'inline-flex items-center h-7 px-2.5 rounded-[6px] text-[13px] whitespace-nowrap';

/** Dashboard wording and colour per stage (other pages keep STAGE_CONFIG). */
export const STATUS_PILLS: Record<ApplicationStage, { label: string; tone: PillTone }> = {
  APPLIED: { label: 'Applied', tone: 'info' },
  SCREENING: { label: 'Under Review', tone: 'amber' },
  SHORTLISTED: { label: 'Shortlisted', tone: 'success' },
  INTERVIEW: { label: 'Interview', tone: 'violet' },
  OFFER: { label: 'Offer', tone: 'success' },
  HIRED: { label: 'Hired', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
};

export const StatusPill: React.FC<{ status: ApplicationStage | string; className?: string }> = ({ status, className = '' }) => {
  const config = STATUS_PILLS[status as ApplicationStage] ?? { label: status, tone: 'neutral' as const };
  return <span className={`${PILL} font-medium ${TONES[config.tone]} ${className}`}>{config.label}</span>;
};

export const MatchPill: React.FC<{ score: number; className?: string }> = ({ score, className = '' }) => (
  <span className={`${PILL} font-semibold ${TONES.success} ${className}`}>
    {Math.round(Math.min(100, Math.max(0, score)))}% Match
  </span>
);

export const SkillChip: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center h-7 px-3 rounded-[6px] bg-chip text-[13px] text-body whitespace-nowrap">{label}</span>
);

export const NewBadge: React.FC<{ label?: string }> = ({ label = 'New' }) => (
  <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-badge-new text-white text-xs font-semibold">{label}</span>
);
