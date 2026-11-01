// ============================================================
// Clyptus Job Portal - Candidate Portal
// CandidateShell — layout for every signed-in candidate page:
// WorkspaceNavbar, the page, WorkspaceFooter.
// ============================================================

import React from 'react';
import { Outlet } from 'react-router-dom';
import { PendingInterviewInviteBanner } from '../components/PendingInterviewInviteBanner';
import { WorkspaceNavbar } from './WorkspaceNavbar';
import { WorkspaceFooter } from './WorkspaceFooter';
import '../candidate.css';

export const CandidateShell: React.FC = () => (
  // Pages not yet redesigned keep the cream background; redesigned pages
  // switch it to white through .candidate-workspace-theme (candidate.css)
  <div className="candidate-portal flex flex-col min-h-screen bg-[#FAF6F1] text-[#1B1A17] font-sans">
    <WorkspaceNavbar />
    <main className="flex-1 max-w-[1248px] w-full mx-auto px-4 sm:px-6 py-6 md:py-8">
      <PendingInterviewInviteBanner />
      <Outlet />
    </main>
    <WorkspaceFooter />
  </div>
);

export default CandidateShell;
