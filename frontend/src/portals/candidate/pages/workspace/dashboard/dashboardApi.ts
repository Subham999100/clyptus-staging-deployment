// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Data layer for the dashboard sections.
//
// Real:  applications (GET /candidate/applications, same cache as the
//        Applications page), saved jobs (candidateApi's existing
//        localStorage layer, same cache as the Saved Jobs page).
// Mock:  everything marked "TODO: connect to backend". Mocks are returned
//        in development only; production gets an empty list, so the
//        sections show their empty state instead of fake data.
// ============================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/portals/org/ui/toast';
import { candidateApi } from '../../../lib/api';
import { candidateQueryKeys } from '../../../lib/queryKeys';
import {
  ApplicationStage,
  CandidateApplication,
  CandidateJob,
  CandidateJobListResult,
  CandidateSavedJob,
} from '../../../lib/types';

// Mock data is used only in development builds (and tests). Each call site
// checks `import.meta.env.DEV` directly: Vite replaces it with `false` in
// production, so the minifier drops those branches and the mock data with
// them (a shared helper would keep the mocks in the bundle).

/**
 * Same rule as the profile query (lib/session): never retry auth failures,
 * otherwise retry twice, so a failing section shows its error within a few
 * seconds instead of after React Query's default three retries.
 */
export const dashboardRetry = (failureCount: number, error: unknown): boolean => {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401 || status === 403) return false;
  return failureCount < 2;
};

// ------------------------------------------------------------
// Applications (real)
// ------------------------------------------------------------

/** Applies withdrawals made in this browser, exactly as the Applications page does. */
export function withLocalWithdrawals(applications: CandidateApplication[]): CandidateApplication[] {
  const withdrawnIds = candidateApi.getWithdrawnApplicationIds();
  return applications.map((app) =>
    withdrawnIds.includes(app.id) ? { ...app, status: 'WITHDRAWN' as ApplicationStage } : app,
  );
}

export function useDashboardApplications() {
  return useQuery({
    queryKey: candidateQueryKeys.applications.list,
    queryFn: () => candidateApi.get<CandidateApplication[]>('/candidate/applications'),
    select: withLocalWithdrawals,
    retry: dashboardRetry,
  });
}

// ------------------------------------------------------------
// Saved jobs (existing localStorage layer in candidateApi)
// ------------------------------------------------------------

export function useSavedJobs() {
  return useQuery<CandidateSavedJob[]>({
    queryKey: candidateQueryKeys.savedJobs,
    queryFn: () => candidateApi.getSavedJobs(),
  });
}

// ------------------------------------------------------------
// Upcoming interviews (mock)
// TODO: connect to backend — GET /candidate/interviews?upcoming=true
// The org side already stores Interview rows (scheduledAt, durationMinutes,
// mode, status) linked to the candidate's Application; a candidate-scoped
// endpoint returning DashboardInterview[] is all that's missing.
// ------------------------------------------------------------

export type InterviewType = 'AI_VIDEO' | 'TECHNICAL' | 'HR' | 'MANAGERIAL';

export interface DashboardInterview {
  id: string;
  applicationId: string | null;
  jobTitle: string;
  companyName: string;
  companyLogo: string | null;
  type: InterviewType;
  /** ISO date-times. */
  startsAt: string;
  endsAt: string;
  /** Video-call link for live rounds; null for AI interviews. */
  joinUrl: string | null;
}

/** Date `days` from now at hh:mm local time, as ISO. */
function daysFromNow(days: number, hours: number, minutes = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

function mockUpcomingInterviews(): DashboardInterview[] {
  return [
    {
      id: 'mock-interview-1',
      applicationId: null,
      jobTitle: 'Frontend Developer',
      companyName: 'Microsoft',
      companyLogo: null,
      type: 'AI_VIDEO',
      startsAt: daysFromNow(4, 10),
      endsAt: daysFromNow(4, 10, 30),
      joinUrl: null,
    },
    {
      id: 'mock-interview-2',
      applicationId: null,
      jobTitle: 'SDE II',
      companyName: 'Amazon',
      companyLogo: null,
      type: 'TECHNICAL',
      startsAt: daysFromNow(7, 14),
      endsAt: daysFromNow(7, 15),
      joinUrl: null,
    },
  ];
}

// ------------------------------------------------------------
// Recommended jobs (real job list + mock match data)
// TODO: connect to backend — GET /candidate/jobs/recommended?limit=3
// returning RecommendedJob[] (matchScore 0–100 and quickApply from the
// server). Until then: the newest published jobs from GET /candidate/jobs;
// in development they get a mock match score and quick-apply flag, in
// production no match pill is shown and every job gets "View Job".
// ------------------------------------------------------------

export const RECOMMENDED_JOBS_LIMIT = 3;

export interface RecommendedJob {
  job: CandidateJob;
  /** 0–100, or null when the server has no score (pill hidden). */
  matchScore: number | null;
  /** True → "Apply Now" (quick apply); false → "View Job". */
  quickApply: boolean;
  /** Dev-only placeholder job that doesn't exist in the database. */
  isMock?: boolean;
}

/** Stable pseudo-score in 82–97 so the dev mock doesn't flicker between renders. */
function mockMatchScore(jobId: string): number {
  let hash = 0;
  for (let i = 0; i < jobId.length; i++) hash = (hash * 31 + jobId.charCodeAt(i)) | 0;
  return 82 + (Math.abs(hash) % 16);
}

function mockJob(id: string, title: string, companyName: string, location: string, workMode: CandidateJob['workMode'], salary: string, skills: string[]): CandidateJob {
  return {
    id, title, companyId: '', companyName, companyLogo: '', location, workMode, employmentType: 'Full-time',
    experience: '', salary, skills, postedAt: new Date().toISOString(), description: '', responsibilities: [],
    requirements: [], benefits: [], category: '', openings: 1, deadline: null, status: 'PUBLISHED',
  };
}

/** Shown in development only when the database has no published jobs. */
function mockRecommendedJobs(): RecommendedJob[] {
  return [
    { job: mockJob('mock-job-1', 'Software Engineer', 'Google', 'Bengaluru, India', 'Hybrid', '₹2.0 LPA - ₹5.0 LPA', ['React', 'Node.js', 'System Design', 'TypeScript', 'AWS']), matchScore: 95, quickApply: true, isMock: true },
    { job: mockJob('mock-job-2', 'Frontend Developer', 'Microsoft', 'Hyderabad, India', 'Remote', '₹2.0 LPA - ₹5.0 LPA', ['React', 'TypeScript', 'Next.js', 'CSS', 'Azure']), matchScore: 92, quickApply: true, isMock: true },
    { job: mockJob('mock-job-3', 'SDE II', 'Amazon', 'Bengaluru, India', 'Hybrid', '₹3.0 LPA - ₹6.0 LPA', ['Java', 'System Design', 'AWS', 'Microservices', 'SQL']), matchScore: 89, quickApply: false, isMock: true },
  ];
}

// ------------------------------------------------------------
// Career tips (mock)
// TODO: connect to backend — GET /candidate/career-tips?limit=3 returning
// CareerTip[] (with a real article URL once tip pages exist).
// ------------------------------------------------------------

export interface CareerTip {
  id: string;
  title: string;
  description: string;
  readMinutes: number;
  /** Illustration file in src/assets/dashboard/ (placeholder until added). */
  imageFile: string;
  /** Article link; null until there are tip pages ("coming soon"). */
  url: string | null;
}

function mockCareerTips(): CareerTip[] {
  return [
    {
      id: 'tip-resume',
      title: 'How to Write a Standout Software Engineer Resume',
      description: 'Key tips and examples to get noticed by top companies.',
      readMinutes: 5,
      imageFile: 'career-tip-resume.png',
      url: null,
    },
    {
      id: 'tip-dsa',
      title: 'Top 10 Data Structures Topics for Interviews',
      description: 'Strengthen your problem-solving skills with these key topics.',
      readMinutes: 7,
      imageFile: 'career-tip-dsa.png',
      url: null,
    },
    {
      id: 'tip-system-design',
      title: 'How to Prepare for System Design Interviews',
      description: 'A step-by-step guide to crack system design rounds.',
      readMinutes: 6,
      imageFile: 'career-tip-system-design.png',
      url: null,
    },
  ];
}

export const dashboardApi = {
  async getUpcomingInterviews(): Promise<DashboardInterview[]> {
    return import.meta.env.DEV ? mockUpcomingInterviews() : [];
  },

  async getCareerTips(): Promise<CareerTip[]> {
    return import.meta.env.DEV ? mockCareerTips() : [];
  },

  async getRecommendedJobs(): Promise<RecommendedJob[]> {
    const result = await candidateApi.get<CandidateJobListResult>('/candidate/jobs', {
      limit: RECOMMENDED_JOBS_LIMIT,
      sort: 'newest',
    });
    const jobs = (result?.items ?? []).slice(0, RECOMMENDED_JOBS_LIMIT);
    if (jobs.length === 0) return import.meta.env.DEV ? mockRecommendedJobs() : [];
    return jobs.map((job, index) => ({
      job,
      matchScore: import.meta.env.DEV ? mockMatchScore(job.id) : null,
      quickApply: import.meta.env.DEV ? index < 2 : false,
    }));
  },
};

export function useCareerTips() {
  return useQuery({
    queryKey: candidateQueryKeys.careerTips,
    queryFn: () => dashboardApi.getCareerTips(),
    staleTime: 60 * 60_000,
    retry: dashboardRetry,
  });
}

export function useRecommendedJobs() {
  return useQuery({
    queryKey: candidateQueryKeys.recommendedJobs,
    queryFn: () => dashboardApi.getRecommendedJobs(),
    retry: dashboardRetry,
  });
}

// ------------------------------------------------------------
// Bookmark toggle: optimistic, toast, revert on failure
// ------------------------------------------------------------

export function useToggleSavedJob() {
  const queryClient = useQueryClient();
  const key = candidateQueryKeys.savedJobs;

  return useMutation({
    mutationFn: async ({ job, wasSaved }: { job: CandidateJob; wasSaved: boolean }) => {
      const result = await candidateApi.toggleSaveJob({
        id: job.id,
        title: job.title,
        companyName: job.companyName,
        location: job.location,
        workMode: job.workMode,
      });
      // toggleSaveJob swallows storage errors; a toggle that didn't flip is a failure
      if (result.saved === wasSaved) throw new Error('Saved jobs could not be updated.');
      return result;
    },
    onMutate: async ({ job, wasSaved }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<CandidateSavedJob[]>(key);
      const current = previous ?? [];
      queryClient.setQueryData<CandidateSavedJob[]>(
        key,
        wasSaved
          ? current.filter((s) => s.jobId !== job.id)
          : [
              {
                id: `optimistic-${job.id}`,
                jobId: job.id,
                title: job.title,
                companyName: job.companyName,
                location: job.location,
                workMode: job.workMode,
                savedAt: new Date().toISOString(),
              },
              ...current,
            ],
      );
      return { previous };
    },
    onError: (_error, { job }, context) => {
      queryClient.setQueryData(key, context?.previous);
      toast.error(`Couldn't update "${job.title}". Please try again.`);
    },
    onSuccess: (result, { job }) => {
      toast.success(result.saved ? `Saved "${job.title}" to your saved jobs.` : `Removed "${job.title}" from your saved jobs.`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useUpcomingInterviews() {
  return useQuery({
    queryKey: candidateQueryKeys.upcomingInterviews,
    queryFn: () => dashboardApi.getUpcomingInterviews(),
    retry: dashboardRetry,
  });
}
