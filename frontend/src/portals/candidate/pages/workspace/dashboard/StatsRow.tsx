// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// StatsRow — Applications, Saved Jobs and Interviews counts. Each card
// loads and fails on its own; the whole card is the link.
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bookmark, CalendarDays, FileText, RefreshCw } from 'lucide-react';
import { Skeleton } from '../../../components/CardStates';
import { IconTile, IconTileTone } from './ui/IconTile';
import { useDashboardApplications, useSavedJobs, useUpcomingInterviews } from './dashboardApi';

/** Id of the Upcoming Interviews card the Interviews stat scrolls to (no interviews page yet). */
export const UPCOMING_INTERVIEWS_ID = 'upcoming-interviews';

interface StatCardProps {
  icon: React.ReactNode;
  tone?: IconTileTone;
  label: string;
  description: string;
  count: number | undefined;
  isLoading: boolean;
  isError: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  /** Route to open, or a same-page section id when there is no page. */
  to: string | { sectionId: string };
}

const CARD = 'relative flex flex-col md:flex-row gap-3 md:gap-4 h-full bg-surface rounded-[12px] border border-line shadow-card p-5';

const StatCard: React.FC<StatCardProps> = ({ icon, tone = 'brand', label, description, count, isLoading, isError, isRetrying, onRetry, to }) => {
  if (isLoading) {
    return (
      <div className={CARD} aria-busy="true">
        <span className="sr-only">Loading {label.toLowerCase()}…</span>
        <Skeleton className="w-12 h-12 rounded-[12px] shrink-0" />
        <div className="flex-1 space-y-2 pt-0.5">
          <Skeleton className="h-7 w-10" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3.5 w-36" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={CARD} role="alert">
        <IconTile icon={icon} tone={tone} size="lg" />
        <div className="flex-1 min-w-0">
          <p className="text-[17px] font-semibold text-ink">{label}</p>
          <p className="mt-1 text-sm text-muted">Couldn&apos;t load this count.</p>
          <button
            type="button"
            onClick={onRetry}
            disabled={isRetrying}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:text-link-hover disabled:opacity-60 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            {isRetrying ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  const body = (
    <>
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className="flex-1 min-w-0">
        <p className="text-[28px] leading-8 font-bold text-ink">{count ?? 0}</p>
        <p className="mt-1 text-[17px] leading-6 font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-sm text-muted">{description}</p>
      </div>
      <ArrowRight
        className="absolute top-5 right-5 w-5 h-5 text-ink transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </>
  );
  const linkClass = `${CARD} group transition-[box-shadow,border-color] hover:shadow-card-hover hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action`;

  if (typeof to === 'string') {
    return (
      <Link to={to} className={linkClass}>
        {body}
      </Link>
    );
  }
  return (
    <a
      href={`#${to.sectionId}`}
      onClick={(e) => {
        const target = document.getElementById(to.sectionId);
        if (!target) return;
        e.preventDefault();
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        target.focus({ preventScroll: true });
      }}
      className={linkClass}
    >
      {body}
    </a>
  );
};

export const StatsRow: React.FC = () => {
  const applications = useDashboardApplications();
  const savedJobs = useSavedJobs();
  const interviews = useUpcomingInterviews();

  return (
    <section aria-label="Your activity" className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:gap-6">
      <StatCard
        icon={<FileText />}
        label="Applications"
        description="Track your job applications"
        count={applications.data?.length}
        isLoading={applications.isLoading}
        isError={applications.isError}
        isRetrying={applications.isFetching}
        onRetry={() => void applications.refetch()}
        to="/candidate/applications"
      />
      <StatCard
        icon={<Bookmark />}
        label="Saved Jobs"
        description="Jobs you've bookmarked"
        count={savedJobs.data?.length}
        isLoading={savedJobs.isLoading}
        isError={savedJobs.isError}
        isRetrying={savedJobs.isFetching}
        onRetry={() => void savedJobs.refetch()}
        to="/candidate/saved-jobs"
      />
      <StatCard
        icon={<CalendarDays />}
        tone="violet"
        label="Interviews"
        description="Upcoming interviews"
        count={interviews.data?.length}
        isLoading={interviews.isLoading}
        isError={interviews.isError}
        isRetrying={interviews.isFetching}
        onRetry={() => void interviews.refetch()}
        to={{ sectionId: UPCOMING_INTERVIEWS_ID }}
      />
    </section>
  );
};

export default StatsRow;
