// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: ProfileHero — compact profile header card.
// One row on desktop: [avatar + completeness ring] [name, title, headline,
// location + status, one row of skills] [Edit cover + recruiter visibility].
// Stacks on phones. The cover (image, preset or default wash) sits behind
// a white overlay so it never competes with the text.
// ============================================================

import React, { useLayoutEffect, useRef, useState } from 'react';
import { MapPin, Pencil } from 'lucide-react';
import { Chip } from '../../../components/Chip';
import { CandidateFullProfile } from '../../../lib/types';
import { ProfileAvatar } from './ProfileAvatar';
import { CoverPhotoControl } from './CoverPhotoControl';
import { VisibilityToggle } from './VisibilityToggle';
import { JobStatusDropdown } from './JobStatusDropdown';
import { EditProfileModal } from './EditProfileModal';
import { resolveCover } from './coverPresets';
import { ProfileSectionKey } from './profileSections';
import { calculateProfileCompleteness } from './profileCompleteness';

const CHIP_GAP_PX = 8;
/** Room reserved for the "+N" chip when not every skill fits. */
const OVERFLOW_CHIP_PX = 48;

export interface ProfileHeroProps {
  profile: CandidateFullProfile;
  onOpenSection: (key: ProfileSectionKey) => void;
  onShowSection: (key: ProfileSectionKey) => void;
}

const DefaultBackground: React.FC = () => (
  <div
    className="absolute inset-0"
    style={{
      background:
        'linear-gradient(115deg, var(--color-surface) 0%, var(--color-surface-strong) 55%, var(--color-accent-soft) 100%)',
    }}
    aria-hidden="true"
  >
    <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1200 200" preserveAspectRatio="none">
      <path d="M0 140 C 260 90, 420 200, 720 145 S 1080 80, 1200 115 L1200 200 L0 200 Z" fill="var(--color-primary)" opacity="0.04" />
      <path d="M600 0 C 760 40, 900 15, 1200 60 L1200 0 Z" fill="var(--color-primary)" opacity="0.04" />
    </svg>
  </div>
);

/** One row of skill chips; whatever doesn't fit collapses into "+N". */
const SkillChipsRow: React.FC<{ skills: string[]; onShowAll: () => void }> = ({ skills, onShowAll }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(skills.length);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const compute = () => {
      const available = container.clientWidth;
      const widths = Array.from(measure.children).map((el) => (el as HTMLElement).offsetWidth);
      let used = 0;
      let count = 0;
      for (let i = 0; i < widths.length; i++) {
        const next = used + (count > 0 ? CHIP_GAP_PX : 0) + widths[i];
        const reserve = i < widths.length - 1 ? CHIP_GAP_PX + OVERFLOW_CHIP_PX : 0;
        if (next + reserve > available) break;
        used = next;
        count++;
      }
      setVisibleCount(count);
    };

    compute();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(compute);
    observer.observe(container);
    return () => observer.disconnect();
    // Re-measure only when the skill list itself changes (the array is rebuilt each render)
  }, [skills.join('|')]);

  const hidden = skills.length - visibleCount;

  return (
    <div ref={containerRef} className="relative mt-3 w-full overflow-hidden">
      <ul className="flex flex-nowrap justify-center sm:justify-start gap-2" aria-label="Top skills">
        {skills.slice(0, visibleCount).map((skill) => (
          <li key={skill} className="shrink-0">
            <Chip label={skill} variant="muted" className="!px-2.5 !py-1" />
          </li>
        ))}
        {hidden > 0 && (
          <li className="shrink-0">
            <button
              type="button"
              onClick={onShowAll}
              aria-label={`Show all ${skills.length} skills`}
              className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-chip text-ink hover:text-link transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              +{hidden}
            </button>
          </li>
        )}
      </ul>
      {/* Off-screen copy used only to measure chip widths */}
      <div ref={measureRef} className="absolute top-0 left-0 invisible flex gap-2 pointer-events-none" aria-hidden="true">
        {skills.map((skill) => (
          <Chip key={skill} label={skill} variant="muted" className="!px-2.5 !py-1 shrink-0" />
        ))}
      </div>
    </div>
  );
};

export const ProfileHero: React.FC<ProfileHeroProps> = ({ profile, onOpenSection, onShowSection }) => {
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const displayName = profile.fullName || `${profile.firstName} ${profile.lastName || ''}`.trim();
  const skills = (profile.skills || [])
    .map((s) => (typeof s === 'string' ? s : s?.name))
    .filter((s): s is string => Boolean(s));
  const completeness = calculateProfileCompleteness(profile);

  const { preset, imageUrl } = resolveCover(coverPreview ?? profile.coverUrl);

  const editButtonClass =
    'p-1 rounded-md text-muted hover:text-link hover:bg-chip transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action';

  return (
    <section
      aria-label="Profile summary"
      className="relative rounded-[12px] border border-line bg-white shadow-card overflow-visible"
    >
      {/* Background layer (clipped separately so popovers can overflow the card) */}
      <div className="absolute inset-0 rounded-[12px] overflow-hidden" aria-hidden="true">
        {imageUrl ? (
          <img src={imageUrl} alt="" className="w-full h-full object-cover" />
        ) : preset ? (
          <div className="w-full h-full" style={preset.style} />
        ) : (
          <DefaultBackground />
        )}
        {/* Keeps custom covers subtle so their text/graphics never clash with ours */}
        {(imageUrl || preset) && <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/90 to-white/80" />}
      </div>

      <div className="relative grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[auto_minmax(0,1fr)_auto] gap-x-6 gap-y-4 items-center sm:items-start px-5 sm:px-6 pt-5 pb-6 sm:py-5">
        {/* Avatar + completeness ring */}
        <div className="justify-self-center sm:justify-self-start pb-1">
          <ProfileAvatar
            profile={profile}
            displayName={displayName}
            completeness={completeness}
            onOpenSection={onOpenSection}
          />
        </div>

        {/* Identity */}
        <div className="min-w-0 text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start gap-1">
            <h1 className="candidate-heading text-[22px] sm:text-[26px] leading-tight font-bold text-ink break-words">
              {displayName}
            </h1>
            <button type="button" onClick={() => setIsEditOpen(true)} aria-label="Edit name" className={editButtonClass}>
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {profile.currentJobTitle && <p className="text-base text-body mt-0.5">{profile.currentJobTitle}</p>}

          <div className="flex items-start justify-center sm:justify-start gap-1 mt-1">
            {profile.headline ? (
              <>
                <p className="text-sm text-body">{profile.headline}</p>
                <button
                  type="button"
                  onClick={() => setIsEditOpen(true)}
                  aria-label="Edit headline"
                  className={`${editButtonClass} -mt-0.5`}
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="text-sm text-link font-medium hover:underline rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                Add a professional headline
              </button>
            )}
          </div>

          <div className="flex items-center justify-center sm:justify-start flex-wrap gap-x-3 gap-y-1.5 mt-2 text-sm text-muted">
            {profile.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-4 h-4" aria-hidden="true" />
                {profile.location}
              </span>
            )}
            {profile.location && <span className="w-px h-4 bg-line-strong" aria-hidden="true" />}
            <JobStatusDropdown profile={profile} />
          </div>

          {skills.length > 0 && <SkillChipsRow skills={skills} onShowAll={() => onShowSection('skills')} />}
        </div>

        {/* Actions: under the identity on tablets, right column on desktop */}
        <div className="flex flex-wrap justify-center sm:justify-start md:flex-col md:items-end gap-2 sm:col-start-2 md:col-start-auto">
          <CoverPhotoControl coverUrl={profile.coverUrl} onPreviewChange={setCoverPreview} />
          <VisibilityToggle profile={profile} />
        </div>
      </div>

      <EditProfileModal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} profile={profile} />
    </section>
  );
};

export default ProfileHero;
