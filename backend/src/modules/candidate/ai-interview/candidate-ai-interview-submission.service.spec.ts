import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AiInterviewAnswerSubmissionStatus, AiInterviewSessionStatus, UserRole } from '@prisma/client';
import { createHash } from 'crypto';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';

describe('CandidateAiInterviewSubmissionService', () => {
  const actor: any = { userId: 'user-1', role: UserRole.CANDIDATE };
  const profile = { id: 'profile-1' };
  const plan: any = {
    questions: [
      { id: 'q1', order: 1, category: 'technical', prompt: 'Q1', competency: 'systems' },
      { id: 'q2', order: 2, category: 'technical', prompt: 'Q2', competency: 'systems' },
    ],
  };
  const session: any = {
    id: 'session-1', candidateProfileId: profile.id, status: AiInterviewSessionStatus.IN_PROGRESS,
    deadlineAt: new Date(Date.now() + 60_000), questionPlan: plan, progressionVersion: 0,
    sessionProgression: { currentQuestionId: 'q1', completedQuestionIds: [], totalQuestionsAsked: 1 },
  };

  function setup() {
    session.questionPlan = plan;
    session.status = AiInterviewSessionStatus.IN_PROGRESS;
    session.sessionProgression = { currentQuestionId: 'q1', completedQuestionIds: [], totalQuestionsAsked: 1 };
    const tx: any = {
      aiInterviewSession: { findUnique: jest.fn().mockResolvedValue(session), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      aiInterviewAnswerSubmission: {
        findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn(async ({ data }) => ({ id: 'sub-1', ...data, status: AiInterviewAnswerSubmissionStatus.RECEIVED, acceptedAt: new Date() })),
      },
    };
    const prisma: any = {
      candidateProfile: { findUnique: jest.fn().mockResolvedValue(profile) },
      aiInterviewSession: { findUnique: jest.fn().mockResolvedValue(session) },
      aiInterviewAnswerSubmission: {
        findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((work) => work(tx)),
    };
    const r2: any = {
      putObject: jest.fn().mockResolvedValue(undefined),
      downloadObject: jest.fn().mockResolvedValue(Buffer.from('audio')),
      deleteObject: jest.fn().mockResolvedValue(undefined),
    };
    const speech: any = { transcribe: jest.fn() };
    const assessment: any = { assessSessionAutomatically: jest.fn().mockResolvedValue(null) };
    return { service: new CandidateAiInterviewSubmissionService(prisma, r2, speech, assessment), prisma, tx, r2, speech };
  }

  it('accepts only the question currently selected by the persisted progression', async () => {
    const { service, r2 } = setup();
    await expect(service.acceptAnswer(actor, session.id, {
      questionId: 'q2', submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    }, { buffer: Buffer.from('audio'), mimetype: 'audio/webm' })).rejects.toBeInstanceOf(ConflictException);
    expect(r2.putObject).not.toHaveBeenCalled();
  });

  it('does not expose or store audio for a session owned by another candidate', async () => {
    const { service, prisma, r2 } = setup();
    prisma.candidateProfile.findUnique.mockResolvedValue({ id: 'different-profile' });
    await expect(service.acceptAnswer(actor, session.id, {
      questionId: 'q1', submissionToken: 'foreign-token',
    }, { buffer: Buffer.from('audio'), mimetype: 'audio/webm' })).rejects.toBeInstanceOf(NotFoundException);
    expect(r2.putObject).not.toHaveBeenCalled();
  });

  it('persists acceptance and returns the next prepared question without calling transcription', async () => {
    const { service, tx, r2, speech } = setup();
    const result = await service.acceptAnswer(actor, session.id, {
      questionId: 'q1', submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    }, { buffer: Buffer.from('audio'), mimetype: 'audio/webm' });

    expect(r2.putObject).toHaveBeenCalledTimes(1);
    expect(tx.aiInterviewAnswerSubmission.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ questionId: 'q1' }) }));
    expect(tx.aiInterviewSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: AiInterviewSessionStatus.IN_PROGRESS }) }));
    expect(result.status).toBe(AiInterviewAnswerSubmissionStatus.RECEIVED);
    expect(result.nextQuestion?.id).toBe('q2');
    expect(speech.transcribe).not.toHaveBeenCalled();
  });

  it('does not trigger final assessment until a slow transcription has been persisted', async () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
    const { service, prisma, tx, r2, speech } = setup();
    let submission: any = {
      id: 'sub-final', aiInterviewSessionId: session.id, questionId: 'q1',
      submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', storageKey: 'answers/a.webm',
      mimeType: 'audio/webm', status: AiInterviewAnswerSubmissionStatus.RECEIVED,
      attemptCount: 0, leaseToken: null,
    };
    session.questionPlan = { questions: [plan.questions[0]] };
    prisma.aiInterviewAnswerSubmission.findMany
      .mockResolvedValueOnce([{ id: submission.id }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ questionId: 'q1', status: AiInterviewAnswerSubmissionStatus.COMPLETED }]);
    prisma.aiInterviewAnswerSubmission.findUnique.mockImplementation(async () => submission);
    prisma.aiInterviewAnswerSubmission.updateMany.mockImplementation(async ({ data }: any) => {
      if (data.status === AiInterviewAnswerSubmissionStatus.PROCESSING) {
        submission = { ...submission, ...data, attemptCount: 1 };
      }
      return { count: 1 };
    });
    prisma.aiInterviewSession.findUnique.mockResolvedValue({
      ...session,
      status: AiInterviewSessionStatus.COMPLETION_PENDING,
      answerSubmissions: [{ questionId: 'q1', status: AiInterviewAnswerSubmissionStatus.COMPLETED }],
    });
    tx.aiInterviewAnswerSubmission.findUnique.mockImplementation(async () => submission);
    tx.aiInterviewAnswerSubmission.updateMany.mockResolvedValue({ count: 1 });
    tx.aiInterviewSession.findUnique.mockResolvedValue(session);
    tx.aiInterviewSession.updateMany.mockResolvedValue({ count: 1 });

    let finishTranscription!: (value: any) => void;
    let transcriptionStarted!: () => void;
    const started = new Promise<void>((resolve) => { transcriptionStarted = resolve; });
    speech.transcribe.mockImplementation(() => new Promise((resolve) => {
      finishTranscription = resolve;
      transcriptionStarted();
    }));

    const work = service.processPendingBatch();
    await started;
    expect(service['assessmentService'].assessSessionAutomatically).not.toHaveBeenCalled();

    finishTranscription({ transcript: 'A complete answer.', isSilentOrInaudible: false });
    await work;
    expect(service['assessmentService'].assessSessionAutomatically).toHaveBeenCalledWith(session.id);
  });

  it('replays the same accepted audio token and rejects different bytes for that token', async () => {
    const { service, prisma, r2 } = setup();
    const audio = Buffer.from('original recording');
    prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue({
      id: 'accepted-1', aiInterviewSessionId: session.id, questionId: 'q1',
      submissionToken: 'stable-token', payloadSha256: createHash('sha256').update(audio).digest('hex'),
      acceptedNextQuestionId: 'q2', status: AiInterviewAnswerSubmissionStatus.RECEIVED,
      acceptedAt: new Date(),
    });

    // The session has advanced to q2 after the original acceptance; a replay reports that live state.
    session.sessionProgression = { currentQuestionId: 'q2', completedQuestionIds: [], totalQuestionsAsked: 2 };
    const replay = await service.acceptAnswer(actor, session.id, { questionId: 'q1', submissionToken: 'stable-token' },
      { buffer: audio, mimetype: 'audio/webm' });
    expect(replay.nextQuestion?.id).toBe('q2');
    expect(replay.isReplay).toBe(true);
    expect(replay.sessionStatus).toBe(AiInterviewSessionStatus.IN_PROGRESS);
    expect(r2.putObject).not.toHaveBeenCalled();
    await expect(service.acceptAnswer(actor, session.id, { questionId: 'q1', submissionToken: 'stable-token' },
      { buffer: Buffer.from('different recording'), mimetype: 'audio/webm' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('preserves the progression error if cleanup of an uncommitted R2 upload also fails', async () => {
    const { service, prisma, r2 } = setup();
    prisma.$transaction.mockRejectedValue(new ConflictException('Interview progression changed'));
    r2.deleteObject.mockRejectedValue(new Error('R2 delete unavailable'));

    await expect(service.acceptAnswer(actor, session.id, { questionId: 'q1', submissionToken: 'race-token' },
      { buffer: Buffer.from('audio'), mimetype: 'audio/webm' })).rejects.toThrow('Interview progression changed');
    expect(r2.deleteObject).toHaveBeenCalledTimes(1);
  });

  it('recovers a processing row after its lease expires on a new service instance', async () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
    const { prisma, tx, r2, speech } = setup();
    const oldRow: any = {
      id: 'expired-lease', aiInterviewSessionId: session.id, questionId: 'q1',
      storageKey: 'answers/restart.webm', mimeType: 'audio/webm',
      status: AiInterviewAnswerSubmissionStatus.PROCESSING, attemptCount: 1,
      leaseToken: 'dead-worker', leaseExpiresAt: new Date(Date.now() - 1000),
    };
    let row = oldRow;
    prisma.aiInterviewAnswerSubmission.findMany.mockResolvedValueOnce([{ id: row.id }]).mockResolvedValueOnce([]);
    prisma.aiInterviewAnswerSubmission.findUnique.mockImplementation(async () => row);
    prisma.aiInterviewAnswerSubmission.updateMany.mockImplementation(async ({ data }: any) => {
      if (data.status === AiInterviewAnswerSubmissionStatus.PROCESSING) {
        row = { ...row, ...data, attemptCount: row.attemptCount + 1 };
      }
      return { count: 1 };
    });
    tx.aiInterviewAnswerSubmission.findUnique.mockImplementation(async () => row);
    tx.aiInterviewAnswerSubmission.updateMany.mockResolvedValue({ count: 1 });
    tx.aiInterviewSession.findUnique.mockResolvedValue(session);
    speech.transcribe.mockResolvedValue({ transcript: 'Recovered after restart.', isSilentOrInaudible: false });

    const restartedWorker = new CandidateAiInterviewSubmissionService(prisma, r2, speech, { assessSessionAutomatically: jest.fn() } as any);
    const result = await restartedWorker.processPendingBatch();

    expect(result).toEqual({ claimed: 1, completed: 1, failed: 0 });
    expect(r2.downloadObject).toHaveBeenCalledWith(oldRow.storageKey);
    expect(speech.transcribe).toHaveBeenCalledTimes(1);
    expect(tx.aiInterviewAnswerSubmission.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: AiInterviewAnswerSubmissionStatus.COMPLETED, transcriptCiphertext: expect.any(Uint8Array) }),
    }));
  });

  it('marks inaudible audio failed for re-recording without starting final evaluation', async () => {
    const { service, prisma, speech } = setup();
    let row: any = {
      id: 'inaudible-answer', aiInterviewSessionId: session.id, questionId: 'q1',
      storageKey: 'answers/inaudible.webm', mimeType: 'audio/webm',
      status: AiInterviewAnswerSubmissionStatus.RECEIVED, attemptCount: 0,
    };
    prisma.aiInterviewAnswerSubmission.findMany.mockResolvedValueOnce([{ id: row.id }]).mockResolvedValueOnce([]);
    prisma.aiInterviewAnswerSubmission.findUnique.mockImplementation(async () => row);
    prisma.aiInterviewAnswerSubmission.updateMany.mockImplementation(async ({ where, data }: any) => {
      if (where.id === row.id && data.status) row = { ...row, ...data, attemptCount: data.attemptCount ? row.attemptCount + 1 : row.attemptCount };
      return { count: 1 };
    });
    speech.transcribe.mockResolvedValue({ transcript: '', isSilentOrInaudible: true });

    const result = await service.processPendingBatch();

    expect(result).toEqual({ claimed: 1, completed: 0, failed: 1 });
    expect(prisma.aiInterviewAnswerSubmission.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: AiInterviewAnswerSubmissionStatus.FAILED, safeErrorCode: 'INAUDIBLE', audioExpiresAt: expect.any(Date) }),
    }));
    expect(service['assessmentService'].assessSessionAutomatically).not.toHaveBeenCalled();
  });

  it('accepts a new recording for an earlier failed question without replacing later progress', async () => {
    const { service, prisma, tx, speech } = setup();
    const progressed = {
      ...session, status: AiInterviewSessionStatus.COMPLETION_PENDING,
      sessionProgression: { currentQuestionId: null, completedQuestionIds: ['q2'], totalQuestionsAsked: 2 },
    };
    prisma.aiInterviewSession.findUnique.mockResolvedValue(progressed);
    tx.aiInterviewSession.findUnique.mockResolvedValue(progressed);
    const findPrevious = async ({ where }: any) => where.status === AiInterviewAnswerSubmissionStatus.FAILED
      ? { id: 'failed-q1', status: 'FAILED' } : null;
    prisma.aiInterviewAnswerSubmission.findFirst.mockImplementation(findPrevious);
    tx.aiInterviewAnswerSubmission.findFirst.mockImplementation(findPrevious);

    const accepted = await service.acceptAnswer(actor, session.id, { questionId: 'q1', submissionToken: 'new-recording-token' },
      { buffer: Buffer.from('new clear answer'), mimetype: 'audio/webm' });

    expect(accepted.status).toBe(AiInterviewAnswerSubmissionStatus.RECEIVED);
    expect(accepted.isInterviewSubmitted).toBe(true);
    expect(tx.aiInterviewSession.updateMany).not.toHaveBeenCalled();
    expect(speech.transcribe).not.toHaveBeenCalled();
  });

  it('requires a new recording when the transcript cannot be decrypted', async () => {
    const { service, prisma } = setup();
    prisma.aiInterviewAnswerSubmission.findFirst.mockResolvedValue({
      id: 'corrupt-answer', aiInterviewSessionId: session.id,
      status: AiInterviewAnswerSubmissionStatus.FAILED, safeErrorCode: 'TRANSCRIPT_UNAVAILABLE',
    });
    await expect(service.retrySubmission(actor, session.id, 'corrupt-answer')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.aiInterviewAnswerSubmission.updateMany).not.toHaveBeenCalled();
  });

  it('clears encrypted evidence and removes retained audio for abandoned or expired sessions', async () => {
    const { service, prisma, r2, speech } = setup();
    prisma.aiInterviewAnswerSubmission.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'orphan-audio', storageKey: 'answers/orphan.webm', status: AiInterviewAnswerSubmissionStatus.FAILED }]);

    await service.processPendingBatch();

    expect(prisma.aiInterviewAnswerSubmission.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ aiInterviewSession: expect.objectContaining({ status: { in: [AiInterviewSessionStatus.ABANDONED, AiInterviewSessionStatus.EXPIRED] } }) }),
      data: expect.objectContaining({
        status: AiInterviewAnswerSubmissionStatus.FAILED,
        transcriptCiphertext: null, transcriptIv: null, transcriptAuthTag: null,
      }),
    }));
    expect(r2.deleteObject).toHaveBeenCalledWith('answers/orphan.webm');
    expect(speech.transcribe).not.toHaveBeenCalled();
  });

  describe('Milestone 1: ownership-first replay, truthful replay results and deadline enforcement', () => {
    const deadline = new Date('2026-10-28T10:20:00.000Z');
    const audio = Buffer.from('original recording');
    const audioHash = createHash('sha256').update(audio).digest('hex');
    const acceptedRow = (overrides: Record<string, any> = {}) => ({
      id: 'accepted-1', aiInterviewSessionId: session.id, questionId: 'q1',
      submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', payloadSha256: audioHash,
      acceptedNextQuestionId: 'q2', status: AiInterviewAnswerSubmissionStatus.COMPLETED,
      acceptedAt: new Date('2026-10-28T10:05:00.000Z'), ...overrides,
    });
    const submit = (service: any, questionId = 'q1', buffer = audio) => service.acceptAnswer(
      actor, session.id, { questionId, submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' },
      { buffer, mimetype: 'audio/webm' },
    );

    afterEach(() => {
      jest.useRealTimers();
    });

    it('B2: checks session ownership before looking up or comparing a submission token', async () => {
      const { service, prisma, r2 } = setup();
      prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...session, candidateProfileId: 'someone-else' });
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow({ payloadSha256: 'different' }));

      // A foreign session yields 404 (not the 409 "different data" that would reveal the token exists).
      await expect(submit(service)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.aiInterviewAnswerSubmission.findUnique).not.toHaveBeenCalled();
      expect(r2.putObject).not.toHaveBeenCalled();
    });

    it('B3: replays a prior accepted answer after expiry, reporting the real status and no next question', async () => {
      const { service, prisma, tx, r2 } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 120_000));
      prisma.aiInterviewSession.findUnique.mockResolvedValue({
        ...session, status: AiInterviewSessionStatus.EXPIRED, deadlineAt: deadline,
      });
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow());

      const replay = await submit(service);

      expect(replay).toEqual(expect.objectContaining({
        id: 'accepted-1', isReplay: true, sessionStatus: AiInterviewSessionStatus.EXPIRED,
        nextQuestion: null, isInterviewSubmitted: false,
      }));
      expect(replay.message).toContain('the interview has ended (status: EXPIRED)');
      expect(replay.message).not.toContain('next prepared question is ready');
      expect(r2.putObject).not.toHaveBeenCalled();
      expect(tx.aiInterviewAnswerSubmission.create).not.toHaveBeenCalled();
    });

    it('B3: a replay on an overdue IN_PROGRESS session expires it lazily instead of offering a next question', async () => {
      const { service, prisma } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 31_000));
      const overdue = { ...session, status: AiInterviewSessionStatus.IN_PROGRESS, deadlineAt: deadline };
      prisma.aiInterviewSession.findUnique
        .mockResolvedValueOnce(overdue)
        .mockResolvedValueOnce(overdue)
        .mockResolvedValueOnce({ ...overdue, status: AiInterviewSessionStatus.EXPIRED });
      prisma.aiInterviewSession.updateMany = jest.fn().mockResolvedValue({ count: 1 });
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow());

      const replay = await submit(service);

      expect(prisma.aiInterviewSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: AiInterviewSessionStatus.EXPIRED }),
      }));
      expect(replay.sessionStatus).toBe(AiInterviewSessionStatus.EXPIRED);
      expect(replay.nextQuestion).toBeNull();
    });

    it('B3: replay of an answer in a submitted interview reports the interview as submitted', async () => {
      const { service, prisma } = setup();
      prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...session, status: AiInterviewSessionStatus.COMPLETED });
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow({ acceptedNextQuestionId: null }));

      const replay = await submit(service);

      expect(replay).toEqual(expect.objectContaining({
        isReplay: true, sessionStatus: AiInterviewSessionStatus.COMPLETED, isInterviewSubmitted: true, nextQuestion: null,
      }));
    });

    it('B3: replay while still active returns the session\'s CURRENT question, not a stale one', async () => {
      const { service, prisma } = setup();
      prisma.aiInterviewSession.findUnique.mockResolvedValue({
        ...session,
        sessionProgression: { currentQuestionId: 'q2', completedQuestionIds: ['q1'], totalQuestionsAsked: 2 },
      });
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow());

      const replay = await submit(service);

      expect(replay.isReplay).toBe(true);
      expect(replay.sessionStatus).toBe(AiInterviewSessionStatus.IN_PROGRESS);
      expect(replay.nextQuestion?.id).toBe('q2');
    });

    it('rejects reuse of a submission token for a different question (even with identical audio)', async () => {
      const { service, prisma, r2 } = setup();
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(acceptedRow());

      await expect(submit(service, 'q2')).rejects.toThrow('Submission token was already used with different answer data');
      expect(r2.putObject).not.toHaveBeenCalled();
    });

    it('rejects a new answer on an IN_PROGRESS session after deadline + grace, before storing audio', async () => {
      const { service, prisma, r2 } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 30_000));
      prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...session, deadlineAt: deadline });

      await expect(submit(service)).rejects.toThrow('Interview session deadline has expired');
      expect(r2.putObject).not.toHaveBeenCalled();
    });

    it('accepts a final answer arriving inside the 30s grace window', async () => {
      const { service, prisma, tx, r2 } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 20_000));
      const live = { ...session, deadlineAt: deadline };
      prisma.aiInterviewSession.findUnique.mockResolvedValue(live);
      tx.aiInterviewSession.findUnique.mockResolvedValue(live);

      const accepted = await submit(service, 'q1', Buffer.from('in-flight answer'));

      expect(accepted.isReplay).toBe(false);
      expect(r2.putObject).toHaveBeenCalledTimes(1);
    });

    it('rejects a replacement answer in COMPLETION_PENDING once deadline + grace has passed', async () => {
      const { service, prisma, r2 } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 60_000));
      prisma.aiInterviewSession.findUnique.mockResolvedValue({
        ...session, status: AiInterviewSessionStatus.COMPLETION_PENDING, deadlineAt: deadline,
        sessionProgression: { currentQuestionId: null, completedQuestionIds: ['q2'], totalQuestionsAsked: 2 },
      });

      await expect(submit(service, 'q1', Buffer.from('late re-record'))).rejects.toThrow('Interview session deadline has expired');
      expect(r2.putObject).not.toHaveBeenCalled();
    });

    it('rejects new answers on ABANDONED and EXPIRED sessions', async () => {
      for (const status of [AiInterviewSessionStatus.ABANDONED, AiInterviewSessionStatus.EXPIRED]) {
        const { service, prisma, r2 } = setup();
        prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...session, status });
        await expect(submit(service)).rejects.toThrow(`not accepting answers in '${status}' status`);
        expect(r2.putObject).not.toHaveBeenCalled();
      }
    });

    it('maps a one-active-answer-per-question index violation to 409 and removes the uploaded audio', async () => {
      const { service, prisma, r2 } = setup();
      const { Prisma } = jest.requireActual('@prisma/client');
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002', clientVersion: 'test', meta: { target: 'ai_interview_answer_submissions_one_active_per_question_idx' },
        }),
      );
      // No same-token row exists, so the violation came from the active-per-question index.
      prisma.aiInterviewAnswerSubmission.findUnique.mockResolvedValue(null);

      await expect(submit(service)).rejects.toThrow('An answer for this question is already processing');
      expect(r2.deleteObject).toHaveBeenCalledTimes(1);
    });

    it('retrying a stored failed answer is rejected after deadline + grace and on index conflicts', async () => {
      const { service, prisma } = setup();
      jest.useFakeTimers();
      jest.setSystemTime(new Date(deadline.getTime() + 60_000));
      prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...session, deadlineAt: deadline });
      prisma.aiInterviewAnswerSubmission.findFirst.mockResolvedValue({
        id: 'failed-1', aiInterviewSessionId: session.id, status: AiInterviewAnswerSubmissionStatus.FAILED,
        safeErrorCode: 'TRANSCRIPTION_UNAVAILABLE',
      });
      await expect(service.retrySubmission(actor, session.id, 'failed-1')).rejects.toThrow('Interview session deadline has expired');
      expect(prisma.aiInterviewAnswerSubmission.updateMany).not.toHaveBeenCalled();

      jest.setSystemTime(new Date(deadline.getTime() - 60_000));
      const { Prisma } = jest.requireActual('@prisma/client');
      prisma.aiInterviewAnswerSubmission.updateMany.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
      );
      await expect(service.retrySubmission(actor, session.id, 'failed-1')).rejects.toThrow(
        'Another answer for this question is already processing',
      );
    });
  });
});
