// ============================================================
// Portal isolation regression tests.
// The org, platform and candidate sessions share nothing: separate in-memory tokens, restore
// hints, refresh operations and cross-tab channels. Tokens are never written to web storage.
// (Earlier builds kept tab-scoped tokens in sessionStorage; with HttpOnly refresh cookies the
// cookie is shared by all tabs of a browser, so a tab can no longer hold a different org
// identity than the cookie - see portal-session.test.ts "identity guard".)
// ============================================================

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiClient } from '../../../services/api';
import { clearToken, getToken, setToken } from './session';
import { clearPlatformAccessToken, getPlatformAccessToken, setPlatformAccessToken } from '../../../services/auth-session';
import { candidateSession, orgSession, platformSession } from '../../../lib/portal-sessions';

const authHeaderFor = async (url: string) => {
  const handlers = (apiClient.interceptors.request as any).handlers.filter(Boolean);
  const config: any = { url, headers: new (await import('axios')).AxiosHeaders() };
  // Request interceptors run last-registered-first, like axios does.
  for (const h of [...handlers].reverse()) if (h.fulfilled) await h.fulfilled(config);
  return config.headers.get('Authorization');
};

describe('Portal session isolation', () => {
  beforeEach(() => {
    [orgSession, platformSession, candidateSession].forEach((s) => (s.onExternalChange = () => undefined));
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    [orgSession, platformSession, candidateSession].forEach((s) => s.clear({ broadcast: false }));
  });

  it('never persists any access token to localStorage or sessionStorage', () => {
    setToken('org-secret-token');
    setPlatformAccessToken('platform-secret-token');
    candidateSession.setSession('candidate-secret-token');
    const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(dump).not.toContain('secret-token');
  });

  it('isolates Platform authentication from Organisation authentication', async () => {
    setPlatformAccessToken('platform-super-admin-token');
    setToken('recruiter-org-token');

    expect(getPlatformAccessToken()).toBe('platform-super-admin-token');
    expect(getToken()).toBe('recruiter-org-token');
    expect(await authHeaderFor('/org/jobs')).toBe('Bearer recruiter-org-token');
    expect(await authHeaderFor('/platform/organisations')).toBe('Bearer platform-super-admin-token');

    clearPlatformAccessToken();
    expect(getPlatformAccessToken()).toBeNull();
    expect(getToken()).toBe('recruiter-org-token');

    clearToken();
    expect(getToken()).toBeNull();
  });

  it('does not let the org or platform portal see the candidate session', () => {
    candidateSession.setSession('candidate-token');
    expect(getToken()).toBeNull();
    expect(getPlatformAccessToken()).toBeNull();
    setToken('org-token');
    candidateSession.clear({ broadcast: false });
    expect(getToken()).toBe('org-token');
  });

  it('keeps each portal restore hint separate and non-secret', () => {
    setToken('org-token');
    expect(orgSession.hasHint()).toBe(true);
    expect(platformSession.hasHint()).toBe(false);
    expect(candidateSession.hasHint()).toBe(false);
    expect(sessionStorage.getItem('clyptus_session_hint:org')).toBe('1'); // org stays tab-scoped
  });
});
