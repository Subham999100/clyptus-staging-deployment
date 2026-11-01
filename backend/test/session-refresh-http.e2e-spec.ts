// HTTP-level proof of refresh-token sessions through the real Nest pipeline (real AppModule, same prefix /
// ValidationPipe / filter / interceptor / CORS as main.ts). Runs only against a disposable *_test database:
//   REFRESH_HTTP_TEST_DATABASE_URL=postgresql://.../name_test npx jest --config ./test/jest-e2e.json session-refresh-http
// (migrations must already be applied). Email, AI, payments and background workers are disabled below.

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OrganisationStatus, PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { json, urlencoded } from 'express';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { SessionTokenService } from '../src/common/security/session-token.service';
import { buildAllowedOrigins } from '../src/config/http.config';
import { PrismaService } from '../src/database/prisma.service';

const databaseUrl = process.env.REFRESH_HTTP_TEST_DATABASE_URL;
const safe = (() => {
  if (!databaseUrl) return false;
  try {
    const u = new URL(databaseUrl);
    return ['localhost', '127.0.0.1'].includes(u.hostname) && u.pathname.replace(/^\//, '').endsWith('_test');
  } catch {
    return false;
  }
})();
const describeIfSafe = safe ? describe : describe.skip;

const COOKIE = 'clyptus_refresh';
const ORIGIN = 'http://localhost:5173';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Portal = 'candidate' | 'org' | 'platform';
const PORTALS: Portal[] = ['candidate', 'org', 'platform'];

describeIfSafe('refresh-token sessions over real HTTP', () => {
  jest.setTimeout(180_000);
  const run = randomUUID().slice(0, 8);
  const PASSWORD = 'SyntheticPass123!';
  let app: INestApplication;
  let prisma: PrismaClient;
  let base: string;
  const emails: Record<Portal, string> = {
    candidate: `rh-cand-${run}@test.invalid`,
    org: `rh-org-${run}@test.invalid`,
    platform: `rh-admin-${run}@test.invalid`,
  };

  const call = async (
    method: string,
    path: string,
    o: { token?: string; cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}),
        ...(o.cookie ? { Cookie: `${COOKIE}=${o.cookie}` } : {}),
        ...(o.headers || {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
    const text = await res.text();
    let body: any = {};
    try {
      body = JSON.parse(text);
    } catch {
      /* not json */
    }
    const setCookies: string[] = (res.headers as any).getSetCookie?.() ?? [];
    const line = setCookies.find((c) => c.startsWith(`${COOKIE}=`));
    const value = line ? line.slice(COOKIE.length + 1).split(';')[0] : undefined;
    return { status: res.status, body, text, headers: res.headers, line, value };
  };
  const XHR = { 'X-Requested-With': 'XMLHttpRequest', Origin: ORIGIN };
  const login = (p: Portal) => call('POST', `/${p}/auth/login`, { body: { email: emails[p], password: PASSWORD } });
  const refresh = (p: Portal, cookie: string | undefined, headers: Record<string, string> = XHR) =>
    call('POST', `/${p}/auth/refresh`, { cookie, headers });
  const me = (p: Portal, token: string) => call('GET', `/${p}/auth/me`, { token });
  const tok = (r: { body: any }) => (r.body.data ?? r.body).accessToken as string;
  const latestFamily = async (p: Portal) => {
    const user = await prisma.user.findUnique({ where: { email: emails[p] } });
    const t = await prisma.refreshToken.findFirst({ where: { userId: user!.id, portal: p }, orderBy: { createdAt: 'desc' } });
    return { userId: user!.id, familyId: t!.familyId };
  };

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: databaseUrl,
      NODE_ENV: 'test',
      JWT_SECRET: 'refresh-http-e2e-jwt-secret-at-least-32-characters',
      JWT_EXPIRES_IN: '3s',
      REFRESH_REUSE_GRACE_SECONDS: '1',
      EMAIL_ENABLED: 'false',
      SMTP_HOST: '',
      EMAIL_FROM: '',
      EMAIL_OUTBOX_WORKER_ENABLED: 'false',
      GEMINI_API_KEY: '',
      RAZORPAY_KEY_ID: '',
      RAZORPAY_KEY_SECRET: '',
      RAZORPAY_WEBHOOK_SECRET: '',
      AI_INTERVIEW_ANSWER_PROCESSING_ENABLED: 'false',
      AI_INTERVIEW_ASSESSMENT_RECONCILIATION_ENABLED: 'false',
      AI_INTERVIEW_RECORDING_CLEANUP_ENABLED: 'false',
      AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    });
    delete process.env.CORS_ORIGIN;
    delete process.env.CORS_ORIGINS;
    delete process.env.REFRESH_COOKIE_SAMESITE;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, bodyParser: false });
    // Mirrors main.ts
    app.setGlobalPrefix('api/v1');
    app.use(json({ limit: '1mb' }));
    app.use(urlencoded({ extended: true, limit: '1mb' }));
    app.enableCors({
      origin: buildAllowedOrigins(),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: true } }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    prisma = app.get(PrismaService) as unknown as PrismaClient;

    const hash = await bcrypt.hash(PASSWORD, 4);
    await prisma.user.create({
      data: { email: emails.candidate, passwordHash: hash, firstName: 'C', role: UserRole.CANDIDATE, isEmailVerified: true },
    });
    await prisma.user.create({
      data: { email: emails.platform, passwordHash: hash, firstName: 'A', role: UserRole.PLATFORM_SUPER_ADMIN, isEmailVerified: true },
    });
    const org = await prisma.organisation.create({
      data: {
        name: `Refresh HTTP Org ${run}`,
        slug: `rh-${run}`,
        contactEmail: `rh-org-contact-${run}@test.invalid`,
        status: OrganisationStatus.ACTIVE,
      },
    });
    await prisma.user.create({
      data: {
        email: emails.org,
        passwordHash: hash,
        firstName: 'O',
        role: UserRole.ORGANISATION_SUPER_ADMIN,
        organisationId: org.id,
        isEmailVerified: true,
        orgMemberProfile: { create: { organisationId: org.id, permissions: [] } },
      },
    });
  });

  beforeEach(async () => {
    process.env.REFRESH_REUSE_GRACE_SECONDS = '1';
    await prisma.$executeRawUnsafe('DELETE FROM rate_limit_buckets');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe.each(PORTALS)('%s portal', (portal) => {
    it('login sets HttpOnly strict path-scoped cookie, no refresh token in body, no Secure outside production', async () => {
      const r = await login(portal);
      expect(r.status).toBe(200);
      expect(r.text).not.toMatch(/refreshToken/i);
      expect(r.line).toBeDefined();
      expect(r.line).toMatch(/HttpOnly/i);
      expect(r.line).toContain(`Path=/api/v1/${portal}/auth`);
      expect(r.line).toMatch(/SameSite=Strict/i);
      expect(r.line).not.toMatch(/;\s*Secure/i);
      expect(r.line).toMatch(/Max-Age=\d+|Expires=/i);
      console.log(`[cookie ${portal}] attrs:`, r.line!.split(';').slice(1).map((s) => s.trim().split('=')[0]).join(', '));
    });

    it('expired access token => 401 {success:false,error}; refresh via cookie => new access token that works; rotates cookie', async () => {
      const l = await login(portal);
      const access1 = tok(l);
      expect((await me(portal, access1)).status).toBe(200);
      await sleep(3500);
      const expired = await me(portal, access1);
      expect(expired.status).toBe(401);
      expect(expired.body.success).toBe(false);
      expect(expired.body.error).toEqual(expect.objectContaining({ code: expect.any(String), message: expect.any(String) }));
      console.log(
        `[401 expired ${portal}]`,
        JSON.stringify({ success: expired.body.success, errorKeys: Object.keys(expired.body.error), code: expired.body.error.code, message: expired.body.error.message }),
      );

      const r = await refresh(portal, l.value);
      expect(r.status).toBe(200);
      expect(r.text).not.toMatch(/refreshToken/i);
      expect(r.value).toBeDefined();
      expect(r.value).not.toBe(l.value);
      expect(r.line).toContain(`Path=/api/v1/${portal}/auth`);
      const access2 = tok(r);
      expect(access2).toBeTruthy();
      expect(access2).not.toBe(access1);
      expect((await me(portal, access2)).status).toBe(200);
    });

    it('replay after the grace window revokes the family and records REFRESH_TOKEN_REUSE', async () => {
      const l = await login(portal);
      const { userId, familyId } = await latestFamily(portal);
      const r1 = await refresh(portal, l.value);
      expect(r1.status).toBe(200);
      await sleep(1300);
      const replay = await refresh(portal, l.value);
      expect(replay.status).toBe(401);
      expect(replay.line).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i);
      // the legitimate chain token and its access token are dead too
      expect((await refresh(portal, r1.value)).status).toBe(401);
      expect((await me(portal, tok(r1))).status).toBe(401);
      const session = await prisma.platformSession.findUnique({ where: { id: familyId } });
      expect(session!.revokedAt).not.toBeNull();
      expect(await prisma.refreshToken.count({ where: { familyId, revokedAt: null } })).toBe(0);
      const ev = await prisma.securityEvent.findMany({ where: { eventType: 'REFRESH_TOKEN_REUSE', actorId: userId } });
      expect(ev.some((e) => (e.details as any)?.familyId === familyId && e.severity === 'HIGH')).toBe(true);
    });

    it('replay within the grace window is rejected WITHOUT revoking the family', async () => {
      process.env.REFRESH_REUSE_GRACE_SECONDS = '30';
      const l = await login(portal);
      const { familyId } = await latestFamily(portal);
      const r1 = await refresh(portal, l.value);
      expect(r1.status).toBe(200);
      const replay = await refresh(portal, l.value);
      expect(replay.status).toBe(401);
      expect((await prisma.platformSession.findUnique({ where: { id: familyId } }))!.revokedAt).toBeNull();
      expect((await me(portal, tok(r1))).status).toBe(200);
      expect((await refresh(portal, r1.value)).status).toBe(200);
    });

    it('two truly concurrent refreshes with the same cookie => exactly one 200', async () => {
      process.env.REFRESH_REUSE_GRACE_SECONDS = '30';
      const l = await login(portal);
      const [a, b] = await Promise.all([refresh(portal, l.value), refresh(portal, l.value)]);
      expect([a.status, b.status].sort()).toEqual([200, 401]);
    });

    it('logout revokes the session (access + refresh fail) and clears the cookie on the same path', async () => {
      const l = await login(portal);
      const access = tok(l);
      const out = await call('POST', `/${portal}/auth/logout`, { token: access });
      expect(out.status).toBe(200);
      expect(out.line).toBeDefined();
      expect(out.line).toContain(`Path=/api/v1/${portal}/auth`);
      expect(out.line).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i);
      expect(out.line!.startsWith(`${COOKIE}=;`)).toBe(true);
      expect((await me(portal, access)).status).toBe(401);
      expect((await refresh(portal, l.value)).status).toBe(401);
    });

    it('refresh returns 403 for a disallowed Origin / missing X-Requested-With, without rotating or clearing the cookie', async () => {
      process.env.REFRESH_REUSE_GRACE_SECONDS = '30';
      const l = await login(portal);
      const badOrigin = await refresh(portal, l.value, { 'X-Requested-With': 'XMLHttpRequest', Origin: 'https://evil.example' });
      expect(badOrigin.status).toBe(403);
      expect(badOrigin.body.success).toBe(false);
      expect(badOrigin.body.error.code).toBe('CSRF_ORIGIN_REJECTED');
      expect(badOrigin.line).toBeUndefined();
      const noXrw = await refresh(portal, l.value, { Origin: ORIGIN });
      expect(noXrw.status).toBe(403);
      expect(noXrw.body.error.code).toBe('CSRF_HEADER_REQUIRED');
      expect(noXrw.line).toBeUndefined();
      const none = await refresh(portal, l.value, {});
      expect(none.status).toBe(403);
      expect(none.line).toBeUndefined();
      console.log(`[403 csrf ${portal}]`, JSON.stringify({ success: badOrigin.body.success, code: badOrigin.body.error.code, message: badOrigin.body.error.message }));
      // token was NOT consumed: it still rotates exactly once with allowed origin
      const ok = await refresh(portal, l.value);
      expect(ok.status).toBe(200);
      expect(ok.value).not.toBe(l.value);
      // non-browser client (no Origin) with X-Requested-With also works
      expect((await refresh(portal, ok.value, { 'X-Requested-With': 'XMLHttpRequest' })).status).toBe(200);
    });

    it('CORS preflight: allowed origin gets ACAO + credentials, disallowed origin gets no ACAO', async () => {
      const pre = (origin: string) =>
        fetch(`${base}/api/v1/${portal}/auth/refresh`, {
          method: 'OPTIONS',
          headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-requested-with' },
        });
      const good = await pre(ORIGIN);
      expect(good.headers.get('access-control-allow-origin')).toBe(ORIGIN);
      expect(good.headers.get('access-control-allow-credentials')).toBe('true');
      const bad = await pre('https://evil.example');
      expect(bad.headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  describe('cross-portal cookie separation', () => {
    it('a candidate refresh cookie cannot refresh org or platform sessions', async () => {
      process.env.REFRESH_REUSE_GRACE_SECONDS = '30';
      const c = await login('candidate');
      for (const p of ['org', 'platform'] as const) {
        expect((await refresh(p, c.value)).status).toBe(401);
      }
      expect(c.line).toContain('Path=/api/v1/candidate/auth');
      // the candidate session is intact (cross-portal attempts did not revoke it)
      expect((await refresh('candidate', c.value)).status).toBe(200);
    });
  });

  describe('org change-password policy', () => {
    it('revokes OTHER sessions + their refresh families; the current session and its refresh token keep working', async () => {
      process.env.REFRESH_REUSE_GRACE_SECONDS = '30';
      const current = await login('org');
      const other = await login('org');
      const newPassword = 'NewSyntheticPass456!';
      const cp = await call('POST', '/org/auth/change-password', {
        token: tok(current),
        body: { currentPassword: PASSWORD, newPassword, confirmPassword: newPassword },
      });
      expect(cp.status).toBe(200);
      expect((await me('org', tok(other))).status).toBe(401);
      expect((await refresh('org', other.value)).status).toBe(401);
      expect((await me('org', tok(current))).status).toBe(200);
      const r = await refresh('org', current.value);
      expect(r.status).toBe(200);
      expect((await me('org', tok(r))).status).toBe(200);
      await prisma.user.update({ where: { email: emails.org }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4) } });
    });
  });

  describe('Secure flag in production', () => {
    // A full production boot is impractical (strict env validation needs real storage/CORS config), so this is a
    // service-level assertion of the exact cookie options the controllers use. Real HTTPS is not exercised.
    it('sets Secure when NODE_ENV=production, and when SameSite=None', () => {
      const svc = new SessionTokenService({} as any, { get: () => '/api/v1' } as any);
      const saved = { n: process.env.NODE_ENV, s: process.env.REFRESH_COOKIE_SAMESITE };
      const cookies: any[] = [];
      const res = {
        cookie: (_n: string, _v: string, o: any) => cookies.push(o),
        clearCookie: (_n: string, o: any) => cookies.push(o),
      };
      try {
        process.env.NODE_ENV = 'production';
        delete process.env.REFRESH_COOKIE_SAMESITE;
        svc.setCookie(res, 'org', 'x'.repeat(30));
        svc.clearCookie(res, 'org');
        process.env.NODE_ENV = 'test';
        process.env.REFRESH_COOKIE_SAMESITE = 'none';
        svc.setCookie(res, 'org', 'x'.repeat(30));
      } finally {
        process.env.NODE_ENV = saved.n;
        if (saved.s === undefined) delete process.env.REFRESH_COOKIE_SAMESITE;
        else process.env.REFRESH_COOKIE_SAMESITE = saved.s;
      }
      expect(cookies[0]).toEqual(expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'strict', path: '/api/v1/org/auth' }));
      expect(cookies[1]).toEqual(expect.objectContaining({ secure: true, httpOnly: true, path: '/api/v1/org/auth' }));
      expect(cookies[2]).toEqual(expect.objectContaining({ secure: true, sameSite: 'none' }));
    });
  });
});
