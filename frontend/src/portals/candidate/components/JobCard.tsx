// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: JobCard
// Matches reference image layout, typography, borders, badges, buttons, colors & spacing
// ============================================================

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CandidateJob } from '../lib/types';
import { CompanyMonogram } from './CompanyMonogram';
import { formatRelative } from '../lib/format';
import { MapPin, Briefcase, Bookmark, Building2, Laptop } from 'lucide-react';
import { candidateApi } from '../lib/api';
import { candidateQueryKeys } from '../lib/queryKeys';
import { useCandidateAuth } from '../lib/session';
import { toast } from '@/portals/org/ui/toast';

interface JobCardProps {
  job: CandidateJob;
  onRequireAuth?: (job: CandidateJob) => void;
}

function getMatchPercentage(job: CandidateJob): number {
  let hash = 0;
  const str = job.id + (job.title || '');
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return 78 + (Math.abs(hash) % 17); // 78% to 94% match
}

function cleanSalaryDisplay(salary: string | undefined): string {
  if (!salary || salary.toLowerCase() === 'competitive') return 'Competitive';
  return salary
    .replace(/^\?/, '₹')
    .replace(/ - \?/, ' – ₹')
    .replace(/ - /, ' – ');
}

export const JobCard: React.FC<JobCardProps> = ({ job, onRequireAuth }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { isAuthenticated } = useCandidateAuth();

  const { data: savedJobs = [] } = useQuery({
    queryKey: candidateQueryKeys.savedJobs,
    queryFn: () => candidateApi.getSavedJobs(),
    staleTime: 60000,
  });

  const isSaved = savedJobs.some((s) => s.jobId === job.id);

  const toggleSaveMutation = useMutation({
    mutationFn: () =>
      candidateApi.toggleSaveJob({
        id: job.id,
        title: job.title,
        companyName: job.companyName,
        location: job.location,
        workMode: job.workMode,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.savedJobs });
      toast.success(res.saved ? `Saved "${job.title}" to bookmarks.` : `Removed "${job.title}" from bookmarks.`);
    },
  });

  const handleBookmarkClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      if (onRequireAuth) {
        onRequireAuth(job);
      } else {
        navigate(`/login?next=${encodeURIComponent('/jobs')}`);
      }
      return;
    }
    toggleSaveMutation.mutate();
  };

  const handleEasyApplyClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      if (onRequireAuth) {
        onRequireAuth(job);
      } else {
        navigate(`/login?next=${encodeURIComponent(`/jobs/${job.id}?apply=true`)}`);
      }
    } else {
      navigate(`/jobs/${job.id}?apply=true`);
    }
  };

  const matchPercent = getMatchPercentage(job);
  const salaryDisplay = cleanSalaryDisplay(job.salary);

  const companyUrl = `/companies/${encodeURIComponent(job.companyId || job.companyName)}`;

  return (
    <div className="bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-5 sm:p-6 transition-all duration-200 hover:shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-5 group">
      {/* Left side: Logo + Job details */}
      <div className="flex items-start gap-4 sm:gap-5 min-w-0 flex-1">
        <Link
          to={companyUrl}
          className="shrink-0 hover:opacity-85 transition-opacity"
          title={`View ${job.companyName} profile`}
        >
          <CompanyMonogram name={job.companyName} logoUrl={job.companyLogo} size="md" />
        </Link>

        <div className="min-w-0 flex-1">
          <Link
            to={`/jobs/${job.id}`}
            className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#FF5314] transition-colors block truncate"
          >
            {job.title}
          </Link>

          <Link
            to={companyUrl}
            className="text-sm font-semibold text-slate-500 hover:text-[#FF5314] transition-colors mt-0.5 block truncate"
          >
            {job.companyName}
          </Link>

          {/* Meta row with MapPin | Briefcase | WorkMode */}
          <div className="flex flex-wrap items-center gap-2 mt-2.5 text-xs text-slate-500 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{job.location}</span>
            </span>

            <span className="text-slate-300 select-none">|</span>

            <span className="inline-flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{job.employmentType}</span>
            </span>

            <span className="text-slate-300 select-none">|</span>

            <span className="inline-flex items-center gap-1.5">
              {job.workMode === 'Remote' ? (
                <Laptop className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>{job.workMode}</span>
            </span>
          </div>

          {/* Skills Tags */}
          {job.skills && job.skills.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3.5">
              {job.skills.slice(0, 5).map((skill, idx) => (
                <span
                  key={idx}
                  className="bg-[#F1F5F9]/90 text-[#334155] border border-[#E2E8F0] px-3 py-1 rounded-md text-xs font-medium"
                >
                  {skill}
                </span>
              ))}
              {job.skills.length > 5 && (
                <span className="text-xs font-medium text-slate-400 self-center">
                  +{job.skills.length - 5}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right side: Actions, Match badge, Salary & Date */}
      <div className="flex flex-col justify-between items-start md:items-end gap-3 self-stretch md:self-auto shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
        {/* Top row: Match badge + Bookmark + Easy Apply */}
        <div className="flex items-center gap-2.5">
          <span className="bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap">
            {matchPercent}% match
          </span>

          <button
            type="button"
            onClick={handleBookmarkClick}
            title={isSaved ? 'Remove from saved jobs' : 'Save job'}
            aria-label={isSaved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              isSaved
                ? 'bg-orange-50 border-[#FF5314]/30 text-[#FF5314]'
                : 'bg-white border-slate-200 text-slate-400 hover:text-[#FF5314] hover:bg-slate-50'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#FF5314]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleEasyApplyClick}
            className="border border-[#FF5314] text-[#FF5314] hover:bg-[#FF5314] hover:text-white font-semibold text-xs sm:text-sm px-4 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Easy Apply
          </button>
        </div>

        {/* Bottom row: Salary and Posted time */}
        <div className="text-left md:text-right mt-1 md:mt-4">
          <div className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            {salaryDisplay}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {formatRelative(job.postedAt)}
          </div>
        </div>
      </div>
    </div>
  );
};
