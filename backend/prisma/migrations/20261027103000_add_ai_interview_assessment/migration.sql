-- CreateEnum
CREATE TYPE "AiInterviewAssessmentStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE IF NOT EXISTS "ai_interview_assessments" (
    "id" TEXT NOT NULL,
    "aiInterviewSessionId" TEXT NOT NULL,
    "mode" "AiInterviewMode" NOT NULL,
    "status" "AiInterviewAssessmentStatus" NOT NULL DEFAULT 'COMPLETED',
    "overallScore" DOUBLE PRECISION NOT NULL,
    "summary" TEXT NOT NULL,
    "dimensions" JSONB NOT NULL,
    "strengths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "gaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recommendations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "questionAssessments" JSONB,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_interview_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ai_interview_assessments_aiInterviewSessionId_key" ON "ai_interview_assessments"("aiInterviewSessionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ai_interview_assessments_aiInterviewSessionId_idx" ON "ai_interview_assessments"("aiInterviewSessionId");

-- AddForeignKey
ALTER TABLE "ai_interview_assessments" ADD CONSTRAINT "ai_interview_assessments_aiInterviewSessionId_fkey" FOREIGN KEY ("aiInterviewSessionId") REFERENCES "ai_interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
