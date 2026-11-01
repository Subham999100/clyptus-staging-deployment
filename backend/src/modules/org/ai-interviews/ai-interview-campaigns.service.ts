// ============================================================
// ORGANISATION PORTAL — Recruiter AI interview campaigns
// Standalone campaigns (recruiter-pasted JD, no posted job) and the job-linked campaigns that group
// existing application invitations. Every link is an AiInterviewInvitation, so claiming, acceptance,
// session creation, question generation and assessment all reuse the existing interview engine.
// ============================================================

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AiInterviewAssessmentStatus,
  AiInterviewCampaign,
  AiInterviewCampaignSource,
  AiInterviewCampaignStatus,
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSessionStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import {
  CAMPAIGN_DEFAULT_LINK_EXPIRY_DAYS,
  CAMPAIGN_DURATION_OPTIONS_SECONDS,
  CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS,
  CAMPAIGN_JOB_DESCRIPTION_MIN_CHARS,
  CAMPAIGN_MAX_LINKS_PER_REQUEST,
  CAMPAIGN_MAX_LINKS_TOTAL,
  CAMPAIGN_MAX_LINK_EXPIRY_DAYS,
  CAMPAIGN_TITLE_MAX_CHARS,
  CAMPAIGN_TITLE_MIN_CHARS,
  JobDescriptionSnapshot,
} from '../../candidate/ai-interview/candidate-ai-interview.constants';
import {
  decryptInterviewLinkToken,
  encryptInterviewLinkToken,
  generateInterviewLinkToken,
  hashInterviewLinkToken,
} from '../../candidate/ai-interview/ai-interview-link-token';
import { validateInterviewTranscriptEncryptionKey } from '../../candidate/ai-interview/ai-interview-transcript-crypto';
import { findCampaignInterviewSession } from '../../candidate/ai-interview/recruiter-interview-session.helper';
import { CandidateAiInterviewAssessmentService } from '../../candidate/ai-interview/candidate-ai-interview-assessment.service';
import { AiInterviewAssessmentResponseDto } from '../../candidate/ai-interview/dto/ai-interview-assessment.dto';
import { OrgContext, can } from '../common/org-context';
import { OrgEventsService } from '../common/org-events.service';
import { pageResult, paging } from '../common/org-helpers';
import {
  AddCampaignLinksDto,
  CampaignLinkQueryDto,
  CampaignLinkStatus,
  CampaignListQueryDto,
  CreateAiInterviewCampaignDto,
} from './dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const COMPLETED_INTERVIEW_STATUSES = [AiInterviewSessionStatus.COMPLETION_PENDING, AiInterviewSessionStatus.COMPLETED];

const CAMPAIGN_INCLUDE = {
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.AiInterviewCampaignInclude;
type CampaignWithCreator = Prisma.AiInterviewCampaignGetPayload<{ include: typeof CAMPAIGN_INCLUDE }>;

const CANDIDATE_INCLUDE = {
  candidateProfile: { select: { user: { select: { firstName: true, lastName: true, email: true } } } },
  application: { select: { candidate: { select: { firstName: true, lastName: true, email: true } } } },
} satisfies Prisma.AiInterviewInvitationInclude;
type InvitationWithCandidate = Prisma.AiInterviewInvitationGetPayload<{ include: typeof CANDIDATE_INCLUDE }>;

const RESULT_INCLUDE = {
  ...CANDIDATE_INCLUDE,
  aiInterviewSession: {
    select: {
      mode: true,
      status: true,
      completedAt: true,
      assessment: { select: { mode: true, status: true, overallScore: true } },
    },
  },
} satisfies Prisma.AiInterviewInvitationInclude;
type InvitationWithResult = Prisma.AiInterviewInvitationGetPayload<{ include: typeof RESULT_INCLUDE }>;

/** A pending invitation with no candidate yet: only standalone campaign links can be in this state. */
const UNCLAIMED_WHERE: Prisma.AiInterviewInvitationWhereInput = {
  status: AiInterviewInvitationStatus.PENDING,
  candidateProfileId: null,
  candidateEmail: null,
};
const BOUND_CANDIDATE_WHERE: Prisma.AiInterviewInvitationWhereInput = {
  OR: [{ candidateProfileId: { not: null } }, { candidateEmail: { not: null } }],
};

export interface CampaignCounts {
  links: number;
  unclaimed: number;
  claimed: number;
  accepted: number;
  declined: number;
  expired: number;
  revoked: number;
  interviewsCompleted: number;
  assessed: number;
}

export interface CampaignCandidate {
  name: string;
  email: string | null;
}

/** Campaigns visible to the caller: every campaign of the organisation, or own campaigns and visible jobs. */
export function campaignScope(ctx: OrgContext): Prisma.AiInterviewCampaignWhereInput {
  if (can(ctx, 'jobs.read.all')) return { organisationId: ctx.organisationId };
  return {
    organisationId: ctx.organisationId,
    OR: [
      { source: AiInterviewCampaignSource.STANDALONE, createdById: ctx.userId },
      {
        source: AiInterviewCampaignSource.JOB,
        job: { OR: [{ createdById: ctx.userId }, { assignments: { some: { userId: ctx.userId } } }] },
      },
    ],
  };
}

function linkStatusOf(invitation: {
  status: AiInterviewInvitationStatus;
  candidateProfileId: string | null;
  candidateEmail: string | null;
}): CampaignLinkStatus {
  switch (invitation.status) {
    case AiInterviewInvitationStatus.ACCEPTED:
      return 'ACCEPTED';
    case AiInterviewInvitationStatus.DECLINED:
      return 'DECLINED';
    case AiInterviewInvitationStatus.EXPIRED:
      return 'EXPIRED';
    case AiInterviewInvitationStatus.CANCELLED:
      return 'REVOKED';
    default:
      return invitation.candidateProfileId || invitation.candidateEmail ? 'CLAIMED' : 'UNCLAIMED';
  }
}

function linkStatusWhere(status: CampaignLinkStatus): Prisma.AiInterviewInvitationWhereInput {
  switch (status) {
    case 'UNCLAIMED':
      return UNCLAIMED_WHERE;
    case 'CLAIMED':
      return { status: AiInterviewInvitationStatus.PENDING, ...BOUND_CANDIDATE_WHERE };
    case 'ACCEPTED':
      return { status: AiInterviewInvitationStatus.ACCEPTED };
    case 'DECLINED':
      return { status: AiInterviewInvitationStatus.DECLINED };
    case 'EXPIRED':
      return { status: AiInterviewInvitationStatus.EXPIRED };
    case 'REVOKED':
      return { status: AiInterviewInvitationStatus.CANCELLED };
  }
}

function fullName(person: { firstName: string; lastName: string | null }): string {
  return `${person.firstName} ${person.lastName ?? ''}`.trim();
}

function candidateOf(invitation: InvitationWithCandidate): CampaignCandidate | null {
  const user = invitation.candidateProfile?.user;
  if (user) return { name: fullName(user), email: invitation.candidateEmail ?? user.email };
  const applicant = invitation.application?.candidate;
  if (applicant) return { name: fullName(applicant), email: applicant.email };
  if (invitation.candidateEmail) return { name: invitation.candidateEmail, email: invitation.candidateEmail };
  return null;
}

function snapshotOf(campaign: AiInterviewCampaign): JobDescriptionSnapshot {
  return campaign.jobSnapshot as unknown as JobDescriptionSnapshot;
}

/**
 * Groups job-linked invitations: returns the JOB campaign for (organisation, job), creating it on
 * first use. Runs outside the caller's transaction so a concurrent create (P2002) can be re-read.
 */
export async function findOrCreateJobCampaign(
  prisma: PrismaService,
  input: {
    organisationId: string;
    jobId: string;
    createdById: string;
    title: string;
    jobSnapshot: JobDescriptionSnapshot;
    durationSeconds: number;
  },
): Promise<string> {
  const where = { organisationId: input.organisationId, jobId: input.jobId, source: AiInterviewCampaignSource.JOB };
  const existing = await prisma.aiInterviewCampaign.findFirst({ where, select: { id: true } });
  if (existing) return existing.id;
  try {
    const created = await prisma.aiInterviewCampaign.create({
      data: {
        organisationId: input.organisationId,
        createdById: input.createdById,
        source: AiInterviewCampaignSource.JOB,
        jobId: input.jobId,
        title: input.title,
        jobSnapshot: input.jobSnapshot as unknown as Prisma.InputJsonValue,
        selectedDurationSeconds: input.durationSeconds,
      },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const raced = await prisma.aiInterviewCampaign.findFirst({ where, select: { id: true } });
      if (raced) return raced.id;
    }
    throw err;
  }
}

@Injectable()
export class AiInterviewCampaignsService {
  private readonly logger = new Logger(AiInterviewCampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: OrgEventsService,
    private readonly assessments: CandidateAiInterviewAssessmentService,
  ) {}

  // ---------------------------------------------------------------- reads

  async overview(ctx: OrgContext) {
    const scope = campaignScope(ctx);
    const inScope: Prisma.AiInterviewInvitationWhereInput = { campaign: { is: scope } };
    await this.expireStaleLinks(inScope);

    const [campaigns, activeCampaigns, links, claimedLinks, completedInterviews, assessedInterviews, recent] =
      await Promise.all([
        this.prisma.aiInterviewCampaign.count({ where: scope }),
        this.prisma.aiInterviewCampaign.count({ where: { AND: [scope, { status: AiInterviewCampaignStatus.ACTIVE }] } }),
        this.prisma.aiInterviewInvitation.count({ where: inScope }),
        this.prisma.aiInterviewInvitation.count({ where: { AND: [inScope, BOUND_CANDIDATE_WHERE] } }),
        this.prisma.aiInterviewInvitation.count({
          where: { AND: [inScope, { aiInterviewSession: { is: { status: { in: COMPLETED_INTERVIEW_STATUSES } } } }] },
        }),
        this.prisma.aiInterviewInvitation.count({
          where: {
            AND: [
              inScope,
              { aiInterviewSession: { is: { assessment: { is: { status: AiInterviewAssessmentStatus.COMPLETED } } } } },
            ],
          },
        }),
        this.prisma.aiInterviewCampaign.findMany({
          where: scope,
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: CAMPAIGN_INCLUDE,
        }),
      ]);

    const counts = await this.countsFor(recent.map((c) => c.id));
    return {
      totals: { campaigns, activeCampaigns, links, claimedLinks, completedInterviews, assessedInterviews },
      recentCampaigns: recent.map((c) => this.summary(c, counts.get(c.id)!)),
    };
  }

  async list(ctx: OrgContext, q: CampaignListQueryDto) {
    const { page, limit, skip } = paging(q);
    const search = q.search?.trim();
    const where: Prisma.AiInterviewCampaignWhereInput = {
      AND: [
        campaignScope(ctx),
        q.status ? { status: q.status } : {},
        q.source ? { source: q.source } : {},
        search ? { title: { contains: search, mode: 'insensitive' } } : {},
      ],
    };
    const [total, campaigns] = await Promise.all([
      this.prisma.aiInterviewCampaign.count({ where }),
      this.prisma.aiInterviewCampaign.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: CAMPAIGN_INCLUDE,
      }),
    ]);
    const ids = campaigns.map((c) => c.id);
    await this.expireStaleLinks({ campaignId: { in: ids } });
    const counts = await this.countsFor(ids);
    return pageResult(campaigns.map((c) => this.summary(c, counts.get(c.id)!)), total, page, limit);
  }

  async get(ctx: OrgContext, campaignId: string) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    await this.expireStaleLinks({ campaignId });
    const counts = await this.countsFor([campaignId]);
    return this.detail(campaign, counts.get(campaignId)!);
  }

  async listLinks(ctx: OrgContext, campaignId: string, q: CampaignLinkQueryDto) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    await this.expireStaleLinks({ campaignId });
    const { page, limit, skip } = paging(q);
    const where: Prisma.AiInterviewInvitationWhereInput = {
      AND: [{ campaignId, organisationId: ctx.organisationId }, q.status ? linkStatusWhere(q.status) : {}],
    };
    const [total, invitations] = await Promise.all([
      this.prisma.aiInterviewInvitation.count({ where }),
      this.prisma.aiInterviewInvitation.findMany({
        where,
        orderBy: [{ linkNumber: 'asc' }, { createdAt: 'asc' }],
        skip,
        take: limit,
        include: CANDIDATE_INCLUDE,
      }),
    ]);
    return pageResult(invitations.map((inv) => this.linkRow(inv, campaign)), total, page, limit);
  }

  async listCandidates(ctx: OrgContext, campaignId: string, q: CampaignLinkQueryDto) {
    await this.requireCampaign(ctx, campaignId);
    await this.expireStaleLinks({ campaignId });
    const { page, limit, skip } = paging(q);
    const search = q.search?.trim();
    const contains = { contains: search, mode: 'insensitive' as const };
    const personMatch = { OR: [{ firstName: contains }, { lastName: contains }, { email: contains }] };
    const where: Prisma.AiInterviewInvitationWhereInput = {
      AND: [
        { campaignId, organisationId: ctx.organisationId },
        BOUND_CANDIDATE_WHERE,
        q.status ? linkStatusWhere(q.status) : {},
        search
          ? {
              OR: [
                { candidateEmail: contains },
                { candidateProfile: { is: { user: { is: personMatch } } } },
                { application: { is: { candidate: { is: personMatch } } } },
              ],
            }
          : {},
      ],
    };
    const [total, invitations] = await Promise.all([
      this.prisma.aiInterviewInvitation.count({ where }),
      this.prisma.aiInterviewInvitation.findMany({
        where,
        orderBy: [{ linkNumber: 'asc' }, { createdAt: 'asc' }],
        skip,
        take: limit,
        include: RESULT_INCLUDE,
      }),
    ]);
    return pageResult(invitations.map((inv) => this.resultRow(inv)), total, page, limit);
  }

  /**
   * The full report of one candidate in one campaign. Only a COMPLETED assessment is presented;
   * transcripts are deleted after assessment, so answers appear only as validated evidence quotes.
   */
  async getCandidateReport(ctx: OrgContext, campaignId: string, invitationId: string) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    const invitation = await this.prisma.aiInterviewInvitation.findFirst({
      where: { AND: [{ id: invitationId, campaignId, organisationId: ctx.organisationId }, BOUND_CANDIDATE_WHERE] },
      include: CANDIDATE_INCLUDE,
    });
    if (!invitation) {
      throw new NotFoundException('Candidate not found in this interview campaign');
    }

    const session = await findCampaignInterviewSession(this.prisma, ctx.organisationId, campaignId, invitationId);
    let assessment: AiInterviewAssessmentResponseDto | null = null;
    let assessmentStatus: AiInterviewAssessmentStatus | null = null;
    if (session) {
      const stored = await this.prisma.aiInterviewAssessment.findUnique({
        where: { aiInterviewSessionId: session.id },
        select: { status: true },
      });
      assessmentStatus = stored?.status ?? null;
      assessment = await this.assessments.getCompletedRecruiterAssessmentForSession(session);
    }

    return {
      invitationId: invitation.id,
      campaignId,
      campaignTitle: campaign.title,
      candidate: candidateOf(invitation),
      linkStatus: linkStatusOf(invitation),
      interviewStatus: session?.status ?? 'NOT_STARTED',
      startedAt: session?.startedAt ?? null,
      completedAt: session?.completedAt ?? null,
      questions: session ? this.askedQuestions(session, assessment) : [],
      answersRetained: false as const,
      assessmentStatus,
      assessment,
    };
  }

  // ---------------------------------------------------------------- writes

  async create(ctx: OrgContext, dto: CreateAiInterviewCampaignDto) {
    const title = (dto.title ?? '').trim();
    if (title.length < CAMPAIGN_TITLE_MIN_CHARS || title.length > CAMPAIGN_TITLE_MAX_CHARS) {
      throw new BadRequestException(
        `Interview title must be between ${CAMPAIGN_TITLE_MIN_CHARS} and ${CAMPAIGN_TITLE_MAX_CHARS} characters.`,
      );
    }
    const jobDescription = (dto.jobDescription ?? '').trim();
    if (jobDescription.length > CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS) {
      throw new BadRequestException(
        `Job description must be at most ${CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS} characters (received ${jobDescription.length}).`,
      );
    }
    if (jobDescription.length < CAMPAIGN_JOB_DESCRIPTION_MIN_CHARS) {
      throw new BadRequestException(
        `Job description must be at least ${CAMPAIGN_JOB_DESCRIPTION_MIN_CHARS} characters.`,
      );
    }
    if (!(CAMPAIGN_DURATION_OPTIONS_SECONDS as readonly number[]).includes(dto.durationSeconds)) {
      throw new BadRequestException(
        `Interview duration must be one of ${CAMPAIGN_DURATION_OPTIONS_SECONDS.join(', ')} seconds.`,
      );
    }
    this.assertLinkCount(dto.linkCount);
    const expiryDays = this.resolveExpiryDays(dto.linkExpiresInDays);
    this.assertLinkEncryptionAvailable();

    const organisation = await this.prisma.organisation.findUnique({
      where: { id: ctx.organisationId },
      select: { name: true },
    });
    const campaignId = randomUUID();
    const snapshot: JobDescriptionSnapshot = {
      jobId: null,
      campaignId,
      title,
      description: jobDescription,
      responsibilities: null,
      requiredSkills: [],
      preferredSkills: [],
      experienceMin: null,
      experienceMax: null,
      employmentType: null,
      organisationName: organisation?.name ?? null,
      snapshotTakenAt: new Date().toISOString(),
    };

    const { campaign, links } = await this.prisma.$transaction(
      async (tx) => {
        const created = await tx.aiInterviewCampaign.create({
          data: {
            id: campaignId,
            organisationId: ctx.organisationId,
            createdById: ctx.userId,
            source: AiInterviewCampaignSource.STANDALONE,
            title,
            jobSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            selectedDurationSeconds: dto.durationSeconds,
            linkExpiresInDays: expiryDays,
          },
          include: CAMPAIGN_INCLUDE,
        });
        const generated = await this.insertLinks(tx, created, ctx.userId, dto.linkCount, expiryDays, 1);
        return { campaign: created, links: generated };
      },
      { timeout: 30_000 },
    );

    await this.events.audit(ctx, 'AI_INTERVIEW_CAMPAIGN_CREATED', 'AI_INTERVIEW_CAMPAIGN', campaign.id, {
      title,
      linkCount: links.length,
      durationSeconds: dto.durationSeconds,
      linkExpiresInDays: expiryDays,
      jobDescriptionLength: jobDescription.length,
    });

    const counts = await this.countsFor([campaign.id]);
    return { campaign: this.detail(campaign, counts.get(campaign.id)!), links };
  }

  async addLinks(ctx: OrgContext, campaignId: string, dto: AddCampaignLinksDto) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    if (campaign.source !== AiInterviewCampaignSource.STANDALONE) {
      throw new ConflictException(
        'Links can only be generated for standalone interview campaigns. Invite job applicants from their application.',
      );
    }
    this.assertLinkCount(dto.linkCount);
    const expiryDays = this.resolveExpiryDays(dto.linkExpiresInDays ?? campaign.linkExpiresInDays ?? undefined);
    this.assertLinkEncryptionAvailable();

    const links = await this.prisma.$transaction(
      async (tx) => {
        // Row lock: serialises link numbering per campaign and observes a concurrent close.
        const locked = await tx.aiInterviewCampaign.update({
          where: { id: campaign.id },
          data: { updatedAt: new Date() },
        });
        if (locked.status !== AiInterviewCampaignStatus.ACTIVE) {
          throw new ConflictException('This interview campaign is closed');
        }
        const existing = await tx.aiInterviewInvitation.aggregate({
          where: { campaignId: campaign.id },
          _count: { _all: true },
          _max: { linkNumber: true },
        });
        if (existing._count._all + dto.linkCount > CAMPAIGN_MAX_LINKS_TOTAL) {
          throw new BadRequestException(
            `A campaign can hold at most ${CAMPAIGN_MAX_LINKS_TOTAL} links (it has ${existing._count._all}).`,
          );
        }
        return this.insertLinks(
          tx,
          locked,
          ctx.userId,
          dto.linkCount,
          expiryDays,
          (existing._max.linkNumber ?? 0) + 1,
        );
      },
      { timeout: 30_000 },
    );

    await this.events.audit(ctx, 'AI_INTERVIEW_CAMPAIGN_LINKS_ADDED', 'AI_INTERVIEW_CAMPAIGN', campaign.id, {
      linkCount: links.length,
      linkExpiresInDays: expiryDays,
    });
    return { links };
  }

  /** Revokes an unclaimed or claimed (not yet accepted) link; accepted interviews are never undone. */
  async revokeLink(ctx: OrgContext, campaignId: string, invitationId: string) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    await this.expireStaleLinks({ campaignId });
    const invitation = await this.prisma.aiInterviewInvitation.findFirst({
      where: { id: invitationId, campaignId, organisationId: ctx.organisationId },
    });
    if (!invitation) {
      throw new NotFoundException('Interview link not found');
    }
    if (invitation.status !== AiInterviewInvitationStatus.PENDING) {
      throw new ConflictException(
        `Only unclaimed or claimed links can be revoked (current status: ${linkStatusOf(invitation)})`,
      );
    }

    const now = new Date();
    const updated = await this.prisma.aiInterviewInvitation.updateMany({
      where: { id: invitation.id, status: AiInterviewInvitationStatus.PENDING },
      data: { status: AiInterviewInvitationStatus.CANCELLED, cancelledAt: now },
    });
    if (updated.count !== 1) {
      throw new ConflictException('This link was accepted, declined or revoked in the meantime');
    }

    await this.events.audit(ctx, 'AI_INTERVIEW_LINK_REVOKED', 'AI_INTERVIEW_INVITATION', invitation.id, {
      campaignId,
      linkNumber: invitation.linkNumber,
      applicationId: invitation.applicationId,
    });

    const revoked = await this.prisma.aiInterviewInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
      include: CANDIDATE_INCLUDE,
    });
    return this.linkRow(revoked, campaign);
  }

  /** Closes a standalone campaign: no new claims or acceptances, and every pending link is revoked. */
  async close(ctx: OrgContext, campaignId: string) {
    const campaign = await this.requireCampaign(ctx, campaignId);
    if (campaign.source !== AiInterviewCampaignSource.STANDALONE) {
      throw new ConflictException(
        'Job-linked campaigns follow their job. Cancel individual invitations instead.',
      );
    }
    if (campaign.status === AiInterviewCampaignStatus.ACTIVE) {
      const now = new Date();
      const revoked = await this.prisma.$transaction(async (tx) => {
        await tx.aiInterviewCampaign.updateMany({
          where: { id: campaign.id, status: AiInterviewCampaignStatus.ACTIVE },
          data: { status: AiInterviewCampaignStatus.CLOSED, closedAt: now },
        });
        return tx.aiInterviewInvitation.updateMany({
          where: { campaignId: campaign.id, status: AiInterviewInvitationStatus.PENDING },
          data: { status: AiInterviewInvitationStatus.CANCELLED, cancelledAt: now },
        });
      });
      await this.events.audit(ctx, 'AI_INTERVIEW_CAMPAIGN_CLOSED', 'AI_INTERVIEW_CAMPAIGN', campaign.id, {
        revokedLinks: revoked.count,
      });
    }
    return this.get(ctx, campaignId);
  }

  // ---------------------------------------------------------------- helpers

  private async requireCampaign(ctx: OrgContext, campaignId: string): Promise<CampaignWithCreator> {
    const campaign = await this.prisma.aiInterviewCampaign.findFirst({
      where: { AND: [{ id: campaignId }, campaignScope(ctx)] },
      include: CAMPAIGN_INCLUDE,
    });
    if (!campaign) {
      throw new NotFoundException('Interview campaign not found');
    }
    return campaign;
  }

  /** Lazy expiry, matching the existing invitation flows (no background job needed). */
  private async expireStaleLinks(where: Prisma.AiInterviewInvitationWhereInput): Promise<void> {
    const now = new Date();
    await this.prisma.aiInterviewInvitation.updateMany({
      where: { AND: [where, { status: AiInterviewInvitationStatus.PENDING, expiresAt: { lte: now } }] },
      data: { status: AiInterviewInvitationStatus.EXPIRED, respondedAt: now },
    });
  }

  private assertLinkCount(linkCount: number): void {
    if (!Number.isInteger(linkCount) || linkCount < 1 || linkCount > CAMPAIGN_MAX_LINKS_PER_REQUEST) {
      throw new BadRequestException(`Number of links must be between 1 and ${CAMPAIGN_MAX_LINKS_PER_REQUEST}.`);
    }
  }

  private resolveExpiryDays(days: number | undefined): number {
    const resolved = days ?? CAMPAIGN_DEFAULT_LINK_EXPIRY_DAYS;
    if (!Number.isInteger(resolved) || resolved < 1 || resolved > CAMPAIGN_MAX_LINK_EXPIRY_DAYS) {
      throw new BadRequestException(`Link expiry must be between 1 and ${CAMPAIGN_MAX_LINK_EXPIRY_DAYS} days.`);
    }
    return resolved;
  }

  /** Fail before creating anything if the token encryption key is missing or invalid. */
  private assertLinkEncryptionAvailable(): void {
    try {
      validateInterviewTranscriptEncryptionKey();
    } catch {
      throw new ServiceUnavailableException('Interview link generation is not configured on the server');
    }
  }

  /** Creates N links in one statement. Each token is returned once here and stored hashed + encrypted. */
  private async insertLinks(
    tx: Prisma.TransactionClient,
    campaign: AiInterviewCampaign,
    invitedById: string,
    count: number,
    expiryDays: number,
    firstLinkNumber: number,
  ) {
    const expiresAt = new Date(Date.now() + expiryDays * DAY_MS);
    const links = Array.from({ length: count }, (_, index) => ({
      invitationId: randomUUID(),
      linkNumber: firstLinkNumber + index,
      token: generateInterviewLinkToken(),
    }));

    await tx.aiInterviewInvitation.createMany({
      data: links.map((link) => ({
        id: link.invitationId,
        organisationId: campaign.organisationId,
        campaignId: campaign.id,
        invitedById,
        status: AiInterviewInvitationStatus.PENDING,
        selectedDurationSeconds: campaign.selectedDurationSeconds,
        expiresAt,
        tokenHash: hashInterviewLinkToken(link.token),
        tokenCiphertext: encryptInterviewLinkToken(link.token),
        linkNumber: link.linkNumber,
      })),
    });

    this.logger.log(`Generated ${count} interview links for campaign ${campaign.id}`);
    return links.map((link) => ({ ...link, expiresAt, status: 'UNCLAIMED' as CampaignLinkStatus }));
  }

  private async countsFor(campaignIds: string[]): Promise<Map<string, CampaignCounts>> {
    const counts = new Map<string, CampaignCounts>(
      campaignIds.map((id) => [
        id,
        { links: 0, unclaimed: 0, claimed: 0, accepted: 0, declined: 0, expired: 0, revoked: 0, interviewsCompleted: 0, assessed: 0 },
      ]),
    );
    if (!campaignIds.length) return counts;

    const inCampaigns = { campaignId: { in: campaignIds } };
    const [byStatus, unclaimed, completed, assessed] = await Promise.all([
      this.prisma.aiInterviewInvitation.groupBy({ by: ['campaignId', 'status'], where: inCampaigns, _count: { _all: true } }),
      this.prisma.aiInterviewInvitation.groupBy({
        by: ['campaignId'],
        where: { ...inCampaigns, ...UNCLAIMED_WHERE },
        _count: { _all: true },
      }),
      this.prisma.aiInterviewInvitation.groupBy({
        by: ['campaignId'],
        where: { ...inCampaigns, aiInterviewSession: { is: { status: { in: COMPLETED_INTERVIEW_STATUSES } } } },
        _count: { _all: true },
      }),
      this.prisma.aiInterviewInvitation.groupBy({
        by: ['campaignId'],
        where: {
          ...inCampaigns,
          aiInterviewSession: { is: { assessment: { is: { status: AiInterviewAssessmentStatus.COMPLETED } } } },
        },
        _count: { _all: true },
      }),
    ]);

    for (const row of byStatus) {
      const entry = counts.get(row.campaignId!);
      if (!entry) continue;
      const n = row._count._all;
      entry.links += n;
      if (row.status === AiInterviewInvitationStatus.PENDING) entry.claimed += n;
      if (row.status === AiInterviewInvitationStatus.ACCEPTED) entry.accepted += n;
      if (row.status === AiInterviewInvitationStatus.DECLINED) entry.declined += n;
      if (row.status === AiInterviewInvitationStatus.EXPIRED) entry.expired += n;
      if (row.status === AiInterviewInvitationStatus.CANCELLED) entry.revoked += n;
    }
    for (const row of unclaimed) {
      const entry = counts.get(row.campaignId!);
      if (!entry) continue;
      entry.unclaimed = row._count._all;
      entry.claimed -= row._count._all; // pending = unclaimed + claimed
    }
    for (const row of completed) {
      const entry = counts.get(row.campaignId!);
      if (entry) entry.interviewsCompleted = row._count._all;
    }
    for (const row of assessed) {
      const entry = counts.get(row.campaignId!);
      if (entry) entry.assessed = row._count._all;
    }
    return counts;
  }

  private summary(campaign: CampaignWithCreator, counts: CampaignCounts) {
    return {
      id: campaign.id,
      title: campaign.title,
      source: campaign.source,
      jobId: campaign.jobId,
      status: campaign.status,
      selectedDurationSeconds: campaign.selectedDurationSeconds,
      linkExpiresInDays: campaign.linkExpiresInDays,
      createdAt: campaign.createdAt,
      closedAt: campaign.closedAt,
      createdBy: campaign.createdBy ? { id: campaign.createdBy.id, name: fullName(campaign.createdBy) } : null,
      counts,
    };
  }

  private detail(campaign: CampaignWithCreator, counts: CampaignCounts) {
    const snapshot = snapshotOf(campaign);
    return {
      ...this.summary(campaign, counts),
      organisationName: snapshot?.organisationName ?? null,
      jobDescription: snapshot?.description ?? '',
      jobDescriptionLength: snapshot?.description?.length ?? 0,
    };
  }

  private linkRow(invitation: InvitationWithCandidate, campaign: AiInterviewCampaign) {
    const status = linkStatusOf(invitation);
    // The token is only re-shown while it can still be used, and only for standalone links.
    const token =
      status === 'UNCLAIMED' && campaign.source === AiInterviewCampaignSource.STANDALONE
        ? decryptInterviewLinkToken(invitation.tokenCiphertext)
        : null;
    return {
      invitationId: invitation.id,
      linkNumber: invitation.linkNumber,
      status,
      token,
      expiresAt: invitation.expiresAt,
      claimedAt: invitation.claimedAt,
      createdAt: invitation.createdAt,
      candidate: candidateOf(invitation),
    };
  }

  private resultRow(invitation: InvitationWithResult) {
    const session = invitation.aiInterviewSession;
    const isRecruiterSession = session?.mode === AiInterviewMode.RECRUITER_L1;
    const assessment =
      isRecruiterSession && session?.assessment?.mode === AiInterviewMode.RECRUITER_L1
        ? session.assessment
        : null;
    const completed = assessment?.status === AiInterviewAssessmentStatus.COMPLETED;
    // Only COMPLETED assessments carry a score; FAILED (including legacy FAILED+0 rows) is never ranked.
    const rawScore = assessment?.overallScore;
    const score = completed && typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : null;
    return {
      invitationId: invitation.id,
      linkNumber: invitation.linkNumber,
      candidate: candidateOf(invitation),
      linkStatus: linkStatusOf(invitation),
      interviewStatus: isRecruiterSession ? session!.status : 'NOT_STARTED',
      claimedAt: invitation.claimedAt,
      completedAt: isRecruiterSession ? session!.completedAt : null,
      assessmentStatus: assessment?.status ?? null,
      overallScore: score,
      applicationId: invitation.applicationId,
      hasReport: completed,
    };
  }

  /** The questions actually asked: those assessed, else those the progression marked completed. */
  private askedQuestions(
    session: { questionPlan: Prisma.JsonValue; sessionProgression: Prisma.JsonValue },
    assessment: AiInterviewAssessmentResponseDto | null,
  ) {
    const plan = (session.questionPlan as { questions?: any[] } | null)?.questions ?? [];
    const progression = session.sessionProgression as { completedQuestionIds?: string[] } | null;
    const askedIds = new Set<string>(
      assessment?.questionAssessments?.length
        ? assessment.questionAssessments.map((q: any) => q.questionId)
        : progression?.completedQuestionIds ?? [],
    );
    return plan
      .filter((q) => q && typeof q.id === 'string' && askedIds.has(q.id))
      .map((q) => ({
        questionId: q.id as string,
        order: Number(q.order) || 0,
        category: String(q.category ?? ''),
        competency: String(q.competency ?? ''),
        prompt: String(q.prompt ?? ''),
      }))
      .sort((a, b) => a.order - b.order);
  }
}
