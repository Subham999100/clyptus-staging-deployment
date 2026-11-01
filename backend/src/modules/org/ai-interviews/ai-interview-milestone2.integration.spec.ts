import {
  AiInterviewAssessmentStatus,
  AiInterviewCampaignSource,
  AiInterviewCampaignStatus,
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSessionStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CandidateAiInterviewLinkService } from '../../candidate/ai-interview/candidate-ai-interview-link.service';
import { CandidateAiInterviewService } from '../../candidate/ai-interview/candidate-ai-interview.service';
import { QuestionCategory } from '../../candidate/ai-interview/candidate-ai-interview.constants';
import { AiInterviewCampaignsService } from './ai-interview-campaigns.service';

type Row = Record<string, any>;

/**
 * Stateful, disposable persistence adapter for the Milestone 2 workflow. It deliberately has no
 * network or DATABASE_URL access. Service methods still execute their real ownership, state,
 * snapshot, pagination, score, and report logic against these isolated rows.
 */
class IsolatedMilestoneStore {
  readonly organisation = { id: 'org-a', name: 'Clyptus Test Org' };
  readonly campaigns = new Map<string, Row>();
  readonly invitations = new Map<string, Row>();
  readonly sessions = new Map<string, Row>();
  readonly assessments = new Map<string, Row>();
  readonly users = new Map<string, Row>();

  constructor() {
    this.users.set('recruiter-a', {
      id: 'recruiter-a', role: UserRole.RECRUITER, email: 'recruiter@org-a.test',
      firstName: 'Rita', lastName: 'Recruiter', candidateProfile: null,
    });
    for (let n = 1; n <= 10; n += 1) {
      this.users.set(`candidate-${n}`, {
        id: `candidate-${n}`,
        role: UserRole.CANDIDATE,
        email: `candidate-${n}@test.invalid`,
        firstName: `Candidate`,
        lastName: String(n),
        isEmailVerified: true,
        candidateProfile: {
          id: `profile-${n}`,
          userId: `candidate-${n}`,
          headline: 'Backend engineer',
          skills: ['TypeScript', 'PostgreSQL'],
          experienceYears: 4,
          experience: [], projects: [], education: [], certifications: [], languages: ['English'],
          resumeText: 'Backend engineer with TypeScript and PostgreSQL experience.',
        },
      });
    }
  }

  private campaignFor(invitation: Row) {
    return invitation.campaignId ? this.campaigns.get(invitation.campaignId) ?? null : null;
  }

  private candidateProfileFor(invitation: Row) {
    const user = [...this.users.values()].find((candidate) => candidate.candidateProfile?.id === invitation.candidateProfileId);
    return user ? { ...user.candidateProfile, user } : null;
  }

  private sessionFor(invitation: Row) {
    const session = invitation.aiInterviewSessionId ? this.sessions.get(invitation.aiInterviewSessionId) ?? null : null;
    if (!session) return null;
    return { ...session, assessment: this.assessments.get(session.id) ?? null };
  }

  private invitationView(invitation: Row) {
    return {
      ...invitation,
      campaign: this.campaignFor(invitation),
      organisation: this.organisation,
      candidateProfile: this.candidateProfileFor(invitation),
      application: null,
      aiInterviewSession: this.sessionFor(invitation),
    };
  }

  private invitationMatches(invitation: Row, where: Row): boolean {
    if (where.id && invitation.id !== where.id) return false;
    if (where.organisationId && invitation.organisationId !== where.organisationId) return false;
    if (where.campaignId && typeof where.campaignId === 'string' && invitation.campaignId !== where.campaignId) return false;
    if (where.tokenHash && invitation.tokenHash !== where.tokenHash) return false;
    if (where.status && typeof where.status === 'string' && invitation.status !== where.status) return false;
    if (where.aiInterviewSessionId?.not === null && !invitation.aiInterviewSessionId) return false;
    if (where.candidateProfileId === null && invitation.candidateProfileId !== null) return false;
    if (where.expiresAt?.gt && invitation.expiresAt <= where.expiresAt.gt) return false;
    if (where.expiresAt?.lte && invitation.expiresAt > where.expiresAt.lte) return false;
    if (where.campaign?.status && this.campaignFor(invitation)?.status !== where.campaign.status) return false;
    return true;
  }

  private campaignMatches(campaign: Row, where: Row): boolean {
    const clauses = where.AND ?? [where];
    return clauses.every((clause: Row) => {
      if (clause.id && campaign.id !== clause.id) return false;
      if (clause.organisationId && campaign.organisationId !== clause.organisationId) return false;
      return true;
    });
  }

  readonly aiInterviewCampaign = {
    create: async ({ data }: Row) => {
      const creator = this.users.get(data.createdById)!;
      const campaign = {
        ...data,
        jobId: data.jobId ?? null,
        source: data.source ?? AiInterviewCampaignSource.STANDALONE,
        status: AiInterviewCampaignStatus.ACTIVE,
        closedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: { id: creator.id, firstName: creator.firstName, lastName: creator.lastName },
      };
      this.campaigns.set(campaign.id, campaign);
      return campaign;
    },
    findUnique: async ({ where }: Row) => this.campaigns.get(where.id) ?? null,
    findFirst: async ({ where }: Row) => [...this.campaigns.values()].find((row) => this.campaignMatches(row, where)) ?? null,
  };

  readonly aiInterviewInvitation = {
    createMany: async ({ data }: Row) => {
      for (const input of data) {
        this.invitations.set(input.id, {
          ...input,
          jobId: input.jobId ?? null,
          applicationId: input.applicationId ?? null,
          candidateProfileId: input.candidateProfileId ?? null,
          candidateEmail: input.candidateEmail ?? null,
          jobSnapshot: input.jobSnapshot ?? null,
          claimedAt: input.claimedAt ?? null,
          respondedAt: input.respondedAt ?? null,
          cancelledAt: input.cancelledAt ?? null,
          declineReason: input.declineReason ?? null,
          aiInterviewSessionId: input.aiInterviewSessionId ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      return { count: data.length };
    },
    findUnique: async ({ where }: Row) => {
      const row = where.id
        ? this.invitations.get(where.id)
        : [...this.invitations.values()].find((candidate) => candidate.tokenHash === where.tokenHash);
      return row ? this.invitationView(row) : null;
    },
    findUniqueOrThrow: async ({ where }: Row) => {
      const row = this.invitations.get(where.id);
      if (!row) throw new Error('missing invitation');
      return this.invitationView(row);
    },
    findFirst: async ({ where }: Row) => {
      const clauses = where.AND ?? [where];
      const row = [...this.invitations.values()].find((candidate) =>
        clauses.every((clause: Row) => this.invitationMatches(candidate, clause)),
      );
      return row ? this.invitationView(row) : null;
    },
    findMany: async ({ where, skip = 0, take = 100 }: Row) => {
      const clauses = where.AND ?? [where];
      const requireBound = clauses.some((clause: Row) => Array.isArray(clause.OR));
      return [...this.invitations.values()]
        .filter((candidate) => clauses.every((clause: Row) => this.invitationMatches(candidate, clause)))
        .filter((candidate) => !requireBound || candidate.candidateProfileId || candidate.candidateEmail)
        .sort((a, b) => (a.linkNumber ?? 0) - (b.linkNumber ?? 0))
        .slice(skip, skip + take)
        .map((candidate) => this.invitationView(candidate));
    },
    count: async ({ where }: Row) => {
      const clauses = where.AND ?? [where];
      const requireBound = clauses.some((clause: Row) => Array.isArray(clause.OR));
      return [...this.invitations.values()].filter((candidate) =>
        clauses.every((clause: Row) => this.invitationMatches(candidate, clause)) &&
        (!requireBound || candidate.candidateProfileId || candidate.candidateEmail),
      ).length;
    },
    update: async ({ where, data }: Row) => {
      const row = this.invitations.get(where.id)!;
      Object.assign(row, data, { updatedAt: new Date() });
      return this.invitationView(row);
    },
    updateMany: async ({ where, data }: Row) => {
      const clauses = where.AND ?? [where];
      const matches = [...this.invitations.values()].filter((row) =>
        clauses.every((clause: Row) => this.invitationMatches(row, clause)),
      );
      // Mirrors the campaign/candidate partial unique index used to prevent a candidate claiming
      // a second live link in the same campaign.
      if (data.candidateProfileId) {
        const target = matches[0];
        const duplicate = target && [...this.invitations.values()].some((row) =>
          row.id !== target.id && row.campaignId === target.campaignId &&
          row.candidateProfileId === data.candidateProfileId &&
          [AiInterviewInvitationStatus.PENDING, AiInterviewInvitationStatus.ACCEPTED].includes(row.status),
        );
        if (duplicate) return { count: 0 };
      }
      for (const row of matches) Object.assign(row, data, { updatedAt: new Date() });
      return { count: matches.length };
    },
    groupBy: async ({ by, where }: Row) => {
      let rows = [...this.invitations.values()].filter((row) => {
        const ids = where.campaignId?.in;
        return !ids || ids.includes(row.campaignId);
      });
      if (where.status) rows = rows.filter((row) => row.status === where.status);
      if (where.candidateProfileId === null) rows = rows.filter((row) => row.candidateProfileId === null);
      if (where.candidateEmail === null) rows = rows.filter((row) => row.candidateEmail === null);
      if (where.aiInterviewSession?.is?.status) {
        const statuses = where.aiInterviewSession.is.status.in;
        rows = rows.filter((row) => statuses.includes((this.sessionFor(row) as Row | null)?.status));
      }
      if (where.aiInterviewSession?.is?.assessment) {
        const wanted = where.aiInterviewSession.is.assessment.is.status;
        rows = rows.filter((row) => this.sessionFor(row)?.assessment?.status === wanted);
      }
      const groups = new Map<string, Row>();
      for (const row of rows) {
        const key = by.map((field: string) => row[field]).join('|');
        const current = groups.get(key) ?? Object.fromEntries(by.map((field: string) => [field, row[field]]));
        current._count = { _all: (current._count?._all ?? 0) + 1 };
        groups.set(key, current);
      }
      return [...groups.values()];
    },
  };

  readonly aiInterviewSession = {
    findUnique: async ({ where }: Row) => this.sessions.get(where.id) ?? null,
    findFirst: async ({ where }: Row) => [...this.sessions.values()].find((row) =>
      row.candidateProfileId === where.candidateProfileId &&
      (!where.status?.in || where.status.in.includes(row.status)),
    ) ?? null,
    create: async ({ data }: Row) => {
      const now = new Date();
      const row = {
        id: randomUUID(), ...data,
        startedAt: null, deadlineAt: null, completedAt: null,
        questionPlan: null, questionsPreparedAt: null,
        sessionProgression: null, progressionVersion: 0,
        createdAt: now, updatedAt: now,
      };
      this.sessions.set(row.id, row);
      return row;
    },
    updateMany: async ({ where, data }: Row) => {
      const rows = [...this.sessions.values()].filter((row) => {
        if (where.id && row.id !== where.id) return false;
        if (where.candidateProfileId && row.candidateProfileId !== where.candidateProfileId) return false;
        if (typeof where.status === 'string' && row.status !== where.status) return false;
        if (where.status?.in && !where.status.in.includes(row.status)) return false;
        if (where.questionPlan?.equals === Prisma.DbNull && row.questionPlan !== null) return false;
        return true;
      });
      for (const row of rows) Object.assign(row, data, { updatedAt: new Date() });
      return { count: rows.length };
    },
  };

  readonly aiInterviewAssessment = {
    findUnique: async ({ where }: Row) => this.assessments.get(where.aiInterviewSessionId) ?? null,
  };
  readonly application = { findUnique: async () => null };
  readonly job = { findUnique: async () => null };

  readonly prisma = {
    organisation: { findUnique: async () => ({ name: this.organisation.name }) },
    user: { findUnique: async ({ where }: Row) => this.users.get(where.id) ?? null },
    aiInterviewCampaign: this.aiInterviewCampaign,
    aiInterviewInvitation: this.aiInterviewInvitation,
    aiInterviewSession: this.aiInterviewSession,
    aiInterviewAssessment: this.aiInterviewAssessment,
    application: this.application,
    job: this.job,
    $transaction: async (work: any) => work(this.prisma),
  } as any;
}

describe('Milestone 2 final integration (isolated stateful services)', () => {
  const originalKey = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
  const recruiterContext: any = {
    userId: 'recruiter-a', organisationId: 'org-a', organisationName: 'Clyptus Test Org',
    role: UserRole.RECRUITER,
    permissions: ['jobs.read.all', 'interviews.read', 'interviews.schedule'],
    email: 'recruiter@org-a.test', firstName: 'Rita', lastName: 'Recruiter',
  };
  const customJd = [
    'Build a multi-tenant TypeScript and PostgreSQL recruiting platform.',
    'Design secure APIs, concurrency controls, audit trails, and reliable background jobs.',
    'Explain database isolation, idempotency, testing strategy, and observability trade-offs.',
  ].join('\n');

  let store: IsolatedMilestoneStore;
  let campaignService: AiInterviewCampaignsService;
  let linkService: CandidateAiInterviewLinkService;
  let candidateService: CandidateAiInterviewService;
  let campaignId: string;
  let generatedLinks: Row[];
  const jobContextCalls: Row[] = [];

  const actor = (n: number) => ({
    userId: `candidate-${n}`, role: UserRole.CANDIDATE,
    email: `candidate-${n}@test.invalid`, firstName: 'Candidate', lastName: String(n),
  } as any);

  beforeAll(async () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 23).toString('base64');
    store = new IsolatedMilestoneStore();
    const assessmentReader = {
      getCompletedRecruiterAssessmentForSession: jest.fn(async (session: Row) => {
        const assessment = store.assessments.get(session.id);
        return assessment?.status === AiInterviewAssessmentStatus.COMPLETED ? assessment : null;
      }),
    };
    campaignService = new AiInterviewCampaignsService(
      store.prisma,
      { audit: jest.fn().mockResolvedValue(undefined) } as any,
      assessmentReader as any,
    );
    linkService = new CandidateAiInterviewLinkService(store.prisma);
    const aiMock = {
      generateJobOnlyQuestionPlan: jest.fn(async (sessionId: string, durationSeconds: number, context: Row) => {
        jobContextCalls.push(context);
        return {
          sessionId,
          preparedAt: new Date().toISOString(),
          durationSeconds,
          targetQuestionCount: 2,
          questions: [
            { id: 'q1', order: 1, category: QuestionCategory.TECHNICAL_CORE, prompt: 'How would you enforce tenant isolation?', competency: 'Application security', groundingContext: context.description },
            { id: 'q2', order: 2, category: QuestionCategory.PROBLEM_SOLVING, prompt: 'How would you make claims atomic?', competency: 'Concurrency', groundingContext: context.description },
          ],
        };
      }),
      generateResumeOnlyQuestionPlan: jest.fn(),
    };
    candidateService = new CandidateAiInterviewService(store.prisma, aiMock as any, {} as any);

    const created = await campaignService.create(recruiterContext, {
      title: 'Senior Platform Engineer', jobDescription: customJd,
      durationSeconds: 1200, linkCount: 10, linkExpiresInDays: 7,
    });
    campaignId = created.campaign.id;
    generatedLinks = created.links;
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    else process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = originalKey;
  });

  it('creates one standalone campaign with 10 unique links and one frozen JD', () => {
    const campaign = store.campaigns.get(campaignId)!;
    expect(campaign.source).toBe(AiInterviewCampaignSource.STANDALONE);
    expect(campaign.jobId).toBeNull();
    expect(campaign.jobSnapshot.description).toBe(customJd);
    expect(generatedLinks).toHaveLength(10);
    expect(new Set(generatedLinks.map((link) => link.token)).size).toBe(10);
    expect([...store.invitations.values()]).toHaveLength(10);
    expect([...store.invitations.values()].every((link) => link.campaignId === campaignId)).toBe(true);
    expect([...store.invitations.values()].every((link) => link.jobSnapshot === null)).toBe(true);
  });

  it('blocks unauthorized, duplicate-token, and second-live-link claims, then binds all 10 slots', async () => {
    await expect(linkService.claimLink({ userId: 'recruiter-a', role: UserRole.RECRUITER } as any, generatedLinks[0].token))
      .rejects.toBeInstanceOf(UnauthorizedException);

    await linkService.claimLink(actor(1), generatedLinks[0].token);
    await expect(linkService.claimLink(actor(2), generatedLinks[0].token)).rejects.toBeInstanceOf(ConflictException);
    await expect(linkService.claimLink(actor(1), generatedLinks[1].token)).rejects.toBeInstanceOf(ConflictException);

    for (let n = 2; n <= 10; n += 1) {
      await linkService.claimLink(actor(n), generatedLinks[n - 1].token);
    }
    expect([...store.invitations.values()].filter((link) => link.candidateProfileId)).toHaveLength(10);
    expect(new Set([...store.invitations.values()].map((link) => link.candidateProfileId)).size).toBe(10);
  });

  it('accepts three claimed invitations and creates candidate-bound standalone recruiter sessions', async () => {
    for (let n = 1; n <= 3; n += 1) {
      const accepted = await candidateService.acceptInvitation(actor(n), generatedLinks[n - 1].invitationId);
      const session = store.sessions.get(accepted.aiInterviewSessionId)!;
      expect(session.mode).toBe(AiInterviewMode.RECRUITER_L1);
      expect(session.candidateProfileId).toBe(`profile-${n}`);
      expect(session.jobId).toBeNull();
      expect(session.applicationId).toBeNull();
      expect(session.jobSnapshot.description).toBe(customJd);
    }
    await expect(candidateService.acceptInvitation(actor(2), generatedLinks[0].invitationId))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('passes the exact frozen campaign JD into question generation', async () => {
    for (let n = 1; n <= 2; n += 1) {
      const invitation = store.invitations.get(generatedLinks[n - 1].invitationId)!;
      await candidateService.prepareQuestions(actor(n), invitation.aiInterviewSessionId);
    }
    expect(jobContextCalls).toHaveLength(2);
    expect(jobContextCalls.every((context) => context.description === customJd)).toBe(true);
    expect(jobContextCalls.every((context) => context.title === 'Senior Platform Engineer')).toBe(true);
  });

  it('exposes all 10 slots and returns candidate-specific scores and retained evidence', async () => {
    const completed = [
      { candidate: 1, score: 91, quote: 'I would scope every query by organisation id.' },
      { candidate: 2, score: 78, quote: 'I would use a conditional update inside a transaction.' },
    ];
    for (const item of completed) {
      const invitation = store.invitations.get(generatedLinks[item.candidate - 1].invitationId)!;
      const session = store.sessions.get(invitation.aiInterviewSessionId)!;
      if (!session.questionPlan) await candidateService.prepareQuestions(actor(item.candidate), session.id);
      Object.assign(session, {
        status: AiInterviewSessionStatus.COMPLETED,
        startedAt: new Date('2026-10-28T10:00:00.000Z'),
        completedAt: new Date('2026-10-28T10:20:00.000Z'),
        sessionProgression: { currentQuestionId: null, completedQuestionIds: ['q1', 'q2'], totalQuestionsAsked: 2 },
      });
      store.assessments.set(session.id, {
        id: `assessment-${item.candidate}`,
        sessionId: session.id,
        aiInterviewSessionId: session.id,
        mode: AiInterviewMode.RECRUITER_L1,
        status: AiInterviewAssessmentStatus.COMPLETED,
        overallScore: item.score,
        summary: `Actual mocked assessment for candidate ${item.candidate}`,
        rubricVersion: 'v2-anchored-weighted',
        dimensionWeights: { technicalCorrectness: 30, relevance: 20, depthOfUnderstanding: 20, problemSolving: 15, communicationClarity: 15 },
        dimensions: { technicalCorrectness: item.score, relevance: item.score, depthOfUnderstanding: item.score, problemSolving: item.score, communicationClarity: item.score },
        strengths: ['Tenant-aware design'], gaps: ['More failure-mode detail'], recommendations: ['Add concurrency tests'],
        questionAssessments: [{
          questionId: 'q1', order: 1, category: 'TECHNICAL_CORE', competency: 'Application security', score: item.score,
          feedback: 'Grounded in the retained answer evidence.',
          dimensions: { technicalCorrectness: { score: item.score, evidenceQuote: item.quote, evidenceExcerpts: [item.quote], evidenceStatus: 'SUPPORTED' } },
        }],
        evaluatedAt: new Date(), createdAt: new Date(),
      });
    }

    const links = await campaignService.listLinks(recruiterContext, campaignId, { page: 1, limit: 20 });
    const candidates = await campaignService.listCandidates(recruiterContext, campaignId, { page: 1, limit: 20 });
    expect(links.meta.total).toBe(10);
    expect(links.data).toHaveLength(10);
    expect(candidates.meta.total).toBe(10);
    expect(candidates.data).toHaveLength(10);
    expect(candidates.data.find((row: Row) => row.linkNumber === 1)).toMatchObject({ overallScore: 91, hasReport: true });
    expect(candidates.data.find((row: Row) => row.linkNumber === 2)).toMatchObject({ overallScore: 78, hasReport: true });
    expect(candidates.data.find((row: Row) => row.linkNumber === 3)).toMatchObject({ overallScore: null, hasReport: false });

    const report = await campaignService.getCandidateReport(recruiterContext, campaignId, generatedLinks[0].invitationId);
    expect(report.candidate?.email).toBe('candidate-1@test.invalid');
    expect(report.assessment?.overallScore).toBe(91);
    expect(store.sessions.get(store.invitations.get(generatedLinks[0].invitationId)!.aiInterviewSessionId)?.questionPlan?.questions).toHaveLength(2);
    expect(report.questions.map((question: Row) => question.questionId)).toEqual(['q1']);
    expect(report.assessment?.questionAssessments?.[0].dimensions.technicalCorrectness.evidenceQuote)
      .toBe('I would scope every query by organisation id.');
    expect(report.answersRetained).toBe(false);
  });

  it('prevents cross-candidate and cross-organisation report/session access', async () => {
    const firstInvitation = store.invitations.get(generatedLinks[0].invitationId)!;
    await expect(candidateService.prepareQuestions(actor(4), firstInvitation.aiInterviewSessionId))
      .rejects.toBeInstanceOf(NotFoundException);
    await expect(campaignService.getCandidateReport(
      { ...recruiterContext, organisationId: 'org-b', userId: 'recruiter-b' },
      campaignId,
      generatedLinks[0].invitationId,
    )).rejects.toBeInstanceOf(NotFoundException);
  });
});
