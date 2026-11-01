// ============================================================
// Clyptus Job Portal - Candidate Portal
// DTOs: Candidate AI Interview Invitations (Inbox, Accept, Decline)
// ============================================================

import { ApiPropertyOptional } from '@nestjs/swagger';
import { AiInterviewInvitationStatus, AiInterviewSessionStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { AiInterviewSessionResponse } from '../candidate-ai-interview.constants';

export class CandidateInvitationQueryDto {
  @ApiPropertyOptional({
    description: 'Filter invitations by status (e.g. PENDING)',
    enum: AiInterviewInvitationStatus,
  })
  @IsOptional()
  @IsEnum(AiInterviewInvitationStatus, {
    message: 'status must be a valid AiInterviewInvitationStatus',
  })
  status?: AiInterviewInvitationStatus;
}

export class DeclineAiInterviewInvitationDto {
  @ApiPropertyOptional({
    description: 'Optional reason for declining the invitation',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Decline reason cannot exceed 500 characters' })
  reason?: string;
}

export interface CandidateAiInterviewInvitationResponseDto {
  id: string;
  status: AiInterviewInvitationStatus;
  jobTitle: string;
  organisationName: string | null;
  selectedDurationSeconds: number;
  expiresAt: Date;
  createdAt: Date;
  respondedAt: Date | null;
  aiInterviewSessionId?: string | null;
  /** Status of the interview session once accepted (inbox listing only). */
  interviewStatus?: AiInterviewSessionStatus | null;
}

export interface AcceptAiInterviewInvitationResponseDto extends CandidateAiInterviewInvitationResponseDto {
  session: AiInterviewSessionResponse;
}
