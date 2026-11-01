import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AiInterviewAnswerSubmission,
  AiInterviewAnswerSubmissionStatus,
  AiInterviewMode,
  AiInterviewSession,
  AiInterviewSessionStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { randomUUID, createHash } from 'crypto';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { R2StorageService } from '../../../integrations/storage/r2-storage.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import {
  ActiveQuestionDetails,
  ALLOWED_AUDIO_MIME_TYPES,
  deadlineGraceCutoff,
  isPastDeadlineWithGrace,
  MAX_AUDIO_SIZE_BYTES,
  PreparedQuestionPlan,
  SessionProgressionState,
} from './candidate-ai-interview.constants';
import { ISpeechToTextProvider, SPEECH_TO_TEXT_PROVIDER } from './speech-to-text-provider.interface';
import { Inject } from '@nestjs/common';
import {
  AcceptedAiInterviewAnswerDto,
  AiInterviewAnswerSubmissionStatusDto,
} from './dto/ai-interview-answer-submission.dto';

const MAX_PROCESSING_ATTEMPTS = 3;
const PROCESSING_LEASE_MS = 180_000;
const RETRY_DELAY_MS = 15_000;
const FAILED_AUDIO_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class CandidateAiInterviewSubmissionService {
  private readonly logger = new Logger(CandidateAiInterviewSubmissionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
    @Inject(SPEECH_TO_TEXT_PROVIDER)
    private readonly speechService: ISpeechToTextProvider,
    private readonly assessmentService: CandidateAiInterviewAssessmentService,
  ) {}

  private async resolveCandidateProfile(actor: AuthenticatedUser) {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
    });
    if (!profile) throw new NotFoundException('Interview session not found');
    return profile;
  }

  private cleanMimeType(mimeType: string | undefined): string {
    const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIME_TYPES.includes(clean)) {
      throw new BadRequestException(
        `Unsupported audio format '${mimeType}'. Supported formats: ${ALLOWED_AUDIO_MIME_TYPES.join(', ')}`,
      );
    }
    return clean;
  }

  private extensionForMimeType(mimeType: string): string {
    const extensions: Record<string, string> = {
      'audio/webm': 'webm',
      'audio/wav': 'wav',
      'audio/mp4': 'mp4',
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/x-m4a': 'm4a',
      'audio/aac': 'aac',
    };
    return extensions[mimeType] || 'webm';
  }

  private getQuestion(
    plan: PreparedQuestionPlan,
    questionId: string | null,
  ): ActiveQuestionDetails | null {
    if (!questionId) return null;
    const question = plan.questions.find((item) => item.id === questionId);
    if (!question) return null;
    return {
      id: question.id,
      order: question.order,
      category: question.category,
      prompt: question.prompt,
      competency: question.competency,
      groundingContext: question.groundingContext,
      isFollowUp: false,
      parentQuestionId: null,
    };
  }

  private baseProgression(
    stored: Prisma.JsonValue | null,
    plan: PreparedQuestionPlan,
  ): SessionProgressionState {
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      const existing = stored as unknown as SessionProgressionState;
      const questionIds = new Set(plan.questions.map((question) => question.id));
      const completedQuestionIds = (existing.completedQuestionIds || []).filter((id) => questionIds.has(id));
      const currentQuestionId = existing.currentQuestionId === null
        ? null
        : questionIds.has(existing.currentQuestionId || '')
          ? existing.currentQuestionId
          : plan.questions.find((question) => !completedQuestionIds.includes(question.id))?.id ?? null;
      return {
        currentQuestionId,
        completedQuestionIds,
        followUpCounts: {},
        totalQuestionsAsked: existing.totalQuestionsAsked || 1,
        maxQuestionCap: plan.questions.length,
        activeFollowUp: null,
        lastSubmissionToken: existing.lastSubmissionToken,
        lastSubmissionOutcome: existing.lastSubmissionOutcome,
        assessmentAttempts: existing.assessmentAttempts,
      };
    }
    return {
      currentQuestionId: plan.questions[0]?.id ?? null,
      completedQuestionIds: [],
      followUpCounts: {},
      totalQuestionsAsked: plan.questions.length > 0 ? 1 : 0,
      maxQuestionCap: plan.questions.length,
      activeFollowUp: null,
    };
  }

  private async findOwnedSession(actor: AuthenticatedUser, sessionId: string) {
    const profile = await this.resolveCandidateProfile(actor);
    const session = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }
    return { profile, session };
  }

  private async resultFor(
    row: AiInterviewAnswerSubmission,
    isReplay = false,
  ): Promise<AcceptedAiInterviewAnswerDto> {
    let session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: row.aiInterviewSessionId },
    });
    const plan = session?.questionPlan as unknown as PreparedQuestionPlan | null;
    const base = {
      id: row.id,
      sessionId: row.aiInterviewSessionId,
      questionId: row.questionId,
      submissionToken: row.submissionToken,
      status: row.status,
      acceptedAt: row.acceptedAt,
      isReplay,
    };

    if (!isReplay) {
      const isInterviewSubmitted = row.acceptedNextQuestionId === null;
      return {
        ...base,
        sessionStatus: session?.status ?? null,
        nextQuestion: plan ? this.getQuestion(plan, row.acceptedNextQuestionId) : null,
        isInterviewSubmitted,
        message: isInterviewSubmitted
          ? 'Final answer safely accepted. Interview submitted; report processing will continue in the background.'
          : 'Answer safely accepted. The next prepared question is ready.',
      };
    }

    // Replays describe the session as it is now, not as it was when the answer was accepted.
    if (session?.status === AiInterviewSessionStatus.IN_PROGRESS && isPastDeadlineWithGrace(session.deadlineAt)) {
      await this.prisma.aiInterviewSession.updateMany({
        where: {
          id: session.id,
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: deadlineGraceCutoff() },
        },
        data: { status: AiInterviewSessionStatus.EXPIRED, completedAt: session.deadlineAt },
      });
      session = await this.prisma.aiInterviewSession.findUnique({ where: { id: row.aiInterviewSessionId } });
    }

    const sessionStatus = session?.status ?? null;
    if (sessionStatus === AiInterviewSessionStatus.IN_PROGRESS && plan) {
      const progression = this.baseProgression(session!.sessionProgression, plan);
      return {
        ...base,
        sessionStatus,
        nextQuestion: this.getQuestion(plan, progression.currentQuestionId),
        isInterviewSubmitted: false,
        message: 'This answer was already accepted. Continue with the current question.',
      };
    }
    if (
      sessionStatus === AiInterviewSessionStatus.COMPLETION_PENDING ||
      sessionStatus === AiInterviewSessionStatus.COMPLETED
    ) {
      return {
        ...base,
        sessionStatus,
        nextQuestion: null,
        isInterviewSubmitted: true,
        message: 'This answer was already accepted. The interview has been submitted.',
      };
    }
    return {
      ...base,
      sessionStatus,
      nextQuestion: null,
      isInterviewSubmitted: false,
      message: `This answer was already accepted, but the interview has ended (status: ${sessionStatus ?? 'UNKNOWN'}). No further answers can be submitted.`,
    };
  }

  /**
   * Stores audio privately, then atomically records acceptance and advances only to
   * the next question in the already-persisted question plan.
   */
  async acceptAnswer(
    actor: AuthenticatedUser,
    sessionId: string,
    dto: { questionId: string; submissionToken: string },
    file?: { buffer?: Buffer; size?: number; mimetype?: string },
  ): Promise<AcceptedAiInterviewAnswerDto> {
    const profile = await this.resolveCandidateProfile(actor);
    if (!file?.buffer?.length) throw new BadRequestException('Audio recording file is required');
    if (file.buffer.length > MAX_AUDIO_SIZE_BYTES) {
      throw new BadRequestException(`Audio file exceeds maximum allowed limit of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)} MB`);
    }
    const mimeType = this.cleanMimeType(file.mimetype);
    const payloadSha256 = createHash('sha256').update(file.buffer).digest('hex');

    // Ownership comes first so nothing about another candidate's submissions (not even
    // whether a token exists) is revealed. Unknown and foreign sessions look identical.
    const snapshot = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
    if (!snapshot || snapshot.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // Idempotent replay of an already-accepted submission. Replays are answered even after the
    // session has ended, but report the session's real state and never create or reopen anything.
    const prior = await this.prisma.aiInterviewAnswerSubmission.findUnique({
      where: {
        aiInterviewSessionId_submissionToken: {
          aiInterviewSessionId: sessionId,
          submissionToken: dto.submissionToken,
        },
      },
    });
    if (prior) {
      if (prior.payloadSha256 !== payloadSha256 || prior.questionId !== dto.questionId) {
        throw new ConflictException('Submission token was already used with different answer data');
      }
      return this.resultFor(prior, true);
    }

    // Reject unselected questions and ended sessions before writing any bytes to R2.
    const snapshotPlan = snapshot.questionPlan as unknown as PreparedQuestionPlan | null;
    if (!snapshotPlan?.questions?.some((question) => question.id === dto.questionId)) {
      throw new BadRequestException('Question is not part of this interview plan');
    }
    this.assertAcceptingNewAnswers(snapshot);
    const snapshotProgression = this.baseProgression(snapshot.sessionProgression, snapshotPlan);
    if (snapshotProgression.currentQuestionId !== dto.questionId) {
      const failedAnswer = await this.prisma.aiInterviewAnswerSubmission.findFirst({
        where: {
          aiInterviewSessionId: sessionId,
          questionId: dto.questionId,
          status: AiInterviewAnswerSubmissionStatus.FAILED,
        },
      });
      const completedAnswer = await this.prisma.aiInterviewAnswerSubmission.findFirst({
        where: {
          aiInterviewSessionId: sessionId,
          questionId: dto.questionId,
          status: AiInterviewAnswerSubmissionStatus.COMPLETED,
        },
      });
      if (!failedAnswer || completedAnswer) {
        throw new ConflictException('Submitted question is not currently selected by the interview');
      }
    }

    const keySessionId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
    const storageKey = `ai-interview-answers/${keySessionId}/${randomUUID()}.${this.extensionForMimeType(mimeType)}`;
    await this.r2Storage.putObject({ key: storageKey, buffer: file.buffer, contentType: mimeType });

    let accepted: AiInterviewAnswerSubmission | null = null;
    let replay = false;
    try {
      accepted = await this.prisma.$transaction(async (tx) => {
        const session = await tx.aiInterviewSession.findUnique({ where: { id: sessionId } });
        if (!session || session.candidateProfileId !== profile.id) {
          throw new NotFoundException('Interview session not found');
        }

        // Resolve a concurrent retry of the same token inside the transaction.
        const existing = await tx.aiInterviewAnswerSubmission.findUnique({
          where: {
            aiInterviewSessionId_submissionToken: {
              aiInterviewSessionId: sessionId,
              submissionToken: dto.submissionToken,
            },
          },
        });
        if (existing) {
          if (existing.payloadSha256 !== payloadSha256 || existing.questionId !== dto.questionId) {
            throw new ConflictException('Submission token was already used with different answer data');
          }
          replay = true;
          return existing;
        }

        const plan = session.questionPlan as unknown as PreparedQuestionPlan | null;
        if (!plan?.questions?.length) throw new ConflictException('Interview questions are not prepared');
        this.assertAcceptingNewAnswers(session);

        const progression = this.baseProgression(session.sessionProgression, plan);
        const questionIndex = plan.questions.findIndex((question) => question.id === dto.questionId);
        if (questionIndex < 0) throw new BadRequestException('Question is not part of this interview plan');
        const isCurrentQuestion = progression.currentQuestionId === dto.questionId;
        let isReplacement = false;

        if (!isCurrentQuestion) {
          const priorFailed = await tx.aiInterviewAnswerSubmission.findFirst({
            where: {
              aiInterviewSessionId: sessionId,
              questionId: dto.questionId,
              status: AiInterviewAnswerSubmissionStatus.FAILED,
            },
            orderBy: { createdAt: 'desc' },
          });
          const priorCompleted = await tx.aiInterviewAnswerSubmission.findFirst({
            where: {
              aiInterviewSessionId: sessionId,
              questionId: dto.questionId,
              status: AiInterviewAnswerSubmissionStatus.COMPLETED,
            },
          });
          if (!priorFailed || priorCompleted) {
            throw new ConflictException('Submitted question is not currently selected by the interview');
          }
          isReplacement = true;
        }

        const pendingForQuestion = await tx.aiInterviewAnswerSubmission.findFirst({
          where: {
            aiInterviewSessionId: sessionId,
            questionId: dto.questionId,
            status: { in: [AiInterviewAnswerSubmissionStatus.RECEIVED, AiInterviewAnswerSubmissionStatus.PROCESSING] },
          },
        });
        if (pendingForQuestion) throw new ConflictException('An answer for this question is already processing');

        const nextQuestion = isCurrentQuestion ? plan.questions[questionIndex + 1] || null : null;
        const submission = await tx.aiInterviewAnswerSubmission.create({
          data: {
            aiInterviewSessionId: sessionId,
            questionId: dto.questionId,
            submissionToken: dto.submissionToken,
            payloadSha256,
            storageKey,
            mimeType,
            sizeBytes: file.buffer!.length,
            acceptedNextQuestionId: isReplacement ? progression.currentQuestionId : nextQuestion?.id ?? null,
          },
        });

        if (isCurrentQuestion) {
          const nextProgression: SessionProgressionState = {
            ...progression,
            currentQuestionId: nextQuestion?.id ?? null,
            totalQuestionsAsked: Math.min(questionIndex + 2, plan.questions.length),
            maxQuestionCap: plan.questions.length,
            activeFollowUp: null,
            followUpCounts: {},
          };
          const update = await tx.aiInterviewSession.updateMany({
            where: {
              id: sessionId,
              candidateProfileId: profile.id,
              status: AiInterviewSessionStatus.IN_PROGRESS,
              progressionVersion: session.progressionVersion,
            },
            data: {
              status: nextQuestion ? AiInterviewSessionStatus.IN_PROGRESS : AiInterviewSessionStatus.COMPLETION_PENDING,
              completedAt: nextQuestion ? undefined : new Date(),
              progressionVersion: { increment: 1 },
              sessionProgression: nextProgression as unknown as Prisma.InputJsonValue,
            },
          });
          if (update.count !== 1) throw new ConflictException('Interview progression changed; refresh and retry');
        }
        return submission;
      });
    } catch (err: any) {
      try {
        await this.r2Storage.deleteObject(storageKey);
      } catch (cleanupError: any) {
        this.logger.warn(`Could not remove uncommitted answer audio ${storageKey}: ${cleanupError?.message}`);
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const duplicate = await this.prisma.aiInterviewAnswerSubmission.findUnique({
          where: {
            aiInterviewSessionId_submissionToken: {
              aiInterviewSessionId: sessionId,
              submissionToken: dto.submissionToken,
            },
          },
        });
        if (duplicate && duplicate.payloadSha256 === payloadSha256 && duplicate.questionId === dto.questionId) {
          return this.resultFor(duplicate, true);
        }
        if (duplicate) throw new ConflictException('Submission token was already used with different answer data');
        // No same-token row: the one-active-answer-per-question index rejected a concurrent answer.
        throw new ConflictException('An answer for this question is already processing');
      }
      throw err;
    }

    if (!accepted) throw new ConflictException('Answer submission could not be accepted');
    if (replay) {
      try {
        await this.r2Storage.deleteObject(storageKey);
      } catch (cleanupError: any) {
        this.logger.warn(`Could not remove duplicate answer audio ${storageKey}: ${cleanupError?.message}`);
      }
    }
    return this.resultFor(accepted, replay);
  }

  /**
   * New answers (and reprocessing of stored failed answers) are only accepted while the
   * interview is running or awaiting final transcripts, and never after deadline + grace.
   */
  private assertAcceptingNewAnswers(session: AiInterviewSession): void {
    if (
      session.status !== AiInterviewSessionStatus.IN_PROGRESS &&
      session.status !== AiInterviewSessionStatus.COMPLETION_PENDING
    ) {
      throw new ConflictException(`Interview session is not accepting answers in '${session.status}' status`);
    }
    if (isPastDeadlineWithGrace(session.deadlineAt)) {
      throw new ConflictException('Interview session deadline has expired');
    }
  }

  async getSubmissionStatus(
    actor: AuthenticatedUser,
    sessionId: string,
    submissionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto> {
    const { session } = await this.findOwnedSession(actor, sessionId);
    const submission = await this.prisma.aiInterviewAnswerSubmission.findFirst({
      where: { id: submissionId, aiInterviewSessionId: session.id },
    });
    if (!submission) throw new NotFoundException('Answer submission not found');
    return this.toStatusDto(submission);
  }

  async listSubmissionStatuses(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto[]> {
    const { session } = await this.findOwnedSession(actor, sessionId);
    const submissions = await this.prisma.aiInterviewAnswerSubmission.findMany({
      where: { aiInterviewSessionId: session.id },
      orderBy: [{ acceptedAt: 'asc' }, { createdAt: 'asc' }],
    });
    return submissions.map((item) => this.toStatusDto(item));
  }

  async retrySubmission(
    actor: AuthenticatedUser,
    sessionId: string,
    submissionId: string,
  ): Promise<AiInterviewAnswerSubmissionStatusDto> {
    const { session } = await this.findOwnedSession(actor, sessionId);
    const submission = await this.prisma.aiInterviewAnswerSubmission.findFirst({
      where: { id: submissionId, aiInterviewSessionId: session.id },
    });
    if (!submission) throw new NotFoundException('Answer submission not found');
    if (submission.status !== AiInterviewAnswerSubmissionStatus.FAILED) {
      throw new ConflictException('Only failed answer submissions can be retried');
    }
    if (['INAUDIBLE', 'AUDIO_EXPIRED', 'TRANSCRIPT_UNAVAILABLE'].includes(submission.safeErrorCode || '')) {
      throw new ConflictException('The stored recording cannot be retried. Record a new answer for this question instead.');
    }
    this.assertAcceptingNewAnswers(session);
    let updated: Prisma.BatchPayload;
    try {
      updated = await this.prisma.aiInterviewAnswerSubmission.updateMany({
        where: { id: submission.id, status: AiInterviewAnswerSubmissionStatus.FAILED },
        data: {
          status: AiInterviewAnswerSubmissionStatus.RECEIVED,
          attemptCount: 0,
          nextAttemptAt: new Date(),
          safeErrorCode: null,
          audioExpiresAt: null,
          leaseToken: null,
          leaseExpiresAt: null,
          completedAt: null,
        },
      });
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Another answer for this question is already processing');
      }
      throw err;
    }
    if (updated.count !== 1) throw new ConflictException('Answer submission changed; refresh and retry');
    const fresh = await this.prisma.aiInterviewAnswerSubmission.findUnique({ where: { id: submission.id } });
    return this.toStatusDto(fresh!);
  }

  private toStatusDto(row: AiInterviewAnswerSubmission): AiInterviewAnswerSubmissionStatusDto {
    return {
      id: row.id,
      sessionId: row.aiInterviewSessionId,
      questionId: row.questionId,
      submissionToken: row.submissionToken,
      status: row.status,
      safeErrorCode: row.safeErrorCode,
      acceptedAt: row.acceptedAt,
      completedAt: row.completedAt,
    };
  }

  /** Claims and processes a bounded batch. Row state and lease token are the cross-instance lock. */
  async processPendingBatch(batchSize = 5): Promise<{ claimed: number; completed: number; failed: number }> {
    await this.clearTerminalSessionEvidence();
    const now = new Date();
    const candidates = await this.prisma.aiInterviewAnswerSubmission.findMany({
      where: {
        nextAttemptAt: { lte: now },
        OR: [
          { status: AiInterviewAnswerSubmissionStatus.RECEIVED },
          { status: AiInterviewAnswerSubmissionStatus.PROCESSING, leaseExpiresAt: { lte: now } },
        ],
      },
      orderBy: { acceptedAt: 'asc' },
      take: batchSize,
      select: { id: true },
    });

    let claimed = 0;
    let completed = 0;
    let failed = 0;
    for (const candidate of candidates) {
      const leaseToken = randomUUID();
      const claim = await this.prisma.aiInterviewAnswerSubmission.updateMany({
        where: {
          id: candidate.id,
          nextAttemptAt: { lte: new Date() },
          OR: [
            { status: AiInterviewAnswerSubmissionStatus.RECEIVED },
            { status: AiInterviewAnswerSubmissionStatus.PROCESSING, leaseExpiresAt: { lte: new Date() } },
          ],
        },
        data: {
          status: AiInterviewAnswerSubmissionStatus.PROCESSING,
          attemptCount: { increment: 1 },
          leaseToken,
          leaseExpiresAt: new Date(Date.now() + PROCESSING_LEASE_MS),
        },
      });
      if (claim.count !== 1) continue;
      claimed++;
      const result = await this.processClaimedSubmission(candidate.id, leaseToken);
      if (result === 'COMPLETED') completed++;
      if (result === 'FAILED') failed++;
    }
    await this.purgeExpiredFailedAudio();
    return { claimed, completed, failed };
  }

  /** Terminal incomplete sessions have no report and must not retain transcripts or accepted audio. */
  private async clearTerminalSessionEvidence(): Promise<void> {
    await this.prisma.aiInterviewAnswerSubmission.updateMany({
      where: {
        aiInterviewSession: {
          status: { in: [AiInterviewSessionStatus.ABANDONED, AiInterviewSessionStatus.EXPIRED] },
        },
        OR: [
          { status: { in: [AiInterviewAnswerSubmissionStatus.RECEIVED, AiInterviewAnswerSubmissionStatus.PROCESSING, AiInterviewAnswerSubmissionStatus.COMPLETED] } },
          { transcriptCiphertext: { not: null } },
          { status: AiInterviewAnswerSubmissionStatus.FAILED, audioExpiresAt: { not: null }, safeErrorCode: { not: 'INTERVIEW_INCOMPLETE' } },
        ],
      },
      data: {
        status: AiInterviewAnswerSubmissionStatus.FAILED,
        safeErrorCode: 'INTERVIEW_INCOMPLETE',
        transcriptCiphertext: null,
        transcriptIv: null,
        transcriptAuthTag: null,
        leaseToken: null,
        leaseExpiresAt: null,
        audioExpiresAt: new Date(),
        completedAt: new Date(),
      },
    });
  }

  private async purgeExpiredFailedAudio(): Promise<void> {
    const expired = await this.prisma.aiInterviewAnswerSubmission.findMany({
      where: {
        status: { in: [AiInterviewAnswerSubmissionStatus.FAILED, AiInterviewAnswerSubmissionStatus.COMPLETED] },
        audioExpiresAt: { lte: new Date() },
        safeErrorCode: { not: 'AUDIO_EXPIRED' },
      },
      take: 20,
      select: { id: true, storageKey: true, status: true },
    });
    for (const row of expired) {
      try {
        await this.r2Storage.deleteObject(row.storageKey);
        await this.prisma.aiInterviewAnswerSubmission.updateMany({
          where: { id: row.id, status: row.status },
          data: {
            safeErrorCode: row.status === AiInterviewAnswerSubmissionStatus.FAILED ? 'AUDIO_EXPIRED' : null,
            audioExpiresAt: null,
          },
        });
      } catch (err: any) {
        this.logger.warn(`Failed to purge expired failed-answer audio for submission ${row.id}: ${err?.message}`);
      }
    }
  }

  private async processClaimedSubmission(
    submissionId: string,
    leaseToken: string,
  ): Promise<'COMPLETED' | 'RETRY' | 'FAILED'> {
    const submission = await this.prisma.aiInterviewAnswerSubmission.findUnique({ where: { id: submissionId } });
    if (!submission || submission.status !== AiInterviewAnswerSubmissionStatus.PROCESSING || submission.leaseToken !== leaseToken) {
      return 'RETRY';
    }

    try {
      const audio = await this.r2Storage.downloadObject(submission.storageKey);
      const transcription = await this.speechService.transcribe(audio, submission.mimeType);
      if (transcription.isSilentOrInaudible || !transcription.transcript.trim()) {
        await this.failClaim(submission, leaseToken, 'INAUDIBLE', false);
        return 'FAILED';
      }

      const { encryptInterviewTranscript } = await import('./ai-interview-transcript-crypto');
      const encrypted = encryptInterviewTranscript(transcription.transcript);
      const progressionResult = await this.prisma.$transaction(async (tx) => {
        const current = await tx.aiInterviewAnswerSubmission.findUnique({ where: { id: submission.id } });
        if (
          !current ||
          current.status !== AiInterviewAnswerSubmissionStatus.PROCESSING ||
          current.leaseToken !== leaseToken
        ) return null;

        const session = await tx.aiInterviewSession.findUnique({ where: { id: current.aiInterviewSessionId } });
        if (!session) return null;
        if (session.status === AiInterviewSessionStatus.ABANDONED || session.status === AiInterviewSessionStatus.EXPIRED) {
          return null;
        }
        const plan = session.questionPlan as unknown as PreparedQuestionPlan;
        const progression = this.baseProgression(session.sessionProgression, plan);
        const completedQuestionIds = Array.from(new Set([...progression.completedQuestionIds, current.questionId]));

        const updateSubmission = await tx.aiInterviewAnswerSubmission.updateMany({
          where: { id: current.id, status: AiInterviewAnswerSubmissionStatus.PROCESSING, leaseToken },
          data: {
            status: AiInterviewAnswerSubmissionStatus.COMPLETED,
            audioExpiresAt: new Date(Date.now() + FAILED_AUDIO_RETENTION_MS),
            transcriptCiphertext: new Uint8Array(encrypted.ciphertext),
            transcriptIv: new Uint8Array(encrypted.iv),
            transcriptAuthTag: new Uint8Array(encrypted.authTag),
            safeErrorCode: null,
            completedAt: new Date(),
            leaseToken: null,
            leaseExpiresAt: null,
          },
        });
        if (updateSubmission.count !== 1) return null;

        const updateSession = await tx.aiInterviewSession.updateMany({
          where: { id: session.id, progressionVersion: session.progressionVersion },
          data: {
            progressionVersion: { increment: 1 },
            sessionProgression: {
              ...progression,
              completedQuestionIds,
            } as unknown as Prisma.InputJsonValue,
          },
        });
        if (updateSession.count !== 1) {
          throw new ConflictException('Interview progression changed while the answer was processing');
        }
        return { sessionId: session.id, mode: session.mode };
      });

      if (!progressionResult) return 'RETRY';
      // Audio is no longer needed once an authenticated transcript is durably stored.
      try {
        await this.r2Storage.deleteObject(submission.storageKey);
        await this.prisma.aiInterviewAnswerSubmission.updateMany({
          where: { id: submission.id, status: AiInterviewAnswerSubmissionStatus.COMPLETED },
          data: { audioExpiresAt: null },
        });
      } catch (cleanupError: any) {
        this.logger.warn(`Could not immediately delete transcribed answer audio for submission ${submission.id}: ${cleanupError?.message}`);
      }
      await this.maybeTriggerAssessment(progressionResult.sessionId, progressionResult.mode);
      return 'COMPLETED';
    } catch (err: any) {
      const latest = await this.prisma.aiInterviewAnswerSubmission.findUnique({ where: { id: submission.id } });
      if (!latest || latest.leaseToken !== leaseToken) return 'RETRY';
      const terminal = latest.attemptCount >= MAX_PROCESSING_ATTEMPTS;
      await this.failClaim(submission, leaseToken, 'TRANSCRIPTION_UNAVAILABLE', !terminal);
      this.logger.warn(`Answer transcription processing failed for submission ${submission.id}; terminal=${terminal}`);
      return terminal ? 'FAILED' : 'RETRY';
    }
  }

  private async failClaim(
    submission: AiInterviewAnswerSubmission,
    leaseToken: string,
    safeErrorCode: string,
    retry: boolean,
  ): Promise<void> {
    await this.prisma.aiInterviewAnswerSubmission.updateMany({
      where: { id: submission.id, status: AiInterviewAnswerSubmissionStatus.PROCESSING, leaseToken },
      data: {
        status: retry ? AiInterviewAnswerSubmissionStatus.RECEIVED : AiInterviewAnswerSubmissionStatus.FAILED,
        safeErrorCode,
        nextAttemptAt: retry ? new Date(Date.now() + RETRY_DELAY_MS) : new Date(),
        completedAt: retry ? null : new Date(),
        audioExpiresAt: retry ? null : new Date(Date.now() + FAILED_AUDIO_RETENTION_MS),
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
  }

  private async maybeTriggerAssessment(sessionId: string, mode: AiInterviewMode): Promise<void> {
    if (!this.assessmentService) return;
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
      include: { answerSubmissions: { select: { questionId: true, status: true } } },
    });
    if (!session || session.status !== AiInterviewSessionStatus.COMPLETION_PENDING) return;
    const plan = session.questionPlan as unknown as PreparedQuestionPlan | null;
    if (!plan?.questions?.length) return;
    const completed = new Set(
      session.answerSubmissions
        .filter((row) => row.status === AiInterviewAnswerSubmissionStatus.COMPLETED)
        .map((row) => row.questionId),
    );
    if (!plan.questions.every((question) => completed.has(question.id))) return;
    void this.assessmentService.assessSessionAutomatically(sessionId).catch((err: any) => {
      this.logger.error(`Automatic interview assessment trigger failed for session ${sessionId}: ${err?.message}`);
    });
  }
}
