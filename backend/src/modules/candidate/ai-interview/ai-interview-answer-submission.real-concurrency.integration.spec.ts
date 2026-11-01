// ============================================================
// Clyptus Job Portal - AI Interview Answer Submission
// Real PostgreSQL concurrency proof for the one-active-answer-per-question index.
//
// Runs ONLY against a disposable database supplied via AI_INTERVIEW_TEST_DATABASE_URL whose
// database name ends in "_test"; never against DATABASE_URL. Object storage is mocked (no R2).
// Excluded from CI by the existing "real-concurrency" testPathIgnorePatterns.
// ============================================================

import { ConflictException } from '@nestjs/common';
import {
  AiInterviewAnswerSubmissionStatus,
  AiInterviewSessionStatus,
  Prisma,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';

const testDatabaseUrl = process.env.AI_INTERVIEW_TEST_DATABASE_URL;
const isDisposableDatabase = (() => {
  if (!testDatabaseUrl) return false;
  try {
    return /_test$/.test(new URL(testDatabaseUrl).pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
})();
const describeIfTestDb = isDisposableDatabase ? describe : describe.skip;

describeIfTestDb('AI interview answer submissions (real PostgreSQL concurrency)', () => {
  let prisma: PrismaClient;
  let service: CandidateAiInterviewSubmissionService;
  const r2 = {
    putObject: jest.fn().mockResolvedValue(undefined),
    deleteObject: jest.fn().mockResolvedValue(true),
    downloadObject: jest.fn(),
  };
  const runId = randomUUID().slice(0, 8);
  const actor: any = { userId: `m1-user-${runId}`, role: UserRole.CANDIDATE };
  let sessionId: string;

  const audio = (label: string) => {
    const buffer = Buffer.from(`answer audio ${label} ${runId}`);
    return { buffer, mimetype: 'audio/webm', size: buffer.length };
  };
  const activeRowsForQ1 = () =>
    prisma.aiInterviewAnswerSubmission.count({
      where: {
        aiInterviewSessionId: sessionId,
        questionId: 'q1',
        status: { in: [AiInterviewAnswerSubmissionStatus.RECEIVED, AiInterviewAnswerSubmissionStatus.PROCESSING] },
      },
    });

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });
    await prisma.$connect();
    service = new CandidateAiInterviewSubmissionService(prisma as any, r2 as any, { transcribe: jest.fn() } as any, {
      assessSessionAutomatically: jest.fn(),
    } as any);

    const user = await prisma.user.create({
      data: {
        id: actor.userId,
        email: `m1-${runId}@concurrency.test`,
        passwordHash: 'not-a-real-hash',
        firstName: 'Concurrency',
        role: UserRole.CANDIDATE,
      },
    });
    const profile = await prisma.candidateProfile.create({ data: { userId: user.id } });
    const session = await prisma.aiInterviewSession.create({
      data: {
        candidateProfileId: profile.id,
        status: AiInterviewSessionStatus.COMPLETION_PENDING,
        startedAt: new Date(Date.now() - 600_000),
        deadlineAt: new Date(Date.now() + 600_000),
        questionPlan: {
          questions: [
            { id: 'q1', order: 1, category: 'TECHNICAL_CORE', prompt: 'Q1', competency: 'c1' },
            { id: 'q2', order: 2, category: 'TECHNICAL_CORE', prompt: 'Q2', competency: 'c2' },
          ],
        },
        sessionProgression: { currentQuestionId: null, completedQuestionIds: ['q2'], totalQuestionsAsked: 2 },
      },
    });
    sessionId = session.id;
    // q1 previously failed, so a replacement recording is allowed.
    await prisma.aiInterviewAnswerSubmission.create({
      data: {
        aiInterviewSessionId: sessionId,
        questionId: 'q1',
        submissionToken: randomUUID(),
        payloadSha256: createHash('sha256').update('failed').digest('hex'),
        storageKey: `ai-interview-answers/${runId}/failed.webm`,
        mimeType: 'audio/webm',
        sizeBytes: 10,
        status: AiInterviewAnswerSubmissionStatus.FAILED,
        safeErrorCode: 'TRANSCRIPTION_UNAVAILABLE',
      },
    });
  });

  afterAll(async () => {
    if (!prisma) return;
    if (sessionId) {
      await prisma.aiInterviewAnswerSubmission.deleteMany({ where: { aiInterviewSessionId: sessionId } });
      await prisma.aiInterviewSession.deleteMany({ where: { id: sessionId } });
    }
    await prisma.candidateProfile.deleteMany({ where: { userId: actor.userId } });
    await prisma.user.deleteMany({ where: { id: actor.userId } });
    await prisma.$disconnect();
  });

  it('the partial unique index rejects a second active row for the same session/question', async () => {
    const base = {
      aiInterviewSessionId: sessionId,
      questionId: 'q1',
      mimeType: 'audio/webm',
      sizeBytes: 10,
      status: AiInterviewAnswerSubmissionStatus.RECEIVED,
    };
    const results = await Promise.allSettled(
      [1, 2].map((n) =>
        prisma.aiInterviewAnswerSubmission.create({
          data: {
            ...base,
            submissionToken: randomUUID(),
            payloadSha256: createHash('sha256').update(`direct-${n}`).digest('hex'),
            storageKey: `ai-interview-answers/${runId}/direct-${n}.webm`,
          },
        }),
      ),
    );

    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(rejected[0].reason.code).toBe('P2002');
    expect(await activeRowsForQ1()).toBe(1);

    await prisma.aiInterviewAnswerSubmission.deleteMany({
      where: { aiInterviewSessionId: sessionId, status: AiInterviewAnswerSubmissionStatus.RECEIVED },
    });
  });

  it('concurrent replacement submissions through the service create exactly one active answer', async () => {
    r2.deleteObject.mockClear();
    const attempts = await Promise.allSettled(
      ['a', 'b', 'c', 'd'].map((label) =>
        service.acceptAnswer(actor, sessionId, { questionId: 'q1', submissionToken: randomUUID() }, audio(label)),
      ),
    );

    const fulfilled = attempts.filter((r) => r.status === 'fulfilled');
    const rejected = attempts.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    for (const failure of rejected) {
      expect(failure.reason).toBeInstanceOf(ConflictException);
      expect(failure.reason.message).toMatch(/already processing/);
    }
    expect(await activeRowsForQ1()).toBe(1);
    // Every losing request removed the audio it had uploaded.
    expect(r2.deleteObject).toHaveBeenCalledTimes(3);
  });

  it('replaying the winning token returns the same row without creating another', async () => {
    const winner = await prisma.aiInterviewAnswerSubmission.findFirstOrThrow({
      where: { aiInterviewSessionId: sessionId, questionId: 'q1', status: AiInterviewAnswerSubmissionStatus.RECEIVED },
    });
    const total = await prisma.aiInterviewAnswerSubmission.count({ where: { aiInterviewSessionId: sessionId } });

    // Find which label produced the winning payload, then replay it with the same token.
    const label = ['a', 'b', 'c', 'd'].find(
      (l) => createHash('sha256').update(audio(l).buffer).digest('hex') === winner.payloadSha256,
    )!;
    const replay = await service.acceptAnswer(
      actor,
      sessionId,
      { questionId: 'q1', submissionToken: winner.submissionToken },
      audio(label),
    );

    expect(replay.id).toBe(winner.id);
    expect(replay.isReplay).toBe(true);
    expect(await prisma.aiInterviewAnswerSubmission.count({ where: { aiInterviewSessionId: sessionId } })).toBe(total);
  });

  it('retrying a stored failed answer while another is active is rejected by the index (409)', async () => {
    const failed = await prisma.aiInterviewAnswerSubmission.findFirstOrThrow({
      where: { aiInterviewSessionId: sessionId, questionId: 'q1', status: AiInterviewAnswerSubmissionStatus.FAILED },
    });

    await expect(service.retrySubmission(actor, sessionId, failed.id)).rejects.toThrow(
      'Another answer for this question is already processing',
    );
    expect(await activeRowsForQ1()).toBe(1);
  });
});
