// ============================================================
// Clyptus Job Portal - Candidate Portal
// DTOs: Direct Browser-to-R2 Presigned Upload & Confirmation
// ============================================================

import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class InitiateDirectUploadDto {
  @IsNotEmpty({ message: 'fileName is required' })
  @IsString({ message: 'fileName must be a string' })
  fileName: string;

  @IsNotEmpty({ message: 'contentType is required' })
  @IsString({ message: 'contentType must be a string' })
  contentType: string;

  @IsNotEmpty({ message: 'sizeBytes is required' })
  @IsNumber({}, { message: 'sizeBytes must be a number' })
  @IsPositive({ message: 'sizeBytes must be positive' })
  @Max(104857600, { message: 'sizeBytes cannot exceed 100 MB (104857600 bytes)' })
  sizeBytes: number;

  @IsOptional()
  @Transform(({ value }) => (value != null ? parseFloat(value) : undefined))
  @IsNumber({}, { message: 'durationSeconds must be a number' })
  @Min(30, { message: 'durationSeconds must be at least 30 seconds' })
  @Max(300, { message: 'durationSeconds cannot exceed 300 seconds (5 minutes)' })
  durationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => (value != null ? parseFloat(value) : undefined))
  @IsNumber({}, { message: 'clientDurationSeconds must be a number' })
  @Min(30, { message: 'clientDurationSeconds must be at least 30 seconds' })
  @Max(300, { message: 'clientDurationSeconds cannot exceed 300 seconds (5 minutes)' })
  clientDurationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === 1 || value === '1')
  @IsBoolean({ message: 'consent must be a boolean' })
  consent?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === 1 || value === '1')
  @IsBoolean({ message: 'consentGiven must be a boolean' })
  consentGiven?: boolean;
}

export class ConfirmDirectUploadDto {
  @IsNotEmpty({ message: 'uploadId is required' })
  @IsString({ message: 'uploadId must be a string' })
  uploadId: string;

  @IsNotEmpty({ message: 'storageKey is required' })
  @IsString({ message: 'storageKey must be a string' })
  storageKey: string;

  @IsOptional()
  @Transform(({ value }) => (value != null ? parseFloat(value) : undefined))
  @IsNumber({}, { message: 'durationSeconds must be a number' })
  @Min(30, { message: 'durationSeconds must be at least 30 seconds' })
  @Max(300, { message: 'durationSeconds cannot exceed 300 seconds (5 minutes)' })
  durationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => (value != null ? parseFloat(value) : undefined))
  @IsNumber({}, { message: 'clientDurationSeconds must be a number' })
  clientDurationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === 1 || value === '1')
  @IsBoolean({ message: 'consent must be a boolean' })
  consent?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === 1 || value === '1')
  @IsBoolean({ message: 'consentGiven must be a boolean' })
  consentGiven?: boolean;
}
