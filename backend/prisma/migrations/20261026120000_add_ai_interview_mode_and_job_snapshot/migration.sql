-- CreateEnum
CREATE TYPE "AiInterviewMode" AS ENUM ('RESUME_ONLY', 'RECRUITER_L1');

-- AlterTable
ALTER TABLE "ai_interview_sessions" ADD COLUMN "mode" "AiInterviewMode" NOT NULL DEFAULT 'RESUME_ONLY';
ALTER TABLE "ai_interview_sessions" ADD COLUMN "jobSnapshot" JSONB;
