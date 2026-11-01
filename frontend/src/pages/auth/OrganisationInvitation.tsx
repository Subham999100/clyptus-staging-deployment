import { Navigate } from 'react-router-dom';

/**
 * Legacy invitation URL (`/organisation-invitation#<token>`). The real
 * preview + accept flow lives in the Organisation portal, so forward there
 * instead of keeping a second, divergent accept form.
 */
export function OrganisationInvitation() {
  const token = window.location.hash.slice(1);
  const target = token ? `/org/accept-invite?token=${encodeURIComponent(token)}` : '/org/login';
  return <Navigate to={target} replace />;
}
