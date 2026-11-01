// ============================================================
// ORGANISATION PORTAL — Auth & public invitation endpoints
// Base: /api/v1/org/auth, /api/v1/org/invitations/(preview|accept)
// ============================================================

import { Body, Controller, Get, HttpCode, HttpStatus, Optional, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { RateLimit, RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { RefreshCsrfGuard } from '../../../common/security/refresh-csrf.guard';
import { SessionTokenService } from '../../../common/security/session-token.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AllowPasswordChange, Org, OrgContext, OrgGuard } from '../common/org-context';
import { AcceptInvitationDto, ChangePasswordDto, OrgLoginDto } from '../team/dto';
import { OrgAuthService } from './org-auth.service';

const ua = (req: Request) => (typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined);

@ApiTags('Org · Auth')
@Controller('org/auth')
export class OrgAuthController {
  constructor(
    private readonly auth: OrgAuthService,
    @Optional() private readonly sessions?: SessionTokenService,
  ) {}

  private withCookie<T extends { refreshToken?: string }>(result: T, res?: Response): Omit<T, 'refreshToken'> {
    const { refreshToken, ...body } = result;
    if (refreshToken) this.sessions?.setCookie(res, 'org', refreshToken);
    return body;
  }

  @Post('login')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 30, duration: 300, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: OrgLoginDto, @Req() req: Request, @Res({ passthrough: true }) res?: Response) {
    return this.withCookie(await this.auth.login(dto, req.ip, ua(req)), res);
  }

  /** Cookie-authenticated; rotates the refresh token. */
  @Post('refresh')
  @UseGuards(RefreshCsrfGuard, RateLimiterGuard)
  @RateLimit({ points: 30, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res?: Response) {
    try {
      return this.withCookie(await this.auth.refresh(this.sessions?.readCookie(req), req.ip, ua(req)), res);
    } catch (e) {
      this.sessions?.clearCookie(res, 'org');
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, OrgGuard)
  @AllowPasswordChange()
  logout(@Org() ctx: OrgContext, @Res({ passthrough: true }) res?: Response) {
    this.sessions?.clearCookie(res, 'org');
    return this.auth.logout(ctx);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, OrgGuard)
  @AllowPasswordChange()
  me(@Org() ctx: OrgContext) {
    return this.auth.me(ctx);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, OrgGuard, RateLimiterGuard)
  @RateLimit({ points: 10, duration: 900, perUser: true })
  @AllowPasswordChange()
  changePassword(@Org() ctx: OrgContext, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(ctx, dto);
  }
}

@ApiTags('Org · Invitations (public)')
@Controller('org/invitations')
export class OrgPublicInvitationsController {
  constructor(private readonly auth: OrgAuthService) {}

  @Get('preview')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 30, duration: 60 })
  preview(@Query('token') token: string) {
    return this.auth.previewInvitation(token);
  }

  @Post('accept')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 10, duration: 300, failClosed: true })
  @HttpCode(HttpStatus.OK)
  accept(@Body() dto: AcceptInvitationDto, @Req() req: Request) {
    return this.auth.acceptInvitation(dto, req.ip, ua(req));
  }
}
