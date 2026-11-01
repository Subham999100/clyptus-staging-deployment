// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// UpcomingInterviews — next interviews with type, date and time,
// Start Interview (when joinable) or View Details, and a ⋮ menu with
// "Add to calendar". Data is mocked until the backend has a candidate
// interviews endpoint (see dashboardApi).
// ============================================================

import React from 'react';
import { Briefcase, CalendarDays, CalendarPlus, Code2, Users, Video } from 'lucide-react';
import { toast } from '@/portals/org/ui/toast';
import { Skeleton } from '../../../components/CardStates';
import { KebabMenu } from '../../../components/KebabMenu';
import { formatDate } from '../../../lib/format';
import { CompanyLogo } from './ui/CompanyLogo';
import { DashButton } from './ui/DashButton';
import { DashCard, SectionHeader } from './ui/DashCard';
import { SectionEmpty, SectionError } from './ui/SectionStates';
import { UPCOMING_INTERVIEWS_ID } from './StatsRow';
import { DashboardInterview, InterviewType, useUpcomingInterviews } from './dashboardApi';
import { INTERVIEW_TYPE_LABELS, downloadInterviewIcs, formatTimeRange, isJoinable } from './dashboardFormat';

const TYPE_ICONS: Record<InterviewType, React.ElementType> = {
  AI_VIDEO: Video,
  TECHNICAL: Code2,
  HR: Users,
  MANAGERIAL: Briefcase,
};

const InterviewAction: React.FC<{ interview: DashboardInterview }> = ({ interview }) => {
  const context = `${interview.jobTitle} at ${interview.companyName}`;
  if (isJoinable(interview)) {
    // Live rounds open their call; AI interviews open the candidate interview experience.
    return interview.joinUrl ? (
      <DashButton href={interview.joinUrl} size="sm" aria-label={`Start interview for ${context} (opens in a new tab)`}>
        Start Interview
      </DashButton>
    ) : (
      <DashButton to="/candidate/interview" size="sm">
        Start Interview
      </DashButton>
    );
  }
  return (
    <DashButton
      to={interview.applicationId ? `/candidate/applications/${interview.applicationId}` : '/candidate/applications'}
      variant="secondary"
      size="sm"
    >
      View Details
    </DashButton>
  );
};

const InterviewRow: React.FC<{ interview: DashboardInterview }> = ({ interview }) => {
  const TypeIcon = TYPE_ICONS[interview.type];
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-3 rounded-[12px] border border-line p-4">
      <CompanyLogo name={interview.companyName} logoUrl={interview.companyLogo} size="md" />

      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink truncate">{interview.jobTitle}</p>
        <p className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] text-body">
          <TypeIcon className="w-4 h-4 text-info shrink-0" aria-hidden="true" />
          {INTERVIEW_TYPE_LABELS[interview.type]}
        </p>
      </div>

      {/* Date and time: own column from sm, under the title on mobile */}
      <div className="col-start-2 row-start-2 sm:col-start-auto sm:row-start-auto flex items-start gap-2.5 text-[13px] text-body">
        <CalendarDays className="w-5 h-5 text-muted shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <time dateTime={interview.startsAt} className="block">
            {formatDate(interview.startsAt)}
          </time>
          <span className="block">{formatTimeRange(interview.startsAt, interview.endsAt)}</span>
        </p>
      </div>

      <div className="col-span-3 row-start-3 sm:col-span-1 sm:row-start-auto [&>*]:w-full sm:[&>*]:w-auto">
        <InterviewAction interview={interview} />
      </div>

      <div className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto justify-self-end">
        <KebabMenu
          label={`More actions for ${interview.jobTitle} at ${interview.companyName}`}
          items={[
            {
              label: 'Add to calendar',
              icon: <CalendarPlus className="w-4 h-4" aria-hidden="true" />,
              onSelect: () => {
                if (downloadInterviewIcs(interview)) toast.success('Calendar file downloaded.');
                else toast.error("Your browser couldn't create the calendar file.");
              },
            },
          ]}
        />
      </div>
    </li>
  );
};

export const UpcomingInterviews: React.FC = () => {
  const interviews = useUpcomingInterviews();
  const upcoming = [...(interviews.data ?? [])].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );

  let body: React.ReactNode;
  if (interviews.isLoading) {
    body = (
      <div className="space-y-3" aria-busy="true">
        <span className="sr-only">Loading upcoming interviews…</span>
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-4 rounded-[12px] border border-line p-4" aria-hidden="true">
            <Skeleton className="w-10 h-10 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3.5 w-28" />
            </div>
            <Skeleton className="h-9 w-32 hidden sm:block" />
          </div>
        ))}
      </div>
    );
  } else if (interviews.isError) {
    body = (
      <SectionError
        message="We couldn't load your upcoming interviews."
        onRetry={() => void interviews.refetch()}
        isRetrying={interviews.isFetching}
      />
    );
  } else if (upcoming.length === 0) {
    body = (
      <SectionEmpty
        icon={<CalendarDays />}
        title="No upcoming interviews"
        description="When a recruiter schedules an interview, it will show up here."
      />
    );
  } else {
    body = (
      <ul className="space-y-3">
        {upcoming.map((interview) => (
          <InterviewRow key={interview.id} interview={interview} />
        ))}
      </ul>
    );
  }

  return (
    <DashCard id={UPCOMING_INTERVIEWS_ID} tabIndex={-1} aria-labelledby="upcoming-interviews-heading" className="scroll-mt-24 focus:outline-none">
      <SectionHeader
        id="upcoming-interviews-heading"
        title="Upcoming Interviews"
        action={{ label: 'View All Interviews', to: '/candidate/applications' }}
        className="mb-4"
      />
      {body}
    </DashCard>
  );
};

export default UpcomingInterviews;
