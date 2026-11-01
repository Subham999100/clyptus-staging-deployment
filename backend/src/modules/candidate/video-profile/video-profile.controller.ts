// ============================================================
// Clyptus Job Portal - Candidate Portal
// Controller: Video Profile Endpoints
// Base Route: /api/v1/candidate/video-profile
// ============================================================

import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import {
  InitiateDirectUploadResponse,
  VideoProfileResponse,
  VideoProfileService,
} from './video-profile.service';
import {
  VideoProcessingStatusResponse,
  VideoUploadAcceptedResponse,
} from './video-profile.constants';
import { UploadVideoProfileDto } from './dto/upload-video-profile.dto';
import {
  InitiateDirectUploadDto,
  ConfirmDirectUploadDto,
} from './dto/direct-video-upload.dto';
import { Response } from 'express';

@ApiTags('Candidate · Video Profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('candidate/video-profile')
export class VideoProfileController {
  constructor(private readonly service: VideoProfileService) {}

  @Get()
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.OK)
  async getVideoProfile(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<VideoProfileResponse> {
    return this.service.getVideoProfile(actor);
  }

  @Get('status')
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.OK)
  async getVideoProcessingStatus(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<VideoProcessingStatusResponse> {
    return this.service.getVideoProcessingStatus(actor);
  }
  @Post('upload-url')
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.OK)
  async initiateDirectUpload(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: InitiateDirectUploadDto,
  ): Promise<InitiateDirectUploadResponse> {
    return this.service.initiateDirectUpload(actor, dto);
  }

  @Post('complete-upload')
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.CREATED)
  async confirmDirectUpload(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ConfirmDirectUploadDto,
  ): Promise<VideoProfileResponse> {
    return this.service.confirmDirectUpload(actor, dto);
  }

  @Post()
  @Roles(UserRole.CANDIDATE)
  @UseInterceptors(
    FileInterceptor('video', {
      limits: {
        fileSize: 105 * 1024 * 1024, // 105 MB ceiling for 100 MB max video
      },
    }),
  )
  async uploadVideoProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @UploadedFile() file: any,
    @Body() dto: UploadVideoProfileDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VideoUploadAcceptedResponse | VideoProfileResponse> {
    const result = await this.service.uploadVideoProfile(actor, file, dto);
    if ('statusCode' in result && result.statusCode === HttpStatus.ACCEPTED) {
      res.status(HttpStatus.ACCEPTED);
    } else {
      res.status(HttpStatus.CREATED);
    }
    return result;
  }

  @Delete()
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.OK)
  async deleteVideoProfile(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ success: boolean; message: string }> {
    return this.service.deleteVideoProfile(actor);
  }

  @Get('playback')
  @Roles(UserRole.CANDIDATE)
  @HttpCode(HttpStatus.OK)
  async getPlaybackUrl(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    return this.service.getCandidatePlaybackUrl(actor);
  }

  @Get('stream')
  @Roles(UserRole.CANDIDATE)
  async streamVideo(
    @CurrentUser() actor: AuthenticatedUser,
    @Headers('range') range: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.service.streamVideo(actor, range, res);
  }

  @Get('thumbnail')
  @Roles(UserRole.CANDIDATE)
  async streamThumbnail(
    @CurrentUser() actor: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    await this.service.streamThumbnail(actor, res);
  }

  /**
   * Recruiter view endpoint: GET /api/v1/recruiter/candidates/:id/video-profile
   * Also accessible at /api/v1/candidate/video-profile/recruiter/:candidateId
   */
  @Get('recruiter/:candidateId')
  @Roles(
    UserRole.RECRUITER,
    UserRole.ORGANISATION_ADMIN,
    UserRole.ORGANISATION_SUPER_ADMIN,
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.PLATFORM_ADMIN,
  )
  async getRecruiterVideoProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('candidateId') candidateId: string,
  ): Promise<VideoProfileResponse & { candidateId: string; candidateName: string }> {
    return this.service.getRecruiterVideoProfile(actor, candidateId);
  }

  @Get('recruiter/:candidateId/playback')
  @Roles(
    UserRole.RECRUITER,
    UserRole.ORGANISATION_ADMIN,
    UserRole.ORGANISATION_SUPER_ADMIN,
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.PLATFORM_ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  async getRecruiterPlaybackUrl(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('candidateId') candidateId: string,
  ): Promise<{
    candidateId: string;
    candidateName: string;
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    return this.service.getRecruiterPlaybackUrl(actor, candidateId);
  }

  @Get('recruiter/:candidateId/stream')
  @Roles(
    UserRole.RECRUITER,
    UserRole.ORGANISATION_ADMIN,
    UserRole.ORGANISATION_SUPER_ADMIN,
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.PLATFORM_ADMIN,
  )
  async streamRecruiterVideo(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('candidateId') candidateId: string,
    @Headers('range') range: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.service.streamRecruiterVideo(actor, candidateId, range, res);
  }

  @Get('recruiter/:candidateId/thumbnail')
  @Roles(
    UserRole.RECRUITER,
    UserRole.ORGANISATION_ADMIN,
    UserRole.ORGANISATION_SUPER_ADMIN,
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.PLATFORM_ADMIN,
  )
  async streamRecruiterThumbnail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('candidateId') candidateId: string,
    @Res() res: Response,
  ): Promise<void> {
    await this.service.streamRecruiterThumbnail(actor, candidateId, res);
  }
}
