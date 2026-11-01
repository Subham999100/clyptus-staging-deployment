// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording DTOs
// Milestones 3A, 3B, 3C Data Transfer Objects
// ============================================================

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AiInterviewRecordingStatus } from '@prisma/client';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class InitializeAiInterviewRecordingDto {
  @ApiProperty({
    description: 'Explicit candidate consent for audio/video recording',
    example: true,
  })
  @IsBoolean()
  consentGiven: boolean;

  @ApiPropertyOptional({
    description: 'Consent policy version identifier',
    example: 'v1.0',
    default: 'v1.0',
  })
  @IsOptional()
  @IsString()
  consentVersion?: string;

  @ApiPropertyOptional({
    description: 'Declared browser recording MIME type (e.g. video/webm)',
    example: 'video/webm',
    default: 'video/webm',
  })
  @IsOptional()
  @IsString()
  mimeType?: string;

  @ApiPropertyOptional({
    description: 'Expected recording payload size in bytes',
    example: 25000000,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  expectedSizeBytes?: number;
}

export class SignAiInterviewRecordingUploadDto {
  @ApiProperty({
    description: 'Exact byte length of the recorded blob. Signed into the presigned PUT (Content-Length).',
    example: 25000000,
  })
  @IsInt()
  @Min(1)
  expectedSizeBytes: number;

  @ApiPropertyOptional({
    description: 'Exact Content-Type the browser will send with the PUT (defaults to the type declared at initialization)',
    example: 'video/webm;codecs=vp9,opus',
  })
  @IsOptional()
  @IsString()
  mimeType?: string;
}

export class CompleteAiInterviewRecordingDto {
  @ApiPropertyOptional({
    description: 'Recorded interview duration in seconds',
    example: 1195.5,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSeconds?: number;
}

export class AbortAiInterviewRecordingDto {
  @ApiPropertyOptional({
    description: 'Reason for aborting recording upload',
    example: 'Candidate cancelled upload before completion',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AiInterviewRecordingResponseDto {
  @ApiProperty({ description: 'Unique recording identifier' })
  id: string;

  @ApiProperty({ description: 'Associated AI interview session ID' })
  sessionId: string;

  @ApiProperty({
    enum: AiInterviewRecordingStatus,
    description: 'Current recording lifecycle status',
  })
  status: AiInterviewRecordingStatus;

  @ApiPropertyOptional({ description: 'Private R2 object key' })
  storageKey?: string | null;

  @ApiPropertyOptional({ description: 'Confirmed or declared MIME type' })
  mimeType?: string | null;

  @ApiPropertyOptional({ description: 'Confirmed file size in bytes' })
  sizeBytes?: number | null;

  @ApiPropertyOptional({ description: 'Recorded duration in seconds' })
  durationSeconds?: number | null;

  @ApiPropertyOptional({ description: 'Presigned upload URL (only present on initialization)' })
  uploadUrl?: string | null;

  @ApiPropertyOptional({ description: 'Presigned upload URL expiration timestamp' })
  uploadUrlExpiresAt?: Date | null;

  @ApiPropertyOptional({ description: 'Presigned playback URL for authorized streaming' })
  playbackUrl?: string | null;

  @ApiPropertyOptional({ description: 'Presigned playback URL lifetime in seconds' })
  playbackUrlExpiresInSeconds?: number | null;

  @ApiPropertyOptional({ description: 'Upload confirmation timestamp' })
  completedAt?: Date | null;

  @ApiPropertyOptional({ description: 'Retention expiration timestamp' })
  expiresAt?: Date | null;

  @ApiPropertyOptional({ description: 'Deletion timestamp' })
  deletedAt?: Date | null;

  @ApiProperty({ description: 'Whether explicit consent was granted' })
  consentGiven: boolean;

  @ApiPropertyOptional({ description: 'Consent policy version' })
  consentVersion?: string | null;

  @ApiPropertyOptional({ description: 'Consent timestamp' })
  consentGivenAt?: Date | null;

  @ApiPropertyOptional({ description: 'Failure reason if upload or validation failed' })
  failureReason?: string | null;

  @ApiProperty({ description: 'Creation timestamp' })
  createdAt: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updatedAt: Date;
}
