// ============================================================
// Clyptus Job Portal - Platform Super Admin
// DTO: Update Organisation
// ============================================================

import {
  IsString,
  IsEmail,
  IsOptional,
  IsInt,
  Min,
  MaxLength,
  Matches,
} from 'class-validator';

export class UpdateOrganisationDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  domain?: string;

  @IsEmail()
  @IsOptional()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^(?:(?=(?:[^\d]*\d){7,15}[^\d]*$)[0-9+\s\-()]+)?$/, {
    message: 'Enter a valid phone number (7 to 15 digits).',
  })
  contactPhone?: string;

  @IsString()
  @IsOptional()
  tier?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  maxRecruiters?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  recruiterLimit?: number;

  @IsString()
  @IsOptional()
  industry?: string;

  @IsString()
  @IsOptional()
  companySize?: string;

  @IsString()
  @IsOptional()
  website?: string;
}
