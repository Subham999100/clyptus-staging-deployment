// ============================================================
// Clyptus Job Portal - Candidate Portal
// Profile section registry: tab order, DOM anchors, and the mapping
// from backend completeness keys to the section that fixes them.
// ============================================================

import { CandidateFullProfile } from '../../../lib/types';

export type ProfileSectionKey =
  | 'header'
  /** Header edit form (name, title, headline). */
  | 'identity'
  /** Avatar photo picker. */
  | 'photo'
  | 'about'
  | 'experience'
  | 'education'
  | 'skills'
  | 'certifications'
  | 'accomplishments'
  | 'projects'
  | 'languages'
  | 'links'
  | 'resume'
  | 'jobPreferences'
  | 'personalDetails'
  /** Bottom row: video profile / AI interview. */
  | 'video';

/** Sticky tab strip, in the order shown in the design. */
export const PROFILE_TABS: Array<{ key: ProfileSectionKey; label: string }> = [
  { key: 'about', label: 'About' },
  { key: 'experience', label: 'Experience' },
  { key: 'education', label: 'Education' },
  { key: 'skills', label: 'Skills' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'accomplishments', label: 'Accomplishments' },
  { key: 'projects', label: 'Projects' },
  { key: 'languages', label: 'Languages' },
  { key: 'links', label: 'Links' },
];

export const sectionDomId = (key: ProfileSectionKey) => `profile-section-${key}`;

const ALL_SECTION_KEYS: readonly ProfileSectionKey[] = [
  'header', 'identity', 'photo', 'about', 'experience', 'education', 'skills', 'certifications',
  'accomplishments', 'projects', 'languages', 'links', 'resume', 'jobPreferences', 'personalDetails', 'video',
];

/** For untrusted input such as the `?section=` deep link. */
export const isProfileSectionKey = (value: string | null): value is ProfileSectionKey =>
  value !== null && (ALL_SECTION_KEYS as readonly string[]).includes(value);

/**
 * Link to a profile section from elsewhere (Dashboard, navbar).
 * With `edit`, the section's form opens too (Edit, else Add).
 */
export const profileSectionHref = (key: ProfileSectionKey, edit = false) =>
  `/candidate/profile?section=${key}${edit ? '&edit=1' : ''}`;

/** Keys of CandidateScoringService's completionBreakdown → section to open. */
const COMPLETENESS_KEY_TO_SECTION: Record<string, ProfileSectionKey> = {
  basicDetails: 'personalDetails',
  photo: 'photo',
  headline: 'identity',
  about: 'about',
  education: 'education',
  experience: 'experience',
  skills: 'skills',
  resume: 'resume',
  projects: 'projects',
  certifications: 'certifications',
  languages: 'languages',
  jobPreferences: 'jobPreferences',
  socialLinks: 'links',
  video: 'video',
};

export interface CompletenessSuggestion {
  id: string;
  label: string;
  /** null when the candidate can't fix it from this page (e.g. email verification). */
  section: ProfileSectionKey | null;
  note?: string;
}

/**
 * "Basic details" bundles fixes that live in different places, so route each
 * pending message individually (texts come from CandidateScoringService).
 */
function routeBasicDetail(label: string): Pick<CompletenessSuggestion, 'section' | 'note'> {
  if (/email/i.test(label)) return { section: null, note: 'Email verification is coming soon.' };
  if (/name/i.test(label)) return { section: 'identity' };
  return { section: 'personalDetails' }; // phone, city
}

/** Turns the server's completion breakdown into a flat checklist. */
export function getCompletenessSuggestions(profile: CandidateFullProfile): CompletenessSuggestion[] {
  const breakdown = profile.completionBreakdown || {};
  return Object.entries(breakdown)
    .filter(([, entry]) => entry && !entry.complete && entry.max > 0)
    .flatMap(([key, entry]) => {
      const items = entry.pending?.length ? entry.pending : [entry.hint || `Complete ${key}`];
      return items.map((label, i) => ({
        id: `${key}-${i}`,
        label,
        ...(key === 'basicDetails'
          ? routeBasicDetail(label)
          : { section: COMPLETENESS_KEY_TO_SECTION[key] ?? 'about' }),
      }));
    })
    // Actionable items first
    .sort((a, b) => Number(a.section === null) - Number(b.section === null));
}
