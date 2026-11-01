// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Profile Progress checklist: groups the backend's completionBreakdown
// (CandidateScoringService) into the rows shown on the dashboard. Uses
// calculateProfileCompleteness, the same source as the profile page, so
// the percentage and the "Add now" targets always match it.
// ============================================================

import { CandidateFullProfile } from '../../../lib/types';
import { calculateProfileCompleteness } from '../profile/profileCompleteness';
import { profileSectionHref } from '../profile/profileSections';

interface ChecklistGroup {
  id: string;
  label: string;
  /** Label while incomplete, when it should read as a task. */
  todoLabel?: string;
  /** completionBreakdown keys that make up this row. */
  keys: string[];
}

export const CHECKLIST_GROUPS: ChecklistGroup[] = [
  { id: 'personal', label: 'Personal details', keys: ['basicDetails', 'photo', 'headline'] },
  { id: 'experience', label: 'Work experience', keys: ['experience'] },
  { id: 'education', label: 'Education', keys: ['education'] },
  { id: 'skills', label: 'Skills', keys: ['skills'] },
  { id: 'resume', label: 'Resume', keys: ['resume'] },
  { id: 'jobPreferences', label: 'Job preferences', keys: ['jobPreferences'] },
  { id: 'summary', label: 'Profile summary', todoLabel: 'Complete profile summary', keys: ['about'] },
];

export interface ChecklistItem {
  id: string;
  label: string;
  complete: boolean;
  /** Opens the section's form on the profile page; null when nothing can be fixed there yet. */
  href: string | null;
}

/** Suggestion ids are "<breakdownKey>-<index>". */
const suggestionKey = (id: string) => id.slice(0, id.lastIndexOf('-'));

export interface ProfileProgress {
  percent: number;
  isComplete: boolean;
  items: ChecklistItem[];
  /** First fixable missing item, for "Complete profile". */
  nextStepHref: string | null;
}

export function getProfileProgress(profile: CandidateFullProfile | null | undefined): ProfileProgress {
  const { percent, isComplete, missing } = calculateProfileCompleteness(profile);
  const breakdown = profile?.completionBreakdown ?? {};

  const items = CHECKLIST_GROUPS.flatMap((group): ChecklistItem[] => {
    const entries = group.keys.map((key) => breakdown[key]).filter(Boolean);
    // Older responses may not have every section; skip rows we can't judge
    if (entries.length === 0) return [];
    const complete = entries.every((entry) => entry.complete);
    const fix = missing.find((s) => s.section !== null && group.keys.includes(suggestionKey(s.id)));
    return [
      {
        id: group.id,
        label: complete ? group.label : group.todoLabel ?? group.label,
        complete,
        href: !complete && fix?.section ? profileSectionHref(fix.section, true) : null,
      },
    ];
  });

  const next = missing.find((s) => s.section !== null);
  return { percent, isComplete, items, nextStepHref: next?.section ? profileSectionHref(next.section, true) : null };
}

/** Headline and description under the ring. */
export function progressMessage(percent: number): { title: string; description: string } {
  if (percent >= 100) return { title: 'All done!', description: 'Your profile is complete. Keep it up to date to stay visible to recruiters.' };
  if (percent >= 70) return { title: 'Almost there!', description: 'Complete your profile to stand out and get more relevant job opportunities.' };
  return { title: "Let's build your profile", description: 'A complete profile helps recruiters find you and improves your job matches.' };
}
