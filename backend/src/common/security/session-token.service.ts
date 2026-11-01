// ============================================================
// Refresh-token sessions: rotation with reuse detection, cookie handling and
// session/family revocation.
//
// MODEL
//  - A login creates a PlatformSession (existing) and the first RefreshToken whose
//    familyId == session id. Only SHA-256 hashes are stored.
//  - POST <portal>/auth/refresh consumes the presented refresh token (marks usedAt),
//    issues a new refresh token in the same family and a fresh access JWT, and
//    re-points the session's tokenHash at the new JWT (the old access JWT stops working).
//  - Presenting an already-used token after the grace window = theft signal: the whole
//    family (session + all refresh tokens) is revoked and a SecurityEvent is written.
//    Inside the short grace window (multi-tab race) the call is just rejected.
//  - The refresh token lives ONLY in an HttpOnly cookie scoped to the portal's
//    /auth path, so it is never sent to ordinary API routes and never exposed to JS.
// ============================================================

import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrganisationStatus, UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { isOrgRole } from '../../modules/org/common/org-permissions';

export type Portal = 'candidate' | 'org' | 'platform';
export const REFRESH_COOKIE = 'clyptus_refresh';

export function durationToMs(value: string | undefined, fallbackMs: number): number {
  const m = /^(\d+)\s*([smhd])$/.exec((value || '').trim());
  if (!m) return fallbackMs;
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
  return Number(m[1]) * unit;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export interface RotateResult {
  user: { id: string; email: string; role: UserRole };
  sessionId: string;
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
}

@Injectable()
export class SessionTokenService {
  private readonly logger = new Logger(SessionTokenService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  get refreshTtlMs() { return durationToMs(process.env.REFRESH_TOKEN_TTL, 7 * 86_400_000); }
  get absoluteTtlMs() { return durationToMs(process.env.REFRESH_TOKEN_ABSOLUTE_TTL, 30 * 86_400_000); }
  get graceMs() { return Number(process.env.REFRESH_REUSE_GRACE_SECONDS ?? 10) * 1000; }

  /** Create the first refresh token of a family (call right after creating the session). */
  async issue(p: { sessionId: string; userId: string; portal: Portal; ip?: string; userAgent?: string }): Promise<string> {
    const now = Date.now();
    return this.insertToken({
      ...p,
      expiresAt: new Date(now + this.refreshTtlMs),
      absoluteExpiresAt: new Date(now + this.absoluteTtlMs),
    });
  }

  private async insertToken(
    p: { sessionId: string; userId: string; portal: Portal; ip?: string; userAgent?: string; expiresAt: Date; absoluteExpiresAt: Date },
    db: { refreshToken: PrismaService['refreshToken'] } = this.prisma,
  ): Promise<string> {
    const raw = crypto.randomBytes(48).toString('base64url');
    await db.refreshToken.create({
      data: {
        familyId: p.sessionId,
        userId: p.userId,
        portal: p.portal,
        tokenHash: sha256(raw),
        expiresAt: p.expiresAt,
        absoluteExpiresAt: p.absoluteExpiresAt,
        ipAddress: p.ip ?? null,
        userAgent: p.userAgent?.slice(0, 500) ?? null,
      },
    });
    return raw;
  }

  private deny(): never {
    throw new UnauthorizedException('Invalid or expired refresh token');
  }

  /**
   * Validate + rotate. `sign` returns the new access token and its expiry; the session row is
   * re-pointed at it inside the same transaction as the rotation.
   */
  async rotate(p: {
    raw: string | undefined;
    portal: Portal;
    ip?: string;
    userAgent?: string;
    sign: (user: { id: string; email: string; role: UserRole }, sessionId: string) => { accessToken: string; expiresAt: Date };
  }): Promise<RotateResult> {
    if (!p.raw || p.raw.length < 20) this.deny();
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(p.raw) },
      include: { session: true, user: { include: { orgMemberProfile: true, platformAdminProfile: true } } },
    });
    if (!row || row.portal !== p.portal) this.deny();
    const now = new Date();

    if (row.usedAt) {
      if (now.getTime() - row.usedAt.getTime() > this.graceMs) {
        await this.revokeFamily(row.familyId);
        await this.prisma.securityEvent
          .create({
            data: {
              eventType: 'REFRESH_TOKEN_REUSE',
              severity: 'HIGH',
              actorId: row.userId,
              ipAddress: p.ip,
              userAgent: p.userAgent?.slice(0, 500),
              details: { portal: p.portal, familyId: row.familyId },
            },
          })
          .catch((e) => this.logger.error(`security event failed: ${(e as Error).message}`));
      }
      this.deny();
    }
    if (row.revokedAt || row.session.revokedAt || row.expiresAt <= now || row.absoluteExpiresAt <= now) this.deny();

    if (!(await this.eligible(p.portal, row.user))) {
      await this.revokeFamily(row.familyId);
      this.deny();
    }

    const { accessToken, expiresAt } = p.sign({ id: row.user.id, email: row.user.email, role: row.user.role }, row.familyId);

    const refreshToken = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: row.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return null; // lost a race with a concurrent refresh
      await tx.platformSession.update({
        where: { id: row.familyId },
        data: { tokenHash: sha256(accessToken), expiresAt, ipAddress: p.ip ?? row.session.ipAddress },
      });
      return this.insertToken(
        {
          sessionId: row.familyId,
          userId: row.userId,
          portal: p.portal,
          ip: p.ip,
          userAgent: p.userAgent,
          expiresAt: new Date(Math.min(now.getTime() + this.refreshTtlMs, row.absoluteExpiresAt.getTime())),
          absoluteExpiresAt: row.absoluteExpiresAt,
        },
        tx,
      );
    });
    if (!refreshToken) this.deny();

    return {
      user: { id: row.user.id, email: row.user.email, role: row.user.role },
      sessionId: row.familyId,
      refreshToken,
      accessToken,
      expiresAt,
    };
  }

  private async eligible(portal: Portal, user: any): Promise<boolean> {
    if (!user || !user.isActive) return false;
    if (portal === 'candidate') return user.role === UserRole.CANDIDATE;
    if (portal === 'platform') {
      if (user.role === UserRole.PLATFORM_SUPER_ADMIN) return true;
      return user.role === UserRole.PLATFORM_ADMIN && !!user.platformAdminProfile?.isActive;
    }
    if (!isOrgRole(user.role) || !user.organisationId) return false;
    if (user.orgMemberProfile?.status !== 'ACTIVE' || user.orgMemberProfile.organisationId !== user.organisationId) return false;
    const org = await this.prisma.organisation.findUnique({ where: { id: user.organisationId }, select: { status: true } });
    return !!org && org.status !== OrganisationStatus.SUSPENDED && org.status !== OrganisationStatus.ARCHIVED;
  }

  /** Revoke one session and every refresh token in its family. */
  async revokeFamily(sessionId: string): Promise<void> {
    const now = new Date();
    await this.prisma.platformSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: now } });
    await this.prisma.refreshToken.updateMany({ where: { familyId: sessionId, revokedAt: null }, data: { revokedAt: now } });
  }

  /** Revoke every session (and refresh family) of a user, optionally keeping the current one. */
  async revokeUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
    const now = new Date();
    await this.prisma.platformSession.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: now },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { familyId: { not: exceptSessionId } } : {}) },
      data: { revokedAt: now },
    });
  }

  // ---------- cookie helpers (no cookie-parser dependency) ----------

  cookiePath(portal: Portal): string {
    const prefix = (this.config.get<string>('apiPrefix') || '/api/v1').replace(/\/$/, '');
    return `${prefix}/${portal}/auth`;
  }

  private cookieOptions(portal: Portal) {
    const env = (process.env.REFRESH_COOKIE_SAMESITE || 'strict').toLowerCase();
    const sameSite = (['strict', 'lax', 'none'].includes(env) ? env : 'strict') as 'strict' | 'lax' | 'none';
    const secure = process.env.NODE_ENV === 'production' || sameSite === 'none';
    return { httpOnly: true, secure, sameSite, path: this.cookiePath(portal) };
  }

  setCookie(res: any, portal: Portal, raw: string): void {
    if (!res || typeof res.cookie !== 'function') return;
    res.cookie(REFRESH_COOKIE, raw, { ...this.cookieOptions(portal), maxAge: this.refreshTtlMs });
  }

  clearCookie(res: any, portal: Portal): void {
    if (!res || typeof res.clearCookie !== 'function') return;
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions(portal));
  }

  readCookie(req: any): string | undefined {
    const header = req?.headers?.cookie;
    if (typeof header !== 'string') return undefined;
    for (const part of header.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === REFRESH_COOKIE) {
        try {
          return decodeURIComponent(part.slice(i + 1).trim());
        } catch {
          return undefined;
        }
      }
    }
    return undefined;
  }
}
