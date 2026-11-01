-- CreateEnum
CREATE TYPE "AiInterviewRecordingStatus" AS ENUM ('INITIALIZED', 'UPLOADING', 'COMPLETED', 'FAILED', 'EXPIRED', 'DELETED');

-- CreateTable
CREATE TABLE "ai_interview_recordings" (
    "id" TEXT NOT NULL,
    "aiInterviewSessionId" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "durationSeconds" DOUBLE PRECISION,
    "status" "AiInterviewRecordingStatus" NOT NULL DEFAULT 'INITIALIZED',
    "r2Bucket" TEXT,
    "uploadUrlExpiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "consentGiven" BOOLEAN NOT NULL DEFAULT false,
    "consentVersion" TEXT,
    "consentGivenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_interview_recordings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_interview_recordings_aiInterviewSessionId_key" ON "ai_interview_recordings"("aiInterviewSessionId");

-- CreateIndex
CREATE INDEX "ai_interview_recordings_candidateProfileId_status_idx" ON "ai_interview_recordings"("candidateProfileId", "status");

-- CreateIndex
CREATE INDEX "ai_interview_recordings_status_expiresAt_idx" ON "ai_interview_recordings"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "ai_interview_recordings" ADD CONSTRAINT "ai_interview_recordings_aiInterviewSessionId_fkey" FOREIGN KEY ("aiInterviewSessionId") REFERENCES "ai_interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_recordings" ADD CONSTRAINT "ai_interview_recordings_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
