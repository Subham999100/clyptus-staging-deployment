// ============================================================
// Clyptus Job Portal - Candidate Portal
// Controller: Saved jobs. Base Route: /api/v1/candidate/saved-jobs
// Ownership always comes from the JWT, never from the request.
// ============================================================

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { CandidateSavedJobsService } from './candidate-saved-jobs.service';

export class PaginationQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class SaveJobDto {
  @IsUUID() jobId: string;
}

@ApiTags('Candidate - Saved jobs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CANDIDATE)
@Controller('candidate/saved-jobs')
export class CandidateSavedJobsController {
  constructor(private readonly service: CandidateSavedJobsService) {}

  @Get()
  list(@CurrentUser() actor: AuthenticatedUser, @Query() q: PaginationQueryDto) {
    return this.service.list(actor.userId, q.page, q.limit);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  saveFromBody(@CurrentUser() actor: AuthenticatedUser, @Body() dto: SaveJobDto) {
    return this.service.save(actor.userId, dto.jobId);
  }

  @Put(':jobId')
  save(@CurrentUser() actor: AuthenticatedUser, @Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.service.save(actor.userId, jobId);
  }

  @Delete(':jobId')
  remove(@CurrentUser() actor: AuthenticatedUser, @Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.service.remove(actor.userId, jobId);
  }
}
