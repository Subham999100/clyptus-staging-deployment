import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AiInterviewMode, OnboardingStatus, OrganisationStatus, PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { ChildProcess, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { resolve } from 'path';
import { chromium } from 'playwright-core';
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

describeIfSafe('AI Interview rendered browser workflow', () => {
  jest.setTimeout(180_000);
  const runId = randomUUID().slice(0, 8);
  const password = 'SyntheticPass123!';
  const title = `Browser Platform Engineer ${runId}`;
  const jd = 'Build secure React and TypeScript services with Node.js, PostgreSQL, authentication, tenant isolation, observability, and reliable background processing.';
  const retainedQuote = 'browser candidate evidence marker for tenant isolation';
  const storage = new Map<string, Buffer>();
  const frontendUrl = 'http://127.0.0.1:5173';

  let app: INestApplication;
  let prisma: PrismaClient;
  let vite: ChildProcess;
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  let recruiterEmail: string;
  let candidateEmail: string;

  async function waitForFrontend() {
    let lastError: unknown;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const response = await fetch(frontendUrl);
        if (response.ok) return;
      } catch (error) {
        lastError = error;
      }
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(`Vite did not start: ${String(lastError)}`);
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'isolated-browser-e2e-jwt-secret-at-least-32-characters';
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 29).toString('base64');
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
        id: 'browser-q1', order: 1, category: QuestionCategory.TECHNICAL_CORE,
        prompt: 'How would you enforce tenant isolation?', competency: 'Application security', groundingContext: context.description,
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
          strengths: ['Clear database boundary explanation'], skillsToImprove: ['Failure recovery'],
          learningRecommendations: ['Practise explaining transaction recovery'], nextSteps: ['Add one monitoring example'],
          questionFeedback: [{ questionId: questions[0].questionId, constructiveFeedback: 'Include a concrete recovery example.' }],
        },
      }), questions, AiInterviewMode.RECRUITER_L1);
    });

    const r2 = {
      bucketName: 'isolated-browser-test',
      isConfigured: jest.fn(() => true),
      getPresignedUploadUrl: jest.fn(async () => 'http://127.0.0.1:3000/test-recording-upload'),
      getPresignedPlaybackUrl: jest.fn(async () => 'http://test.invalid/playback'),
      headObject: jest.fn(async () => ({ contentLength: 1, contentType: 'video/webm' })),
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
    await app.listen(3000, '127.0.0.1');
    prisma = app.get(PrismaService) as unknown as PrismaClient;

    recruiterEmail = `browser-recruiter-${runId}@test.invalid`;
    candidateEmail = `browser-candidate-${runId}@test.invalid`;
    const org = await prisma.organisation.create({
      data: { name: `Browser Test Org ${runId}`, slug: `browser-test-${runId}`, contactEmail: `browser-org-${runId}@test.invalid`, status: OrganisationStatus.ACTIVE },
    });
    await prisma.user.create({
      data: {
        email: recruiterEmail, passwordHash: await bcrypt.hash(password, 4), firstName: 'Browser', lastName: 'Recruiter',
        role: UserRole.RECRUITER, organisationId: org.id, isEmailVerified: true,
        orgMemberProfile: { create: { organisationId: org.id, permissions: ['jobs.read.all', 'interviews.read', 'interviews.schedule'] } },
      },
    });
    await prisma.user.create({
      data: {
        email: candidateEmail, passwordHash: await bcrypt.hash(password, 4), firstName: 'Browser', lastName: 'Candidate',
        role: UserRole.CANDIDATE, isEmailVerified: true,
        candidateProfile: { create: {
          headline: 'Synthetic engineer', skills: ['TypeScript', 'PostgreSQL'], experienceYears: 4,
          resumeText: 'Synthetic TypeScript and PostgreSQL engineer with secure API experience.', onboardingStatus: OnboardingStatus.COMPLETE,
        } },
      },
    });

    const viteBin = resolve(__dirname, '../../frontend/node_modules/vite/bin/vite.js');
    vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
      cwd: resolve(__dirname, '../../frontend'), stdio: 'ignore', windowsHide: true,
    });
    await waitForFrontend();
    browser = await chromium.launch({
      executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      headless: true,
      args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    });
  });

  afterAll(async () => {
    await browser?.close();
    vite?.kill();
    await app?.close();
  });

  it('creates and copies a link, claims and starts it, then renders the completed report', async () => {
    const recruiterContext = await browser.newContext();
    await recruiterContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: frontendUrl });
    const recruiter = await recruiterContext.newPage();
    await recruiter.goto(`${frontendUrl}/org/login`, { waitUntil: 'commit' });
    await recruiter.getByLabel('Work email').fill(recruiterEmail);
    await recruiter.getByLabel('Password').fill(password);
    await recruiter.getByRole('button', { name: 'Sign in' }).click();
    await recruiter.waitForURL(/\/org\/?$/);
    await recruiter.goto(`${frontendUrl}/org/ai-interviews`, { waitUntil: 'commit' });
    await recruiter.getByRole('link', { name: 'Create AI interview' }).first().click();
    await recruiter.getByLabel('Interview title').fill(title);
    await recruiter.getByLabel('Job description').fill(jd);
    await recruiter.getByLabel('Number of links').fill('2');
    await recruiter.getByRole('button', { name: 'Review' }).click();
    await recruiter.getByRole('button', { name: 'Generate 2 interview links' }).click();
    await recruiter.getByText('2 interview links generated').waitFor();

    const generatedLinks = recruiter.getByTestId('generated-link');
    await generatedLinks.first().waitFor();
    expect(await generatedLinks.count()).toBe(2);
    const invitationUrl = (await generatedLinks.first().textContent())!.trim();
    await recruiter.getByRole('button', { name: 'Copy all' }).click();
    const clipboard = await recruiter.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.split('\n')).toHaveLength(2);
    expect(clipboard).toContain(invitationUrl);

    const campaign = await prisma.aiInterviewCampaign.findFirstOrThrow({ where: { title }, include: { invitations: true } });
    expect((campaign.jobSnapshot as { description: string }).description).toBe(jd);
    expect(campaign.invitations).toHaveLength(2);

    const candidateContext = await browser.newContext();
    const candidate = await candidateContext.newPage();
    await candidate.goto(invitationUrl, { waitUntil: 'commit' });
    await candidate.getByRole('link', { name: 'Log in to continue' }).click();
    await candidate.getByLabel('Email Address').fill(candidateEmail);
    await candidate.getByLabel('Password').fill(password);
    await candidate.getByRole('button', { name: 'Sign In' }).click();
    await candidate.getByRole('button', { name: 'Claim this interview' }).click();
    await candidate.getByRole('button', { name: 'Accept and start interview' }).click();
    await candidate.waitForURL(/\/candidate\/interview\//);
    const sessionId = candidate.url().split('/').pop()!;
    await candidate.getByRole('checkbox').check();
    await candidate.getByRole('button', { name: 'Start Interview Now' }).click();
    await candidate.getByText('How would you enforce tenant isolation?').waitFor({ timeout: 30_000 });

    const candidateToken = await candidate.evaluate(() => localStorage.getItem('clyptus_candidate_token'));
    expect(candidateToken).toBeTruthy();
    const form = new FormData();
    form.append('questionId', 'browser-q1');
    form.append('submissionToken', randomUUID());
    form.append('audio', new Blob([Buffer.from('synthetic browser audio bytes')], { type: 'audio/webm' }), 'answer.webm');
    const submitted = await fetch(`http://127.0.0.1:3000/api/v1/candidate/ai-interviews/${sessionId}/submit-answer`, {
      method: 'POST', headers: { Authorization: `Bearer ${candidateToken}` }, body: form,
    });
    expect(submitted.status).toBe(202);
    expect(await app.get(CandidateAiInterviewSubmissionService).processPendingBatch(5)).toMatchObject({ completed: 1, failed: 0 });
    expect((await app.get(CandidateAiInterviewAssessmentService).assessSessionAutomatically(sessionId))?.overallScore).toBe(87);

    await recruiter.getByRole('button', { name: 'Open campaign' }).click();
    await recruiter.getByRole('tab', { name: /Candidates & results/ }).click();
    await recruiter.getByText(candidateEmail).first().waitFor();
    await recruiter.getByText('87 / 100').first().waitFor();
    await recruiter.getByRole('link', { name: 'View full report' }).first().click();
    await recruiter.getByTestId('overall-score').getByText('87 / 100').waitFor();
    await recruiter.getByText('How would you enforce tenant isolation?').waitFor();
    await recruiter.getByText(retainedQuote).first().waitFor();
    await recruiter.getByTestId('answers-not-retained').waitFor();

    await candidateContext.close();
    await recruiterContext.close();
  });
});
