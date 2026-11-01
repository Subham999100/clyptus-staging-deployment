-- Durable answer receipts and recoverable transcription work for AI interviews.
CREATE TYPE "AiInterviewAnswerSubmissionStatus" AS ENUM (
  'RECEIVED',
  'PROCESSING',
  'COMPLETED',
  'FAILED'
);

CREATE TABLE "ai_interview_answer_submissions" (
  "id" TEXT NOT NULL,
  "aiInterviewSessionId" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "submissionToken" TEXT NOT NULL,
  "payloadSha256" CHAR(64) NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "status" "AiInterviewAnswerSubmissionStatus" NOT NULL DEFAULT 'RECEIVED',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseToken" TEXT,
  "leaseExpiresAt" TIMESTAMP(3),
  "safeErrorCode" TEXT,
  "audioExpiresAt" TIMESTAMP(3),
  "transcriptCiphertext" BYTEA,
  "transcriptIv" BYTEA,
  "transcriptAuthTag" BYTEA,
  "acceptedNextQuestionId" TEXT,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ai_interview_answer_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_interview_answer_submissions_size_check" CHECK ("sizeBytes" > 0)
);

CREATE UNIQUE INDEX "ai_interview_answer_submissions_storageKey_key"
  ON "ai_interview_answer_submissions"("storageKey");
CREATE UNIQUE INDEX "ai_interview_answer_submissions_session_token_key"
  ON "ai_interview_answer_submissions"("aiInterviewSessionId", "submissionToken");
CREATE INDEX "ai_interview_answer_submissions_status_nextAttemptAt_createdAt_idx"
  ON "ai_interview_answer_submissions"("status", "nextAttemptAt", "createdAt");
CREATE INDEX "ai_interview_answer_submissions_status_leaseExpiresAt_idx"
  ON "ai_interview_answer_submissions"("status", "leaseExpiresAt");
CREATE INDEX "ai_interview_answer_submissions_session_question_idx"
  ON "ai_interview_answer_submissions"("aiInterviewSessionId", "questionId");

ALTER TABLE "ai_interview_answer_submissions"
  ADD CONSTRAINT "ai_interview_answer_submissions_session_fkey"
  FOREIGN KEY ("aiInterviewSessionId") REFERENCES "ai_interview_sessions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
