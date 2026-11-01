// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// RecommendedJobCard — one job: logo, title, company, meta (location,
// work mode, salary), skills, match %, bookmark and Apply/View button.
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Briefcase, MapPin, Wallet } from 'lucide-react';
import { CompanyLogo } from './ui/CompanyLogo';
import { DashButton } from './ui/DashButton';
import { MatchPill, SkillChip } from './ui/Pills';
import { compactSalary } from './dashboardFormat';
import type { RecommendedJob } from './dashboardApi';

const MAX_SKILLS = 5;

export interface RecommendedJobCardProps {
  item: RecommendedJob;
  isSaved: boolean;
  onToggleSave: () => void;
  /** Opens quick apply (only used when item.quickApply). */
  onApply: () => void;
  /** Set when the candidate has already applied: the button links to it instead. */
  applicationId?: string;
}

const MetaItem: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <li className="inline-flex items-center gap-1.5">
    <span className="text-muted [&>svg]:w-4 [&>svg]:h-4" aria-hidden="true">
      {icon}
    </span>
    {children}
  </li>
);

export const RecommendedJobCard: React.FC<RecommendedJobCardProps> = ({ item, isSaved, onToggleSave, onApply, applicationId }) => {
  const { job, matchScore, quickApply, isMock } = item;
  const jobHref = isMock ? '/jobs' : `/jobs/${job.id}`;
  const salary = compactSalary(job.salary);
  const titleId = `recommended-job-${job.id}`;

  let action: React.ReactNode;
  if (applicationId) {
    action = (
      <DashButton to={`/candidate/applications/${applicationId}`} variant="secondary" size="md">
        View Application
      </DashButton>
    );
  } else if (quickApply && isMock) {
    // Dev placeholder: there's no real job to apply to
    action = (
      <DashButton to="/jobs" size="md">
        Apply Now
      </DashButton>
    );
  } else if (quickApply) {
    action = (
      <DashButton onClick={onApply} size="md" aria-describedby={titleId}>
        Apply Now
      </DashButton>
    );
  } else {
    action = (
      <DashButton to={jobHref} variant="secondary" size="md">
        View Job
      </DashButton>
    );
  }

  return (
    <article
      aria-labelledby={titleId}
      className="grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4 gap-y-4 rounded-[12px] border border-line p-4 sm:p-5 transition-colors hover:border-line-strong"
    >
      <CompanyLogo name={job.companyName} logoUrl={job.companyLogo} size="lg" />

      <div className="min-w-0">
        <h3 id={titleId} className="text-[17px] leading-6 font-semibold text-ink">
          <Link
            to={jobHref}
            className="hover:text-link transition-colors rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            {job.title}
          </Link>
        </h3>
        <p className="text-[15px] text-muted mt-0.5">{job.companyName}</p>

        <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-body" aria-label="Job details">
          {job.location && <MetaItem icon={<MapPin />}>{job.location}</MetaItem>}
          {job.workMode && <MetaItem icon={<Briefcase />}>{job.workMode}</MetaItem>}
          {salary && <MetaItem icon={<Wallet />}>{salary}</MetaItem>}
        </ul>

        {job.skills.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Skills">
            {job.skills.slice(0, MAX_SKILLS).map((skill) => (
              <li key={skill}>
                <SkillChip label={skill} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Below the content on mobile, right column from sm up */}
      <div className="col-span-2 sm:col-span-1 flex flex-wrap sm:flex-nowrap sm:flex-col items-center sm:items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          {matchScore != null && <MatchPill score={matchScore} />}
          {/* Toggle button: the name stays the same, aria-pressed carries saved/unsaved */}
          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={isSaved}
            aria-label={`Save ${job.title} at ${job.companyName}`}
            title={isSaved ? 'Saved — click to remove' : 'Save job'}
            className="p-1.5 rounded-[8px] text-action hover:bg-brand-soft transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
          >
            <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>
        </div>
        {action}
      </div>
    </article>
  );
};

export default RecommendedJobCard;
