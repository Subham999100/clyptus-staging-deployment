import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AiInterviewMode, OrganisationStatus, PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { R2StorageService } from '../src/integrations/storage/r2-storage.service';
import { CandidateAiInterviewAiService } from '../src/modules/candidate/ai-interview/candidate-ai-interview-ai.service';
import { CandidateAiInterviewAssessmentService } from '../src/modules/candidate/ai-interview/candidate-ai-interview-assessment.service';
import { CandidateAiInterviewSubmissionService } from '../src/modules/candidate/ai-interview/candidate-ai-interview-submission.service';
import { QuestionCategory } from '../src/modules/candidate/ai-interview/candidate-ai-interview.constants';
import { SPEECH_TO_TEXT_PROVIDER } from '../src/modules/candidate/ai-interview/speech-to-text-provider.interface';

const databaseUrl = process.env.AI_INTERVIEW_TEST_DATABASE_URL;
const safeDatabase = (() => {
  if (!databaseUrl) return false;
  try {
    const parsed = new URL(databaseUrl);
    return ['localhost', '127.0.0.1'].includes(parsed.hostname) && parsed.pathname.replace(/^\//, '').endsWith('_test');
  } catch {
    return false;
  }
})();

const describeIfSafe = safeDatabase ? describe : describe.skip;

describeIfSafe('AI Interview campaign through real HTTP routes', () => {
  jest.setTimeout(120_000);
  const runId = randomUUID().slice(0, 8);
  const password = 'SyntheticPass123!';
  const jd = 'Build secure React and TypeScript services with Node.js, PostgreSQL, authentication, tenant isolation, observability, and reliable background processing.';
  const retainedQuote = 'candidate evidence marker for tenant isolation';
  const storage = new Map<string, Buffer>();

  let app: INestApplication;
  let prisma: PrismaClient;
  let baseUrl: string;
  let recruiterEmail: string;
  let candidateEmail: string;

  const request = async (method: string, path: string, token?: string, body?: unknown) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    return { status: response.status, body: json as any };
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'isolated-http-e2e-jwt-secret-at-least-32-characters';
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 31).toString('base64');
    process.env.AI_INTERVIEW_ANSWER_PROCESSING_ENABLED = 'false';
    process.env.AI_INTERVIEW_ASSESSMENT_RECONCILIATION_ENABLED = 'false';
    process.env.AI_INTERVIEW_RECORDING_CLEANUP_ENABLED = 'false';

    const ai = new CandidateAiInterviewAiService();
    jest.spyOn(ai, 'generateJobOnlyQuestionPlan').mockImplementation(async (sessionId, durationSeconds, context) => ({
      sessionId,
      preparedAt: new Date().toISOString(),
      durationSeconds,
      targetQuestionCount: 1,
      questions: [{
        id: 'http-q1',
        order: 1,
        category: QuestionCategory.TECHNICAL_CORE,
        prompt: 'How would you enforce tenant isolation?',
        competency: 'Application security',
        groundingContext: context.description,
      }],
    }));
    jest.spyOn(ai, 'assessInterviewJobOnly').mockImplementation(async (_sessionId, _job, questions) => {
      const dimensions = Object.fromEntries(
        ['technicalCorrectness', 'relevance', 'depthOfUnderstanding', 'problemSolving', 'communicationClarity']
          .map((key) => [key, { score: 87, evidenceQuote: retainedQuote }]),
      );
      return ai.validateAndSanitizeAssessment(JSON.stringify({
        summary: 'The candidate explained tenant isolation and transactional boundaries clearly.',
        strengths: ['Clear organisation-scoped query strategy'],
        gaps: ['Could include more operational recovery detail'],
        recommendations: ['Discuss observability and recovery in a follow-up'],
        questionAssessments: [{ questionId: questions[0].questionId, feedback: 'Grounded in retained answer evidence.', dimensions }],
        candidateImprovementReport: {
          headlineSummary: 'Your tenant-isolation explanation was clear; add recovery examples next.',
          strengths: ['Clear database boundary explanation'],
          skillsToImprove: ['Failure recovery'],
          learningRecommendations: ['Practise explaining transaction recovery'],
          nextSteps: ['Add one monitoring example'],
          questionFeedback: [{ questionId: questions[0].questionId, constructiveFeedback: 'Include a concrete recovery example.' }],
        },
      }), questions, AiInterviewMode.RECRUITER_L1);
    });

    const r2 = {
      putObject: jest.fn(async ({ key, buffer }: any) => storage.set(key, Buffer.from(buffer))),
      downloadObject: jest.fn(async (key: string) => Buffer.from(storage.get(key)!)),
      deleteObject: jest.fn(async (key: string) => storage.delete(key)),
      getSignedDownloadUrl: jest.fn(async () => 'http://test.invalid/signed'),
    };
    const speech = {
      transcribe: jest.fn(async () => ({ transcript: `${retainedQuote} with scoped database queries`, confidence: 0.99, language: 'en', isSilentOrInaudible: false })),
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CandidateAiInterviewAiService).useValue(ai)
      .overrideProvider(R2StorageService).useValue(r2)
      .overrideProvider(SPEECH_TO_TEXT_PROVIDER).useValue(speech)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService) as unknown as PrismaClient;

    recruiterEmail = `http-recruiter-${runId}@test.invalid`;
    candidateEmail = `http-candidate-${runId}@test.invalid`;
    const org = await prisma.organisation.create({
      data: { name: `HTTP Test Org ${runId}`, slug: `http-test-${runId}`, contactEmail: `http-org-${runId}@test.invalid`, status: OrganisationStatus.ACTIVE },
    });
    await prisma.user.create({
      data: {
        email: recruiterEmail,
        passwordHash: await bcrypt.hash(password, 4),
        firstName: 'HTTP',
        lastName: 'Recruiter',
        role: UserRole.RECRUITER,
        organisationId: org.id,
        isEmailVerified: true,
        orgMemberProfile: { create: { organisationId: org.id, permissions: ['jobs.read.all', 'interviews.read', 'interviews.schedule'] } },
      },
    });
    await prisma.user.create({
      data: {
        email: candidateEmail,
        passwordHash: await bcrypt.hash(password, 4),
        firstName: 'HTTP',
        lastName: 'Candidate',
        role: UserRole.CANDIDATE,
        isEmailVerified: true,
        candidateProfile: { create: { headline: 'Synthetic engineer', skills: ['TypeScript', 'PostgreSQL'], experienceYears: 4, resumeText: 'Synthetic TypeScript and PostgreSQL engineer with secure API experience.' } },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates, claims, accepts, interviews, assesses, and reports through HTTP', async () => {
    const recruiterLogin = await request('POST', '/org/auth/login', undefined, { email: recruiterEmail, password });
    expect(recruiterLogin.status).toBe(200);
    const recruiterToken = recruiterLogin.body.data.accessToken as string;

    const created = await request('POST', '/org/ai-interviews/campaigns', recruiterToken, {
      title: 'HTTP Senior Platform Engineer', jobDescription: jd, durationSeconds: 1200, linkCount: 2, linkExpiresInDays: 7,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.links).toHaveLength(2);
    const campaignId = created.body.data.campaign.id as string;
    const invitation = created.body.data.links[0];

    const preview = await request('GET', `/public/ai-interview-links/${encodeURIComponent(invitation.token)}`);
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({ title: 'HTTP Senior Platform Engineer', availability: 'AVAILABLE' });

    const candidateLogin = await request('POST', '/candidate/auth/login', undefined, { email: candidateEmail, password });
    expect(candidateLogin.status).toBe(200);
    const candidateToken = candidateLogin.body.data.accessToken as string;

    const claimed = await request('POST', `/candidate/ai-interviews/links/${encodeURIComponent(invitation.token)}/claim`, candidateToken, {});
    expect(claimed.status).toBe(200);
    expect(claimed.body.data.id).toBe(invitation.invitationId);

    const accepted = await request('POST', `/candidate/ai-interviews/invitations/${invitation.invitationId}/accept`, candidateToken, {});
    expect(accepted.status).toBe(200);
    const sessionId = accepted.body.data.aiInterviewSessionId as string;

    expect((await request('POST', `/candidate/ai-interviews/${sessionId}/prepare-questions`, candidateToken, {})).status).toBe(200);
    expect((await request('POST', `/candidate/ai-interviews/${sessionId}/start`, candidateToken, {})).status).toBe(200);
    const current = await request('GET', `/candidate/ai-interviews/${sessionId}/current-question`, candidateToken);
    expect(current.body.data.question).toMatchObject({ id: 'http-q1', competency: 'Application security' });

    const form = new FormData();
    form.append('questionId', 'http-q1');
    form.append('submissionToken', randomUUID());
    form.append('audio', new Blob([Buffer.from('synthetic audio bytes')], { type: 'audio/webm' }), 'answer.webm');
    const answerResponse = await fetch(`${baseUrl}/api/v1/candidate/ai-interviews/${sessionId}/submit-answer`, {
      method: 'POST', headers: { Authorization: `Bearer ${candidateToken}` }, body: form,
    });
    expect(answerResponse.status).toBe(202);

    const worker = app.get(CandidateAiInterviewSubmissionService);
    expect(await worker.processPendingBatch(5)).toMatchObject({ completed: 1, failed: 0 });
    const assessmentService = app.get(CandidateAiInterviewAssessmentService);
    const assessed = await assessmentService.assessSessionAutomatically(sessionId);
    expect(assessed?.overallScore).toBe(87);

    const results = await request('GET', `/org/ai-interviews/campaigns/${campaignId}/candidates?page=1&limit=20`, recruiterToken);
    expect(results.status).toBe(200);
    expect(results.body.data).toHaveLength(1);
    expect(results.body.data[0]).toMatchObject({ invitationId: invitation.invitationId, overallScore: 87, hasReport: true });

    const report = await request('GET', `/org/ai-interviews/campaigns/${campaignId}/candidates/${invitation.invitationId}/report`, recruiterToken);
    expect(report.status).toBe(200);
    expect(report.body.data.candidate.email).toBe(candidateEmail);
    expect(report.body.data.assessment.overallScore).toBe(87);
    expect(report.body.data.questions[0]).toMatchObject({ questionId: 'http-q1', competency: 'Application security' });
    expect(report.body.data.assessment.questionAssessments[0].dimensions.technicalCorrectness.evidenceQuote).toBe(retainedQuote);
    expect(report.body.data.answersRetained).toBe(false);
  });
});
