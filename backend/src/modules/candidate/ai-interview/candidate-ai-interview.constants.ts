// ============================================================
// Clyptus Job Portal - Candidate Portal
// AI Video Interview Constants (Milestone 1: Session Foundation)
// ============================================================

export const DEFAULT_SESSION_DURATION_SECONDS = 1200; // 20 minutes
export const MIN_SESSION_DURATION_SECONDS = 300; // 5 minutes
export const MAX_SESSION_DURATION_SECONDS = 1500; // 25 minutes

// Recruiter AI interview campaigns (standalone JD + shareable links)
export const CAMPAIGN_TITLE_MIN_CHARS = 3;
export const CAMPAIGN_TITLE_MAX_CHARS = 200;
export const CAMPAIGN_JOB_DESCRIPTION_MIN_CHARS = 50;
/** Longer JDs are rejected, never truncated. */
export const CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS = 20000;
export const CAMPAIGN_DURATION_OPTIONS_SECONDS = [600, 900, 1200, 1500] as const;
export const CAMPAIGN_MAX_LINKS_PER_REQUEST = 500;
export const CAMPAIGN_MAX_LINKS_TOTAL = 2000;
export const CAMPAIGN_DEFAULT_LINK_EXPIRY_DAYS = 14;
export const CAMPAIGN_MAX_LINK_EXPIRY_DAYS = 90;
/**
 * @deprecated Candidates can now voluntarily complete sessions at any time during active interview.
 */
export const MIN_VOLUNTARY_COMPLETION_SECONDS = 0;
export const EXPIRY_GRACE_PERIOD_SECONDS = 30; // 30s grace window for network transmission

/**
 * Single source of truth for deadline expiry. A started session stays answerable until
 * deadlineAt + EXPIRY_GRACE_PERIOD_SECONDS so in-flight final answers are not lost; every
 * lazy expiry path and every answer acceptance path uses these helpers.
 */
export function isPastDeadlineWithGrace(
  deadlineAt: Date | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  return !!deadlineAt && nowMs >= deadlineAt.getTime() + EXPIRY_GRACE_PERIOD_SECONDS * 1000;
}

/** Sessions whose deadlineAt is at or before this instant are past deadline + grace. */
export function deadlineGraceCutoff(nowMs: number = Date.now()): Date {
  return new Date(nowMs - EXPIRY_GRACE_PERIOD_SECONDS * 1000);
}

export enum CompleteReason {
  VOLUNTARY = 'VOLUNTARY',
  INTERRUPTED = 'INTERRUPTED',
  ABANDONED = 'ABANDONED',
}

export { AiInterviewMode } from '@prisma/client';
export {
  buildJobDescriptionSnapshot,
  BuildSnapshotJobInput,
} from './job-snapshot.helper';

export interface JobDescriptionSnapshot {
  /** Null for standalone campaign interviews (recruiter-pasted JD, no posted job). */
  jobId: string | null;
  campaignId?: string | null;
  title: string;
  description: string;
  responsibilities?: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  experienceMin?: number | null;
  experienceMax?: number | null;
  employmentType?: string | null;
  organisationName?: string | null;
  snapshotTakenAt: string;
}

export interface AiInterviewSessionResponse {
  id: string;
  mode: import('@prisma/client').AiInterviewMode;
  status: string;
  selectedDurationSeconds: number;
  startedAt: Date | null;
  deadlineAt: Date | null;
  completedAt: Date | null;
  remainingSeconds: number;
  jobId: string | null;
  applicationId: string | null;
  createdAt: Date;
  questionsPreparedAt?: Date | null;
  questionCount?: number;
}

export enum QuestionCategory {
  TECHNICAL_CORE = 'TECHNICAL_CORE',
  EXPERIENCE_DEEP_DIVE = 'EXPERIENCE_DEEP_DIVE',
  PROBLEM_SOLVING = 'PROBLEM_SOLVING',
  ROLE_ALIGNMENT = 'ROLE_ALIGNMENT',
}

export interface PreparedQuestion {
  id: string;
  order: number;
  category: QuestionCategory;
  prompt: string;
  competency: string;
  groundingContext: string;
}

export interface PreparedQuestionPlan {
  sessionId: string;
  preparedAt: string;
  durationSeconds: number;
  targetQuestionCount: number;
  questions: PreparedQuestion[];
}

export interface PrepareQuestionsResponse {
  sessionId: string;
  status: string;
  questionsPreparedAt: Date;
  questionPlan: PreparedQuestionPlan;
}

export function calculateTargetQuestionCount(durationSeconds: number): number {
  if (durationSeconds <= 300) return 3;
  if (durationSeconds <= 600) return 4;
  if (durationSeconds <= 900) return 5;
  if (durationSeconds <= 1200) return 6;
  return 8;
}

/**
 * Bounded question generation: at most this many total provider calls per plan, one initial call
 * plus replacement calls for questions rejected as duplicates. Never loops.
 */
export const MAX_QUESTION_GENERATION_ATTEMPTS = 3;
/** Replacement attempts ask for a little more variety than the grounded first pass. */
export const QUESTION_RETRY_TEMPERATURE = 0.6;

/**
 * Smallest plan still acceptable when the profile (or job) cannot support `target` distinct
 * questions. A shorter honest interview is preferred to filler or repeats.
 */
export function minimumDistinctQuestionCount(targetCount: number): number {
  return Math.max(1, targetCount - 2);
}

// Milestone 3A: Voice Answers & Adaptive Follow-Up Constants
export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB strict limit
export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/wav',
  'audio/mp4',
  'audio/ogg',
  'audio/mpeg',
  'audio/x-m4a',
  'audio/aac',
];
export const MAX_FOLLOW_UPS_PER_QUESTION = 1;
export const MAX_ADDITIONAL_FOLLOW_UPS_GLOBAL = 2;
export const MIN_REMAINING_SECONDS_FOR_FOLLOW_UP = 120; // 2 minutes

export interface ActiveQuestionDetails {
  id: string;
  order: number;
  category: QuestionCategory;
  prompt: string;
  competency: string;
  groundingContext: string;
  isFollowUp: boolean;
  parentQuestionId: string | null;
}

export interface ProgressMetadata {
  currentQuestionIndex: number;
  totalRootQuestions: number;
  totalQuestionsAsked: number;
  maxQuestionCap: number;
  canRetry: boolean;
}

export interface CurrentQuestionResponse {
  sessionId: string;
  status: string;
  remainingSeconds: number;
  question: ActiveQuestionDetails | null;
  progress: ProgressMetadata;
  isFinished: boolean;
  message?: string;
}

export interface SubmitAnswerResponse {
  sessionId: string;
  status: string;
  remainingSeconds: number;
  retryAllowed?: boolean;
  activeQuestionId?: string | null;
  nextQuestion: ActiveQuestionDetails | null;
  isFinished: boolean;
  message: string;
}

export interface SpokenAnswerEvidenceArtifact {
  questionId: string;
  order: number;
  category: string;
  competency: string;
  prompt: string;
  isFollowUp?: boolean;
  parentQuestionId?: string | null;
  keyPoints: string[];
  limitations: string[];
  relevanceScore: number;
  accuracyScore: number;
  briefFeedback: string;
  capturedAt: string;
}

export const MAX_ASSESSMENT_ATTEMPTS = 3;

// ============================================================
// Assessment rubric (Milestone 1)
// The LLM scores each answer per dimension against anchored bands; the server validates
// evidence and computes every aggregate deterministically from these weights.
// ============================================================

export const ASSESSMENT_RUBRIC_VERSION = 'v2-anchored-weighted';

export const ASSESSMENT_DIMENSION_WEIGHTS = {
  technicalCorrectness: 30,
  relevance: 20,
  depthOfUnderstanding: 20,
  problemSolving: 15,
  communicationClarity: 15,
} as const;

export type AssessmentDimensionKey = keyof typeof ASSESSMENT_DIMENSION_WEIGHTS;

export const ASSESSMENT_DIMENSION_KEYS = Object.keys(
  ASSESSMENT_DIMENSION_WEIGHTS,
) as AssessmentDimensionKey[];

/** Anchored score bands shared by both interview modes. */
export const ASSESSMENT_SCORE_ANCHORS: ReadonlyArray<{ min: number; max: number; meaning: string }> = [
  { min: 0, max: 20, meaning: 'Incorrect, missing, or fundamentally inadequate evidence of the assessed competency' },
  { min: 21, max: 40, meaning: 'Limited understanding with substantial mistakes or missing reasoning' },
  { min: 41, max: 60, meaning: 'Partial understanding, with meaningful gaps' },
  { min: 61, max: 80, meaning: 'Good, mostly correct answer with supporting reasoning' },
  { min: 81, max: 100, meaning: 'Strong, accurate, relevant, well-supported answer demonstrating the required competency' },
];

/** Any dimension score above this band must cite a verbatim quote from the candidate's answer. */
export const EVIDENCE_REQUIRED_ABOVE_SCORE = 20;
export const MAX_EVIDENCE_QUOTE_CHARS = 200;
/** A quote the model split with ellipses is verified fragment by fragment (each verbatim, in order). */
export const MAX_EVIDENCE_FRAGMENTS = 3;
export const MIN_EVIDENCE_FRAGMENT_CHARS = 10;

export const MAX_ASSESSMENT_PROVIDER_ATTEMPTS = 3;
export const ASSESSMENT_RETRY_BASE_DELAY_MS = 1000;
export const ASSESSMENT_RETRY_MAX_DELAY_MS = 8000;
export const ASSESSMENT_MAX_OUTPUT_TOKENS = 8192;

export interface SessionProgressionState {
  currentQuestionId: string | null;
  completedQuestionIds: string[];
  followUpCounts: Record<string, number>;
  totalQuestionsAsked: number;
  maxQuestionCap: number;
  activeFollowUp?: ActiveQuestionDetails | null;
  lastSubmissionToken?: string | null;
  lastSubmissionOutcome?: SubmitAnswerResponse | null;
  answerArtifacts?: Record<string, SpokenAnswerEvidenceArtifact>;
  assessmentAttempts?: number;
}

export interface AdaptiveFollowUpDecision {
  needFollowUp: boolean;
  followUpPrompt?: string;
  competency?: string;
  reasoning?: string;
  evidence?: SpokenAnswerEvidenceArtifact;
}



