// ============================================================
// Clyptus Job Portal - AI Interview Campaign Links (candidate side)
// Public preview + authenticated claim. Acceptance uses the existing invitation endpoints.
// ============================================================

import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RateLimit, RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import {
  CandidateAiInterviewLinkService,
  InterviewLinkClaimResponse,
  InterviewLinkPreview,
} from './candidate-ai-interview-link.service';

@ApiTags('Candidate · AI Interview Links')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CANDIDATE)
@Controller('candidate/ai-interviews/links')
export class CandidateAiInterviewLinkController {
  constructor(private readonly links: CandidateAiInterviewLinkService) {}

  @Post(':token/claim')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 20, duration: 600, perUser: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Atomically bind a recruiter interview link to the authenticated candidate' })
  claim(@CurrentUser() user: AuthenticatedUser, @Param('token') token: string): Promise<InterviewLinkClaimResponse> {
    return this.links.claimLink(user, token);
  }
}

/** No authentication: shows only what the link holder needs to decide whether to log in. */
@ApiTags('Public · AI Interview Links')
@Controller('public/ai-interview-links')
export class PublicAiInterviewLinkController {
  constructor(private readonly links: CandidateAiInterviewLinkService) {}

  @Get(':token')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Preview a recruiter interview link (title, organisation, duration, availability)' })
  preview(@Param('token') token: string): Promise<InterviewLinkPreview> {
    return this.links.previewLink(token);
  }
}
