// Route guards for all three portals after a page reload: they must wait for the session restore,
// restore silently through the refresh cookie, show a recoverable error on an outage, and only
// redirect to login when the refresh session is really gone. Uses the real clients and guards
// with an in-process fake server (not the NestJS backend).

import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../portals/org/lib/realtime', () => ({ useRealtime: () => undefined }));
vi.mock('../services/auth.service', () => ({
  AuthService: { login: vi.fn(), me: vi.fn(), logout: vi.fn() },
}));

vi.setConfig({ testTimeout: 60000 }); // cold dynamic imports of whole portals

type Mode = 'ok' | 'invalid' | 'down';
const ME_ORG = {
  user: { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'RECRUITER', title: null, timezone: 'UTC' },
  organisation: { id: 'o1', name: 'Acme', slug: 'acme', status: 'ACTIVE', tier: 'T', maxRecruiters: 5, logoUrl: null },
  permissions: [],
  unreadNotifications: 0,
  tokens: null,
};

async function load(hint: { key: string; storage: 'local' | 'session' } | null, mode: { value: Mode }) {
  localStorage.clear();
  sessionStorage.clear();
  if (hint) (hint.storage === 'local' ? localStorage : sessionStorage).setItem(hint.key, '1');
  // Re-evaluate the session singletons so they read the hint, exactly like a fresh page load.
  vi.resetModules();

  const axios = (await import('axios')).default;
  const calls = { refresh: 0, loginPageVisits: 0 };
  vi.spyOn(axios, 'post').mockImplementation((async () => {
    calls.refresh += 1;
    if (mode.value === 'invalid') {
      throw new AxiosError('401', 'ERR_BAD_REQUEST', undefined, {}, { status: 401, data: {}, statusText: '', headers: {}, config: {} as any });
    }
    if (mode.value === 'down') throw new AxiosError('Network Error', 'ERR_NETWORK');
    return { data: { data: { accessToken: 'restored-token' } } };
  }) as any);

  const adapter = async (config: any) => {
    const auth = config.headers?.get?.('Authorization');
    const respond = (status: number, data: unknown) => ({ data, status, statusText: '', headers: {}, config, request: {} });
    if (auth !== 'Bearer restored-token') {
      throw new AxiosError('401', 'ERR_BAD_REQUEST', config, {}, respond(401, { error: { code: 'Unauthorized' } }));
    }
    const url = String(config.url);
    if (url.includes('/candidate/auth/me')) {
      return respond(200, { data: { id: 'c1', email: 'c@d.e', firstName: 'C', lastName: 'D', role: 'CANDIDATE', isEmailVerified: true, createdAt: '2026-01-01', profile: null } });
    }
    if (url.includes('/candidate/onboarding/status')) return respond(200, { data: { onboardingStatus: 'COMPLETE' } });
    if (url.includes('/org/auth/me')) return respond(200, { data: ME_ORG });
    return respond(200, { data: {} });
  };

  const React = (await import('react')).default;
  const rtl = await import('@testing-library/react');
  const { MemoryRouter, Routes, Route, useLocation } = await import('react-router-dom');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const sessions = await import('./portal-sessions');
  const { apiClient } = await import('../services/api');
  const { candidateAxios } = await import('../portals/candidate/lib/api');
  apiClient.defaults.adapter = adapter as any;
  candidateAxios.defaults.adapter = adapter as any;
  [sessions.candidateSession, sessions.orgSession, sessions.platformSession].forEach((s) => {
    s.onExternalChange = () => undefined;
  });

  const loginProbe = (label: string) =>
    function Probe() {
      const loc = useLocation();
      calls.loginPageVisits += 1;
      return (
        <div>
          LOGIN:{label}:{loc.pathname}
        </div>
      );
    };
  const mount = (ui: React.ReactElement, loginPath: string, startPath: string) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Login = loginProbe(loginPath);
    return rtl.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[startPath]}>
          <Routes>
            <Route path={loginPath} element={<Login />} />
            <Route path="/*" element={ui} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };
  return { React, rtl, calls, mount, sessions, axios };
}

afterEach(async () => {
  (await import('@testing-library/react')).cleanup();
  vi.restoreAllMocks();
});

describe('candidate portal guard', () => {
  const setup = async (hint: boolean, mode: Mode) => {
    const m = { value: mode };
    const ctx = await load(hint ? { key: 'clyptus_session_hint:candidate', storage: 'local' } : null, m);
    const { ProtectedCandidateRoute } = await import('../portals/candidate/components/ProtectedCandidateRoute');
    ctx.mount(
      <ProtectedCandidateRoute>
        <div>PROTECTED-CANDIDATE</div>
      </ProtectedCandidateRoute>,
      '/login',
      '/dashboard',
    );
    return { ...ctx, m };
  };

  it('restores the session after a reload without ever visiting the login page', async () => {
    const { rtl, calls } = await setup(true, 'ok');
    expect(await rtl.screen.findByText('PROTECTED-CANDIDATE', {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(1);
    expect(calls.loginPageVisits).toBe(0);
  });

  it('redirects to login when the refresh session is gone', async () => {
    const { rtl, calls } = await setup(true, 'invalid');
    expect(await rtl.screen.findByText(/LOGIN:\/login/, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(1);
    expect(rtl.screen.queryByText('PROTECTED-CANDIDATE')).toBeNull();
  });

  it('shows a recoverable error during an outage instead of logging out, then recovers', async () => {
    const { rtl, calls, m } = await setup(true, 'down');
    expect(await rtl.screen.findByText(/can't reach the server/i, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.loginPageVisits).toBe(0);
    m.value = 'ok';
    rtl.fireEvent.click(rtl.screen.getByText('Try again'));
    expect(await rtl.screen.findByText('PROTECTED-CANDIDATE', {}, { timeout: 8000 })).toBeTruthy();
  });

  it('sends an anonymous visitor to login without calling the server', async () => {
    const { rtl, calls } = await setup(false, 'ok');
    expect(await rtl.screen.findByText(/LOGIN:\/login/, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(0);
  });
});

describe('org portal guard', () => {
  const setup = async (hint: boolean, mode: Mode) => {
    const m = { value: mode };
    const ctx = await load(hint ? { key: 'clyptus_session_hint:org', storage: 'session' } : null, m);
    const { OrgShell } = await import('../portals/org/layout/OrgShell');
    ctx.mount(<OrgShell />, '/org/login', '/org');
    return { ...ctx, m };
  };

  it('restores the session after a reload without ever visiting the login page', async () => {
    const { rtl, calls } = await setup(true, 'ok');
    expect(await rtl.screen.findByLabelText('Recruiter workspace', {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(1);
    expect(calls.loginPageVisits).toBe(0);
  });

  it('redirects to login when the refresh session is gone', async () => {
    const { rtl } = await setup(true, 'invalid');
    expect(await rtl.screen.findByText(/LOGIN:\/org\/login/, {}, { timeout: 8000 })).toBeTruthy();
  });

  it('shows a recoverable error during an outage and recovers', async () => {
    const { rtl, calls, m } = await setup(true, 'down');
    expect(await rtl.screen.findByText(/can't reach the server/i, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.loginPageVisits).toBe(0);
    m.value = 'ok';
    rtl.fireEvent.click(rtl.screen.getByText('Try again'));
    expect(await rtl.screen.findByLabelText('Recruiter workspace', {}, { timeout: 8000 })).toBeTruthy();
  });

  it('sends an anonymous visitor to login without calling the server', async () => {
    const { rtl, calls } = await setup(false, 'ok');
    expect(await rtl.screen.findByText(/LOGIN:\/org\/login/, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(0);
  });
});

describe('platform portal guard', () => {
  const setup = async (hint: boolean, mode: Mode) => {
    const m = { value: mode };
    const ctx = await load(hint ? { key: 'clyptus_session_hint:platform', storage: 'session' } : null, m);
    const { AuthService } = await import('../services/auth.service');
    (AuthService.me as any).mockResolvedValue({
      userId: 'p1',
      email: 'p@q.r',
      firstName: 'P',
      lastName: 'Q',
      role: 'PLATFORM_ADMIN',
      permissions: [],
    });
    const { PlatformProtectedRoute } = await import('../components/auth/PlatformProtectedRoute');
    const { useAuthStore } = await import('../store/auth.store');
    ctx.mount(
      <PlatformProtectedRoute>
        <div>PROTECTED-PLATFORM</div>
      </PlatformProtectedRoute>,
      '/platform',
      '/platform/dashboard',
    );
    // App.tsx runs this once on start.
    void useAuthStore.getState().restoreSession();
    return { ...ctx, m, AuthService };
  };

  it('restores the session after a reload without ever visiting the login page', async () => {
    const { rtl, calls } = await setup(true, 'ok');
    expect(await rtl.screen.findByText('PROTECTED-PLATFORM', {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(1);
    expect(calls.loginPageVisits).toBe(0);
  });

  it('redirects to the platform login when the refresh session is gone', async () => {
    const { rtl } = await setup(true, 'invalid');
    expect(await rtl.screen.findByText(/LOGIN:\/platform/, {}, { timeout: 8000 })).toBeTruthy();
  });

  it('shows a recoverable error during an outage and recovers', async () => {
    const { rtl, calls, m } = await setup(true, 'down');
    expect(await rtl.screen.findByText(/can't reach the server/i, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.loginPageVisits).toBe(0);
    m.value = 'ok';
    rtl.fireEvent.click(rtl.screen.getByText('Try again'));
    expect(await rtl.screen.findByText('PROTECTED-PLATFORM', {}, { timeout: 8000 })).toBeTruthy();
  });

  it('sends an anonymous visitor to login without calling the server', async () => {
    const { rtl, calls } = await setup(false, 'ok');
    expect(await rtl.screen.findByText(/LOGIN:\/platform/, {}, { timeout: 8000 })).toBeTruthy();
    expect(calls.refresh).toBe(0);
  });
});
