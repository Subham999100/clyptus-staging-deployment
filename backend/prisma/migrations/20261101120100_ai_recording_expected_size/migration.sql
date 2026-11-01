-- AI-05: size declared (and signed into the presigned PUT) when the upload URL is issued.
ALTER TABLE "ai_interview_recordings" ADD COLUMN IF NOT EXISTS "expectedSizeBytes" INTEGER;
