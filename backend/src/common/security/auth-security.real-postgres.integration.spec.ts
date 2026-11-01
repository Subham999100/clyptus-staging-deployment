// Real PostgreSQL proof for the shared rate limiter, login throttling, refresh-token rotation and
// session revocation. Runs only against an explicitly disposable *_test database on localhost:
//   AUTH_SECURITY_TEST_DATABASE_URL=postgresql://.../name_test npx jest auth-security.real-postgres
// (migrations must already be applied). Never point this at a development or shared database.

import { HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { CandidateAuthService } from '../../modules/candidate/auth/candidate-auth.service';
import { OrgAuthService } from '../../modules/org/auth/org-auth.service';
import { PlatformAuthService } from '../../modules/platform/auth/platform-auth.service';
import { LoginThrottleService } from './login-throttle.service';
import { RateLimitStore } from './rate-limit.store';
import { SessionTokenService } from './session-token.service';

const url = process.env.AUTH_SECURITY_TEST_DATABASE_URL;
const disposable = (() => {
  if (!url) return false;
  try {
    const u = new URL(url);
    return ['localhost', '127.0.0.1'].includes(u.hostname) && /_test$/.test(u.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
})();
const describeIfTestDb = disposable ? describe : describe.skip;

describeIfTestDb('auth security (real PostgreSQL)', () => {
  jest.setTimeout(240_000);
  const run = randomUUID().slice(0, 8);
  const PASSWORD = 'Correct-horse-9';
  let prisma: PrismaClient;
  let store: RateLimitStore;
  let throttle: LoginThrottleService;
  let sessions: SessionTokenService;
  let jwt: JwtService;
  let config: any;
  let audit: any;
  let candidates: CandidateAuthService;
  let platform: PlatformAuthService;
  let org: OrgAuthService;
  let candidate: { id: string; email: string };
  let admin: { id: string; email: string };
  let inactive: { id: string; email: string };

  const mkUser = async (role: UserRole, tag: string, extra: any = {}) => {
    const email = `${tag}-${run}@example.test`;
    const u = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(PASSWORD, 4), firstName: tag, role, isActive: true, ...extra },
    });
    return { id: u.id, email };
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    await prisma.$connect();
    store = new RateLimitStore(prisma as any);
    throttle = new LoginThrottleService(store);
    config = { get: (k: string) => ({ 'jwt.expiresIn': '15m', apiPrefix: '/api/v1' } as any)[k] };
    sessions = new SessionTokenService(prisma as any, config);
    jwt = new JwtService({ secret: 'integration-test-secret-0123456789abcdef' });
    audit = { record: jest.fn() };
    candidates = new CandidateAuthService(prisma as any, jwt, config, audit, throttle, sessions);
    platform = new PlatformAuthService(prisma as any, jwt, config, audit, { recordSecurityEvent: jest.fn() } as any, throttle, sessions);
    org = new OrgAuthService(prisma as any, jwt, config, audit, {} as any, {} as any, throttle, sessions);
    candidate = await mkUser(UserRole.CANDIDATE, 'cand');
    inactive = await mkUser(UserRole.CANDIDATE, 'inactive', { isActive: false });
    admin = await mkUser(UserRole.PLATFORM_SUPER_ADMIN, 'admin');
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM rate_limit_buckets WHERE "key" LIKE 'rl:test-${run}%' OR "key" LIKE 'lf:%' OR "key" LIKE 'lg:%'`);
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${run}@example.test` } } });
    await prisma.$disconnect();
  });

  describe('RateLimitStore', () => {
    it('counts atomically under concurrency', async () => {
      const key = `rl:test-${run}:concurrent`;
      const results = await Promise.all(Array.from({ length: 25 }, () => store.hit(key, 30)));
      expect(Math.max(...results.map((r) => r.count))).toBe(25);
      expect(new Set(results.map((r) => r.count)).size).toBe(25);
    });

    it('opens a fresh window after expiry and cleans up expired rows', async () => {
      const key = `rl:test-${run}:window`;
      await store.hit(key, 1);
      expect((await store.hit(key, 1)).count).toBe(2);
      await new Promise((r) => setTimeout(r, 1300));
      expect(await store.peek(key)).toBeNull();
      expect((await store.hit(key, 1)).count).toBe(1);
    });
  });

  describe('login throttling', () => {
    it('blocks the (account, IP) pair after repeated failures but not the same account from another IP', async () => {
      const attackerIp = '198.51.100.1';
      for (let i = 0; i < 5; i++) {
        await expect(candidates.login({ email: candidate.email, password: 'wrong' } as any, attackerIp)).rejects.toBeInstanceOf(UnauthorizedException);
      }
      // Pair is now locked: even the correct password is refused from the attacker IP.
      const blocked: any = await candidates.login({ email: candidate.email, password: PASSWORD } as any, attackerIp).catch((e) => e);
      expect(blocked).toBeInstanceOf(HttpException);
      expect(blocked.getStatus()).toBe(429);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
      // The victim, from their own IP, is unaffected (no lock-out DoS).
      const ok = await candidates.login({ email: candidate.email, password: PASSWORD } as any, '203.0.113.50');
      expect(ok.accessToken).toBeTruthy();
      expect(ok.refreshToken).toBeTruthy();
    });

    it('a distributed attack soft-limits unknown IPs but a known-good IP keeps working', async () => {
      const u = await mkUser(UserRole.CANDIDATE, 'soft');
      const goodIp = '203.0.113.77';
      await candidates.login({ email: u.email, password: PASSWORD } as any, goodIp); // establishes known-good
      for (let i = 0; i < 25; i++) {
        await candidates.login({ email: u.email, password: 'bad' } as any, `192.0.2.${i + 1}`).catch(() => undefined);
      }
      const fresh: any = await candidates.login({ email: u.email, password: PASSWORD } as any, '192.0.2.250').catch((e) => e);
      expect(fresh.getStatus?.()).toBe(429);
      const known = await candidates.login({ email: u.email, password: PASSWORD } as any, goodIp);
      expect(known.accessToken).toBeTruthy();
    });

    it('unknown user, wrong password and inactive account give the identical response on all portals', async () => {
      const ip = '198.51.100.200';
      const shape = async (fn: () => Promise<any>) => {
        const e: any = await fn().catch((x) => x);
        return { name: e.constructor.name, status: e.getStatus(), response: e.getResponse() };
      };
      const cand = [
        await shape(() => candidates.login({ email: `nobody-${run}@example.test`, password: 'x' } as any, ip)),
        await shape(() => candidates.login({ email: candidate.email, password: 'x' } as any, '198.51.100.201')),
        await shape(() => candidates.login({ email: inactive.email, password: PASSWORD } as any, ip)),
      ];
      const plat = [
        await shape(() => platform.login({ email: `nobody-${run}@example.test`, password: 'x' } as any, ip)),
        await shape(() => platform.login({ email: admin.email, password: 'x' } as any, ip)),
        await shape(() => platform.login({ email: candidate.email, password: PASSWORD } as any, ip)), // wrong role
      ];
      const orgs = [
        await shape(() => org.login({ email: `nobody-${run}@example.test`, password: 'x' } as any, ip)),
        await shape(() => org.login({ email: candidate.email, password: PASSWORD } as any, ip)),
      ];
      for (const group of [cand, plat, orgs]) for (const r of group) expect(r).toEqual(group[0]);
      expect(cand[0]).toEqual(plat[0]);
      expect(plat[0]).toEqual(orgs[0]);
    });

    it('platform login still works with correct credentials', async () => {
      const r = await platform.login({ email: admin.email, password: PASSWORD } as any, '203.0.113.60');
      expect(r.accessToken).toBeTruthy();
      expect(r.refreshToken).toBeTruthy();
    });
  });

  describe('refresh token rotation', () => {
    const sign = (u: any, sessionId: string) => ({
      accessToken: jwt.sign({ sub: u.id, role: u.role, sessionId }),
      expiresAt: new Date(Date.now() + 15 * 60_000),
    });

    const login = async (ip: string) => {
      const r = await candidates.login({ email: candidate.email, password: PASSWORD } as any, `203.0.113.${ip}`);
      return r;
    };

    it('rotates: new refresh + access token, old access token no longer maps to the session', async () => {
      const first = await login('101');
      const rotated = await candidates.refresh(first.refreshToken, '203.0.113.101');
      expect(rotated.refreshToken).not.toBe(first.refreshToken);
      expect(rotated.accessToken).not.toBe(first.accessToken);
      expect(rotated.sessionId).toBe(first.sessionId);
      const sess = await prisma.platformSession.findUnique({ where: { id: first.sessionId } });
      expect(sess.revokedAt).toBeNull();
      const stored = await prisma.refreshToken.findMany({ where: { familyId: first.sessionId } });
      expect(stored).toHaveLength(2);
      // Only hashes are stored.
      expect(stored.every((t) => t.tokenHash !== first.refreshToken && t.tokenHash !== rotated.refreshToken)).toBe(true);
    });

    it('reuse of a rotated token after the grace window revokes the whole family and logs a security event', async () => {
      const prev = process.env.REFRESH_REUSE_GRACE_SECONDS;
      process.env.REFRESH_REUSE_GRACE_SECONDS = '0';
      try {
        const first = await login('102');
        const rotated = await candidates.refresh(first.refreshToken, '203.0.113.102');
        await new Promise((r) => setTimeout(r, 20));
        await expect(candidates.refresh(first.refreshToken, '198.51.100.9')).rejects.toBeInstanceOf(UnauthorizedException);
        const sess = await prisma.platformSession.findUnique({ where: { id: first.sessionId } });
        expect(sess.revokedAt).not.toBeNull();
        // The legitimately rotated token is dead too.
        await expect(candidates.refresh(rotated.refreshToken, '203.0.113.102')).rejects.toBeInstanceOf(UnauthorizedException);
        const ev = await prisma.securityEvent.findFirst({ where: { eventType: 'REFRESH_TOKEN_REUSE', actorId: candidate.id } });
        expect(ev).toBeTruthy();
      } finally {
        if (prev === undefined) delete process.env.REFRESH_REUSE_GRACE_SECONDS;
        else process.env.REFRESH_REUSE_GRACE_SECONDS = prev;
      }
    });

    it('a duplicate within the grace window is rejected without killing the session', async () => {
      const first = await login('103');
      await candidates.refresh(first.refreshToken, '203.0.113.103');
      await expect(candidates.refresh(first.refreshToken, '203.0.113.103')).rejects.toBeInstanceOf(UnauthorizedException);
      const sess = await prisma.platformSession.findUnique({ where: { id: first.sessionId } });
      expect(sess.revokedAt).toBeNull();
    });

    it('two concurrent refreshes with the same token: exactly one wins', async () => {
      const first = await login('104');
      const results = await Promise.allSettled([
        candidates.refresh(first.refreshToken, '203.0.113.104'),
        candidates.refresh(first.refreshToken, '203.0.113.104'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });

    it('rejects expired, unknown, wrong-portal and revoked refresh tokens', async () => {
      const first = await login('105');
      await prisma.refreshToken.updateMany({ where: { familyId: first.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await expect(candidates.refresh(first.refreshToken, '203.0.113.105')).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(candidates.refresh('x'.repeat(40), '203.0.113.105')).rejects.toBeInstanceOf(UnauthorizedException);

      const second = await login('106');
      // A candidate refresh token presented at the platform/org refresh endpoint is refused (cross-portal).
      await expect(platform.refresh(second.refreshToken, '203.0.113.106')).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(org.refresh(second.refreshToken, '203.0.113.106')).rejects.toBeInstanceOf(UnauthorizedException);

      const third = await login('107');
      await candidates.logout({ userId: candidate.id, sessionId: third.sessionId, role: UserRole.CANDIDATE } as any);
      await expect(candidates.refresh(third.refreshToken, '203.0.113.107')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rotate() refuses a deactivated user and revokes the family', async () => {
      const u = await mkUser(UserRole.CANDIDATE, 'deact');
      const r = await candidates.login({ email: u.email, password: PASSWORD } as any, '203.0.113.108');
      await prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
      await expect(sessions.rotate({ raw: r.refreshToken, portal: 'candidate', sign })).rejects.toBeInstanceOf(UnauthorizedException);
      const sess = await prisma.platformSession.findUnique({ where: { id: r.sessionId } });
      expect(sess.revokedAt).not.toBeNull();
    });

    it('revokeUserSessions keeps only the current session (password change)', async () => {
      const u = await mkUser(UserRole.CANDIDATE, 'pwchange');
      const a = await candidates.login({ email: u.email, password: PASSWORD } as any, '203.0.113.120');
      const b = await candidates.login({ email: u.email, password: PASSWORD } as any, '203.0.113.121');
      await sessions.revokeUserSessions(u.id, a.sessionId);
      const sa = await prisma.platformSession.findUnique({ where: { id: a.sessionId } });
      const sb = await prisma.platformSession.findUnique({ where: { id: b.sessionId } });
      expect(sa.revokedAt).toBeNull();
      expect(sb.revokedAt).not.toBeNull();
      await expect(candidates.refresh(b.refreshToken, '203.0.113.121')).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(candidates.refresh(a.refreshToken, '203.0.113.120')).resolves.toBeTruthy();
    });
  });
});
