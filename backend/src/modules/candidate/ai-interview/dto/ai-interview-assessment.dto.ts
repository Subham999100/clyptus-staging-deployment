// ============================================================
// Clyptus Job Portal - Candidate & Org AI Video Interview
// DTOs & Contracts: AI Interview Assessment (Prompt 1)
// ============================================================

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AiInterviewAssessmentStatus, AiInterviewMode } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * @deprecated Client-supplied answers are untrusted and ignored.
 * The assessment engine uses verified server-captured answer artifacts exclusively.
 */
export class CandidateAnswerInputDto {
  @ApiProperty({ description: 'ID of the question being answered (e.g., q_1)', deprecated: true })
  @IsString()
  @IsNotEmpty()
  questionId: string;

  @ApiPropertyOptional({ description: 'Original question prompt', deprecated: true })
  @IsString()
  @IsOptional()
  questionPrompt?: string;

  @ApiProperty({ description: 'Deprecated. Ignored by server to ensure answer integrity.', deprecated: true })
  @IsString()
  @IsNotEmpty()
  answerText: string;
}

export class AssessAiInterviewSessionDto {
  @ApiPropertyOptional({
    description:
      'DEPRECATED: Client-supplied answers are untrusted and ignored by the server. Assessment is grounded strictly in authoritative server-derived answer evidence.',
    type: [CandidateAnswerInputDto],
    deprecated: true,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CandidateAnswerInputDto)
  @IsOptional()
  answers?: CandidateAnswerInputDto[];
}

export class AssessmentDimensionsDto {
  @ApiProperty({ description: 'Relevance and responsiveness to the prompt (0-100)', example: 85 })
  @IsNumber()
  @Min(0)
  @Max(100)
  answerRelevance: number;

  @ApiProperty({ description: 'Technical correctness and concept accuracy (0-100)', example: 80 })
  @IsNumber()
  @Min(0)
  @Max(100)
  technicalAccuracy: number;

  @ApiProperty({ description: 'Clarity, depth, structure, and communication (0-100)', example: 88 })
  @IsNumber()
  @Min(0)
  @Max(100)
  explanationQuality: number;

  @ApiProperty({
    description: 'Alignment with claimed resume skills (RESUME_ONLY) or job benchmark (RECRUITER_L1) (0-100)',
    example: 82,
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  skillAlignment: number;
}

export class QuestionAssessmentDto {
  @ApiProperty({ description: 'Question ID', example: 'q_1' })
  questionId: string;

  @ApiProperty({ description: 'Question display order', example: 1 })
  order: number;

  @ApiProperty({ description: 'Category', example: 'TECHNICAL_CORE' })
  category: string;

  @ApiProperty({ description: 'Evaluated competency', example: 'PostgreSQL Query Optimization' })
  competency: string;

  @ApiProperty({ description: 'Weighted question score (0-100), computed server-side from dimension scores', example: 85 })
  score: number;

  @ApiProperty({ description: 'Specific technical feedback', example: 'Candidate demonstrated clear knowledge of EXPLAIN ANALYZE and composite indexing.' })
  feedback: string;

  @ApiPropertyOptional({
    description:
      'Rubric v2 only: per-dimension score with verbatim evidence validated against the answer transcript, or null with evidenceStatus NO_SUPPORTING_EVIDENCE. evidenceQuote is the first contiguous excerpt; evidenceExcerpts lists every verified excerpt separately (≤200 chars combined, never joined); evidenceAdjustments records server-side trimming. The two arrays are absent on assessments created before they existed. Absent on legacy assessments.',
  })
  dimensions?: Record<
    string,
    {
      score: number;
      evidenceQuote: string | null;
      evidenceExcerpts?: string[];
      evidenceAdjustments?: Array<'ELLIPSIS_TRIMMED' | 'SPLIT_AT_ELLIPSIS' | 'SHORTENED_AT_WORD_BOUNDARY'>;
      evidenceStatus: 'SUPPORTED' | 'NO_SUPPORTING_EVIDENCE';
    }
  >;
}

export class AiInterviewAssessmentResponseDto {
  @ApiProperty({ description: 'Assessment UUID' })
  id: string;

  @ApiProperty({ description: 'Interview session UUID' })
  sessionId: string;

  @ApiProperty({ enum: AiInterviewMode, description: 'Interview isolation mode' })
  mode: AiInterviewMode;

  @ApiProperty({ enum: AiInterviewAssessmentStatus, description: 'Assessment processing status' })
  status: AiInterviewAssessmentStatus;

  @ApiProperty({
    description: 'Overall score (0-100): mean of server-computed weighted question scores. Null if unavailable.',
    example: 84.5,
    nullable: true,
  })
  overallScore: number | null;

  @ApiProperty({ description: 'Professional executive summary of performance' })
  summary: string;

  @ApiProperty({
    description: 'Rubric version used to score this assessment; null for legacy assessments. Compare scores only within one version.',
    nullable: true,
    example: 'v2-anchored-weighted',
  })
  rubricVersion: string | null;

  @ApiProperty({ description: 'Dimension weights (%) totalling 100; null for legacy assessments', nullable: true })
  dimensionWeights: Record<string, number> | null;

  @ApiProperty({
    description:
      'Per-dimension mean scores (0-100). Rubric v2 keys: technicalCorrectness, relevance, depthOfUnderstanding, problemSolving, communicationClarity. Legacy rows return their stored keys. Missing values are null, never defaulted.',
  })
  dimensions: Record<string, number | null>;

  @ApiProperty({ description: 'Evidence-based technical strengths', type: [String] })
  strengths: string[];

  @ApiProperty({ description: 'Evidence-based technical gaps or missed trade-offs', type: [String] })
  gaps: string[];

  @ApiProperty({ description: 'Constructive recommendations for improvement', type: [String] })
  recommendations: string[];

  @ApiPropertyOptional({
    description: 'Per-question evaluation breakdown (does not store or expose raw answers)',
    type: [QuestionAssessmentDto],
  })
  questionAssessments?: QuestionAssessmentDto[];

  @ApiProperty({ description: 'Timestamp when evaluation was performed' })
  evaluatedAt: Date;

  @ApiProperty({ description: 'Timestamp when assessment record was created' })
  createdAt: Date;
}

export class CandidateImprovementQuestionFeedbackDto {
  @ApiProperty({ description: 'Question ID', example: 'q_1' })
  questionId: string;

  @ApiProperty({ description: 'Assessed competency', example: 'System Design & Scalability' })
  competency: string;

  @ApiProperty({
    description: 'Constructive coaching feedback for professional development',
    example: 'Deepen understanding of circuit breaker patterns and event-driven architectures.',
  })
  constructiveFeedback: string;
}

export class CandidateImprovementReportResponseDto {
  @ApiProperty({ description: 'Interview session UUID' })
  sessionId: string;

  @ApiProperty({ enum: AiInterviewMode, description: 'Interview mode' })
  mode: AiInterviewMode;

  @ApiProperty({ enum: AiInterviewAssessmentStatus, description: 'Assessment status' })
  status: AiInterviewAssessmentStatus;

  @ApiPropertyOptional({
    description: 'Constructive, growth-oriented summary highlighting demonstrated competencies and development areas',
    example: 'Strong problem-solving fundamentals demonstrated. Focus next on distributed transaction patterns.',
    nullable: true,
  })
  headlineSummary?: string | null;

  @ApiPropertyOptional({ description: 'Verified technical strengths observed during the interview', type: [String] })
  strengths?: string[];

  @ApiPropertyOptional({ description: 'Identified technical skills and topics to strengthen', type: [String] })
  skillsToImprove?: string[];

  @ApiPropertyOptional({ description: 'Actionable learning and preparation recommendations', type: [String] })
  learningRecommendations?: string[];

  @ApiPropertyOptional({ description: 'Recommended next steps for engineering preparation', type: [String] })
  nextSteps?: string[];

  @ApiPropertyOptional({
    description: 'Constructive per-question feedback without recruiter ranking scores',
    type: [CandidateImprovementQuestionFeedbackDto],
  })
  questionFeedback?: CandidateImprovementQuestionFeedbackDto[];

  @ApiPropertyOptional({ description: 'Timestamp when evaluation was performed', nullable: true })
  evaluatedAt?: Date | null;
}

export interface CandidateImprovementReportData {
  headlineSummary: string;
  strengths: string[];
  skillsToImprove: string[];
  learningRecommendations: string[];
  nextSteps: string[];
  questionFeedback: Array<{
    questionId: string;
    competency: string;
    constructiveFeedback: string;
  }>;
}

