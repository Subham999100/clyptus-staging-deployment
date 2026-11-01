import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';

interface PlatformProtectedRouteProps {
  fallback?: React.ReactNode;
  children?: React.ReactNode;
}

export const PlatformProtectedRoute: React.FC<PlatformProtectedRouteProps> = ({
  fallback,
  children,
}) => {
  const location = useLocation();
  const { user, isHydrating, sessionUnavailable, restoreSession } = useAuthStore();

  if (isHydrating) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="h-5 w-5 rounded-full border-2 border-brand border-t-transparent animate-spin" />
          Restoring secure platform session...
        </div>
      </div>
    );
  }

  if (!user && sessionUnavailable) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center">
        <div className="max-w-sm rounded-xl border border-line bg-white p-6 text-center">
          <p className="font-semibold">Can't reach the server</p>
          <p className="mt-1 text-sm text-muted">Check your connection and try again. You're still signed in.</p>
          <button
            className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white"
            onClick={() => void restoreSession()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    if (fallback) {
      return <>{fallback}</>;
    }
    return <Navigate to="/platform" replace state={{ from: location.pathname }} />;
  }

  if (location.pathname === '/platform/access-denied') {
    return children ? <>{children}</> : <Outlet />;
  }

  const isSuperAdmin =
    user.role === 'PLATFORM_SUPER_ADMIN' || (user.role as string) === 'SUPER_ADMIN';
  const isAdmin =
    user.role === 'PLATFORM_ADMIN' || (user.role as string) === 'ADMIN';

  if (!isSuperAdmin && !isAdmin) {
    return <Navigate to="/platform/access-denied" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};

