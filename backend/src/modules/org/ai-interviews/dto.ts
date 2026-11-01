// ============================================================
// ORGANISATION PORTAL — Recruiter AI interview campaigns (DTOs)
// ============================================================

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AiInterviewCampaignSource, AiInterviewCampaignStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  CAMPAIGN_DEFAULT_LINK_EXPIRY_DAYS,
  CAMPAIGN_DURATION_OPTIONS_SECONDS,
  CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS,
  CAMPAIGN_MAX_LINKS_PER_REQUEST,
  CAMPAIGN_MAX_LINK_EXPIRY_DAYS,
} from '../../candidate/ai-interview/candidate-ai-interview.constants';
import { PageQueryDto } from '../common/org-helpers';

export const CAMPAIGN_LINK_STATUSES = ['UNCLAIMED', 'CLAIMED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'] as const;
export type CampaignLinkStatus = (typeof CAMPAIGN_LINK_STATUSES)[number];

export class CreateAiInterviewCampaignDto {
  @ApiProperty({ example: 'Senior React Developer' })
  @IsString()
  title!: string;

  /** Length is checked in the service so the error can state the received length; never truncated. */
  @ApiProperty({ description: `Recruiter-pasted job description (max ${CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS} characters)` })
  @IsString()
  jobDescription!: string;

  @ApiProperty({ enum: CAMPAIGN_DURATION_OPTIONS_SECONDS, example: 1200 })
  @Type(() => Number)
  @IsInt()
  @IsIn([...CAMPAIGN_DURATION_OPTIONS_SECONDS])
  durationSeconds!: number;

  @ApiProperty({ minimum: 1, maximum: CAMPAIGN_MAX_LINKS_PER_REQUEST, example: 25 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CAMPAIGN_MAX_LINKS_PER_REQUEST)
  linkCount!: number;

  @ApiPropertyOptional({ minimum: 1, maximum: CAMPAIGN_MAX_LINK_EXPIRY_DAYS, default: CAMPAIGN_DEFAULT_LINK_EXPIRY_DAYS })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CAMPAIGN_MAX_LINK_EXPIRY_DAYS)
  linkExpiresInDays?: number;
}

export class AddCampaignLinksDto {
  @ApiProperty({ minimum: 1, maximum: CAMPAIGN_MAX_LINKS_PER_REQUEST })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CAMPAIGN_MAX_LINKS_PER_REQUEST)
  linkCount!: number;

  @ApiPropertyOptional({ minimum: 1, maximum: CAMPAIGN_MAX_LINK_EXPIRY_DAYS })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CAMPAIGN_MAX_LINK_EXPIRY_DAYS)
  linkExpiresInDays?: number;
}

export class CampaignListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(AiInterviewCampaignStatus)
  status?: AiInterviewCampaignStatus;

  @IsOptional()
  @IsEnum(AiInterviewCampaignSource)
  source?: AiInterviewCampaignSource;
}

export class CampaignLinkQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn([...CAMPAIGN_LINK_STATUSES])
  status?: CampaignLinkStatus;
}
