// ============================================================
// Clyptus Job Portal - Candidate Portal
// Controller: Candidate Authentication Endpoints
// Base Route: /api/v1/candidate/auth
// ============================================================

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Optional,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { RefreshCsrfGuard } from '../../../common/security/refresh-csrf.guard';
import { SessionTokenService } from '../../../common/security/session-token.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RateLimit, RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import {
  CandidateAuthResult,
  CandidateAuthService,
  CandidateMeResult,
} from './candidate-auth.service';
import { CandidateLoginDto, CandidateRegisterDto } from './dto';

// req.ip only: Express `trust proxy` (TRUST_PROXY) decides how far X-Forwarded-For is trusted.
const extractIp = (req: Request): string => req.ip || (req.socket?.remoteAddress as string) || 'unknown';

const extractUa = (req: Request): string | undefined => {
  return typeof req.headers['user-agent'] === 'string'
    ? req.headers['user-agent']
    : undefined;
};

@ApiTags('Candidate · Auth')
@Controller('candidate/auth')
export class CandidateAuthController {
  constructor(
    private readonly authService: CandidateAuthService,
    @Optional() private readonly sessions?: SessionTokenService,
  ) {}

  /** Moves the refresh token out of the JSON body into an HttpOnly cookie. */
  private withCookie<T extends { refreshToken?: string }>(result: T, res?: Response): Omit<T, 'refreshToken'> {
    const { refreshToken, ...body } = result;
    if (refreshToken) this.sessions?.setCookie(res, 'candidate', refreshToken);
    return body;
  }

  @Post('register')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 10, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: CandidateRegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<Omit<CandidateAuthResult, 'refreshToken'>> {
    const ip = extractIp(req);
    const ua = extractUa(req);
    return this.withCookie(await this.authService.register(dto, ip, ua), res);
  }

  @Post('login')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 10, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: CandidateLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<Omit<CandidateAuthResult, 'refreshToken'>> {
    const ip = extractIp(req);
    const ua = extractUa(req);
    return this.withCookie(await this.authService.login(dto, ip, ua), res);
  }

  /** Cookie-authenticated; rotates the refresh token. Does not use the Bearer access token. */
  @Post('refresh')
  @UseGuards(RefreshCsrfGuard, RateLimiterGuard)
  @RateLimit({ points: 30, duration: 60, failClosed: true })
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res?: Response) {
    try {
      const r = await this.authService.refresh(this.sessions?.readCookie(req), extractIp(req), extractUa(req));
      return this.withCookie(r, res);
    } catch (e) {
      this.sessions?.clearCookie(res, 'candidate');
      throw e;
    }
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CANDIDATE)
  async me(@CurrentUser() actor: AuthenticatedUser): Promise<CandidateMeResult> {
    return this.authService.getMe(actor);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CANDIDATE)
  async logout(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<{ message: string }> {
    const ip = extractIp(req);
    const ua = extractUa(req);
    this.sessions?.clearCookie(res, 'candidate');
    return this.authService.logout(actor, ip, ua);
  }
}
