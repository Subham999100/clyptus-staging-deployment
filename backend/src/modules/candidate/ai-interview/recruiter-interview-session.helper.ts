// ============================================================
// Clyptus Job Portal - Candidate & Org AI Video Interview
// Shared Helper: Recruiter-visible interview session resolution
// ============================================================

import {
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSession,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';

/**
 * Resolves the only interview a recruiter may see for an application: the session created by
 * the organisation's most recent ACCEPTED invitation, and only if it is a RECRUITER_L1 session
 * for that same application. Practice (RESUME_ONLY) sessions and sessions not created from an
 * invitation are never returned, regardless of creation order.
 *
 * Callers must already have verified the application belongs to the recruiter's organisation
 * and scope.
 */
export async function findRecruiterInterviewSession(
  db: PrismaService | Prisma.TransactionClient,
  organisationId: string,
  applicationId: string,
): Promise<AiInterviewSession | null> {
  const invitation = await db.aiInterviewInvitation.findFirst({
    where: {
      organisationId,
      applicationId,
      status: AiInterviewInvitationStatus.ACCEPTED,
      aiInterviewSessionId: { not: null },
    },
    orderBy: { createdAt: 'desc' },
    include: { aiInterviewSession: true },
  });

  const session = invitation?.aiInterviewSession ?? null;
  if (
    !session ||
    session.mode !== AiInterviewMode.RECRUITER_L1 ||
    session.applicationId !== applicationId
  ) {
    return null;
  }
  return session;
}

/**
 * Campaign counterpart of findRecruiterInterviewSession: the RECRUITER_L1 session created when
 * this invitation of this campaign was accepted. The invitation must belong to the organisation
 * and campaign; job-linked sessions must still match the invitation's application.
 */
export async function findCampaignInterviewSession(
  db: PrismaService | Prisma.TransactionClient,
  organisationId: string,
  campaignId: string,
  invitationId: string,
): Promise<AiInterviewSession | null> {
  const invitation = await db.aiInterviewInvitation.findFirst({
    where: {
      id: invitationId,
      organisationId,
      campaignId,
      status: AiInterviewInvitationStatus.ACCEPTED,
      aiInterviewSessionId: { not: null },
    },
    include: { aiInterviewSession: true },
  });

  const session = invitation?.aiInterviewSession ?? null;
  if (
    !session ||
    session.mode !== AiInterviewMode.RECRUITER_L1 ||
    !invitation ||
    !invitation.candidateProfileId ||
    session.candidateProfileId !== invitation.candidateProfileId ||
    session.applicationId !== invitation.applicationId ||
    (invitation.applicationId === null && (invitation.jobId !== null || session.jobId !== null))
  ) {
    return null;
  }
  return session;
}
