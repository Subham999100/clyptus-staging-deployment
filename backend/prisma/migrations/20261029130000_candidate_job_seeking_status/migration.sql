-- CreateEnum (idempotent)
DO $$ BEGIN
  CREATE TYPE "JobSeekingStatus" AS ENUM ('OPEN_TO_WORK', 'OPEN_TO_OPPORTUNITIES', 'NOT_LOOKING');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable
ALTER TABLE "candidate_profiles"
ADD COLUMN IF NOT EXISTS "jobSeekingStatus" "JobSeekingStatus" NOT NULL DEFAULT 'NOT_LOOKING';

-- Backfill: candidates already marked open to work keep that meaning
UPDATE "candidate_profiles" SET "jobSeekingStatus" = 'OPEN_TO_WORK' WHERE "openToWork" = true;
