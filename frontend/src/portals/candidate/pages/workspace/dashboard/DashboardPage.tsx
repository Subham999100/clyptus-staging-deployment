// ============================================================
// Clyptus Job Portal - Candidate Dashboard (2026 design)
// Page: /candidate/dashboard. Each section loads and fails on its own.
// Body: two columns (~65% / ~35%) from md, one column below.
// ============================================================

import React from 'react';
import { useWorkspaceTheme } from '../../../lib/useWorkspaceTheme';
import { DashboardHero } from './DashboardHero';
import { StatsRow } from './StatsRow';
import { RecommendedJobs } from './RecommendedJobs';
import { RecentApplications } from './RecentApplications';
import { UpcomingInterviews } from './UpcomingInterviews';
import { ProfileProgress } from './ProfileProgress';
import { QuickActions } from './QuickActions';
import { AIPracticeCard } from './AIPracticeCard';
import { CareerTips } from './CareerTips';
import { AiInterviewInvitationsSection } from '../../../components/AiInterviewInvitationsSection';
import { AiInterviewReportsSection } from '../../../components/AiInterviewReportsSection';

export const DashboardPage: React.FC = () => {
  useWorkspaceTheme();

  return (
    <div className="space-y-6 font-sans text-ink">
      <DashboardHero />
      <StatsRow />
      <AiInterviewInvitationsSection />

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          <RecommendedJobs />
          <RecentApplications />
          <UpcomingInterviews />
        </div>
        <div className="space-y-6 min-w-0">
          <ProfileProgress />
          <QuickActions />
          <AIPracticeCard />
        </div>
      </div>

      <AiInterviewReportsSection />
      <CareerTips />
    </div>
  );
};

export default DashboardPage;
