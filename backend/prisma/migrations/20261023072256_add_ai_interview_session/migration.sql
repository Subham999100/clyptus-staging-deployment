-- CreateEnum
CREATE TYPE "AiInterviewSessionStatus" AS ENUM ('READY', 'IN_PROGRESS', 'COMPLETION_PENDING', 'COMPLETED', 'EXPIRED', 'ABANDONED');

-- CreateTable
CREATE TABLE "ai_interview_sessions" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "jobId" TEXT,
    "applicationId" TEXT,
    "status" "AiInterviewSessionStatus" NOT NULL DEFAULT 'READY',
    "selectedDurationSeconds" INTEGER NOT NULL DEFAULT 1200,
    "startedAt" TIMESTAMP(3),
    "deadlineAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_interview_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_interview_sessions_candidateProfileId_status_idx" ON "ai_interview_sessions"("candidateProfileId", "status");

-- CreateIndex
CREATE INDEX "ai_interview_sessions_status_deadlineAt_idx" ON "ai_interview_sessions"("status", "deadlineAt");

-- CreateIndex
CREATE INDEX "ai_interview_sessions_jobId_idx" ON "ai_interview_sessions"("jobId");

-- CreateIndex
CREATE INDEX "ai_interview_sessions_applicationId_idx" ON "ai_interview_sessions"("applicationId");

-- AddForeignKey
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
