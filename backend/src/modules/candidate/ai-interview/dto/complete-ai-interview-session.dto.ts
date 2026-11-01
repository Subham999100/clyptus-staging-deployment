// ============================================================
// Clyptus Job Portal - Candidate Portal
// DTO: Complete AI Interview Session
// ============================================================

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { CompleteReason } from '../candidate-ai-interview.constants';

export class CompleteAiInterviewSessionDto {
  @ApiPropertyOptional({
    description: 'Reason for session completion. Candidates can voluntarily end an active interview anytime.',
    enum: CompleteReason,
    default: CompleteReason.VOLUNTARY,
  })
  @IsOptional()
  @IsEnum(CompleteReason, {
    message: 'reason must be one of VOLUNTARY, INTERRUPTED, or ABANDONED',
  })
  reason?: CompleteReason = CompleteReason.VOLUNTARY;
}
