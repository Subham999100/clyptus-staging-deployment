-- DropForeignKey
ALTER TABLE "ai_interview_recordings" DROP CONSTRAINT "ai_interview_recordings_aiInterviewSessionId_fkey";

-- DropForeignKey
ALTER TABLE "ai_interview_recordings" DROP CONSTRAINT "ai_interview_recordings_candidateProfileId_fkey";

-- AddForeignKey
ALTER TABLE "ai_interview_recordings" ADD CONSTRAINT "ai_interview_recordings_aiInterviewSessionId_fkey" FOREIGN KEY ("aiInterviewSessionId") REFERENCES "ai_interview_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_recordings" ADD CONSTRAINT "ai_interview_recordings_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "candidate_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
