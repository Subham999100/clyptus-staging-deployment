// ============================================================
// Clyptus Job Portal - Shared Platform Portal Routes
// Platform Super Admin and Platform Admin use one route hierarchy.
// ============================================================

import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PlatformProtectedRoute } from '../components/auth/PlatformProtectedRoute';
import { PermissionRoute } from '../components/auth/PermissionRoute';
import { PlatformLayout } from '../layouts/platform/PlatformLayout';
import { SuperAdminLogin } from '../pages/auth/SuperAdminLogin';
import { AdminLogin } from '../pages/auth/AdminLogin';
import { PlatformPortalSelection } from '../pages/auth/PlatformPortalSelection';
import { OrganisationInvitation } from '../pages/auth/OrganisationInvitation';
import { NotFoundPage } from '../components/common/NotFoundPage';
import { PageSpinner } from '../components/common/PageSpinner';
import { OrganisationApplicationPage } from '../pages/public/OrganisationApplicationPage';

// Platform Admin pages — lazy-loaded
const Dashboard = React.lazy(() => import('../pages/platform/Dashboard').then((m) => ({ default: m.Dashboard })));
const Organisations = React.lazy(() => import('../pages/platform/Organisations').then((m) => ({ default: m.Organisations })));
const OrganisationDetails = React.lazy(() => import('../pages/platform/OrganisationDetails').then((m) => ({ default: m.OrganisationDetails })));
const PlatformAdmins = React.lazy(() => import('../pages/platform/PlatformAdmins').then((m) => ({ default: m.PlatformAdmins })));
const TokenPlans = React.lazy(() => import('../pages/platform/TokenPlans').then((m) => ({ default: m.TokenPlans })));
const TokenTransactions = React.lazy(() => import('../pages/platform/TokenTransactions').then((m) => ({ default: m.TokenTransactions })));
const TokenUsage = React.lazy(() => import('../pages/platform/TokenUsage').then((m) => ({ default: m.TokenUsage })));
const Analytics = React.lazy(() => import('../pages/platform/Analytics').then((m) => ({ default: m.Analytics })));
const AuditLogs = React.lazy(() => import('../pages/platform/AuditLogs').then((m) => ({ default: m.AuditLogs })));
const Security = React.lazy(() => import('../pages/platform/Security').then((m) => ({ default: m.Security })));
const Settings = React.lazy(() => import('../pages/platform/Settings').then((m) => ({ default: m.Settings })));
const AccessDenied = React.lazy(() => import('../pages/platform/AccessDenied').then((m) => ({ default: m.AccessDenied })));
const Verification = React.lazy(() => import('../pages/platform/Verification').then((m) => ({ default: m.Verification })));
const Monitoring = React.lazy(() => import('../pages/platform/Monitoring').then((m) => ({ default: m.Monitoring })));
const Users = React.lazy(() => import('../pages/platform/Users').then((m) => ({ default: m.Users })));
const Support = React.lazy(() => import('../pages/platform/Support').then((m) => ({ default: m.Support })));
const Notifications = React.lazy(() => import('../pages/platform/Notifications').then((m) => ({ default: m.Notifications })));
const Reports = React.lazy(() => import('../pages/platform/Reports').then((m) => ({ default: m.Reports })));

// Organisation portal (Org Super Admin · Org Admin · Recruiter) — lazy-loaded, lives under /org/*
const OrgPortal = React.lazy(() => import('../portals/org/OrgPortal'));
// Candidate portal (Public discovery, candidate auth, and candidate workspace) — lazy-loaded
const CandidatePortal = React.lazy(() => import('../portals/candidate/CandidatePortal'));

export const AppRoutes: React.FC = () => (
  <Routes>
    {/* Public Routes */}
    <Route path="/apply" element={<OrganisationApplicationPage />} />
    <Route path="/apply/status" element={<OrganisationApplicationPage />} />
    <Route path="/organisation/apply" element={<Navigate to="/apply" replace />} />
    <Route path="/organisation-invitation" element={<OrganisationInvitation />} />
    <Route path="/platform/login" element={<PlatformPortalSelection />} />

    {/* Separate, Distinct Role-Specific Login Routes */}
    <Route path="/platform/super-admin/login" element={<SuperAdminLogin />} />
    <Route path="/platform/admin/login" element={<AdminLogin />} />

    {/* Backward Compatibility Redirects */}
    <Route path="/platform/login/super-admin" element={<Navigate to="/platform/super-admin/login" replace />} />
    <Route path="/platform/login/admin" element={<Navigate to="/platform/admin/login" replace />} />

    {/* Protected Platform Routes (shows portal selection if unauthenticated, dashboard if authenticated) */}
    <Route
      path="/platform"
      element={
        <PlatformProtectedRoute fallback={<PlatformPortalSelection />}>
          <PlatformLayout />
        </PlatformProtectedRoute>
      }
    >
      <Route index element={<Dashboard />} />
      <Route path="super-admin" element={<Navigate to="/platform" replace />} />
      <Route path="admin" element={<Navigate to="/platform" replace />} />
      <Route
        path="verifications"
        element={
          <PermissionRoute permission="platform.organisations.read">
            <Verification />
          </PermissionRoute>
        }
      />
      <Route
        path="monitoring"
        element={
          <PermissionRoute permission="platform.organisations.read">
            <Monitoring />
          </PermissionRoute>
        }
      />
      <Route
        path="users"
        element={
          <PermissionRoute permission="platform.users.read">
            <Users />
          </PermissionRoute>
        }
      />
      <Route
        path="support"
        element={
          <PermissionRoute permission="platform.support.read">
            <Support />
          </PermissionRoute>
        }
      />
      <Route
        path="notifications"
        element={
          <PermissionRoute permission="platform.notifications.read">
            <Notifications />
          </PermissionRoute>
        }
      />
      <Route
        path="reports"
        element={
          <PermissionRoute permission="platform.reports.generate">
            <Reports />
          </PermissionRoute>
        }
      />

      <Route path="access-denied" element={<AccessDenied />} />

      <Route
        path="organisations"
        element={
          <PermissionRoute permission="platform.organisations.read">
            <Organisations />
          </PermissionRoute>
        }
      />
      <Route
        path="organisations/:id"
        element={
          <PermissionRoute permission="platform.organisations.read">
            <OrganisationDetails />
          </PermissionRoute>
        }
      />

      <Route
        path="admins"
        element={
          <PermissionRoute
            allowedRoles={['PLATFORM_SUPER_ADMIN']}
            permission="platform.admins.read"
          >
            <PlatformAdmins />
          </PermissionRoute>
        }
      />

      <Route
        path="token-plans"
        element={
          <PermissionRoute permission="platform.tokens.read">
            <TokenPlans />
          </PermissionRoute>
        }
      />
      <Route
        path="token-transactions"
        element={
          <PermissionRoute permission="platform.tokens.read">
            <TokenTransactions />
          </PermissionRoute>
        }
      />
      <Route
        path="token-usage"
        element={
          <PermissionRoute permission="platform.tokens.read">
            <TokenUsage />
          </PermissionRoute>
        }
      />

      <Route
        path="analytics"
        element={
          <PermissionRoute permission="platform.analytics.read">
            <Analytics />
          </PermissionRoute>
        }
      />
      <Route
        path="audit-logs"
        element={
          <PermissionRoute permission="platform.audit.read">
            <AuditLogs />
          </PermissionRoute>
        }
      />
      <Route
        path="security"
        element={
          <PermissionRoute permission="platform.security.read">
            <Security />
          </PermissionRoute>
        }
      />
      <Route
        path="settings"
        element={
          <PermissionRoute
            allowedRoles={['PLATFORM_SUPER_ADMIN']}
            permission="platform.settings.read"
          >
            <Settings />
          </PermissionRoute>
        }
      />
      <Route path="*" element={<NotFoundPage homeHref="/platform" homeLabel="Back to dashboard" />} />
    </Route>

    {/* ORGANISATION PORTAL */}
    <Route path="/org/*" element={<React.Suspense fallback={<PageSpinner />}><OrgPortal /></React.Suspense>} />

    {/* CANDIDATE PORTAL & PUBLIC DISCOVERY */}
    <Route path="/*" element={<React.Suspense fallback={<PageSpinner />}><CandidatePortal /></React.Suspense>} />
  </Routes>
);
