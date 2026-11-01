-- Optional read status for recruiter-to-candidate messages. Existing rows remain intact.
ALTER TABLE "candidate_messages" ADD COLUMN "readAt" TIMESTAMP(3);
