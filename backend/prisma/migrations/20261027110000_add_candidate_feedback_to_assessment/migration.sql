-- AlterTable
ALTER TABLE "ai_interview_assessments" ADD COLUMN IF NOT EXISTS "candidate_feedback" JSONB;
