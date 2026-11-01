// The three browser sessions. They share nothing: separate tokens, hints, refresh
// operations, locks and broadcast channels.

import { useEffect, useSyncExternalStore } from 'react';
import { PortalSession, SessionStatus } from './portal-session';

export const candidateSession = new PortalSession({
  portal: 'candidate',
  refreshPath: '/candidate/auth/refresh',
  loginPath: '/login',
  hintStorage: 'local',
  legacyTokenKeys: [{ storage: 'local', key: 'clyptus_candidate_token' }],
});

// Org sessions were tab-scoped (sessionStorage); keep that behaviour for the restore hint.
export const orgSession = new PortalSession({
  portal: 'org',
  refreshPath: '/org/auth/refresh',
  loginPath: '/org/login',
  hintStorage: 'session',
  legacyTokenKeys: [
    { storage: 'session', key: 'clyptus_org_token' },
    { storage: 'local', key: 'clyptus_org_token' },
  ],
});

// The platform "remember me" flag used to mean "an HttpOnly cookie may restore this session".
export const platformSession = new PortalSession({
  portal: 'platform',
  refreshPath: '/platform/auth/refresh',
  loginPath: '/platform',
  hintStorage: 'session',
  legacyTokenKeys: [{ storage: 'session', key: 'clyptus_platform_access_token' }],
  legacyHintKeys: [{ storage: 'local', key: 'clyptus_remember_session' }],
});

/** Subscribes to the session and, after a reload, starts restoring it through the refresh cookie. */
export function useSessionStatus(session: PortalSession): SessionStatus {
  const status = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  useEffect(() => {
    if (status === 'initializing') void session.bootstrap();
  }, [session, status]);
  return status;
}
