// ============================================================
// Clyptus Job Portal - Candidate Portal
// DTO: Submit AI Video Interview Voice Answer
// ============================================================

import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class SubmitAiInterviewAnswerDto {
  @ApiProperty({
    description: 'ID of the question being answered (must match current active question)',
    example: 'q_1',
  })
  @IsNotEmpty({ message: 'questionId is required' })
  @IsString({ message: 'questionId must be a string' })
  questionId: string;

  @ApiProperty({
    description: 'Unique client-generated idempotency token (UUID) for this submission turn',
    example: 'c2e28325-1e3c-4bb9-b3e1-ff26f1c7d23f',
  })
  @IsNotEmpty({ message: 'submissionToken is required' })
  @IsUUID('4', { message: 'submissionToken must be a valid UUID v4' })
  submissionToken: string;
}
