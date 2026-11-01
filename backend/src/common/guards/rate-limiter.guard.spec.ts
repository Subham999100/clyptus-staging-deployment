// ============================================================
// Unit Test: RateLimiterGuard (Postgres-backed store replaced by a faithful in-memory fake)
// The real SQL is exercised in auth-security.real-postgres.integration.spec.ts.
// ============================================================

import { ExecutionContext, HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimiterGuard } from './rate-limiter.guard';
import { RateLimitStore } from '../security/rate-limit.store';

class FakeStore {
  buckets = new Map<string, { count: number; expiresAt: number }>();
  fail = false;
  async hit(key: string, windowSeconds: number) {
    if (this.fail) throw new Error('db down');
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || b.expiresAt <= now) b = { count: 0, expiresAt: now + windowSeconds * 1000 };
    b.count++;
    this.buckets.set(key, b);
    return { count: b.count, retryAfterSeconds: Math.max(1, Math.ceil((b.expiresAt - now) / 1000)) };
  }
}

describe('RateLimiterGuard', () => {
  let guard: RateLimiterGuard;
  let reflector: Reflector;
  let store: FakeStore;

  beforeEach(() => {
    reflector = new Reflector();
    store = new FakeStore();
    guard = new RateLimiterGuard(reflector, store as unknown as RateLimitStore);
  });

  const createMockContext = (
    ip = '192.168.1.100',
    headers: Record<string, string> = {},
    user?: { userId: string },
    handler: () => void = function loginHandler() {},
  ) => {
    const request = { ip, path: '/api/v1/platform/auth/login', headers, user };
    const response = { setHeader: jest.fn() };
    const context = {
      getHandler: () => handler,
      getClass: () => class TestController {},
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ExecutionContext;
    return { context, response };
  };

  const limit = (opts: object) => jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(opts);

  it('allows requests within the limit', async () => {
    limit({ points: 3, duration: 60 });
    const { context } = createMockContext();
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('throws 429 with Retry-After when the limit is exceeded', async () => {
    limit({ points: 2, duration: 60 });
    const { context, response } = createMockContext();
    await guard.canActivate(context);
    await guard.canActivate(context);
    const err: any = await guard.canActivate(context).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(Number));
  });

  it('tracks different IPs independently', async () => {
    limit({ points: 1, duration: 60 });
    const a = createMockContext('10.0.0.1');
    const b = createMockContext('10.0.0.2');
    await guard.canActivate(a.context);
    await expect(guard.canActivate(a.context)).rejects.toBeInstanceOf(HttpException);
    await expect(guard.canActivate(b.context)).resolves.toBe(true);
  });

  it('ignores a spoofed X-Forwarded-For header (keys on req.ip only)', async () => {
    limit({ points: 2, duration: 60 });
    // Same real client address, attacker rotates the forwarded header on every request.
    const results: Array<boolean | string> = [];
    for (let i = 0; i < 4; i++) {
      const { context } = createMockContext('203.0.113.9', { 'x-forwarded-for': `1.2.3.${i}` });
      results.push(await guard.canActivate(context).then(() => true, () => 'blocked'));
    }
    expect(results).toEqual([true, true, 'blocked', 'blocked']);
  });

  it('separates counters per route handler', async () => {
    limit({ points: 1, duration: 60 });
    const a = createMockContext('10.0.0.1', {}, undefined, function one() {});
    const b = createMockContext('10.0.0.1', {}, undefined, function two() {});
    await guard.canActivate(a.context);
    await expect(guard.canActivate(b.context)).resolves.toBe(true);
  });

  it('perUser keys on the authenticated user as well as the IP', async () => {
    limit({ points: 1, duration: 60, perUser: true });
    const u1 = createMockContext('10.0.0.1', {}, { userId: 'u1' });
    const u2 = createMockContext('10.0.0.1', {}, { userId: 'u2' });
    await guard.canActivate(u1.context);
    await expect(guard.canActivate(u1.context)).rejects.toBeInstanceOf(HttpException);
    await expect(guard.canActivate(u2.context)).resolves.toBe(true);
  });

  it('fails open (logged) when the store errors and failClosed is not set', async () => {
    limit({ points: 1, duration: 60 });
    store.fail = true;
    await expect(guard.canActivate(createMockContext().context)).resolves.toBe(true);
  });

  it('fails closed with 503 when failClosed is set (login routes)', async () => {
    limit({ points: 1, duration: 60, failClosed: true });
    store.fail = true;
    await expect(guard.canActivate(createMockContext().context)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
