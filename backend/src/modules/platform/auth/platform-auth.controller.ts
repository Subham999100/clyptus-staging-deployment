// ============================================================
// Clyptus Job Portal - Platform Super Admin
// Controller: Platform Authentication Endpoints
// Base Route: /api/v1/platform/auth
// ============================================================

import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Req,
  Res,
  Optional,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { RefreshCsrfGuard } from '../../../common/security/refresh-csrf.guard';
import { SessionTokenService } from '../../../common/security/session-token.service';
import { PlatformAuthService, LoginResult } from './platform-auth.service';
import { PlatformLoginDto } from './dto/platform-login.dto';
import { RateLimiterGuard, RateLimit } from '../../../common/guards/rate-limiter.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';

@Controller('platform/auth')
export class PlatformAuthController {
  constructor(
    private readonly authService: PlatformAuthService,
    @Optional() private readonly sessions?: SessionTokenService,
  ) {}

  private withCookie<T extends { refreshToken?: string }>(result: T, res?: Response): Omit<T, 'refreshToken'> {
    const { refreshToken, ...body } = result;
    if (refreshToken) this.sessions?.setCookie(res, 'platform', refreshToken);
    return body;
  }

  @Post('login')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 5, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: PlatformLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<Omit<LoginResult, 'refreshToken'>> {
    const ipAddress = (req.ip || req.socket?.remoteAddress || 'unknown') as string;
    const userAgent = req.headers['user-agent'];
    return this.withCookie(await this.authService.login(dto, ipAddress, userAgent), res);
  }

  /** Cookie-authenticated; rotates the refresh token. */
  @Post('refresh')
  @UseGuards(RefreshCsrfGuard, RateLimiterGuard)
  @RateLimit({ points: 30, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res?: Response) {
    const ipAddress = (req.ip || req.socket?.remoteAddress || 'unknown') as string;
    try {
      const r = await this.authService.refresh(this.sessions?.readCookie(req), ipAddress, req.headers['user-agent']);
      return this.withCookie(r, res);
    } catch (e) {
      this.sessions?.clearCookie(res, 'platform');
      throw e;
    }
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<{ message: string }> {
    this.sessions?.clearCookie(res, 'platform');
    const ipAddress = (req.ip || req.socket?.remoteAddress || 'unknown') as string;
    const userAgent = req.headers['user-agent'];
    return this.authService.logout(actor, ipAddress, userAgent);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  async getMe(@CurrentUser() actor: AuthenticatedUser) {
    return this.authService.getMe(actor);
  }
}
