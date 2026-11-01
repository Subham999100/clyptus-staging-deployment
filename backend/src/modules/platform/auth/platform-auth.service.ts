// ============================================================
// Clyptus Job Portal - Platform Super Admin
// Service: Platform Authentication & Session Management
// ============================================================

import {
  Injectable,
  UnauthorizedException,
  Logger,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { LoginThrottleService } from '../../../common/security/login-throttle.service';
import { SessionTokenService } from '../../../common/security/session-token.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { PlatformSecurityService } from '../security/platform-security.service';
import { PlatformLoginDto } from './dto/platform-login.dto';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { UserRole, SecuritySeverity } from '@prisma/client';

const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 10);

function durationToMs(value: string | undefined): number {
  const m = /^(d+)s*([smhd])$/.exec((value || '').trim());
  if (!m) return 24 * 60 * 60 * 1000;
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
  return Number(m[1]) * unit;
}

export interface LoginResult {
  accessToken: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
    permissions: string[];
    department?: string | null;
  };
  sessionId: string;
  expiresAt: string;
  /** Never serialised to the client body; the controller moves it into an HttpOnly cookie. */
  refreshToken?: string;
}

@Injectable()
export class PlatformAuthService {
  private readonly logger = new Logger(PlatformAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly securityService: PlatformSecurityService,
    @Optional() private readonly loginThrottle?: LoginThrottleService,
    @Optional() private readonly sessions?: SessionTokenService,
  ) {}

  /**
   * Authenticates a Platform Admin or Super Admin, issues a JWT,
   * and creates an authoritative PlatformSession record.
   */
  async login(
    dto: PlatformLoginDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<LoginResult> {
    const normalizedEmail = dto.email.toLowerCase().trim();

    await this.loginThrottle?.assertAllowed('platform', normalizedEmail, ipAddress);

    // 1. Find user by email
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { platformAdminProfile: true },
    });

    // 2. Eligibility: platform role, active user, and (for delegated admins) an active profile.
    const eligible =
      !!user &&
      (user.role === UserRole.PLATFORM_SUPER_ADMIN ||
        (user.role === UserRole.PLATFORM_ADMIN && !!user.platformAdminProfile?.isActive)) &&
      user.isActive;

    // 3. Always run exactly one bcrypt compare (dummy hash when ineligible) so unknown email,
    //    wrong role, deactivated account and wrong password are indistinguishable by timing and response.
    const isPasswordValid = await bcrypt.compare(dto.password, eligible ? user.passwordHash : DUMMY_HASH);

    if (!eligible || !isPasswordValid) {
      await this.loginThrottle?.recordFailure('platform', normalizedEmail, ipAddress);
      if (user) {
        // Record failed login security event for intrusion detection
        await this.securityService.recordSecurityEvent({
          eventType: 'FAILED_ADMIN_LOGIN',
          severity: SecuritySeverity.MEDIUM,
          actorId: user.id,
          ipAddress,
          userAgent,
          details: { email: normalizedEmail, reason: !eligible ? 'not_eligible' : 'bad_password' },
        });
      }
      this.logger.warn(
        `Failed platform login for ${normalizedEmail}: ${!user ? 'unknown' : !eligible ? 'ineligible' : 'bad_password'}`,
      );
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.loginThrottle?.recordSuccess('platform', normalizedEmail, ipAddress);

    // 6. Resolve permissions
    let permissions: string[] = [];
    if (user.role === UserRole.PLATFORM_SUPER_ADMIN) {
      permissions = ['*'];
    } else if (user.role === UserRole.PLATFORM_ADMIN) {
      permissions = user.platformAdminProfile?.permissions || [];
    }

    // 7. Session expiration follows the access token lifetime (JWT_EXPIRES_IN)
    const expiresAt = new Date(Date.now() + durationToMs(this.configService.get<string>('jwt.expiresIn')));

    const sessionId = crypto.randomUUID();

    // 8. Sign JWT with minimal claims
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      sessionId,
    };

    const accessToken = this.jwtService.sign(payload);

    // 9. Compute SHA-256 hash of token for safe DB storage
    const tokenHash = crypto.createHash('sha256').update(accessToken).digest('hex');

    // 10. Persist authoritative PlatformSession in database
    await this.prisma.platformSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash,
        ipAddress: ipAddress || null,
        userAgent: userAgent ? userAgent.substring(0, 500) : null,
        expiresAt,
      },
    });

    const refreshToken = await this.sessions?.issue({ sessionId, userId: user.id, portal: 'platform', ip: ipAddress, userAgent });

    // 11. Record immutable audit log
    await this.auditService.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'PLATFORM_LOGIN',
      entityType: 'PLATFORM_SESSION',
      entityId: sessionId,
      metadata: { email: user.email, department: user.platformAdminProfile?.department },
      ipAddress,
      userAgent,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        permissions,
        department: user.platformAdminProfile?.department || null,
      },
      sessionId,
      expiresAt: expiresAt.toISOString(),
      ...(refreshToken ? { refreshToken } : {}),
    };
  }

  /** Rotates the refresh token (cookie) and issues a new access token. */
  async refresh(
    rawRefreshToken: string | undefined,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ accessToken: string; expiresAt: string; sessionId: string; refreshToken: string }> {
    if (!this.sessions) throw new UnauthorizedException('Refresh is not available');
    const ttl = durationToMs(this.configService.get<string>('jwt.expiresIn'));
    const r = await this.sessions.rotate({
      raw: rawRefreshToken,
      portal: 'platform',
      ip: ipAddress,
      userAgent,
      sign: (u, sessionId) => ({
        accessToken: this.jwtService.sign({ sub: u.id, email: u.email, role: u.role, sessionId, jti: crypto.randomUUID() }),
        expiresAt: new Date(Date.now() + ttl),
      }),
    });
    return { accessToken: r.accessToken, expiresAt: r.expiresAt.toISOString(), sessionId: r.sessionId, refreshToken: r.refreshToken };
  }

  /**
   * Revokes the caller's active session, immediately invalidating the JWT.
   */
  async logout(
    actor: AuthenticatedUser,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ message: string }> {
    if (actor.sessionId) {
      await this.prisma.platformSession.updateMany({
        where: { id: actor.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.sessions?.revokeFamily(actor.sessionId);

      await this.auditService.record({
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'PLATFORM_LOGOUT',
        entityType: 'PLATFORM_SESSION',
        entityId: actor.sessionId,
        ipAddress,
        userAgent,
      });
    }

    return { message: 'Logged out successfully' };
  }

  /**
   * Returns current authenticated user context and profile.
   */
  async getMe(actor: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      include: { platformAdminProfile: true },
    });

    if (!user) {
      throw new UnauthorizedException('User account not found');
    }

    let permissions: string[] = [];
    if (user.role === UserRole.PLATFORM_SUPER_ADMIN) {
      permissions = ['*'];
    } else if (user.role === UserRole.PLATFORM_ADMIN) {
      permissions = user.platformAdminProfile?.permissions || [];
    }

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      permissions,
      department: user.platformAdminProfile?.department || null,
      notes: user.platformAdminProfile?.notes || null,
      createdAt: user.createdAt,
    };
  }
}
