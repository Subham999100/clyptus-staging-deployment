// ============================================================
// Clyptus Job Portal - Candidate Portal
// Controller: Notifications. Base Route: /api/v1/candidate/notifications
// ============================================================

import { Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PaginationQueryDto } from '../saved-jobs/candidate-saved-jobs.controller';
import { CandidateNotificationsService } from './candidate-notifications.service';

@ApiTags('Candidate - Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CANDIDATE)
@Controller('candidate/notifications')
export class CandidateNotificationsController {
  constructor(private readonly service: CandidateNotificationsService) {}

  @Get()
  list(@CurrentUser() actor: AuthenticatedUser, @Query() q: PaginationQueryDto) {
    return this.service.list(actor.userId, q.page, q.limit);
  }

  @Post('read-all')
  readAll(@CurrentUser() actor: AuthenticatedUser) {
    return this.service.markAllRead(actor.userId);
  }

  @Patch(':id/read')
  readOne(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markRead(actor.userId, id);
  }
}
