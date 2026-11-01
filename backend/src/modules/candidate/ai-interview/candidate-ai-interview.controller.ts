// ============================================================
// Clyptus Job Portal - Candidate Portal
// Controller: Candidate AI Video Interview Session Endpoints
// Base Route: /api/v1/candidate/ai-interviews
// ============================================================

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Param,
  Post,
  Query,
  Optional,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RateLimit, RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import {
  AiInterviewSessionResponse,
  CurrentQuestionResponse,
  MAX_AUDIO_SIZE_BYTES,
  PrepareQuestionsResponse,
} from './candidate-ai-interview.constants';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import { CreateAiInterviewSessionDto } from './dto/create-ai-interview-session.dto';
import { CompleteAiInterviewSessionDto } from './dto/complete-ai-interview-session.dto';
import { SubmitAiInterviewAnswerDto } from './dto/submit-ai-interview-answer.dto';
import {
  AcceptAiInterviewInvitationResponseDto,
  CandidateAiInterviewInvitationResponseDto,
  CandidateInvitationQueryDto,
  DeclineAiInterviewInvitationDto,
} from './dto/candidate-ai-interview-invitation.dto';
import { CandidateAiInterviewRecordingService } from './candidate-ai-interview-recording.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';
import {
  AcceptedAiInterviewAnswerDto,
  AiInterviewAnswerSubmissionStatusDto,
} from './dto/ai-interview-answer-submission.dto';
import {
  AbortAiInterviewRecordingDto,
  AiInterviewRecordingResponseDto,
  CompleteAiInterviewRecordingDto,
  InitializeAiInterviewRecordingDto,
  SignAiInterviewRecordingUploadDto,
} from './dto/ai-interview-recording.dto';
import {
  AssessAiInterviewSessionDto,
  AiInterviewAssessmentResponseDto,
  CandidateImprovementReportResponseDto,
} from './dto/ai-interview-assessment.dto';

@ApiTags('Candidate · AI Video Interview')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CANDIDATE)
@Controller('candidate/ai-interviews')
export class CandidateAiInterviewController {
  constructor(
    private readonly service: CandidateAiInterviewService,
    @Optional()
    private readonly assessmentService?: CandidateAiInterviewAssessmentService,
    @Optional()
    private readonly recordingService?: CandidateAiInterviewRecordingService,
    @Optional()
    private readonly submissionService?: CandidateAiInterviewSubmissionService,
  ) { }

  @Get('invitations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List AI interview invitations for authenticated candidate with lazy expiry' })
  @ApiResponse({ status: 200, description: 'List of invitations' })
  async listInvitations(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: CandidateInvitationQueryDto,
  ): Promise<CandidateAiInterviewInvitationResponseDto[]> {
    return this.service.listInvitations(actor, query.status);
  }

  @Post('invitations/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a pending AI interview invitation and create an interview session' })
  @ApiResponse({ status: 200, description: 'Invitation accepted and session created' })
  @ApiResponse({ status: 400, description: 'Job unpublished or invalid state' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  @ApiResponse({ status: 409, description: 'Invitation no longer pending or active session exists' })
  async acceptInvitation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<AcceptAiInterviewInvitationResponseDto> {
    return this.service.acceptInvitation(actor, id);
  }

  @Post('invitations/:id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a pending AI interview invitation' })
  @ApiResponse({ status: 200, description: 'Invitation declined' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  @ApiResponse({ status: 409, description: 'Invitation no longer pending or expired' })
  async declineInvitation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DeclineAiInterviewInvitationDto,
  ): Promise<CandidateAiInterviewInvitationResponseDto> {
    return this.service.declineInvitation(actor, id, dto);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new AI interview session in prepared (READY) state' })
  @ApiResponse({ status: 201, description: 'Interview session created in prepared state' })
  @ApiResponse({ status: 400, description: 'Invalid duration or association' })
  @ApiResponse({ status: 409, description: 'Active interview session already exists' })
  async createSession(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateAiInterviewSessionDto,
  ): Promise<AiInterviewSessionResponse> {
    return this.service.createSession(actor, dto);
  }

  @Post(':sessionId/prepare-questions')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 10, duration: 600, perUser: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Prepare grounded interview questions for session before start' })
  @ApiResponse({ status: 200, description: 'Questions prepared and plan returned' })
  @ApiResponse({ status: 400, description: 'Insufficient resume or invalid job context' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Session not in READY status' })
  @ApiResponse({ status: 502, description: 'AI provider error or malformed response' })
  @ApiResponse({ status: 503, description: 'AI service unconfigured' })
  async prepareQuestions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<PrepareQuestionsResponse> {
    return this.service.prepareQuestions(actor, sessionId);
  }

  @Get(':sessionId/questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the prepared question plan for an interview session' })
  @ApiResponse({ status: 200, description: 'Prepared question plan returned' })
  @ApiResponse({ status: 404, description: 'Session or question plan not found' })
  async getQuestions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<PrepareQuestionsResponse> {
    return this.service.getQuestions(actor, sessionId);
  }

  @Get(':sessionId/current-question')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get current active interview question and progress' })
  @ApiResponse({ status: 200, description: 'Active question and progress returned' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Session not in IN_PROGRESS status or expired' })
  async getCurrentQuestion(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<CurrentQuestionResponse> {
    return this.service.getCurrentQuestion(actor, sessionId);
  }

  @Post(':sessionId/submit-answer')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 60, duration: 600, perUser: true })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_AUDIO_SIZE_BYTES,
      },
    }),
  )
  @ApiOperation({ summary: 'Durably accept voice answer and return next prepared question without waiting for transcription' })
  @ApiResponse({ status: 202, description: 'Answer stored in private R2 and PostgreSQL; transcription continues in background' })
  @ApiResponse({ status: 400, description: 'Invalid audio, unsupported MIME, or invalid question' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Question state conflict, expired deadline, or concurrent submission' })
  async submitAnswer(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: SubmitAiInterviewAnswerDto,
    @UploadedFile() file: any,
  ): Promise<AcceptedAiInterviewAnswerDto> {
    if (!this.submissionService) throw new InternalServerErrorException('Answer submission service is not configured');
    return this.submissionService.acceptAnswer(actor, sessionId, dto, file);
  }

  @Get(':sessionId/answer-submissions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List answer processing states for the authenticated candidate-owned session' })
  async listAnswerSubmissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto[]> {
    if (!this.submissionService) throw new InternalServerErrorException('Answer submission service is not configured');
    return this.submissionService.listSubmissionStatuses(actor, sessionId);
  }

  @Get(':sessionId/answer-submissions/:submissionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the durable processing state for one answer submission' })
  async getAnswerSubmissionStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Param('submissionId') submissionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto> {
    if (!this.submissionService) throw new InternalServerErrorException('Answer submission service is not configured');
    return this.submissionService.getSubmissionStatus(actor, sessionId, submissionId);
  }

  @Post(':sessionId/answer-submissions/:submissionId/retry')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 30, duration: 600, perUser: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry processing a failed answer using its privately stored audio' })
  async retryAnswerSubmission(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Param('submissionId') submissionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto> {
    if (!this.submissionService) throw new InternalServerErrorException('Answer submission service is not configured');
    return this.submissionService.retrySubmission(actor, sessionId, submissionId);
  }

  @Post(':sessionId/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start the interview session and initiate the authoritative server timer' })
  @ApiResponse({ status: 200, description: 'Session started with authoritative deadline' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Session already in terminal status' })
  async startSession(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewSessionResponse> {
    return this.service.startSession(actor, sessionId);
  }

  @Get('reports')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List improvement reports for authenticated candidate-owned submitted interviews' })
  async listImprovementReports(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<CandidateImprovementReportResponseDto[]> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException('Assessment service is not configured');
    }
    return this.assessmentService.listCandidateImprovementReports(actor);
  }

  @Get(':sessionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get current session status and authoritative remaining time' })
  @ApiResponse({ status: 200, description: 'Session status with server-calculated remaining seconds' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async getSessionStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewSessionResponse> {
    return this.service.getSessionStatus(actor, sessionId);
  }

  @Post(':sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request voluntary completion anytime during active interview or emergency interruption' })
  @ApiResponse({ status: 200, description: 'Session transitioned to completed' })
  @ApiResponse({ status: 400, description: 'Cannot complete an interview session that has not started' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async completeSession(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: CompleteAiInterviewSessionDto,
  ): Promise<AiInterviewSessionResponse> {
    return this.service.completeSession(actor, sessionId, dto);
  }

  // ============================================================
  // Assessment Endpoints (Prompt 1: Assessment Backend)
  // ============================================================

  @Post(':sessionId/assessment')
  @UseGuards(RateLimiterGuard)
  @RateLimit({ points: 10, duration: 600, perUser: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assess completed AI interview session and generate structured assessment' })
  @ApiResponse({ status: 200, description: 'Structured assessment evaluated and returned' })
  @ApiResponse({ status: 400, description: 'Invalid session or zero completed questions' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Session not in completed/completion-pending status' })
  async assessSession(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: AssessAiInterviewSessionDto,
  ): Promise<AiInterviewAssessmentResponseDto> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException('Assessment service is not configured');
    }
    return this.assessmentService.assessCandidateSession(actor, sessionId, dto);
  }

  @Get(':sessionId/assessment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get structured assessment for completed interview session' })
  @ApiResponse({ status: 200, description: 'Assessment returned' })
  @ApiResponse({ status: 404, description: 'Assessment or session not found' })
  async getAssessment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewAssessmentResponseDto> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException('Assessment service is not configured');
    }
    return this.assessmentService.getCandidateAssessment(actor, sessionId);
  }

  @Get(':sessionId/improvement-report')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get constructive candidate improvement report for completed interview session' })
  @ApiResponse({ status: 200, description: 'Candidate improvement report returned' })
  @ApiResponse({ status: 404, description: 'Improvement report or session not found' })
  async getImprovementReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<CandidateImprovementReportResponseDto> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException('Assessment service is not configured');
    }
    return this.assessmentService.getCandidateImprovementReport(actor, sessionId);
  }

  // ============================================================
  // Milestones 3A, 3B, 3C: AI Interview Recording Endpoints
  // ============================================================

  @Post('sessions/:sessionId/recording')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Initialize recording and generate presigned R2 upload URL with explicit consent' })
  @ApiResponse({ status: 201, description: 'Recording initialized and presigned PUT upload URL returned' })
  @ApiResponse({ status: 400, description: 'Consent not granted or invalid payload' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 409, description: 'Session not in eligible status or already has completed recording' })
  async initializeRecording(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: InitializeAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.initializeRecording(actor, sessionId, dto);
  }

  @Post(':sessionId/recording')
  @HttpCode(HttpStatus.CREATED)
  async initializeRecordingAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: InitializeAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.initializeRecording(actor, sessionId, dto);
  }

  @Post('sessions/:sessionId/recording/upload-url')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue the presigned R2 PUT for the finished recording (exact size signed)' })
  @ApiResponse({ status: 200, description: 'Presigned PUT URL bound to the declared Content-Length and Content-Type' })
  @ApiResponse({ status: 400, description: 'Size or media type invalid' })
  async signRecordingUpload(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: SignAiInterviewRecordingUploadDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.signRecordingUpload(actor, sessionId, dto);
  }

  @Post(':sessionId/recording/upload-url')
  @HttpCode(HttpStatus.OK)
  async signRecordingUploadAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: SignAiInterviewRecordingUploadDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.signRecordingUpload(actor, sessionId, dto);
  }

  @Post('sessions/:sessionId/recording/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm completed direct R2 upload via HeadObject validation' })
  @ApiResponse({ status: 200, description: 'Recording verified and marked COMPLETED' })
  @ApiResponse({ status: 400, description: 'Recording object empty or oversized' })
  @ApiResponse({ status: 404, description: 'Session or R2 object not found' })
  @ApiResponse({ status: 409, description: 'Recording not in uploadable status' })
  async completeRecording(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: CompleteAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.completeRecording(actor, sessionId, dto);
  }

  @Post(':sessionId/recording/complete')
  @HttpCode(HttpStatus.OK)
  async completeRecordingAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: CompleteAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.completeRecording(actor, sessionId, dto);
  }

  @Get('sessions/:sessionId/recording')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get candidate recording metadata and short-lived signed playback URL' })
  @ApiResponse({ status: 200, description: 'Recording metadata and presigned playback URL returned' })
  @ApiResponse({ status: 404, description: 'Session or recording not found' })
  @ApiResponse({ status: 409, description: 'Recording has expired per retention policy' })
  async getRecording(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.getRecording(actor, sessionId);
  }

  @Get(':sessionId/recording')
  @HttpCode(HttpStatus.OK)
  async getRecordingAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.getRecording(actor, sessionId);
  }

  @Post('sessions/:sessionId/recording/abort')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Safely abort an in-progress or failed upload and cleanup storage' })
  @ApiResponse({ status: 200, description: 'Recording marked FAILED and orphaned objects deleted' })
  @ApiResponse({ status: 404, description: 'Session or recording not found' })
  @ApiResponse({ status: 409, description: 'Completed recordings cannot be aborted' })
  async abortRecording(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: AbortAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.abortRecording(actor, sessionId, dto);
  }

  @Post(':sessionId/recording/abort')
  @HttpCode(HttpStatus.OK)
  async abortRecordingAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Body() dto: AbortAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.abortRecording(actor, sessionId, dto);
  }

  @Delete('sessions/:sessionId/recording')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Explicitly delete a candidate recording from private R2 storage' })
  @ApiResponse({ status: 200, description: 'Recording purged from R2 and marked DELETED' })
  @ApiResponse({ status: 404, description: 'Session or recording not found' })
  async deleteRecording(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.deleteRecording(actor, sessionId);
  }

  @Delete(':sessionId/recording')
  @HttpCode(HttpStatus.OK)
  async deleteRecordingAlias(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    return this.recordingService.deleteRecording(actor, sessionId);
  }
}
