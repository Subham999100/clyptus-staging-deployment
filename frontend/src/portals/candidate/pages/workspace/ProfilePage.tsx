// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: ProfilePage (/candidate/profile)
// Layout: ProfileHero → sticky SectionTabs → two-column body
// (main ~62% / side ~38%, single column below lg) → full-width video row.
// One component per section; each section owns its edit modals.
// ============================================================

import React, { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useCandidateProfile } from '../../lib/session';
import { useWorkspaceTheme } from '../../lib/useWorkspaceTheme';
import { ProfileHero } from './profile/ProfileHero';
import { SectionTabs } from './profile/SectionTabs';
import { useActiveSection } from './profile/hooks/useActiveSection';
import { useStickyHeaderHeight } from './profile/hooks/useStickyHeaderHeight';
import { PROFILE_TABS, ProfileSectionKey, isProfileSectionKey, sectionDomId } from './profile/profileSections';
import { AboutSection } from './profile/sections/AboutSection';
import { ExperienceSection } from './profile/sections/ExperienceSection';
import { EducationSection } from './profile/sections/EducationSection';
import { SkillsSection } from './profile/sections/SkillsSection';
import { ProjectsSection } from './profile/sections/ProjectsSection';
import { CertificationsSection } from './profile/sections/CertificationsSection';
import { LanguagesSection } from './profile/sections/LanguagesSection';
import { JobPreferencesSection } from './profile/sections/JobPreferencesSection';
import { LinksSection } from './profile/sections/LinksSection';
import { PrivacySection } from './profile/sections/PrivacySection';
import { VideoProfileSection } from './profile/sections/VideoProfileSection';
import { AccomplishmentsSection } from './profile/sections/AccomplishmentsSection';
import { ResumeSection } from './profile/sections/ResumeSection';
import { PersonalDetailsSection } from './profile/sections/PersonalDetailsSection';
import { Skeleton, SectionCardSkeleton } from '../../components/CardStates';

const TAB_KEYS: ProfileSectionKey[] = PROFILE_TABS.map((t) => t.key);

/** Scroll anchor around each section card. */
const SectionAnchor: React.FC<{ sectionKey: ProfileSectionKey; children: React.ReactNode }> = ({
  sectionKey,
  children,
}) => (
  // tabIndex -1: tab navigation moves focus here without adding a Tab stop
  <div id={sectionDomId(sectionKey)} tabIndex={-1} className="rounded-[12px] focus:outline-none">
    {children}
  </div>
);

/** Loading placeholder shaped like the real page (hero, tabs, two columns). */
const ProfilePageSkeleton: React.FC = () => (
  <div aria-hidden="true">
    <div className="bg-white rounded-[12px] border border-line shadow-card overflow-hidden">
      <Skeleton className="h-32 sm:h-40 rounded-none" />
      <div className="px-5 sm:px-8 pb-6 flex flex-col lg:flex-row gap-6">
        <div className="flex-1 flex flex-col sm:flex-row gap-5">
          <div className="-mt-12 w-28 h-28 rounded-full border-4 border-white bg-soft animate-pulse motion-reduce:animate-none shrink-0" />
          <div className="flex-1 space-y-2.5 sm:pt-4">
            <Skeleton className="h-7 w-56 max-w-full" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-3/4" />
            <div className="flex flex-wrap gap-2 pt-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-6 w-16 rounded-full" />
              ))}
            </div>
          </div>
        </div>
        <div className="lg:w-72 space-y-3 lg:pt-4">
          <Skeleton className="h-24 rounded-[12px]" />
          <Skeleton className="h-16 rounded-[12px]" />
        </div>
      </div>
    </div>
    <Skeleton className="mt-4 h-12 rounded-[12px]" />
    <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] gap-6">
      <div className="space-y-6">
        <SectionCardSkeleton rows={1} />
        <SectionCardSkeleton rows={2} withLogo />
        <SectionCardSkeleton rows={1} withLogo />
      </div>
      <div className="space-y-6">
        <SectionCardSkeleton rows={2} />
        <SectionCardSkeleton rows={1} />
      </div>
    </div>
  </div>
);

export const ProfilePage: React.FC = () => {
  useWorkspaceTheme();
  const { data: profile, isLoading, isError, isFetching, error, refetch } = useCandidateProfile();
  const headerHeight = useStickyHeaderHeight();
  const { activeKey, scrollToSection } = useActiveSection(TAB_KEYS, Boolean(profile), headerHeight);

  /** Scrolls to a section and opens its form (Edit, else Add). */
  const openSection = useCallback(
    (key: ProfileSectionKey) => {
      if (key === 'header' || key === 'identity' || key === 'photo') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        const selector =
          key === 'identity'
            ? 'button[aria-label="Edit name"]'
            : key === 'photo'
              ? 'button[aria-label="Upload profile photo"], button[aria-label="Change profile photo"]'
              : null;
        const trigger = selector ? document.querySelector<HTMLButtonElement>(selector) : null;
        window.setTimeout(() => trigger?.click(), 350);
        return;
      }
      scrollToSection(key);
      // Video needs a choice (record vs upload), so just bring it into view
      if (key === 'video') return;
      const container = document.getElementById(sectionDomId(key));
      const trigger =
        container?.querySelector<HTMLButtonElement>('button[aria-label^="Edit"]') ??
        container?.querySelector<HTMLButtonElement>('button[aria-label^="Add"]');
      // Let the smooth scroll start before the modal locks body scrolling
      window.setTimeout(() => trigger?.click(), 350);
    },
    [scrollToSection],
  );

  // Deep link from the Dashboard / navbar: ?section=<key>[&edit=1]
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get('section');
  const editParam = searchParams.get('edit') === '1';
  const hasProfile = Boolean(profile);
  useEffect(() => {
    if (!hasProfile || !isProfileSectionKey(sectionParam)) return;
    // Drop the params so a refresh or Back doesn't reopen the form
    setSearchParams({}, { replace: true });
    // Next tick, once the sections have rendered
    const timer = window.setTimeout(() => (editParam ? openSection(sectionParam) : scrollToSection(sectionParam)), 0);
    return () => window.clearTimeout(timer);
  }, [hasProfile, sectionParam, editParam, openSection, scrollToSection, setSearchParams]);

  if (isLoading) {
    return (
      <div className="max-w-[1200px] mx-auto pb-16" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading your profile…</span>
        <ProfilePageSkeleton />
      </div>
    );
  }

  // Full-page error only when there is nothing cached to show
  if (!profile) {
    return (
      <div role="alert" className="max-w-md mx-auto my-16 p-8 bg-white rounded-[12px] border border-line text-center">
        <AlertCircle className="w-10 h-10 text-danger mx-auto mb-3" aria-hidden="true" />
        <h1 className="candidate-heading text-lg font-bold text-ink">Unable to load your profile</h1>
        <p className="text-sm text-muted mt-1.5">
          {(error as any)?.message || 'Something went wrong while loading your profile.'}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-action hover:bg-action-hover text-on-action text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isFetching ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto pb-16 text-ink">
      {/* A background refetch failed: keep showing cached data, offer retry */}
      {isError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[12px] border border-line bg-danger-soft text-sm text-danger"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Couldn't refresh your profile. You're seeing the last loaded version.
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-line text-xs font-semibold text-ink hover:bg-soft disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      <ProfileHero profile={profile} onOpenSection={openSection} onShowSection={scrollToSection} />

      <div className="mt-4">
        <SectionTabs activeKey={activeKey} onSelect={scrollToSection} stickyTop={headerHeight} />
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] gap-6 items-start">
        {/* Main column */}
        <div className="space-y-6 min-w-0">
          <SectionAnchor sectionKey="about">
            <AboutSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="experience">
            <ExperienceSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="education">
            <EducationSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="projects">
            <ProjectsSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="certifications">
            <CertificationsSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="accomplishments">
            <AccomplishmentsSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="languages">
            <LanguagesSection profile={profile} />
          </SectionAnchor>
        </div>

        {/* Side column */}
        <aside className="space-y-6 min-w-0" aria-label="Links, skills, resume and preferences">
          <SectionAnchor sectionKey="links">
            <LinksSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="skills">
            <SkillsSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="resume">
            <ResumeSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="jobPreferences">
            <JobPreferencesSection profile={profile} />
          </SectionAnchor>
          <SectionAnchor sectionKey="personalDetails">
            <PersonalDetailsSection profile={profile} />
          </SectionAnchor>
          <PrivacySection profile={profile} />
        </aside>
      </div>

      {/* Bottom row: video profile + AI interview */}
      <div className="mt-6">
        <SectionAnchor sectionKey="video">
          <VideoProfileSection profile={profile} />
        </SectionAnchor>
      </div>
    </div>
  );
};

export default ProfilePage;
