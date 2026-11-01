import { AiInterviewAnswerSubmissionStatus, AiInterviewSessionStatus } from '@prisma/client';
import { ActiveQuestionDetails } from '../candidate-ai-interview.constants';

export interface AcceptedAiInterviewAnswerDto {
  id: string;
  sessionId: string;
  questionId: string;
  submissionToken: string;
  status: AiInterviewAnswerSubmissionStatus;
  acceptedAt: Date;
  /** Current session status at response time (replays report the live state). */
  sessionStatus: AiInterviewSessionStatus | null;
  /** True when this response re-describes a previously accepted submission. */
  isReplay: boolean;
  nextQuestion: ActiveQuestionDetails | null;
  isInterviewSubmitted: boolean;
  message: string;
}

export interface AiInterviewAnswerSubmissionStatusDto {
  id: string;
  sessionId: string;
  questionId: string;
  submissionToken: string;
  status: AiInterviewAnswerSubmissionStatus;
  safeErrorCode: string | null;
  acceptedAt: Date;
  completedAt: Date | null;
}
