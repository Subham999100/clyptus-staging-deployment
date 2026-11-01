// Real PostgreSQL Milestone 2 proof. Runs only when an explicitly disposable *_test database
// is supplied. Gemini, speech-to-text, and R2 are deterministic test doubles.

import {
  AiInterviewAssessmentStatus,
  AiInterviewCampaignSource,
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSessionStatus,
  OrganisationStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CandidateAiInterviewAiService } from '../../candidate/ai-interview/candidate-ai-interview-ai.service';
import { CandidateAiInterviewAssessmentService } from '../../candidate/ai-interview/candidate-ai-interview-assessment.service';
import { CandidateAiInterviewLinkService } from '../../candidate/ai-interview/candidate-ai-interview-link.service';
import { CandidateAiInterviewService } from '../../candidate/ai-interview/candidate-ai-interview.service';
import { CandidateAiInterviewSubmissionService } from '../../candidate/ai-interview/candidate-ai-interview-submission.service';
import { QuestionCategory } from '../../candidate/ai-interview/candidate-ai-interview.constants';
import { AiInterviewCampaignsService } from './ai-interview-campaigns.service';

const testDatabaseUrl = process.env.AI_INTERVIEW_TEST_DATABASE_URL;
const isDisposableDatabase = (() => {
  if (!testDatabaseUrl) return false;
  try {
    const url = new URL(testDatabaseUrl);
    return ['localhost', '127.0.0.1'].includes(url.hostname) && /_test$/.test(url.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
})();
const describeIfTestDb = isDisposableDatabase ? describe : describe.skip;

describeIfTestDb('Milestone 2 campaign workflow (real isolated PostgreSQL)', () => {
  jest.setTimeout(120_000);

  const runId = randomUUID().slice(0, 8);
  const jd =
    'Looking for a developer with experience in React, TypeScript, Node.js, REST APIs, PostgreSQL, authentication, security, performance optimization, and scalable backend architecture.';
  const expectedScores = [91, 78, 65, 43, 88, 72, 55, 96, 61, 84];
  const storage = new Map<string, Buffer>();
  const jobContexts: any[] = [];
  const resumeContexts: any[] = [];
  const originalFetch = global.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalEncryptionKey = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;

  let prisma: PrismaClient;
  let campaigns: AiInterviewCampaignsService;
  let links: CandidateAiInterviewLinkService;
  let sessions: CandidateAiInterviewService;
  let assessments: CandidateAiInterviewAssessmentService;
  let submissions: CandidateAiInterviewSubmissionService;
  let orgA: any;
  let orgB: any;
  let recruiterA: any;
  let recruiterB: any;
  let candidates: any[];
  let campaignId: string;
  let generatedLinks: any[];
  let acceptedSessionIds: string[] = [];

  const recruiterContext = (org: any, recruiter: any) => ({
    organisationId: org.id,
    organisationName: org.name,
    userId: recruiter.id,
    role: UserRole.RECRUITER,
    permissions: ['jobs.read.all', 'interviews.read', 'interviews.schedule'],
    email: recruiter.email,
    firstName: recruiter.firstName,
    lastName: recruiter.lastName,
  } as any);
  const candidateActor = (n: number) => ({
    userId: candidates[n - 1].id,
    role: UserRole.CANDIDATE,
    email: candidates[n - 1].email,
    firstName: candidates[n - 1].firstName,
    lastName: candidates[n - 1].lastName,
  } as any);

  const rawAssessment = (score: number, questionId: string) => {
    const evidenceQuote = `candidate marker score-${score}`;
    const dimensions = Object.fromEntries(
      ['technicalCorrectness', 'relevance', 'depthOfUnderstanding', 'problemSolving', 'communicationClarity']
        .map((key) => [key, { score, evidenceQuote }]),
    );
    return JSON.stringify({
      summary: `The candidate gave a synthetic, evidence-grounded answer for score band ${score}.`,
      strengths: ['Explained tenant isolation with a concrete database boundary'],
      gaps: ['Could add more operational failure-mode detail'],
      recommendations: ['Probe observability and recovery trade-offs'],
      questionAssessments: [{
        questionId,
        feedback: 'The response is linked to retained, validated evidence.',
        dimensions,
      }],
      candidateImprovementReport: {
        headlineSummary: 'Your answer was structured and grounded; add more recovery detail next time.',
        strengths: ['Clear tenant-isolation explanation'],
        skillsToImprove: ['Failure-mode analysis'],
        learningRecommendations: ['Practise explaining retry and recovery boundaries'],
        nextSteps: ['Add one concrete observability example'],
        questionFeedback: [{
          questionId,
          constructiveFeedback: 'Add a concise example of detecting and recovering from a failed transaction.',
        }],
      },
    });
  };

  beforeAll(async () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 29).toString('base64');
    process.env.GEMINI_API_KEY = 'isolated-integration-test-key';
    prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });
    await prisma.$connect();

    orgA = await prisma.organisation.create({
      data: { name: `Clyptus Integration ${runId}`, slug: `clyptus-it-${runId}`, contactEmail: `org-a-${runId}@test.invalid`, status: OrganisationStatus.ACTIVE },
    });
    orgB = await prisma.organisation.create({
      data: { name: `Other Organisation ${runId}`, slug: `other-it-${runId}`, contactEmail: `org-b-${runId}@test.invalid`, status: OrganisationStatus.ACTIVE },
    });
    recruiterA = await prisma.user.create({
      data: { email: `recruiter-a-${runId}@test.invalid`, passwordHash: 'synthetic-test-hash', firstName: 'Rita', lastName: 'Recruiter', role: UserRole.RECRUITER, organisationId: orgA.id, isEmailVerified: true },
    });
    recruiterB = await prisma.user.create({
      data: { email: `recruiter-b-${runId}@test.invalid`, passwordHash: 'synthetic-test-hash', firstName: 'Oscar', lastName: 'Other', role: UserRole.RECRUITER, organisationId: orgB.id, isEmailVerified: true },
    });

    candidates = [];
    for (let n = 1; n <= 14; n += 1) {
      const user = await prisma.user.create({
        data: { email: `candidate-${n}-${runId}@test.invalid`, passwordHash: 'synthetic-test-hash', firstName: 'Candidate', lastName: String(n), role: UserRole.CANDIDATE, isEmailVerified: true },
      });
      await prisma.candidateProfile.create({
        data: { userId: user.id, headline: 'Synthetic backend engineer', skills: ['TypeScript', 'PostgreSQL'], experienceYears: 4, resumeText: 'Synthetic backend engineer with TypeScript, PostgreSQL, API security, and distributed systems experience.' },
      });
      candidates.push(user);
    }

    const ai = new CandidateAiInterviewAiService();
    (ai as any).sleep = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(ai, 'generateJobOnlyQuestionPlan').mockImplementation(async (sessionId, durationSeconds, context) => {
      jobContexts.push(context);
      return {
        sessionId,
        preparedAt: new Date().toISOString(),
        durationSeconds,
        targetQuestionCount: 1,
        questions: [{ id: 'q1', order: 1, category: QuestionCategory.TECHNICAL_CORE, prompt: 'How would you enforce organisation isolation?', competency: 'Application security', groundingContext: context.description }],
      };
    });
    jest.spyOn(ai, 'generateResumeOnlyQuestionPlan').mockImplementation(async (sessionId, durationSeconds, context) => {
      resumeContexts.push(context);
      return {
        sessionId,
        preparedAt: new Date().toISOString(),
        durationSeconds,
        targetQuestionCount: 1,
        questions: [{ id: 'resume-q1', order: 1, category: QuestionCategory.EXPERIENCE_DEEP_DIVE, prompt: 'Describe your API security experience.', competency: 'Experience', groundingContext: 'candidate resume' }],
      };
    });

    global.fetch = jest.fn(async (_url: any, init: any) => {
      const prompt = JSON.parse(String(init.body)).contents[0].parts[0].text as string;
      const score = Number(prompt.match(/candidate marker score-(\d+)/)?.[1]);
      if (!Number.isFinite(score)) throw new Error('Synthetic assessment prompt did not contain its score marker');
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: rawAssessment(score, 'q1') }] } }] }),
      } as any;
    }) as any;

    assessments = new CandidateAiInterviewAssessmentService(prisma as any, ai);
    sessions = new CandidateAiInterviewService(prisma as any, ai, {} as any, undefined, undefined, assessments);
    links = new CandidateAiInterviewLinkService(prisma as any);
    campaigns = new AiInterviewCampaignsService(
      prisma as any,
      { audit: jest.fn().mockResolvedValue(undefined) } as any,
      assessments,
    );
    const r2 = {
      putObject: jest.fn(async ({ key, buffer }: any) => { storage.set(key, Buffer.from(buffer)); }),
      downloadObject: jest.fn(async (key: string) => Buffer.from(storage.get(key)!)),
      deleteObject: jest.fn(async (key: string) => storage.delete(key)),
    };
    const speech = {
      transcribe: jest.fn(async (audio: Buffer) => ({ transcript: audio.toString('utf8'), confidence: 0.99, language: 'en', isSilentOrInaudible: false })),
    };
    submissions = new CandidateAiInterviewSubmissionService(prisma as any, r2 as any, speech as any, assessments);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
    if (originalEncryptionKey === undefined) delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    else process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = originalEncryptionKey;
    await prisma?.$disconnect();
  });

  it('creates a standalone frozen-JD campaign and exactly 10 cryptographically unique links', async () => {
    await expect(campaigns.create(recruiterContext(orgA, recruiterA), {
      title: 'Senior Full Stack Developer', jobDescription: 'x'.repeat(50_001), durationSeconds: 1200, linkCount: 1,
    })).rejects.toBeInstanceOf(BadRequestException);

    const created = await campaigns.create(recruiterContext(orgA, recruiterA), {
      title: 'Senior Full Stack Developer', jobDescription: jd, durationSeconds: 1200, linkCount: 10, linkExpiresInDays: 7,
    });
    campaignId = created.campaign.id;
    generatedLinks = created.links;

    const storedCampaign = await prisma.aiInterviewCampaign.findUniqueOrThrow({ where: { id: campaignId } });
    const storedInvitations = await prisma.aiInterviewInvitation.findMany({ where: { campaignId }, orderBy: { linkNumber: 'asc' } });
    expect(storedCampaign).toMatchObject({ organisationId: orgA.id, createdById: recruiterA.id, source: AiInterviewCampaignSource.STANDALONE, jobId: null });
    expect((storedCampaign.jobSnapshot as any).description).toBe(jd);
    expect(generatedLinks).toHaveLength(10);
    expect(new Set(generatedLinks.map((row) => row.token)).size).toBe(10);
    expect(storedInvitations).toHaveLength(10);
    expect(storedInvitations.every((row) => row.organisationId === orgA.id && row.campaignId === campaignId)).toBe(true);
    expect(storedInvitations.every((row) => row.jobId === null && row.applicationId === null && row.jobSnapshot === null)).toBe(true);
    expect(storedInvitations.every((row) => row.status === AiInterviewInvitationStatus.PENDING)).toBe(true);
    expect(await campaigns.get(recruiterContext(orgA, recruiterA), campaignId)).toMatchObject({ id: campaignId, title: 'Senior Full Stack Developer' });
    await expect(campaigns.get(recruiterContext(orgB, recruiterB), campaignId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('enforces claims, concurrency, expiry, revocation, invalid tokens, and additive link generation', async () => {
    await expect(links.claimLink(recruiterA as any, generatedLinks[0].token)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(links.claimLink(candidateActor(1), 'not-a-valid-token')).rejects.toBeInstanceOf(NotFoundException);

    await links.claimLink(candidateActor(1), generatedLinks[0].token);
    await expect(links.claimLink(candidateActor(2), generatedLinks[0].token)).rejects.toBeInstanceOf(ConflictException);
    const repeated = await links.claimLink(candidateActor(1), generatedLinks[0].token);
    expect(repeated.id).toBe(generatedLinks[0].invitationId);
    await expect(links.claimLink(candidateActor(1), generatedLinks[1].token)).rejects.toBeInstanceOf(ConflictException);
    for (let n = 2; n <= 10; n += 1) await links.claimLink(candidateActor(n), generatedLinks[n - 1].token);

    const bound = await prisma.aiInterviewInvitation.findMany({ where: { campaignId }, orderBy: { linkNumber: 'asc' } });
    expect(bound).toHaveLength(10);
    expect(new Set(bound.map((row) => row.candidateProfileId)).size).toBe(10);

    const aux = await campaigns.create(recruiterContext(orgA, recruiterA), {
      title: 'Claim Concurrency Checks', jobDescription: jd, durationSeconds: 1200, linkCount: 3, linkExpiresInDays: 7,
    });
    const race = await Promise.allSettled([
      links.claimLink(candidateActor(11), aux.links[0].token),
      links.claimLink(candidateActor(12), aux.links[0].token),
    ]);
    expect(race.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(race.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const raceRow = await prisma.aiInterviewInvitation.findUniqueOrThrow({ where: { id: aux.links[0].invitationId } });
    expect([candidates[10].id, candidates[11].id]).toContain((await prisma.candidateProfile.findUniqueOrThrow({ where: { id: raceRow.candidateProfileId! } })).userId);

    await prisma.aiInterviewInvitation.update({ where: { id: aux.links[1].invitationId }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    await expect(links.claimLink(candidateActor(13), aux.links[1].token)).rejects.toThrow(/expired/);
    await campaigns.revokeLink(recruiterContext(orgA, recruiterA), aux.campaign.id, aux.links[2].invitationId);
    await expect(links.claimLink(candidateActor(13), aux.links[2].token)).rejects.toThrow(/revoked/);

    const added1 = await campaigns.addLinks(recruiterContext(orgA, recruiterA), aux.campaign.id, { linkCount: 1 });
    const added2 = await campaigns.addLinks(recruiterContext(orgA, recruiterA), aux.campaign.id, { linkCount: 1 });
    expect(new Set([...aux.links, ...added1.links, ...added2.links].map((row) => row.token)).size).toBe(5);
    expect(await prisma.aiInterviewInvitation.count({ where: { campaignId: aux.campaign.id } })).toBe(5);
  });

  it('accepts all 10 invitations and copies the exact campaign snapshot into isolated sessions', async () => {
    acceptedSessionIds = [];
    for (let n = 1; n <= 10; n += 1) {
      const accepted = await sessions.acceptInvitation(candidateActor(n), generatedLinks[n - 1].invitationId);
      acceptedSessionIds.push(accepted.aiInterviewSessionId!);
    }
    const storedSessions = await prisma.aiInterviewSession.findMany({ where: { id: { in: acceptedSessionIds } } });
    expect(storedSessions).toHaveLength(10);
    expect(new Set(storedSessions.map((row) => row.candidateProfileId)).size).toBe(10);
    expect(storedSessions.every((row) => row.mode === AiInterviewMode.RECRUITER_L1 && row.jobId === null && row.applicationId === null)).toBe(true);
    expect(storedSessions.every((row) => (row.jobSnapshot as any).description === jd && (row.jobSnapshot as any).campaignId === campaignId)).toBe(true);
    expect(await prisma.aiInterviewInvitation.count({ where: { campaignId, status: AiInterviewInvitationStatus.ACCEPTED, aiInterviewSessionId: { not: null } } })).toBe(10);

    await expect(sessions.acceptInvitation(candidateActor(2), generatedLinks[0].invitationId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(sessions.createSession(candidateActor(13), { mode: AiInterviewMode.RECRUITER_L1, durationSeconds: 1200 } as any)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('generates JD-grounded questions, submits synthetic audio, and persists 10 strictly validated assessments', async () => {
    for (let n = 1; n <= 10; n += 1) {
      const sessionId = acceptedSessionIds[n - 1];
      await sessions.prepareQuestions(candidateActor(n), sessionId);
      await sessions.startSession(candidateActor(n), sessionId);
      const transcript = Buffer.from(`candidate marker score-${expectedScores[n - 1]} explains organisation scoped queries and transaction boundaries`);
      await submissions.acceptAnswer(
        candidateActor(n),
        sessionId,
        { questionId: 'q1', submissionToken: randomUUID() },
        { buffer: transcript, size: transcript.length, mimetype: 'audio/webm' },
      );
    }

    let processed = 0;
    for (;;) {
      const result = await submissions.processPendingBatch(20);
      processed += result.completed;
      if (result.claimed === 0) break;
    }
    expect(processed).toBe(10);
    for (const sessionId of acceptedSessionIds) await assessments.assessSessionAutomatically(sessionId);

    const storedAssessments = await prisma.aiInterviewAssessment.findMany({
      where: { aiInterviewSessionId: { in: acceptedSessionIds } },
      orderBy: { createdAt: 'asc' },
    });
    expect(storedAssessments).toHaveLength(10);
    expect(storedAssessments.every((row) => row.status === AiInterviewAssessmentStatus.COMPLETED)).toBe(true);
    const bySession = new Map(storedAssessments.map((row) => [row.aiInterviewSessionId, row]));
    acceptedSessionIds.forEach((sessionId, index) => expect(bySession.get(sessionId)?.overallScore).toBe(expectedScores[index]));
    expect(await prisma.aiInterviewSession.count({ where: { id: { in: acceptedSessionIds }, status: AiInterviewSessionStatus.COMPLETED } })).toBe(10);
    expect(await prisma.aiInterviewAnswerSubmission.count({ where: { aiInterviewSessionId: { in: acceptedSessionIds }, status: 'COMPLETED' } })).toBe(10);
    expect(await prisma.aiInterviewAnswerSubmission.count({ where: { aiInterviewSessionId: { in: acceptedSessionIds }, transcriptCiphertext: { not: null } } })).toBe(0);
    expect(jobContexts).toHaveLength(10);
    expect(jobContexts.every((context) => context.description === jd && context.title === 'Senior Full Stack Developer')).toBe(true);

    const before = await prisma.aiInterviewAssessment.count({ where: { aiInterviewSessionId: acceptedSessionIds[0] } });
    const replay = await assessments.assessSessionAutomatically(acceptedSessionIds[0]);
    expect(replay?.overallScore).toBe(91);
    expect(await prisma.aiInterviewAssessment.count({ where: { aiInterviewSessionId: acceptedSessionIds[0] } })).toBe(before);
  });

  it('returns all 10 correct recruiter result rows and candidate-specific retained-evidence reports', async () => {
    const firstPage = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), campaignId, { page: 1, limit: 4 });
    const secondPage = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), campaignId, { page: 2, limit: 4 });
    const all = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), campaignId, { page: 1, limit: 20 });
    expect(firstPage.meta).toMatchObject({ total: 10, page: 1, limit: 4 });
    expect(firstPage.data).toHaveLength(4);
    expect(secondPage.data).toHaveLength(4);
    expect(all.data).toHaveLength(10);
    all.data.forEach((row: any, index: number) => {
      expect(row).toMatchObject({ linkNumber: index + 1, overallScore: expectedScores[index], hasReport: true, interviewStatus: AiInterviewSessionStatus.COMPLETED });
      expect(row.candidate.email).toBe(candidates[index].email);
    });

    for (let n = 1; n <= 10; n += 1) {
      const report = await campaigns.getCandidateReport(recruiterContext(orgA, recruiterA), campaignId, generatedLinks[n - 1].invitationId);
      expect(report.candidate?.email).toBe(candidates[n - 1].email);
      expect(report.campaignId).toBe(campaignId);
      expect(report.assessment?.overallScore).toBe(expectedScores[n - 1]);
      expect(report.questions).toHaveLength(1);
      expect(report.questions[0].questionId).toBe('q1');
      expect(report.assessment?.questionAssessments?.[0].score).toBe(expectedScores[n - 1]);
      expect(report.assessment?.questionAssessments?.[0].dimensions.technicalCorrectness.evidenceQuote).toBe(`candidate marker score-${expectedScores[n - 1]}`);
      expect(report.answersRetained).toBe(false);
    }
    const unchanged = await prisma.aiInterviewCampaign.findUniqueOrThrow({ where: { id: campaignId } });
    expect((unchanged.jobSnapshot as any).description).toBe(jd);
  });

  it('reports zero-candidate, pending-candidate, and failed-assessment states without fabricated scores', async () => {
    const stateCampaign = await campaigns.create(recruiterContext(orgA, recruiterA), {
      title: 'Dashboard State Checks', jobDescription: jd, durationSeconds: 1200, linkCount: 1, linkExpiresInDays: 7,
    });
    const zero = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), stateCampaign.campaign.id, { page: 1, limit: 10 });
    expect(zero.meta.total).toBe(0);

    await links.claimLink(candidateActor(14), stateCampaign.links[0].token);
    const pending = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), stateCampaign.campaign.id, { page: 1, limit: 10 });
    expect(pending.data).toHaveLength(1);
    expect(pending.data[0]).toMatchObject({ overallScore: null, hasReport: false, interviewStatus: 'NOT_STARTED' });

    const accepted = await sessions.acceptInvitation(candidateActor(14), stateCampaign.links[0].invitationId);
    const failedSession = await prisma.aiInterviewSession.update({
      where: { id: accepted.aiInterviewSessionId! },
      data: { status: AiInterviewSessionStatus.COMPLETION_PENDING, startedAt: new Date(Date.now() - 60_000) },
    });
    await assessments.persistFailedAssessment(failedSession, 'Synthetic provider failure for dashboard-state verification.');
    const failed = await campaigns.listCandidates(recruiterContext(orgA, recruiterA), stateCampaign.campaign.id, { page: 1, limit: 10 });
    expect(failed.data[0]).toMatchObject({ overallScore: null, hasReport: false, assessmentStatus: AiInterviewAssessmentStatus.FAILED });
    const failedReport = await campaigns.getCandidateReport(
      recruiterContext(orgA, recruiterA), stateCampaign.campaign.id, stateCampaign.links[0].invitationId,
    );
    expect(failedReport.assessmentStatus).toBe(AiInterviewAssessmentStatus.FAILED);
    expect(failedReport.assessment).toBeNull();
  });

  it('enforces tenant/candidate boundaries and preserves resume-only behavior', async () => {
    await expect(campaigns.getCandidateReport(recruiterContext(orgB, recruiterB), campaignId, generatedLinks[0].invitationId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(campaigns.getCandidateReport(recruiterContext(orgA, recruiterA), campaignId, randomUUID())).rejects.toBeInstanceOf(NotFoundException);
    await expect(sessions.getSessionStatus(candidateActor(2), acceptedSessionIds[0])).rejects.toBeInstanceOf(NotFoundException);
    await expect(assessments.getCandidateAssessment(candidateActor(1), acceptedSessionIds[0])).rejects.toThrow();

    const resumeActor = candidateActor(13);
    const resume = await sessions.createSession(resumeActor, { mode: AiInterviewMode.RESUME_ONLY, durationSeconds: 1200 } as any);
    await sessions.prepareQuestions(resumeActor, resume.id);
    const stored = await prisma.aiInterviewSession.findUniqueOrThrow({ where: { id: resume.id } });
    expect(stored).toMatchObject({ mode: AiInterviewMode.RESUME_ONLY, jobId: null, applicationId: null, jobSnapshot: null });
    expect(resumeContexts).toHaveLength(1);
    expect(resumeContexts[0].resumeSnippet).toContain('Synthetic backend engineer');
  });
});
