// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// RecentApplications — "Recent Application Activity": the 3 latest
// applications as a table (stacked cards below sm).
// ============================================================

import React from 'react';
import { Briefcase } from 'lucide-react';
import { Skeleton } from '../../../components/CardStates';
import { formatDate } from '../../../lib/format';
import { CandidateApplication } from '../../../lib/types';
import { CompanyLogo } from './ui/CompanyLogo';
import { TextLink } from './ui/DashButton';
import { DashCard, SectionHeader } from './ui/DashCard';
import { StatusPill } from './ui/Pills';
import { SectionEmpty, SectionError } from './ui/SectionStates';
import { useDashboardApplications } from './dashboardApi';

export const RECENT_APPLICATIONS_LIMIT = 3;

const latestFirst = (a: CandidateApplication, b: CandidateApplication) =>
  new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime();

const viewLabel = (app: CandidateApplication) => `View application for ${app.jobTitle} at ${app.companyName}`;

const TableSkeleton: React.FC = () => (
  <div className="space-y-3" aria-busy="true">
    <span className="sr-only">Loading recent applications…</span>
    <Skeleton className="h-10 w-full rounded-[8px]" />
    {Array.from({ length: RECENT_APPLICATIONS_LIMIT }, (_, i) => (
      <div key={i} className="flex items-center gap-4 px-2" aria-hidden="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-8 rounded-full" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-24 hidden sm:block" />
        <Skeleton className="h-7 w-20 ml-auto" />
      </div>
    ))}
  </div>
);

export const RecentApplications: React.FC = () => {
  const applications = useDashboardApplications();
  const recent = [...(applications.data ?? [])].sort(latestFirst).slice(0, RECENT_APPLICATIONS_LIMIT);

  let body: React.ReactNode;
  if (applications.isLoading) {
    body = <TableSkeleton />;
  } else if (applications.isError) {
    body = (
      <SectionError
        message="We couldn't load your applications."
        onRetry={() => void applications.refetch()}
        isRetrying={applications.isFetching}
      />
    );
  } else if (recent.length === 0) {
    body = (
      <SectionEmpty
        icon={<Briefcase />}
        title="No applications yet"
        description="Apply to jobs that match your skills and track every step here."
        action={{ label: 'Start applying', to: '/jobs' }}
      />
    );
  } else {
    body = (
      <>
        {/* Table from sm up */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Your most recent job applications</caption>
            <thead>
              <tr className="bg-strong text-body">
                <th scope="col" className="font-medium py-2.5 px-3 rounded-l-[8px]">Job Title</th>
                <th scope="col" className="font-medium py-2.5 px-3">Company</th>
                <th scope="col" className="font-medium py-2.5 px-3">Applied On</th>
                <th scope="col" className="font-medium py-2.5 px-3">Status</th>
                <th scope="col" className="font-medium py-2.5 px-3 rounded-r-[8px]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recent.map((app) => (
                <tr key={app.id}>
                  <th scope="row" className="py-3 px-3 font-semibold text-ink">{app.jobTitle}</th>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-2.5 text-body">
                      <CompanyLogo name={app.companyName} logoUrl={app.companyLogo} size="sm" />
                      {app.companyName}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-body whitespace-nowrap">{formatDate(app.appliedAt)}</td>
                  <td className="py-3 px-3">
                    <StatusPill status={app.status} />
                  </td>
                  <td className="py-3 px-3">
                    <TextLink to={`/candidate/applications/${app.id}`} aria-label={viewLabel(app)} className="text-[13px]">
                      View
                    </TextLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Stacked cards on mobile */}
        <ul className="sm:hidden space-y-3">
          {recent.map((app) => (
            <li key={app.id} className="rounded-[12px] border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <CompanyLogo name={app.companyName} logoUrl={app.companyLogo} size="md" />
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-ink truncate">{app.jobTitle}</p>
                    <p className="text-[13px] text-muted truncate">{app.companyName}</p>
                  </div>
                </div>
                <StatusPill status={app.status} />
              </div>
              <div className="mt-3 flex items-center justify-between text-[13px]">
                <span className="text-muted">Applied on {formatDate(app.appliedAt)}</span>
                <TextLink to={`/candidate/applications/${app.id}`} aria-label={viewLabel(app)} className="text-[13px]">
                  View
                </TextLink>
              </div>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <DashCard aria-labelledby="recent-applications-heading">
      <SectionHeader
        id="recent-applications-heading"
        title="Recent Application Activity"
        action={{ label: 'View All Applications', to: '/candidate/applications' }}
        className="mb-4"
      />
      {body}
    </DashCard>
  );
};

export default RecentApplications;
