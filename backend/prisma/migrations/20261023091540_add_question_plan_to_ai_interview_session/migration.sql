-- AlterTable
ALTER TABLE "ai_interview_sessions" ADD COLUMN     "questionPlan" JSONB,
ADD COLUMN     "questionsPreparedAt" TIMESTAMP(3);
