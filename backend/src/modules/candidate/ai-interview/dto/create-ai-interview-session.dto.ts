// ============================================================
// Clyptus Job Portal - Candidate Portal
// DTO: Create AI Interview Session
// ============================================================

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import {
  AiInterviewMode,
  MAX_SESSION_DURATION_SECONDS,
  MIN_SESSION_DURATION_SECONDS,
} from '../candidate-ai-interview.constants';

export class CreateAiInterviewSessionDto {
  @ApiPropertyOptional({
    description: 'Interview mode: RESUME_ONLY (candidate practice using resume only) or RECRUITER_L1 (grounded in job snapshot). Defaults to RESUME_ONLY.',
    enum: AiInterviewMode,
    default: AiInterviewMode.RESUME_ONLY,
  })
  @IsOptional()
  @IsEnum(AiInterviewMode, {
    message: 'mode must be one of RESUME_ONLY or RECRUITER_L1',
  })
  mode?: AiInterviewMode = AiInterviewMode.RESUME_ONLY;

  @ApiPropertyOptional({ description: 'Optional Job ID to ground the interview (required for RECRUITER_L1)' })
  @IsOptional()
  @IsString()
  jobId?: string;

  @ApiPropertyOptional({ description: 'Optional Application ID associated with the interview' })
  @IsOptional()
  @IsString()
  applicationId?: string;

  @ApiPropertyOptional({
    description: 'Selected duration in seconds (300s to 1500s). Defaults to 1200s (20 minutes).',
    default: 1200,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'durationSeconds must be an integer' })
  @Min(MIN_SESSION_DURATION_SECONDS, {
    message: `Interview duration must be at least ${MIN_SESSION_DURATION_SECONDS} seconds (5 minutes)`,
  })
  @Max(MAX_SESSION_DURATION_SECONDS, {
    message: `Interview duration cannot exceed ${MAX_SESSION_DURATION_SECONDS} seconds (25 minutes)`,
  })
  durationSeconds?: number;
}
