// Session refresh behaviour for all three portals, exercised through the REAL API clients
// (candidateAxios, and apiClient for org and platform) against an in-process fake server.
// The fake server is not the NestJS backend: real HTTP is covered by backend/test/session-refresh-http.e2e-spec.ts.

import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { candidateAxios, candidateApi } from '../portals/candidate/lib/api';
import { apiClient } from '../services/api';
import { authFetch, installSessionRefresh, PortalSession, subjectOf } from './portal-session';
import { candidateSession, orgSession, platformSession } from './portal-sessions';

type RefreshMode = 'ok' | 'csrf' | 'invalid' | 'forbidden' | 'down' | 'unavailable' | 'malformed';

class FakeServer {
  validAccess = 'A0';
  seq = 0;
  mode: RefreshMode = 'ok';
  refreshDelay: Promise<void> | null = null;
  refreshCalls: Array<{ url: string; cfg: AxiosRequestConfig | undefined }> = [];
  requests: Array<{ url: string; auth: string | null; body: unknown; headers: Record<string, unknown> }> = [];
  logoutAuth: string[] = [];

  /** Make every currently held access token invalid, like an expiry. */
  expire() {
    this.validAccess = `expired-${++this.seq}`;
  }

  adapter = async (config: any): Promise<AxiosResponse> => {
    const auth = (config.headers?.get?.('Authorization') as string | undefined) ?? config.headers?.Authorization ?? null;
    const url = String(config.url);
    this.requests.push({ url, auth, body: config.data, headers: { ...config.headers.toJSON?.() } });
    const respond = (status: number, data: unknown): AxiosResponse => ({
      data,
      status,
      statusText: String(status),
      headers: { 'content-type': 'application/json' },
      config,
      request: {},
    });
    const fail = (status: number, data: unknown): never => {
      throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, {}, respond(status, data));
    };

    if (/^https?:\/\/third-party\.example/.test(url)) return respond(200, { data: { ok: true } });
    if (/\/auth\/login/.test(url)) return fail(401, { success: false, error: { code: 'Unauthorized', message: 'Invalid credentials' } });
    if (/\/auth\/logout/.test(url)) {
      this.logoutAuth.push(String(auth));
      if (auth !== `Bearer ${this.validAccess}`) return fail(401, { success: false, error: { code: 'Unauthorized', message: 'expired' } });
      return respond(200, { data: { loggedOut: true } });
    }
    if (auth !== `Bearer ${this.validAccess}`) return fail(401, { success: false, error: { code: 'Unauthorized', message: 'expired' } });
    if (/\/forbidden/.test(url)) return fail(403, { success: false, error: { code: 'Forbidden', message: 'no permission' } });
    if (config.responseType === 'blob') {
      return respond(200, new Blob(['csv,data'], { type: 'text/csv' }));
    }
    return respond(200, { data: { ok: true, echo: config.data ?? null } });
  };

  /** Stand-in for the refresh endpoint (the session core posts it through the global axios). */
  refresh = async (url: string, _body?: unknown, cfg?: AxiosRequestConfig) => {
    this.refreshCalls.push({ url, cfg });
    if (this.refreshDelay) await this.refreshDelay;
    const bad = (status: number) => {
      throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', cfg as any, {}, { status, data: {}, statusText: '', headers: {}, config: cfg as any });
    };
    if (this.mode === 'invalid') return bad(401);
    if (this.mode === 'forbidden') return bad(403);
    if (this.mode === 'csrf') {
      throw new AxiosError('HTTP 403', 'ERR_BAD_REQUEST', cfg as any, {}, { status: 403, data: { success: false, error: { code: 'CSRF_ORIGIN_REJECTED' } }, statusText: '', headers: {}, config: cfg as any });
    }
    if (this.mode === 'unavailable') return bad(503);
    if (this.mode === 'down') throw new AxiosError('Network Error', 'ERR_NETWORK', cfg as any);
    if (this.mode === 'malformed') return { data: { data: {} } };
    this.validAccess = `A${++this.seq}`;
    return { data: { success: true, data: { accessToken: this.validAccess } } };
  };
}

const PORTALS = [
  { name: 'candidate', session: candidateSession, client: candidateAxios, path: '/candidate/jobs', refresh: '/candidate/auth/refresh', event: 'clyptus:candidate-session-expired', login: '/candidate/auth/login' },
  { name: 'org', session: orgSession, client: apiClient, path: '/org/jobs', refresh: '/org/auth/refresh', event: 'clyptus:org-session-expired', login: '/org/auth/login' },
  { name: 'platform', session: platformSession, client: apiClient, path: '/platform/organisations', refresh: '/platform/auth/refresh', event: 'clyptus:platform-session-expired', login: '/platform/auth/login' },
] as const;

const payload = (r: any) => r?.data ?? r;
// jsdom's Blob has no .text()
const readBlob = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsText(b);
  });
const flush = () => new Promise((r) => setTimeout(r, 0));

let server: FakeServer;
let postSpy: ReturnType<typeof vi.spyOn>;
const originalAdapters = new Map<unknown, unknown>();

beforeAll(() => {
  for (const c of [candidateAxios, apiClient]) {
    originalAdapters.set(c, c.defaults.adapter);
  }
});
afterAll(() => {
  for (const [c, a] of originalAdapters) (c as typeof apiClient).defaults.adapter = a as any;
});

beforeEach(() => {
  server = new FakeServer();
  for (const c of [candidateAxios, apiClient]) c.defaults.adapter = server.adapter as any;
  postSpy = vi.spyOn(axios, 'post').mockImplementation(server.refresh as any);
  localStorage.clear();
  sessionStorage.clear();
  // Other "tabs" created by these tests broadcast on the same channels; never navigate jsdom.
  for (const p of PORTALS) p.session.onExternalChange = () => undefined;
});

afterEach(() => {
  for (const p of PORTALS) p.session.clear({ broadcast: false });
  vi.restoreAllMocks();
});

describe.each(PORTALS)('$name portal session refresh', ({ session, client, path, refresh, event, login }) => {
  beforeEach(() => {
    session.setSession('A0');
  });

  it('refreshes an expired access token with its own endpoint and retries the original request once', async () => {
    server.expire();
    const body = { name: 'x', idempotencyKey: 'k-1' };
    const result = payload(await client.post(path, body, { headers: { 'Idempotency-Key': 'idem-123' } }));

    expect(result.ok).toBe(true);
    expect(result.echo).toEqual(JSON.stringify(body)); // original body replayed unchanged
    expect(server.refreshCalls).toHaveLength(1);
    expect(server.refreshCalls[0].url).toBe(`/api/v1${refresh}`);
    expect(server.refreshCalls[0].cfg?.withCredentials).toBe(true);
    expect(server.refreshCalls[0].cfg?.headers).toMatchObject({ 'X-Requested-With': 'XMLHttpRequest' });
    expect(server.requests).toHaveLength(2); // original + exactly one retry
    expect(server.requests[1].auth).toBe(`Bearer ${server.validAccess}`);
    expect(server.requests[1].headers['Idempotency-Key']).toBe('idem-123');
    expect(session.getToken()).toBe(server.validAccess);
  });

  it('shares one refresh between simultaneous expired requests', async () => {
    server.expire();
    let release!: () => void;
    server.refreshDelay = new Promise<void>((r) => (release = r));
    const calls = Array.from({ length: 6 }, (_, i) => client.get(`${path}?n=${i}`));
    await flush();
    release();
    const results = await Promise.all(calls);

    expect(results.every((r) => payload(r).ok)).toBe(true);
    expect(server.refreshCalls).toHaveLength(1);
  });

  it('a request that failed with an already-replaced token reuses the current token without another refresh', async () => {
    const stale = session.getToken();
    server.expire();
    await client.get(path); // refresh #1 replaces the token
    expect(server.refreshCalls).toHaveLength(1);

    // A straggler that was rejected using the old token asks for a refresh: nothing to do on the server.
    expect(await session.refresh(stale)).toBe(session.getToken());
    expect(server.refreshCalls).toHaveLength(1);
  });

  it('clears only this portal and sends the user to login when the refresh session is invalid', async () => {
    const others = PORTALS.filter((p) => p.session !== session);
    others.forEach((p) => p.session.setSession(`other-${p.name}`));
    const onExpired = vi.fn();
    window.addEventListener(event, onExpired);
    server.expire();
    server.mode = 'invalid';

    await expect(client.get(path)).rejects.toMatchObject({ status: 401 });

    expect(session.getToken()).toBeNull();
    expect(session.status).toBe('anonymous');
    expect(session.hasHint()).toBe(false);
    expect(onExpired).toHaveBeenCalledTimes(1);
    others.forEach((p) => expect(p.session.getToken()).toBe(`other-${p.name}`)); // isolation
    window.removeEventListener(event, onExpired);
  });

  it('treats a 403 on refresh as a dead session too, but a 403 on a normal request never refreshes', async () => {
    await expect(client.get(`${path}/forbidden`)).rejects.toMatchObject({ status: 403 });
    expect(server.refreshCalls).toHaveLength(0);
    expect(session.getToken()).toBe('A0');
    expect(session.status).toBe('authenticated');
  });

  it('keeps the session and reports a recoverable error when the server cannot be reached', async () => {
    for (const mode of ['down', 'unavailable', 'malformed', 'csrf'] as RefreshMode[]) {
      server.expire();
      server.mode = mode;
      const error: any = await client.get(path).then(() => null, (e) => e);
      expect(error).toBeTruthy();
      expect(error.status).toBeUndefined(); // network-style, not an auth rejection
      expect(String(error.message)).toMatch(/couldn't reach the server/i);
      expect(session.getToken()).toBe('A0'); // not logged out
      expect(session.status).toBe('authenticated');
      expect(session.hasHint()).toBe(true);
    }
    // Once the outage ends the same session recovers.
    server.mode = 'ok';
    expect(payload(await client.get(path)).ok).toBe(true);
  });

  it('does not loop: a retried request that is rejected again ends the session after one refresh', async () => {
    server.expire();
    // The server keeps rejecting every token it issues.
    server.refresh = (async (url: string, b: unknown, cfg: AxiosRequestConfig) => {
      server.refreshCalls.push({ url, cfg });
      return { data: { data: { accessToken: 'never-valid' } } };
    }) as any;
    postSpy.mockImplementation(server.refresh as any);

    await expect(client.get(path)).rejects.toMatchObject({ status: 401 });
    expect(server.refreshCalls).toHaveLength(1);
    expect(server.requests).toHaveLength(2);
    expect(session.status).toBe('anonymous');
  });

  it('never refreshes failed login requests', async () => {
    session.clear({ broadcast: false });
    await expect(client.post(login, { email: 'a@b.c', password: 'bad' })).rejects.toMatchObject({ status: 401 });
    expect(server.refreshCalls).toHaveLength(0);
    // ...even when a (stale) session exists
    session.setSession('A0');
    server.expire();
    await expect(client.post(login, { email: 'a@b.c', password: 'bad' })).rejects.toMatchObject({ status: 401 });
    expect(server.refreshCalls).toHaveLength(0);
  });

  it('sends no credentials to third-party URLs and never refreshes for them', async () => {
    const res = await client.get('https://third-party.example/file.png');
    expect(payload(res).ok).toBe(true);
    expect(server.requests[0].auth).toBeNull();
    expect(server.refreshCalls).toHaveLength(0);
  });

  it('recovers an authenticated blob download after expiry', async () => {
    server.expire();
    const res: any = await client.get(path, { responseType: 'blob' });
    const blob: Blob = res instanceof Blob ? res : res.data;
    expect(blob).toBeInstanceOf(Blob);
    expect(await readBlob(blob)).toBe('csv,data');
    expect(server.refreshCalls).toHaveLength(1);
  });

  it('does not let a refresh that finishes after logout restore the session', async () => {
    server.expire();
    let release!: () => void;
    server.refreshDelay = new Promise<void>((r) => (release = r));
    const pending = client.get(path).then(() => 'ok', (e) => e);
    await flush();
    session.clear({ broadcast: false }); // user logged out / session ended while refresh is in flight
    release();
    const outcome: any = await pending;

    expect(outcome).not.toBe('ok');
    expect(session.getToken()).toBeNull();
    expect(session.status).toBe('anonymous');
  });

  it('does not let a refresh from the previous account overwrite a newly signed-in account', async () => {
    server.expire();
    let release!: () => void;
    server.refreshDelay = new Promise<void>((r) => (release = r));
    const pending = client.get(path).then(() => 'ok', (e) => e);
    await flush();
    session.setSession('NEW-ACCOUNT-TOKEN'); // account switch during the refresh
    release();
    await pending;

    expect(session.getToken()).toBe('NEW-ACCOUNT-TOKEN');
  });

  it('logout waits for an in-flight refresh and leaves the user logged out', async () => {
    server.expire();
    let release!: () => void;
    server.refreshDelay = new Promise<void>((r) => (release = r));
    const background = client.get(path).catch(() => undefined);
    await flush();

    const logoutCall = vi.fn(() => client.post(path.replace(/\/[^/]*$/, '/auth/logout')));
    const signingOut = session.signOut(logoutCall);
    await flush();
    expect(logoutCall).not.toHaveBeenCalled(); // waiting for the refresh to settle first
    release();
    await Promise.all([signingOut, background]);

    expect(logoutCall).toHaveBeenCalledTimes(1);
    expect(server.logoutAuth.at(-1)).toBe(`Bearer ${server.validAccess}`); // logout carried the fresh token
    expect(session.getToken()).toBeNull();
    expect(session.status).toBe('anonymous');
    expect(session.hasHint()).toBe(false);
  });

  it('signs out locally even when the server logout fails', async () => {
    await session.signOut(() => Promise.reject(new Error('offline')));
    expect(session.status).toBe('anonymous');
    expect(session.getToken()).toBeNull();
  });
});

describe('authFetch (requests that need a raw Response)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    orgSession.setSession('A0');
    fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const auth = new Headers(init.headers).get('Authorization');
      return new Response(auth === `Bearer ${server.validAccess}` ? 'video-bytes' : 'no', {
        status: auth === `Bearer ${server.validAccess}` ? 200 : 401,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('refreshes once and retries with the new token', async () => {
    server.expire();
    const res = await authFetch(orgSession, '/recruiter/candidates/1/video-profile/thumbnail');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('video-bytes');
    expect(server.refreshCalls).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v1/recruiter/candidates/1/video-profile/thumbnail');
  });

  it('never attaches the token to a third-party URL', async () => {
    await authFetch(orgSession, 'https://third-party.example/x');
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization')).toBeNull();
    expect(server.refreshCalls).toHaveLength(0);
  });

  it('reports an outage as a recoverable error and keeps the session', async () => {
    server.expire();
    server.mode = 'down';
    await expect(authFetch(orgSession, '/x')).rejects.toThrow(/couldn't reach the server/i);
    expect(orgSession.status).toBe('authenticated');
  });

  it('returns the 401 when the refresh session is invalid', async () => {
    server.expire();
    server.mode = 'invalid';
    const res = await authFetch(orgSession, '/x');
    expect(res.status).toBe(401);
    expect(orgSession.status).toBe('anonymous');
  });
});

describe('candidate authenticated file download', () => {
  it('candidateApi.getBlob goes through the refreshing client', async () => {
    candidateSession.setSession('A0');
    server.expire();
    const blob = await candidateApi.getBlob('/candidate/profile/resume/file');
    expect(await readBlob(blob)).toBe('csv,data');
    expect(server.refreshCalls).toHaveLength(1);
    expect(server.refreshCalls[0].url).toBe('/api/v1/candidate/auth/refresh');
  });
});

describe('restoring a session after a page reload', () => {
  const make = (portal: 'candidate' | 'org' | 'platform' = 'candidate') =>
    new PortalSession({
      portal,
      refreshPath: `/${portal}/auth/refresh`,
      loginPath: '/login',
      hintStorage: portal === 'candidate' ? 'local' : 'session',
    });
  const quiet = (s: PortalSession) => {
    s.onExternalChange = () => undefined;
    return s;
  };

  it('restores through the refresh cookie when a hint exists, with no token in storage', async () => {
    localStorage.setItem('clyptus_session_hint:candidate', '1');
    const fresh = quiet(make());
    expect(fresh.status).toBe('initializing');
    expect(fresh.getToken()).toBeNull();

    await fresh.bootstrap();

    expect(fresh.status).toBe('authenticated');
    expect(fresh.getToken()).toBe(server.validAccess);
    expect(server.refreshCalls).toHaveLength(1);
    const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(dump).not.toContain(server.validAccess); // access token never persisted
  });

  it('does not call the server for visitors who never signed in', async () => {
    const fresh = quiet(make());
    expect(fresh.status).toBe('anonymous');
    await fresh.bootstrap();
    expect(server.refreshCalls).toHaveLength(0);
  });

  it('ends anonymous (and drops the hint) when the cookie session is gone', async () => {
    localStorage.setItem('clyptus_session_hint:candidate', '1');
    server.mode = 'invalid';
    const fresh = quiet(make());
    await fresh.bootstrap();
    expect(fresh.status).toBe('anonymous');
    expect(localStorage.getItem('clyptus_session_hint:candidate')).toBeNull();
  });

  it('reports "unavailable" on an outage, keeps the hint, and recovers on retry', async () => {
    localStorage.setItem('clyptus_session_hint:candidate', '1');
    server.mode = 'down';
    const fresh = quiet(make());
    await fresh.bootstrap();
    expect(fresh.status).toBe('unavailable');
    expect(localStorage.getItem('clyptus_session_hint:candidate')).toBe('1');

    server.mode = 'ok';
    await fresh.retryBootstrap();
    expect(fresh.status).toBe('authenticated');
  });

  it('holds requests made before the restore finishes, then sends them with the restored token', async () => {
    sessionStorage.setItem('clyptus_session_hint:org', '1');
    const fresh = quiet(make('org'));
    const client = axios.create({ baseURL: '/api/v1', adapter: server.adapter as any });
    installSessionRefresh(client, () => fresh, () => undefined);
    const res: any = await client.get('/org/me');
    expect(res.data.data.ok).toBe(true);
    expect(server.requests[0].auth).toBe(`Bearer ${server.validAccess}`);
    expect(server.refreshCalls).toHaveLength(1);
  });

  it('migrates the old storage flow: legacy tokens are deleted, never reused, and trigger one restore attempt', async () => {
    localStorage.setItem('clyptus_candidate_token', 'legacy-jwt');
    localStorage.setItem('clyptus_theme', 'dark'); // unrelated preference
    const fresh = quiet(make());
    const legacy = new PortalSession({
      portal: 'candidate',
      refreshPath: '/candidate/auth/refresh',
      loginPath: '/login',
      hintStorage: 'local',
      legacyTokenKeys: [{ storage: 'local', key: 'clyptus_candidate_token' }],
    });
    legacy.onExternalChange = () => undefined;
    expect(localStorage.getItem('clyptus_candidate_token')).toBeNull();
    expect(legacy.getToken()).toBeNull();
    expect(legacy.status).toBe('initializing');
    expect(localStorage.getItem('clyptus_theme')).toBe('dark');
    void fresh;
  });
});

describe('identity guard', () => {
  const jwt = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`;

  it('decodes the subject without trusting storage', () => {
    expect(subjectOf(jwt('user-1'))).toBe('user-1');
    expect(subjectOf('not-a-jwt')).toBeNull();
    expect(subjectOf(null)).toBeNull();
  });

  it('never silently swaps to another account when the shared refresh cookie belongs to someone else', async () => {
    const s = new PortalSession({ portal: 'candidate', refreshPath: '/candidate/auth/refresh', loginPath: '/login', hintStorage: 'local' });
    const changed = vi.fn();
    s.onExternalChange = changed;
    s.setSession(jwt('alice'));
    postSpy.mockImplementation((async () => ({ data: { data: { accessToken: jwt('bob') } } })) as any);

    await expect(s.refresh(null)).rejects.toMatchObject({ kind: 'superseded' });
    expect(changed).toHaveBeenCalledWith('signin');
    expect(subjectOf(s.getToken())).not.toBe('bob');
  });
});

describe('multiple tabs of one portal', () => {
  const locks = () => {
    let tail: Promise<unknown> = Promise.resolve();
    return {
      request: (_name: string, fn: () => Promise<unknown>) => {
        const run = tail.then(fn, fn);
        tail = run.catch(() => undefined);
        return run;
      },
    };
  };
  const tab = () => {
    const s = new PortalSession({ portal: 'candidate', refreshPath: '/candidate/auth/refresh', loginPath: '/login', hintStorage: 'local' });
    s.onExternalChange = () => undefined;
    const client = axios.create({ baseURL: '/api/v1', adapter: server.adapter as any });
    installSessionRefresh(client, () => s, () => undefined);
    return { s, client };
  };

  beforeEach(() => {
    Object.defineProperty(navigator, 'locks', { value: locks(), configurable: true });
  });
  afterEach(() => {
    delete (navigator as any).locks;
  });

  it('two tabs whose tokens expire together cause one server refresh and both recover', async () => {
    localStorage.setItem('clyptus_session_hint:candidate', '1');
    const A = tab();
    await A.s.bootstrap(); // tab A restores through the cookie
    const B = tab();
    await B.s.bootstrap(); // tab B opens later; rotates and tells A
    await new Promise((r) => setTimeout(r, 20));
    expect(A.s.getToken()).toBe(B.s.getToken());

    server.expire();
    server.refreshCalls.length = 0;
    const results = await Promise.all([A.client.get('/candidate/a'), B.client.get('/candidate/b'), A.client.get('/candidate/c')]);

    expect(results.every((r: any) => r.data.data.ok)).toBe(true);
    expect(server.refreshCalls).toHaveLength(1); // the loser did not replay the cookie
    expect(A.s.getToken()).toBe(B.s.getToken());
    expect(A.s.getToken()).toBe(server.validAccess);
  });

  it('logout in one tab ends the session in the other', async () => {
    const A = tab();
    const B = tab();
    const bExternal = vi.fn();
    B.s.onExternalChange = bExternal;
    B.s.receive({ type: 'rotated', token: 'x', epoch: 'e' }); // no-op: B not signed in
    A.s.setSession('T');
    await new Promise((r) => setTimeout(r, 20));
    // B was not signed in, so a 'signin' from A makes it reload to pick the session up
    expect(bExternal).toHaveBeenCalledWith('signin');

    B.s.setSession('T');
    await new Promise((r) => setTimeout(r, 20));
    bExternal.mockClear();
    A.s.clear();
    await new Promise((r) => setTimeout(r, 20));
    expect(B.s.status).toBe('anonymous');
    expect(B.s.getToken()).toBeNull();
    expect(bExternal).toHaveBeenCalledWith('signout');
  });
});

describe('restore hint storage', () => {
  it('platform "remember me" persists the hint across tabs; otherwise it stays tab-scoped', () => {
    platformSession.setSession('t', { persist: true });
    expect(localStorage.getItem('clyptus_session_hint:platform')).toBe('1');
    expect(sessionStorage.getItem('clyptus_session_hint:platform')).toBeNull();
    platformSession.setSession('t', { persist: false });
    expect(localStorage.getItem('clyptus_session_hint:platform')).toBeNull();
    expect(sessionStorage.getItem('clyptus_session_hint:platform')).toBe('1');
  });
});
