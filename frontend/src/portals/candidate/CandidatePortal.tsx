// ============================================================
// Clyptus Job Portal - Candidate Portal Main Router
// Mounts public candidate discovery and authenticated workspace.
// Public entry pages load eagerly; workspace, onboarding and the
// public profile are code-split so the first paint stays small.
// ============================================================

import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import './candidate.css';
import { PublicLayout } from './layout/PublicLayout';
import { CandidateShell } from './layout/CandidateShell';
import { ProtectedCandidateRoute } from './components/ProtectedCandidateRoute';
import { NotFoundPage } from '@/components/common/NotFoundPage';
import { LandingPage } from '@/features/landing';
import { JobsPage } from './pages/public/JobsPage';
import { JobDetailPage } from './pages/public/JobDetailPage';
import { CompaniesPage } from './pages/public/CompaniesPage';
import { CompanyDetailPage } from './pages/public/CompanyDetailPage';
import { LoginPage } from './pages/public/LoginPage';
import { RegisterPage } from './pages/public/RegisterPage';
import { PageSkeleton } from '@/portals/org/ui/ui';
import { Toaster } from '@/portals/org/ui/toast';

const OnboardingPage = lazy(() => import('./pages/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const DashboardPage = lazy(() => import('./pages/workspace/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ApplicationsPage = lazy(() => import('./pages/workspace/ApplicationsPage').then((m) => ({ default: m.ApplicationsPage })));
const ApplicationDetailPage = lazy(() =>
  import('./pages/workspace/ApplicationDetailPage').then((m) => ({ default: m.ApplicationDetailPage })),
);
const ProfilePage = lazy(() => import('./pages/workspace/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const ResumePage = lazy(() => import('./pages/workspace/ResumePage').then((m) => ({ default: m.ResumePage })));
const SavedJobsPage = lazy(() => import('./pages/workspace/SavedJobsPage').then((m) => ({ default: m.SavedJobsPage })));
const NotificationsPage = lazy(() => import('./pages/workspace/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const PublicProfilePage = lazy(() => import('./pages/public/PublicProfilePage').then((m) => ({ default: m.PublicProfilePage })));
const AiInterviewPage = lazy(() => import('./pages/workspace/AiInterviewPage').then((m) => ({ default: m.AiInterviewPage })));
const InterviewInvitePage = lazy(() =>
  import('./pages/public/InterviewInvitePage').then((m) => ({ default: m.InterviewInvitePage })),
);

/** Keeps the workspace shell (navbar) mounted while a page chunk loads. */
const page = (element: React.ReactNode) => <Suspense fallback={<PageSkeleton />}>{element}</Suspense>;

export default function CandidatePortal() {
  return (
    <>
    {/* Candidate pages push toasts to the shared store; this renders them. */}
    <Toaster />
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        {/* Public Landing Page */}
        <Route index element={<LandingPage />} />

        {/* Public Discovery & Auth Pages */}
        <Route element={<PublicLayout />}>
          <Route path="jobs" element={<JobsPage />} />
          <Route path="jobs/:id" element={<JobDetailPage />} />
          <Route path="companies" element={<CompaniesPage />} />
          <Route path="companies/:id" element={<CompanyDetailPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          {/* Public shareable AI interview link (recruiter campaigns) */}
          <Route path="interview-invite/:token" element={<InterviewInvitePage />} />
        </Route>

        {/* Public Shareable Candidate Profile */}
        <Route path="candidate/p/:token" element={<PublicProfilePage />} />
        <Route path="p/:token" element={<PublicProfilePage />} />

        {/* Candidate 5-Step Onboarding */}
        <Route path="onboarding" element={<OnboardingPage />} />

        {/* Authenticated Candidate Workspace */}
        <Route
          path="candidate"
          element={
            <ProtectedCandidateRoute>
              <CandidateShell />
            </ProtectedCandidateRoute>
          }
        >
          <Route index element={<Navigate to="/candidate/dashboard" replace />} />
          <Route path="dashboard" element={page(<DashboardPage />)} />
          <Route path="saved-jobs" element={page(<SavedJobsPage />)} />
          <Route path="notifications" element={page(<NotificationsPage />)} />
          <Route path="applications" element={page(<ApplicationsPage />)} />
          <Route path="applications/:id" element={page(<ApplicationDetailPage />)} />
          <Route path="profile" element={page(<ProfilePage />)} />
          <Route path="profile/preview" element={page(<PublicProfilePage />)} />
          <Route path="resume" element={page(<ResumePage />)} />
          <Route path="interview" element={<AiInterviewPage />} />
          <Route path="interview/:sessionId" element={<AiInterviewPage />} />
        </Route>

        {/* Unknown URL */}
        <Route path="*" element={<NotFoundPage homeHref="/" homeLabel="Go to home" />} />
      </Routes>
    </Suspense>
    </>
  );
}
