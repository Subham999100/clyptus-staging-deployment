// ============================================================
// Clyptus - per-portal browser session with automatic refresh.
//
//  * The access token lives ONLY in memory. The refresh token never reaches
//    JavaScript: it is an HttpOnly cookie that the portal's own
//    POST <portal>/auth/refresh endpoint reads.
//  * A non-secret "hint" flag (no token) records that a session may be
//    restorable, so anonymous visitors never trigger a refresh call.
//  * One in-flight refresh per portal per tab (single flight). Across tabs a
//    Web Lock serialises refreshes and a BroadcastChannel hands the rotated
//    access token to the other tabs, so they do not replay the old cookie.
//  * A generation counter invalidates any refresh that finishes after a
//    logout, an expiry or an account switch, so it can never restore a
//    session the user already left.
// ============================================================

import axios, {
  AxiosError,
  AxiosInstance,
  AxiosRequestConfig,
  InternalAxiosRequestConfig,
} from 'axios';

export type PortalId = 'candidate' | 'org' | 'platform';
export type SessionStatus = 'initializing' | 'authenticated' | 'anonymous' | 'unavailable';
type StorageKind = 'local' | 'session';

export const apiBaseUrl = () => (import.meta.env.VITE_API_URL as string | undefined) || '/api/v1';

/** `invalid`: the server rejected the refresh session. `transient`: could not find out. */
export class SessionRefreshError extends Error {
  constructor(
    readonly kind: 'invalid' | 'transient' | 'superseded',
    message: string,
  ) {
    super(message);
    this.name = 'SessionRefreshError';
  }
}

export const SESSION_UNAVAILABLE_CODE = 'SESSION_REFRESH_UNAVAILABLE';
const UNAVAILABLE_MESSAGE =
  "We couldn't reach the server to refresh your session. Check your connection and try again.";

interface PortalSessionOptions {
  portal: PortalId;
  /** Path relative to the API base, e.g. `/candidate/auth/refresh`. */
  refreshPath: string;
  /** Where to send the user when the session ends in another tab. */
  loginPath: string;
  /** Where the non-secret restore hint lives by default. */
  hintStorage: StorageKind;
  /** Token keys written by the old storage-based flow; removed on start. */
  legacyTokenKeys?: Array<{ storage: StorageKind; key: string }>;
  /** Extra hint keys from older builds that also imply "try to restore". */
  legacyHintKeys?: Array<{ storage: StorageKind; key: string }>;
  refreshTimeoutMs?: number;
}

const store = (kind: StorageKind): Storage | null => {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
};

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

/** The (non-secret) `sub` claim of an access token, or null when it is not a decodable JWT. */
export function subjectOf(token: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

type ChannelMessage =
  | { type: 'rotated'; token: string; epoch: string }
  | { type: 'signin' }
  | { type: 'signout' };

export class PortalSession {
  readonly portal: PortalId;
  private readonly opts: PortalSessionOptions;
  private token: string | null = null;
  private currentStatus: SessionStatus;
  private generation = 0;
  private inflight: Promise<string> | null = null;
  private bootstrapPromise: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;
  private lastEpoch: string | null = null;
  private rotationWaiters = new Set<() => void>();

  /** Called when another tab signed in/out of this portal. Default: navigate. */
  onExternalChange: (kind: 'signin' | 'signout') => void = (kind) => {
    if (typeof window === 'undefined') return;
    if (kind === 'signout') window.location.assign(this.opts.loginPath);
    else window.location.reload();
  };

  constructor(opts: PortalSessionOptions) {
    this.opts = opts;
    this.portal = opts.portal;

    let legacy = false;
    for (const k of opts.legacyTokenKeys ?? []) {
      const s = store(k.storage);
      if (s && safe(() => s.getItem(k.key), null)) legacy = true;
      safe(() => s?.removeItem(k.key), undefined);
    }
    for (const k of opts.legacyHintKeys ?? []) {
      if (safe(() => store(k.storage)?.getItem(k.key) === 'true', false)) legacy = true;
    }
    if (legacy && !this.readHint()) this.writeHint(opts.hintStorage);

    this.currentStatus = this.readHint() ? 'initializing' : 'anonymous';
    this.openChannel();
  }

  // ---------- state ----------

  get status(): SessionStatus {
    return this.currentStatus;
  }

  getToken(): string | null {
    return this.token;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionStatus => this.currentStatus;

  private setStatus(status: SessionStatus) {
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    this.listeners.forEach((l) => l());
  }

  // ---------- non-secret restore hint ----------

  private get hintKey() {
    return `clyptus_session_hint:${this.portal}`;
  }
  private get epochKey() {
    return `clyptus_session_epoch:${this.portal}`;
  }

  hasHint(): boolean {
    return this.readHint();
  }

  private readHint(): boolean {
    return (
      safe(() => store('local')?.getItem(this.hintKey) === '1', false) ||
      safe(() => store('session')?.getItem(this.hintKey) === '1', false)
    );
  }

  private writeHint(kind: StorageKind) {
    safe(() => store(kind === 'local' ? 'session' : 'local')?.removeItem(this.hintKey), undefined);
    safe(() => store(kind)?.setItem(this.hintKey, '1'), undefined);
  }

  private clearHint() {
    safe(() => store('local')?.removeItem(this.hintKey), undefined);
    safe(() => store('session')?.removeItem(this.hintKey), undefined);
    for (const k of this.opts.legacyHintKeys ?? []) {
      safe(() => store(k.storage)?.removeItem(k.key), undefined);
    }
  }

  // ---------- sign in / out ----------

  /** Call after a successful login/registration with the freshly issued access token. */
  setSession(token: string, options: { persist?: boolean } = {}) {
    this.generation += 1;
    this.token = token;
    this.writeHint(options.persist === undefined ? this.opts.hintStorage : options.persist ? 'local' : 'session');
    this.bootstrapPromise = Promise.resolve();
    this.setStatus('authenticated');
    this.post({ type: 'signin' });
  }

  /** Forget the session locally (the server-side revoke is `signOut`'s job). */
  clear(options: { broadcast?: boolean } = {}) {
    this.generation += 1;
    this.token = null;
    this.clearHint();
    this.bootstrapPromise = null;
    this.setStatus('anonymous');
    if (options.broadcast !== false) this.post({ type: 'signout' });
  }

  /**
   * Revoke the server session, then forget it locally. Waits for an in-flight refresh first so
   * the logout request carries a valid token and nothing can restore the session afterwards.
   */
  async signOut(requestLogout: () => Promise<unknown>) {
    try {
      if (this.currentStatus === 'initializing') await this.bootstrap();
      if (this.inflight) await this.inflight.catch(() => undefined);
      if (this.token) await Promise.resolve().then(requestLogout).catch(() => undefined);
    } finally {
      this.clear();
    }
  }

  // ---------- refresh ----------

  /**
   * Obtain a fresh access token using the HttpOnly cookie. All concurrent callers share one call.
   * `staleToken` is the token the failed request used: if the session already holds a newer one
   * (another request or tab refreshed meanwhile) no server call is made.
   */
  refresh(staleToken: string | null = null): Promise<string> {
    if (this.inflight) return this.inflight;
    const startGeneration = this.generation;
    const promise = this.runRefresh(staleToken, startGeneration).finally(() => {
      if (this.inflight === promise) this.inflight = null;
    });
    this.inflight = promise;
    return promise;
  }

  private async runRefresh(staleToken: string | null, startGeneration: number): Promise<string> {
    return this.withLock(async () => {
      if (this.generation !== startGeneration) throw new SessionRefreshError('superseded', 'Session changed');

      if (this.token) {
        if (staleToken && this.token !== staleToken) return this.token;
        // Another tab rotated the cookie but its token message has not reached us yet.
        const epoch = safe(() => store('local')?.getItem(this.epochKey) ?? null, null);
        if (epoch && epoch !== this.lastEpoch) {
          await this.waitForRotation(1500);
          if (this.generation !== startGeneration) throw new SessionRefreshError('superseded', 'Session changed');
          if (this.token && staleToken && this.token !== staleToken) return this.token;
        }
      }

      let accessToken: string | undefined;
      try {
        const response = await axios.post(`${apiBaseUrl().replace(/\/$/, '')}${this.opts.refreshPath}`, undefined, {
          withCredentials: true,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          timeout: this.opts.refreshTimeoutMs ?? 15000,
        });
        const body = response.data;
        accessToken = body?.data?.accessToken ?? body?.accessToken;
      } catch (error) {
        const status = (error as AxiosError).response?.status;
        const code = ((error as AxiosError).response?.data as { error?: { code?: string } } | undefined)?.error?.code;
        // A CSRF/Origin rejection (403 CSRF_*) leaves the cookie untouched: not a dead session.
        const csrfRejected = status === 403 && typeof code === 'string' && code.startsWith('CSRF_');
        if ((status === 401 || status === 403) && !csrfRejected) {
          if (this.generation === startGeneration) this.clear();
          throw new SessionRefreshError('invalid', 'Your session has expired. Please sign in again.');
        }
        if (this.generation === startGeneration && this.currentStatus === 'initializing') this.setStatus('unavailable');
        throw new SessionRefreshError('transient', UNAVAILABLE_MESSAGE);
      }

      if (!accessToken) {
        if (this.generation === startGeneration && this.currentStatus === 'initializing') this.setStatus('unavailable');
        throw new SessionRefreshError('transient', UNAVAILABLE_MESSAGE);
      }
      // Logout, expiry or an account switch happened while the request was in flight.
      if (this.generation !== startGeneration) throw new SessionRefreshError('superseded', 'Session changed');

      // The refresh cookie is shared by every tab of this browser. If it now belongs to a different
      // account than this tab was showing (someone signed in elsewhere), never swap identity silently.
      const before = subjectOf(this.token);
      const after = subjectOf(accessToken);
      if (before && after && before !== after) {
        this.accountChanged();
        throw new SessionRefreshError('superseded', 'Account changed in another tab');
      }

      this.token = accessToken;
      const epoch = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      this.lastEpoch = epoch;
      safe(() => store('local')?.setItem(this.epochKey, epoch), undefined);
      this.setStatus('authenticated');
      this.post({ type: 'rotated', token: accessToken, epoch });
      return accessToken;
    });
  }

  /** Restore the session once at app start (after a reload) through the refresh cookie. */
  bootstrap(): Promise<void> {
    if (this.currentStatus !== 'initializing') return this.bootstrapPromise ?? Promise.resolve();
    if (!this.bootstrapPromise) {
      this.bootstrapPromise = this.refresh(null).then(
        () => undefined,
        () => undefined,
      );
    }
    return this.bootstrapPromise;
  }

  /** After an outage: try to restore again. */
  retryBootstrap(): Promise<void> {
    if (this.currentStatus !== 'unavailable') return this.bootstrap();
    this.bootstrapPromise = null;
    this.setStatus('initializing');
    return this.bootstrap();
  }

  /** Resolves once the initial restore has finished (any outcome). */
  whenReady(): Promise<void> {
    return this.currentStatus === 'initializing' ? this.bootstrap() : Promise.resolve();
  }

  /** Drop everything tied to the previous account and reload as whoever the cookie now belongs to. */
  private accountChanged() {
    this.generation += 1;
    this.token = null;
    this.bootstrapPromise = null;
    this.setStatus('initializing');
    this.onExternalChange('signin');
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    const locks = (typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined);
    if (locks?.request) {
      return (await locks.request(`clyptus-refresh:${this.portal}`, fn)) as T;
    }
    return fn();
  }

  private waitForRotation(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.rotationWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.rotationWaiters.add(done);
    });
  }

  // ---------- cross-tab ----------

  private openChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(`clyptus-session:${this.portal}`);
      this.channel.onmessage = (event: MessageEvent<ChannelMessage>) => this.receive(event.data);
    } catch {
      this.channel = null;
    }
  }

  private post(message: ChannelMessage) {
    try {
      this.channel?.postMessage(message);
    } catch {
      /* channel closed */
    }
  }

  /** Exposed for tests: deliver a message as if another tab had sent it. */
  receive(message: ChannelMessage) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'rotated') {
      if (typeof message.token !== 'string' || !this.token) return; // only tabs already signed in follow
      const before = subjectOf(this.token);
      const after = subjectOf(message.token);
      if (before && after && before !== after) {
        this.accountChanged();
        return;
      }
      this.token = message.token;
      this.lastEpoch = message.epoch;
      this.rotationWaiters.forEach((w) => w());
      this.setStatus('authenticated');
    } else if (message.type === 'signout') {
      if (this.currentStatus === 'anonymous') return;
      this.generation += 1;
      this.token = null;
      this.bootstrapPromise = null;
      this.setStatus('anonymous');
      this.onExternalChange('signout');
    } else if (message.type === 'signin') {
      this.generation += 1; // invalidate anything in flight for the previous account
      this.token = null;
      this.onExternalChange('signin');
    }
  }
}

// ============================================================
// Axios + fetch integration
// ============================================================

interface RetryableConfig extends InternalAxiosRequestConfig {
  _sessionRetried?: boolean;
  _sessionToken?: string | null;
}

const AUTH_ENDPOINT = /\/(auth\/(login|register|refresh|forgot-password|reset-password)|invitations\/(accept|preview))(\/|\?|$)/;

export const isAuthEndpoint = (url: string | undefined) => AUTH_ENDPOINT.test(url ?? '');

/** True only for requests to our own API origin; third-party URLs must never receive our token. */
export function isOwnApiUrl(url: string | undefined, baseURL?: string): boolean {
  const target = url ?? '';
  if (!/^([a-z][a-z0-9+.-]*:)?\/\//i.test(target)) return true; // relative to the API base
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const base = new URL(baseURL || apiBaseUrl(), origin);
    return new URL(target, origin).origin === base.origin;
  } catch {
    return false;
  }
}

const bearer = (headers: unknown): string | null => {
  const h = headers as { get?: (n: string) => unknown; Authorization?: unknown } | undefined;
  const raw = (typeof h?.get === 'function' ? h.get('Authorization') : h?.Authorization) as string | undefined;
  return typeof raw === 'string' && raw.startsWith('Bearer ') ? raw.slice(7) : null;
};

function unavailableError(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError(UNAVAILABLE_MESSAGE, SESSION_UNAVAILABLE_CODE, config);
}

/**
 * Attach the portal token and recover from an expired access token. Register BEFORE the client's own
 * response interceptor so it sees the raw AxiosError (and the retried response is unwrapped once).
 */
export function installSessionRefresh(
  instance: AxiosInstance,
  resolve: (config: AxiosRequestConfig) => PortalSession | null,
  onExpired: (session: PortalSession) => void,
) {
  instance.interceptors.request.use(async (config) => {
    const session = resolve(config);
    if (!session || !isOwnApiUrl(config.url, config.baseURL)) return config;
    if (session.status === 'initializing') await session.whenReady();
    const token = session.getToken();
    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`);
      (config as RetryableConfig)._sessionToken = token;
    }
    return config;
  });

  instance.interceptors.response.use(undefined, async (error: AxiosError) => {
    const config = error.config as RetryableConfig | undefined;
    const session = config ? resolve(config) : null;
    // Only a 401 means "authentication expired". 403 is a permission failure and never refreshes.
    if (!config || !session || error.response?.status !== 401) throw error;
    if (isAuthEndpoint(config.url) || !isOwnApiUrl(config.url, config.baseURL)) throw error;

    const used = config._sessionToken ?? bearer(config.headers);
    if (!used) throw error; // the request was anonymous; nothing to refresh

    if (config._sessionRetried) {
      // A freshly refreshed token was also rejected: the session is really gone.
      session.clear();
      onExpired(session);
      throw error;
    }

    let token: string;
    try {
      token = await session.refresh(used);
    } catch (refreshError) {
      const kind = (refreshError as SessionRefreshError).kind;
      if (kind === 'transient') throw unavailableError(config);
      if (kind === 'invalid') onExpired(session);
      throw error;
    }

    config._sessionRetried = true;
    config._sessionToken = token;
    config.headers.set('Authorization', `Bearer ${token}`);
    // Replay once with the original method, body and headers (idempotency keys included), bypassing
    // this instance's interceptors so the response is handled exactly once by the remaining chain.
    try {
      return await axios.request(config);
    } catch (retryError) {
      if ((retryError as AxiosError).response?.status === 401) {
        session.clear();
        onExpired(session);
      }
      throw retryError;
    }
  });
}

/** fetch() with the same refresh-once behaviour, for requests that need a raw Response (streams, media). */
export async function authFetch(
  session: PortalSession,
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const base = apiBaseUrl().replace(/\/$/, '');
  const url = /^([a-z][a-z0-9+.-]*:)?\/\//i.test(input) ? input : `${base}${input}`;
  const own = isOwnApiUrl(url);
  if (own && session.status === 'initializing') await session.whenReady();

  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (own && token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  };

  const used = own ? session.getToken() : null;
  const response = await send(used);
  if (response.status !== 401 || !own || !used) return response;

  let token: string;
  try {
    token = await session.refresh(used);
  } catch (error) {
    if ((error as SessionRefreshError).kind === 'transient') throw new Error(UNAVAILABLE_MESSAGE);
    return response;
  }
  const retried = await send(token);
  if (retried.status === 401) session.clear();
  return retried;
}
