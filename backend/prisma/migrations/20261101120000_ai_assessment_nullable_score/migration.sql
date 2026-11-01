-- AI-B1: a FAILED assessment must not masquerade as a score of 0.
-- Existing rows are intentionally left untouched; readers treat status FAILED as "no score".
ALTER TABLE "ai_interview_assessments" ALTER COLUMN "overallScore" DROP NOT NULL;
