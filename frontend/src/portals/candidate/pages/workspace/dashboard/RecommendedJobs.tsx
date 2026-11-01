// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// RecommendedJobs — "Recommended Jobs for You" (3 jobs), with bookmark
// toggle (optimistic, updates the Saved Jobs count) and quick apply.
// ============================================================

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Skeleton } from '../../../components/CardStates';
import { QuickApplyModal } from '../../../components/QuickApplyModal';
import { candidateQueryKeys } from '../../../lib/queryKeys';
import { CandidateJob } from '../../../lib/types';
import { DashCard, SectionHeader } from './ui/DashCard';
import { SectionEmpty, SectionError } from './ui/SectionStates';
import { RecommendedJobCard } from './RecommendedJobCard';
import { RECOMMENDED_JOBS_LIMIT, useDashboardApplications, useRecommendedJobs, useSavedJobs, useToggleSavedJob } from './dashboardApi';

const JobCardSkeleton: React.FC = () => (
  <div className="flex gap-4 rounded-[12px] border border-line p-4 sm:p-5" aria-hidden="true">
    <Skeleton className="w-12 h-12 rounded-full shrink-0" />
    <div className="flex-1 space-y-2.5">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-3.5 w-64 max-w-full" />
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-7 w-16" />
        <Skeleton className="h-7 w-20" />
        <Skeleton className="h-7 w-14" />
      </div>
    </div>
    <div className="hidden sm:flex flex-col items-end justify-between">
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-10 w-28" />
    </div>
  </div>
);

export const RecommendedJobs: React.FC = () => {
  const queryClient = useQueryClient();
  const jobs = useRecommendedJobs();
  const { data: savedJobs = [] } = useSavedJobs();
  const { data: applications = [] } = useDashboardApplications();
  const toggleSave = useToggleSavedJob();
  const [applyJob, setApplyJob] = useState<CandidateJob | null>(null);

  const savedIds = new Set(savedJobs.map((s) => s.jobId));
  const applicationByJob = new Map(applications.map((a) => [a.jobId, a.id]));

  let body: React.ReactNode;
  if (jobs.isLoading) {
    body = (
      <div className="space-y-4" aria-busy="true">
        <span className="sr-only">Loading recommended jobs…</span>
        {Array.from({ length: RECOMMENDED_JOBS_LIMIT }, (_, i) => (
          <JobCardSkeleton key={i} />
        ))}
      </div>
    );
  } else if (jobs.isError) {
    body = (
      <SectionError
        message="We couldn't load your recommended jobs."
        onRetry={() => void jobs.refetch()}
        isRetrying={jobs.isFetching}
      />
    );
  } else if (!jobs.data?.length) {
    body = (
      <SectionEmpty
        icon={<Sparkles />}
        title="Complete your profile to get recommendations"
        description="Add your skills, experience and job preferences so we can match you with the right roles."
        action={{ label: 'Complete profile', to: '/candidate/profile' }}
      />
    );
  } else {
    body = (
      <div className="space-y-4">
        {jobs.data.map((item) => (
          <RecommendedJobCard
            key={item.job.id}
            item={item}
            isSaved={savedIds.has(item.job.id)}
            onToggleSave={() => toggleSave.mutate({ job: item.job, wasSaved: savedIds.has(item.job.id) })}
            onApply={() => setApplyJob(item.job)}
            applicationId={applicationByJob.get(item.job.id)}
          />
        ))}
      </div>
    );
  }

  return (
    <DashCard aria-labelledby="recommended-jobs-heading">
      <SectionHeader
        id="recommended-jobs-heading"
        title="Recommended Jobs for You"
        subtitle="Based on your skills, experience and preferences"
        action={{ label: 'View All Jobs', to: '/jobs' }}
        className="mb-5"
      />
      {body}

      {applyJob && (
        <QuickApplyModal
          job={applyJob}
          isOpen
          onClose={() => setApplyJob(null)}
          onSuccess={() => {
            setApplyJob(null);
            void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.applications.list });
          }}
        />
      )}
    </DashCard>
  );
};

export default RecommendedJobs;
