// ============================================================
// Clyptus Job Portal - AI Interview Campaign Links (candidate side)
// Public link preview and the atomic one-time claim that binds a link to a candidate account.
// Acceptance then goes through the existing invitation acceptance flow unchanged.
// ============================================================

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AiInterviewCampaign,
  AiInterviewCampaignStatus,
  AiInterviewInvitation,
  AiInterviewInvitationStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { OrgEventsService } from '../../org/common/org-events.service';
import { OrgContext } from '../../org/common/org-context';
import { OrgRole } from '../../org/common/org-permissions';
import { JobDescriptionSnapshot } from './candidate-ai-interview.constants';
import { hashInterviewLinkToken, isWellFormedInterviewLinkToken } from './ai-interview-link-token';

export type InterviewLinkUnavailableReason = 'EXPIRED' | 'REVOKED' | 'CLOSED' | 'ALREADY_CLAIMED' | 'ALREADY_USED';

export interface InterviewLinkPreview {
  title: string;
  organisationName: string | null;
  durationSeconds: number;
  expiresAt: Date;
  availability: 'AVAILABLE' | 'UNAVAILABLE';
  reason: InterviewLinkUnavailableReason | null;
}

export interface InterviewLinkClaimResponse {
  id: string;
  status: AiInterviewInvitationStatus;
  jobTitle: string;
  organisationName: string | null;
  selectedDurationSeconds: number;
  expiresAt: Date;
  createdAt: Date;
  respondedAt: Date | null;
  claimedAt: Date | null;
  aiInterviewSessionId: string | null;
}

const INVALID_LINK_MESSAGE = 'This interview link is invalid';

@Injectable()
export class CandidateAiInterviewLinkService {
  private readonly logger = new Logger(CandidateAiInterviewLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly events?: OrgEventsService,
  ) {}

  /**
   * Public, read-only preview for whoever holds the link. Exposes only the campaign title,
   * organisation, duration and availability: never the JD, other links, or candidate data.
   */
  async previewLink(token: string): Promise<InterviewLinkPreview> {
    const invitation = await this.findLinkInvitation(token);
    const campaign = invitation.campaign!;
    const reason = this.unavailableReason(invitation, campaign, new Date());

    return {
      title: campaign.title,
      organisationName: this.snapshotOf(invitation, campaign)?.organisationName ?? null,
      durationSeconds: invitation.selectedDurationSeconds,
      expiresAt: invitation.expiresAt,
      availability: reason ? 'UNAVAILABLE' : 'AVAILABLE',
      reason,
    };
  }

  /**
   * Binds an unclaimed link to the authenticated candidate with a single conditional update, so
   * of any number of concurrent claims exactly one succeeds. Idempotent for the candidate that
   * already holds the link. A partial unique index stops one candidate from holding two live
   * links of the same campaign (no retakes by claiming a second link).
   */
  async claimLink(actor: AuthenticatedUser, token: string): Promise<InterviewLinkClaimResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      include: { candidateProfile: true },
    });
    if (!user || user.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Candidate account record not found');
    }
    if (!user.candidateProfile) {
      throw new NotFoundException('Candidate profile not found. Please complete profile setup first.');
    }
    const profile = user.candidateProfile;

    const invitation = await this.findLinkInvitation(token);
    const campaign = invitation.campaign!;

    if (invitation.candidateProfileId === profile.id) {
      return this.formatClaim(invitation, campaign);
    }
    if (invitation.candidateProfileId) {
      throw new ConflictException('This interview link has already been claimed by another account');
    }

    const now = new Date();
    const reason = this.unavailableReason(invitation, campaign, now);
    if (reason) {
      if (reason === 'EXPIRED' && invitation.status === AiInterviewInvitationStatus.PENDING) {
        await this.prisma.aiInterviewInvitation.updateMany({
          where: { id: invitation.id, status: AiInterviewInvitationStatus.PENDING, expiresAt: { lte: now } },
          data: { status: AiInterviewInvitationStatus.EXPIRED, respondedAt: now },
        });
      }
      throw new ConflictException(this.unavailableMessage(reason));
    }

    let claimed: Prisma.BatchPayload;
    try {
      claimed = await this.prisma.aiInterviewInvitation.updateMany({
        where: {
          id: invitation.id,
          tokenHash: invitation.tokenHash,
          status: AiInterviewInvitationStatus.PENDING,
          candidateProfileId: null,
          expiresAt: { gt: now },
          campaign: { status: AiInterviewCampaignStatus.ACTIVE },
        },
        data: {
          candidateProfileId: profile.id,
          candidateEmail: user.email.trim().toLowerCase(),
          claimedAt: now,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(
          'You already have an interview link for this campaign. Each candidate can take this interview once.',
        );
      }
      throw err;
    }

    const current = await this.prisma.aiInterviewInvitation.findUnique({ where: { id: invitation.id } });
    if (claimed.count !== 1 || !current || current.candidateProfileId !== profile.id) {
      // Lost the race to another account, or the link was revoked/expired/closed concurrently.
      if (current?.candidateProfileId && current.candidateProfileId !== profile.id) {
        throw new ConflictException('This interview link has already been claimed by another account');
      }
      throw new ConflictException('This interview link is no longer available');
    }

    if (this.events) {
      const ctx: OrgContext = {
        organisationId: invitation.organisationId,
        organisationName: '',
        userId: actor.userId,
        role: UserRole.RECRUITER as OrgRole,
        permissions: [],
        email: actor.email,
        firstName: actor.firstName,
        lastName: actor.lastName,
      };
      await this.events.audit(ctx, 'AI_INTERVIEW_LINK_CLAIMED', 'AI_INTERVIEW_INVITATION', invitation.id, {
        campaignId: invitation.campaignId,
        linkNumber: invitation.linkNumber,
      });
    }
    this.logger.log(`Interview link ${invitation.id} claimed by candidateProfile ${profile.id}`);

    return this.formatClaim(current, campaign);
  }

  /** Resolves a token to its campaign link. Unknown or malformed tokens are indistinguishable (404). */
  private async findLinkInvitation(
    token: string,
  ): Promise<AiInterviewInvitation & { campaign: AiInterviewCampaign | null }> {
    if (!isWellFormedInterviewLinkToken(token)) {
      throw new NotFoundException(INVALID_LINK_MESSAGE);
    }
    const invitation = await this.prisma.aiInterviewInvitation.findUnique({
      where: { tokenHash: hashInterviewLinkToken(token) },
      include: { campaign: true },
    });
    if (!invitation || !invitation.campaign || invitation.campaign.organisationId !== invitation.organisationId) {
      throw new NotFoundException(INVALID_LINK_MESSAGE);
    }
    return invitation;
  }

  private unavailableReason(
    invitation: AiInterviewInvitation,
    campaign: AiInterviewCampaign,
    now: Date,
  ): InterviewLinkUnavailableReason | null {
    if (
      invitation.status === AiInterviewInvitationStatus.ACCEPTED ||
      invitation.status === AiInterviewInvitationStatus.DECLINED
    ) {
      return 'ALREADY_USED';
    }
    if (invitation.status === AiInterviewInvitationStatus.CANCELLED) return 'REVOKED';
    if (campaign.status !== AiInterviewCampaignStatus.ACTIVE) return 'CLOSED';
    if (invitation.status === AiInterviewInvitationStatus.EXPIRED || invitation.expiresAt <= now) return 'EXPIRED';
    if (invitation.candidateProfileId) return 'ALREADY_CLAIMED';
    return null;
  }

  private unavailableMessage(reason: InterviewLinkUnavailableReason): string {
    switch (reason) {
      case 'EXPIRED':
        return 'This interview link has expired';
      case 'REVOKED':
        return 'This interview link has been revoked by the recruiter';
      case 'CLOSED':
        return 'This interview campaign is closed';
      case 'ALREADY_CLAIMED':
        return 'This interview link has already been claimed by another account';
      case 'ALREADY_USED':
        return 'This interview link has already been used';
    }
  }

  /** Campaign links store no snapshot of their own; the campaign's frozen snapshot applies. */
  private snapshotOf(invitation: AiInterviewInvitation, campaign: AiInterviewCampaign): JobDescriptionSnapshot | null {
    return ((invitation.jobSnapshot ?? campaign.jobSnapshot) as unknown as JobDescriptionSnapshot | null) ?? null;
  }

  private formatClaim(invitation: AiInterviewInvitation, campaign: AiInterviewCampaign): InterviewLinkClaimResponse {
    return {
      id: invitation.id,
      status: invitation.status,
      jobTitle: campaign.title,
      organisationName: this.snapshotOf(invitation, campaign)?.organisationName ?? null,
      selectedDurationSeconds: invitation.selectedDurationSeconds,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      respondedAt: invitation.respondedAt,
      claimedAt: invitation.claimedAt,
      aiInterviewSessionId: invitation.aiInterviewSessionId,
    };
  }
}
