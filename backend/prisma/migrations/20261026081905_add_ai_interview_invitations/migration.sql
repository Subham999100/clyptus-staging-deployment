-- CreateEnum
CREATE TYPE "AiInterviewInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ai_interview_invitations" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "candidateProfileId" TEXT,
    "candidateEmail" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "status" "AiInterviewInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "selectedDurationSeconds" INTEGER NOT NULL DEFAULT 1200,
    "jobSnapshot" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "aiInterviewSessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_interview_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_interview_invitations_aiInterviewSessionId_key" ON "ai_interview_invitations"("aiInterviewSessionId");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_organisationId_status_idx" ON "ai_interview_invitations"("organisationId", "status");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_candidateEmail_status_idx" ON "ai_interview_invitations"("candidateEmail", "status");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_candidateProfileId_status_idx" ON "ai_interview_invitations"("candidateProfileId", "status");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_applicationId_status_idx" ON "ai_interview_invitations"("applicationId", "status");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_expiresAt_idx" ON "ai_interview_invitations"("expiresAt");

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "candidate_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_aiInterviewSessionId_fkey" FOREIGN KEY ("aiInterviewSessionId") REFERENCES "ai_interview_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create partial unique index ensuring at most one pending invitation per application
CREATE UNIQUE INDEX "ai_interview_invitations_active_app_idx"
ON "ai_interview_invitations" ("applicationId")
WHERE "status" = 'PENDING';

-- Duration check constraint enforcing identical session boundaries (300s to 1500s / 5m to 25m)
ALTER TABLE "ai_interview_invitations"
ADD CONSTRAINT "ai_interview_invitations_duration_range"
CHECK ("selectedDurationSeconds" >= 300 AND "selectedDurationSeconds" <= 1500);

