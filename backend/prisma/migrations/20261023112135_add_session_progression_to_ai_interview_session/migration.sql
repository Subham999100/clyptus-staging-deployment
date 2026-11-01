-- AlterTable
ALTER TABLE "ai_interview_sessions" ADD COLUMN     "progressionVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sessionProgression" JSONB;
