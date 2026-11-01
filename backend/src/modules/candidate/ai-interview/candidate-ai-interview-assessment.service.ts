// ============================================================
// Clyptus Job Portal - Candidate & Org AI Video Interview
// Service: AI Interview Assessment Foundation (Prompt 1)
// Authoritative server-side evaluation, context isolation, and persistence
// ============================================================

import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AiInterviewAssessment,
  AiInterviewAssessmentStatus,
  AiInterviewAnswerSubmissionStatus,
  AiInterviewMode,
  AiInterviewSession,
  AiInterviewSessionStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { OrgContext } from '../../org/common/org-context';
import { applicationScope } from '../../org/common/org-helpers';
import {
  CandidateAiInterviewAiService,
  GroundedCandidateContext,
  GroundedJobContext,
  AssessmentQuestionInput,
  AssessmentQuestionEvidenceInput,
  StructuredAiAssessmentResult,
} from './candidate-ai-interview-ai.service';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import {
  isPastDeadlineWithGrace,
  JobDescriptionSnapshot,
  MAX_ASSESSMENT_ATTEMPTS,
  PreparedQuestionPlan,
  SessionProgressionState,
  SpokenAnswerEvidenceArtifact,
} from './candidate-ai-interview.constants';
import { extractGroundedCandidateContext } from './candidate-context.helper';
import {
  AssessAiInterviewSessionDto,
  AiInterviewAssessmentResponseDto,
  CandidateImprovementReportResponseDto,
  CandidateImprovementReportData,
} from './dto/ai-interview-assessment.dto';
import { decryptInterviewTranscript } from './ai-interview-transcript-crypto';
import { findRecruiterInterviewSession } from './recruiter-interview-session.helper';

const ASSESSMENT_LEASE_KEY_PREFIX = 'ai_assessment_claim:';
const ASSESSMENT_LEASE_DURATION_SECONDS = 60;

@Injectable()
export class CandidateAiInterviewAssessmentService {
  private readonly logger = new Logger(CandidateAiInterviewAssessmentService.name);
  private readonly inFlightAssessments = new Map<
    string,
    Promise<AiInterviewAssessmentResponseDto>
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: CandidateAiInterviewAiService,
    @Optional()
    @Inject(forwardRef(() => CandidateAiInterviewService))
    private readonly sessionService?: CandidateAiInterviewService,
  ) {}

  /**
   * Resolves the candidate profile for the authenticated principal.
   */
  private async resolveCandidateProfile(
    actor: AuthenticatedUser,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Access restricted to authenticated candidates');
    }

    const profile = await db.candidateProfile.findUnique({
      where: { userId: actor.userId },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found. Please complete profile setup first.');
    }

    return profile;
  }

  /**
   * Candidate Flow: Evaluates a completed interview session owned by the candidate.
   * Enforces session ownership, idempotency, and mode restriction:
   * Candidates CANNOT trigger RECRUITER_L1 assessments (only recruiters can evaluate job application interviews).
   */
  async assessCandidateSession(
    actor: AuthenticatedUser,
    sessionId: string,
    dto: AssessAiInterviewSessionDto = {},
  ): Promise<AiInterviewAssessmentResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // Strict Report Separation: Candidates CANNOT trigger recruiter evaluation for RECRUITER_L1
    if (session.mode === AiInterviewMode.RECRUITER_L1) {
      throw new ForbiddenException(
        'Candidates cannot trigger recruiter assessment for job application interviews. Assessments are conducted by the hiring team.',
      );
    }

    return this.executeAssessment(session, dto);
  }

  /**
   * Candidate Flow: Retrieves existing structured assessment for a candidate's session.
   * Enforces session ownership and STRICT privacy:
   * Candidates CANNOT read RECRUITER_L1 assessments (confidential to hiring team).
   * Candidates should call getCandidateImprovementReport instead for constructive feedback.
   */
  async getCandidateAssessment(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewAssessmentResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // Strict Privacy: Never leak internal recruiter assessment to candidate
    if (session.mode === AiInterviewMode.RECRUITER_L1) {
      throw new ForbiddenException(
        'Recruiter assessments are confidential to the hiring team and cannot be viewed by candidates.',
      );
    }

    const assessment = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: sessionId },
    });

    if (!assessment || assessment.status !== AiInterviewAssessmentStatus.COMPLETED) {
      throw new NotFoundException('No assessment found for this interview session');
    }

    return this.formatAssessmentResponse(assessment);
  }

  /**
    * Candidate Flow: Retrieves the separate, constructive Candidate Improvement Report.
   * Available for both RESUME_ONLY and RECRUITER_L1 once evaluated.
   * Omits all numerical recruiter scores, rankings, and internal hiring critiques.
   *
   * Stage B Availability Contract:
   * 1. Returns completed report when available.
   * 2. Returns typed PENDING / PROCESSING state when evaluation is in progress.
   * 3. Returns typed FAILED state when terminal failure or abandonment is reliably determined.
   * 4. Throws 404 strictly for nonexistent or unowned sessions without revealing ownership.
   */
  async getCandidateImprovementReport(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<CandidateImprovementReportResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    // Requirement B.2: Preserve identical not-found behavior for nonexistent and unowned sessions.
    // Never expose whether another candidate owns a session.
    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const assessment = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: sessionId },
    });

    // Case 1: Assessment completed with valid feedback
    if (assessment && assessment.status === AiInterviewAssessmentStatus.COMPLETED) {
      const feedback = assessment.candidateFeedback as unknown as CandidateImprovementReportData | null;
      return {
        sessionId: session.id,
        mode: session.mode,
        status: AiInterviewAssessmentStatus.COMPLETED,
        headlineSummary: feedback?.headlineSummary ?? null,
        strengths: feedback?.strengths || [],
        skillsToImprove: feedback?.skillsToImprove || [],
        learningRecommendations: feedback?.learningRecommendations || [],
        nextSteps: feedback?.nextSteps || [],
        questionFeedback: feedback?.questionFeedback || [],
        evaluatedAt: assessment.evaluatedAt,
      };
    }

    // Case 2: Assessment failed or terminal failure state
    if (assessment && assessment.status === AiInterviewAssessmentStatus.FAILED) {
      const safeExplanation =
        assessment.summary &&
        assessment.summary.includes('without verified server-captured answer evidence')
          ? 'Evaluation could not be completed because no spoken answers were recorded or transcribed for this session.'
          : 'Assessment could not be completed for this session.';

      return {
        sessionId: session.id,
        mode: session.mode,
        status: AiInterviewAssessmentStatus.FAILED,
        headlineSummary: safeExplanation,
        strengths: [],
        skillsToImprove: [],
        learningRecommendations: [],
        nextSteps: [],
        questionFeedback: [],
        evaluatedAt: assessment.evaluatedAt ?? null,
      };
    }

    // Case 3: Assessment is actively processing
    if (assessment && assessment.status === AiInterviewAssessmentStatus.PROCESSING) {
      return {
        sessionId: session.id,
        mode: session.mode,
        status: AiInterviewAssessmentStatus.PROCESSING,
        headlineSummary: null,
        strengths: [],
        skillsToImprove: [],
        learningRecommendations: [],
        nextSteps: [],
        questionFeedback: [],
        evaluatedAt: null,
      };
    }

    // Case 4: Assessment is pending or not yet generated
    // If session was abandoned or expired without assessment, report FAILED
    if (
      session.status === AiInterviewSessionStatus.ABANDONED ||
      session.status === AiInterviewSessionStatus.EXPIRED
    ) {
      return {
        sessionId: session.id,
        mode: session.mode,
        status: AiInterviewAssessmentStatus.FAILED,
        headlineSummary: null,
        strengths: [],
        skillsToImprove: [],
        learningRecommendations: [],
        nextSteps: [],
        questionFeedback: [],
        evaluatedAt: null,
      };
    }

    // Otherwise (e.g. COMPLETION_PENDING, IN_PROGRESS, READY, or newly COMPLETED), return typed PENDING
    return {
      sessionId: session.id,
      mode: session.mode,
      status: AiInterviewAssessmentStatus.PENDING,
      headlineSummary: null,
      strengths: [],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: null,
    };
  }

  async listCandidateImprovementReports(
    actor: AuthenticatedUser,
  ): Promise<CandidateImprovementReportResponseDto[]> {
    const profile = await this.resolveCandidateProfile(actor);
    const sessions = await this.prisma.aiInterviewSession.findMany({
      where: {
        candidateProfileId: profile.id,
        status: { in: [AiInterviewSessionStatus.COMPLETION_PENDING, AiInterviewSessionStatus.COMPLETED] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true },
    });
    return Promise.all(sessions.map(({ id }) => this.getCandidateImprovementReport(actor, id)));
  }

  /**
   * Automatic / Asynchronous Server-Side Trigger (Milestone 4A.1):
   * Safely evaluates eligible RESUME_ONLY sessions after transition to COMPLETION_PENDING.
   * Reuses existing distributed PostgreSQL lease, CAS, and idempotency guarantees.
   * Does not throw to caller; logs structured outcomes safely without sensitive candidate data.
   */
  async assessSessionAutomatically(
    sessionId: string,
  ): Promise<AiInterviewAssessmentResponseDto | null> {
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      this.logger.warn(`Automatic assessment skipped: session ${sessionId} not found`);
      return null;
    }

    // Eligibility check: session must be COMPLETION_PENDING or COMPLETED
    if (
      session.status !== AiInterviewSessionStatus.COMPLETION_PENDING &&
      session.status !== AiInterviewSessionStatus.COMPLETED
    ) {
      this.logger.debug(
        `Automatic assessment skipped: session ${sessionId} status is '${session.status}'`,
      );
      return null;
    }

    // Check if completed assessment already exists
    const existing = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: sessionId },
    });
    if (existing && existing.status === AiInterviewAssessmentStatus.COMPLETED) {
      this.logger.debug(`Session ${sessionId} already has completed assessment; returning existing`);
      return this.formatAssessmentResponse(existing);
    }
    if (existing && existing.status === AiInterviewAssessmentStatus.FAILED) {
      this.logger.debug(`Session ${sessionId} already in terminal FAILED assessment state; skipping retry`);
      return null;
    }

    // Requirement A.8: Handle sessions that lack valid server-captured answer evidence safely.
    // They must not generate fabricated reports or be retried in a tight loop.
    const plan = session.questionPlan as unknown as PreparedQuestionPlan | null;
    const verifiedAnswers = await this.getVerifiedTranscriptAnswers(session.id, plan);
    if (!verifiedAnswers) {
      if (await this.canStillCollectAnswers(session)) {
        this.logger.debug(`Automatic assessment waiting for all answer transcripts for session ${sessionId}`);
        return null;
      }
      // Terminal: no answer is in flight and the re-record window (deadline + grace) has closed.
      // Mark FAILED (no score) so the session stops occupying the reconciler and its transcripts
      // are removed. Provider failures are never represented as poor candidate performance.
      this.logger.warn(`Session ${sessionId} cannot complete: required answer transcripts are missing`);
      await this.persistFailedAssessment(
        session,
        'Assessment could not be completed: one or more answers have no usable transcript (INCOMPLETE_ANSWERS).',
      );
      return null;
    }

    try {
      return await this.executeAssessment(session);
    } catch (err: any) {
      // Structured logging without answer content, transcripts, tokens, or candidate personal information
      this.logger.error(
        `Automatic assessment execution failed for session ${sessionId}: ${err?.message}`,
      );
      await this.handleAutomaticAssessmentFailure(session, err);
      return null;
    }
  }

  /** Only a complete set of server-transcribed answers can be sent to final evaluation. */
  /**
   * A submitted session can still gain transcripts while an answer is queued/processing, or
   * while the candidate may still re-record a failed answer (until deadline + grace).
   */
  private async canStillCollectAnswers(session: AiInterviewSession): Promise<boolean> {
    const inFlight = await this.prisma.aiInterviewAnswerSubmission.count({
      where: {
        aiInterviewSessionId: session.id,
        status: {
          in: [AiInterviewAnswerSubmissionStatus.RECEIVED, AiInterviewAnswerSubmissionStatus.PROCESSING],
        },
      },
    });
    if (inFlight > 0) return true;
    return !!session.deadlineAt && !isPastDeadlineWithGrace(session.deadlineAt);
  }

  private async getVerifiedTranscriptAnswers(
    sessionId: string,
    plan: PreparedQuestionPlan | null,
  ): Promise<AssessmentQuestionEvidenceInput[] | null> {
    if (!plan?.questions?.length) return null;
    const rows = await this.prisma.aiInterviewAnswerSubmission.findMany({
      where: { aiInterviewSessionId: sessionId, status: AiInterviewAnswerSubmissionStatus.COMPLETED },
      orderBy: [{ acceptedAt: 'asc' }, { createdAt: 'asc' }],
    });
    const byQuestion = new Map(rows.map((row) => [row.questionId, row]));
    if (!plan.questions.every((question) => byQuestion.has(question.id))) return null;

    try {
      return await Promise.all(plan.questions.map(async (question) => {
        const row = byQuestion.get(question.id)!;
        if (!row.transcriptCiphertext || !row.transcriptIv || !row.transcriptAuthTag) {
          await this.prisma.aiInterviewAnswerSubmission.updateMany({
            where: { id: row.id, status: AiInterviewAnswerSubmissionStatus.COMPLETED },
            data: {
              status: AiInterviewAnswerSubmissionStatus.FAILED,
              safeErrorCode: 'TRANSCRIPT_UNAVAILABLE',
              transcriptCiphertext: null,
              transcriptIv: null,
              transcriptAuthTag: null,
            },
          });
          throw new Error('Transcript is missing');
        }
        let answerText: string;
        try {
          answerText = decryptInterviewTranscript(
            Buffer.from(row.transcriptCiphertext),
            Buffer.from(row.transcriptIv),
            Buffer.from(row.transcriptAuthTag),
          );
        } catch (err) {
          await this.prisma.aiInterviewAnswerSubmission.updateMany({
            where: { id: row.id, status: AiInterviewAnswerSubmissionStatus.COMPLETED },
            data: {
              status: AiInterviewAnswerSubmissionStatus.FAILED,
              safeErrorCode: 'TRANSCRIPT_UNAVAILABLE',
              transcriptCiphertext: null,
              transcriptIv: null,
              transcriptAuthTag: null,
            },
          });
          throw err;
        }
        return {
          questionId: question.id,
          order: question.order,
          category: question.category,
          competency: question.competency,
          prompt: question.prompt,
          answerText,
        };
      }));
    } catch (err: any) {
      this.logger.error(`Could not load complete encrypted transcript set for session ${sessionId}: ${err?.message}`);
      return null;
    }
  }

  /**
   * Handles failure during automatic assessment execution.
   * Tracks retry attempts in sessionProgression to prevent infinite retries.
   * If attempts reach MAX_ASSESSMENT_ATTEMPTS or the error is non-retryable,
   * deterministically persists a FAILED assessment and marks the session COMPLETED.
   */
  private async handleAutomaticAssessmentFailure(
    session: AiInterviewSession,
    err: any,
  ): Promise<void> {
    try {
      const progression =
        (session.sessionProgression as unknown as SessionProgressionState | null) || {
          currentQuestionId: null,
          completedQuestionIds: [],
          followUpCounts: {},
          totalQuestionsAsked: 0,
          maxQuestionCap: 0,
        };

      const currentAttempts = (progression.assessmentAttempts || 0) + 1;
      const isNonRetryable =
        err instanceof NotFoundException ||
        err instanceof BadRequestException ||
        err?.status === 400 ||
        err?.status === 404;

      if (currentAttempts >= MAX_ASSESSMENT_ATTEMPTS || isNonRetryable) {
        this.logger.warn(
          `Stopping assessment retries for session ${session.id} after ${currentAttempts} attempt(s). Marking as FAILED. Reason: ${err?.message}`,
        );
        await this.persistFailedAssessment(
          session,
          `Assessment evaluation failed after ${currentAttempts} attempt(s): ${err?.message || 'AI provider error'}`,
        );
      } else {
        await this.prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: {
            sessionProgression: {
              ...(progression as any),
              assessmentAttempts: currentAttempts,
            },
          },
        });
      }
    } catch (failureErr: any) {
      this.logger.error(
        `Failed to record retry attempt for session ${session.id}: ${failureErr?.message}`,
      );
    }
  }

  /**
   * Persists a deterministic FAILED assessment record and marks the session COMPLETED.
   * Prevents repeated retries and guarantees candidates receive a typed FAILED state.
   * NEVER overwrites a COMPLETED assessment.
   */
  async persistFailedAssessment(
    session: AiInterviewSession,
    reason: string,
  ): Promise<void> {
    try {
      // Guard: Never overwrite a valid COMPLETED assessment report
      const existing = await this.prisma.aiInterviewAssessment.findUnique({
        where: { aiInterviewSessionId: session.id },
      });
      if (existing && existing.status === AiInterviewAssessmentStatus.COMPLETED) {
        this.logger.warn(
          `Refusing to persist FAILED assessment: session ${session.id} already has a COMPLETED assessment`,
        );
        return;
      }

      await this.prisma.$transaction([
        this.prisma.aiInterviewAssessment.upsert({
          where: { aiInterviewSessionId: session.id },
          create: {
            aiInterviewSessionId: session.id,
            mode: session.mode,
            status: AiInterviewAssessmentStatus.FAILED,
            // AI-B1: a failed assessment has NO score (never a fabricated 0).
            overallScore: null,
            summary: reason,
            dimensions: {},
            strengths: [],
            gaps: [],
            recommendations: [],
            candidateFeedback: {
              headlineSummary: '',
              strengths: [],
              skillsToImprove: [],
              learningRecommendations: [],
              nextSteps: [],
              questionFeedback: [],
            },
          },
          update: {
            status: AiInterviewAssessmentStatus.FAILED,
            overallScore: null,
            summary: reason,
          },
        }),
        this.prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: {
            status: AiInterviewSessionStatus.COMPLETED,
            completedAt: session.completedAt || new Date(),
          },
        }),
        this.prisma.aiInterviewAnswerSubmission.updateMany({
          where: { aiInterviewSessionId: session.id },
          data: {
            transcriptCiphertext: null,
            transcriptIv: null,
            transcriptAuthTag: null,
          },
        }),
      ]);
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return;
      }
      this.logger.error(`Failed to persist FAILED assessment for session ${session.id}: ${err?.message}`);
    }
  }

  /**
   * Recruiter Flow: Evaluates a completed interview session for a job application.
   * Enforces organization tenancy, recruiter permissions, and STRICT context isolation:
   * Rejects any access or assessment attempt for RESUME_ONLY sessions.
   */
  async assessRecruiterSession(
    ctx: OrgContext,
    applicationId: string,
    dto: AssessAiInterviewSessionDto = {},
  ): Promise<AiInterviewAssessmentResponseDto> {
    const session = await this.resolveRecruiterSession(ctx, applicationId);
    return this.executeAssessment(session, dto);
  }

  /**
   * Recruiter Flow: Retrieves existing assessment for a job application's interview.
   * Enforces organization tenancy, recruiter permissions, and STRICT context isolation.
   */
  async getRecruiterAssessment(
    ctx: OrgContext,
    applicationId: string,
  ): Promise<AiInterviewAssessmentResponseDto> {
    const session = await this.resolveRecruiterSession(ctx, applicationId);

    const assessment = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!assessment || assessment.status !== AiInterviewAssessmentStatus.COMPLETED) {
      throw new NotFoundException('No assessment found for this application interview');
    }

    return this.formatAssessmentResponse(assessment);
  }

  /**
   * Recruiter Flow (campaigns): the assessment of a campaign interview session, in the same
   * recruiter format. Callers must already have resolved the session through
   * findCampaignInterviewSession (organisation + campaign + invitation). Returns null unless a
   * COMPLETED assessment exists: a pending, failed, or missing assessment is never presented.
   */
  async getCompletedRecruiterAssessmentForSession(
    session: AiInterviewSession,
  ): Promise<AiInterviewAssessmentResponseDto | null> {
    if (session.mode !== AiInterviewMode.RECRUITER_L1) {
      return null;
    }
    const assessment = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: session.id },
    });
    if (
      !assessment ||
      assessment.status !== AiInterviewAssessmentStatus.COMPLETED ||
      assessment.mode !== AiInterviewMode.RECRUITER_L1
    ) {
      return null;
    }
    return this.formatAssessmentResponse(assessment);
  }

  /**
   * Resolves and authorizes an application interview session for a recruiter.
   * Verifies org tenancy, application scope, and rejects RESUME_ONLY sessions.
   */
  private async resolveRecruiterSession(
    ctx: OrgContext,
    applicationId: string,
  ): Promise<AiInterviewSession> {
    // 1. Verify application exists and belongs to recruiter's organization within scope
    const app = await this.prisma.application.findFirst({
      where: {
        AND: [
          { id: applicationId },
          applicationScope(ctx),
        ],
      },
    });

    if (!app || app.organisationId !== ctx.organisationId) {
      throw new NotFoundException('Application not found');
    }

    // 2. Only the invitation-linked RECRUITER_L1 session is visible to recruiters. Practice
    // (RESUME_ONLY) sessions can neither be read nor shadow the recruiter interview; they
    // are indistinguishable from "no interview" so their existence is not disclosed.
    const session = await findRecruiterInterviewSession(this.prisma, ctx.organisationId, app.id);

    if (!session) {
      throw new NotFoundException('No AI interview session found for this application');
    }

    return session;
  }

  /**
   * Core Assessment Execution Engine:
   * - Validates eligibility (COMPLETION_PENDING or COMPLETED)
   * - Concurrency coalescing / Idempotency protection
   * - Strict mode-specific context building
   * - AI provider evaluation
   * - Atomic persistence and session status transition to COMPLETED
   * - Zero-persistence of raw transcripts/answers
   */
  private async executeAssessment(
    session: AiInterviewSession,
    dto: AssessAiInterviewSessionDto = {},
  ): Promise<AiInterviewAssessmentResponseDto> {
    // 1. Eligibility Check
    this.validateSessionEligibility(session);

    // 2. Idempotency Check: if already assessed and completed, return directly
    const existing = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: session.id },
    });
    if (existing && existing.status === AiInterviewAssessmentStatus.COMPLETED) {
      this.logger.log(`Assessment already exists for session ${session.id}; returning cached assessment`);
      return this.formatAssessmentResponse(existing);
    }

    // 3. Fast-path in-process coalescing
    const inFlight = this.inFlightAssessments.get(session.id);
    if (inFlight) {
      this.logger.log(`Attaching to in-process in-flight assessment execution for session ${session.id}`);
      return inFlight;
    }

    const assessmentPromise = this.executeAssessmentWithClaim(session);
    this.inFlightAssessments.set(session.id, assessmentPromise);

    try {
      return await assessmentPromise;
    } finally {
      if (this.inFlightAssessments.get(session.id) === assessmentPromise) {
        this.inFlightAssessments.delete(session.id);
      }
    }
  }

  /**
   * Executes assessment protected by distributed PostgreSQL lease across backend instances.
   */
  private async executeAssessmentWithClaim(
    session: AiInterviewSession,
  ): Promise<AiInterviewAssessmentResponseDto> {
    const leaseKey = `${ASSESSMENT_LEASE_KEY_PREFIX}${session.id}`;
    const ownerToken = randomUUID();

    const acquired = await this.acquireAssessmentLease(
      leaseKey,
      ownerToken,
      ASSESSMENT_LEASE_DURATION_SECONDS,
    );

    if (!acquired) {
      // Another instance has claimed this evaluation; wait/poll or return completed
      this.logger.log(`Session ${session.id} assessment already claimed by another instance; awaiting completion`);
      return this.waitForAssessmentCompletion(session.id, leaseKey);
    }

    return this.performAssessmentEvaluationWithClaim(session, leaseKey, ownerToken);
  }

  /**
   * Validates that the session is eligible for assessment.
   */
  private validateSessionEligibility(session: AiInterviewSession): void {
    if (
      session.status !== AiInterviewSessionStatus.COMPLETION_PENDING &&
      session.status !== AiInterviewSessionStatus.COMPLETED
    ) {
      if (session.status === AiInterviewSessionStatus.ABANDONED) {
        throw new ConflictException('Cannot evaluate an abandoned interview session');
      }
      if (session.status === AiInterviewSessionStatus.EXPIRED) {
        throw new ConflictException('Cannot evaluate an expired interview session');
      }
      throw new ConflictException(
        `Interview session in status '${session.status}' is not eligible for assessment (must be completion pending or completed)`,
      );
    }

    if (!session.startedAt) {
      throw new BadRequestException('Cannot evaluate an interview session that was never started');
    }

    if (!session.questionPlan) {
      throw new BadRequestException('Session question plan is missing');
    }
  }

  /**
   * Atomically claims an assessment lease in PostgreSQL.
   */
  private async acquireAssessmentLease(
    leaseKey: string,
    ownerToken: string,
    durationSeconds: number,
  ): Promise<boolean> {
    try {
      const rows: any = await this.prisma.$queryRawUnsafe(
        `INSERT INTO "maintenance_leases" ("key", "owner_token", "acquired_at", "expires_at")
         VALUES ($1, $2, NOW(), NOW() + ($3 || ' seconds')::interval)
         ON CONFLICT ("key") DO UPDATE
           SET "owner_token" = EXCLUDED."owner_token",
               "acquired_at" = EXCLUDED."acquired_at",
               "expires_at" = EXCLUDED."expires_at"
         WHERE "maintenance_leases"."expires_at" < NOW()
         RETURNING "key", "owner_token", "expires_at"`,
        leaseKey,
        ownerToken,
        String(durationSeconds),
      );
      return Array.isArray(rows) && rows.length > 0;
    } catch (err: any) {
      this.logger.warn(`Could not acquire assessment lease for ${leaseKey}: ${err?.message}`);
      return false;
    }
  }

  /**
   * Conditionally releases the assessment lease with stale-owner prevention.
   */
  private async releaseAssessmentLease(leaseKey: string, ownerToken: string): Promise<void> {
    try {
      await this.prisma.$executeRawUnsafe(
        `DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2`,
        leaseKey,
        ownerToken,
      );
    } catch (err: any) {
      this.logger.warn(`Failed to release assessment lease for ${leaseKey}: ${err?.message}`);
    }
  }

  /**
   * Waits for a concurrent instance to complete evaluation, polling DB.
   */
  private async waitForAssessmentCompletion(
    sessionId: string,
    leaseKey: string,
    maxWaitMs = 15000,
    pollIntervalMs = 800,
  ): Promise<AiInterviewAssessmentResponseDto> {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      const completed = await this.prisma.aiInterviewAssessment.findUnique({
        where: { aiInterviewSessionId: sessionId },
      });
      if (completed && completed.status === AiInterviewAssessmentStatus.COMPLETED) {
        return this.formatAssessmentResponse(completed);
      }
    }

    const existing = await this.prisma.aiInterviewAssessment.findUnique({
      where: { aiInterviewSessionId: sessionId },
    });
    if (existing && existing.status === AiInterviewAssessmentStatus.COMPLETED) {
      return this.formatAssessmentResponse(existing);
    }

    throw new ConflictException(
      'An assessment is currently being processed by another worker. Please retry in a few moments.',
    );
  }

  /**
   * Wraps assessment execution with atomic distributed claim lifecycle.
   */
  private async performAssessmentEvaluationWithClaim(
    session: AiInterviewSession,
    leaseKey: string,
    ownerToken: string,
  ): Promise<AiInterviewAssessmentResponseDto> {
    try {
      return await this.performAssessmentEvaluation(session);
    } finally {
      // Stale owner prevention: conditional delete ensures only ownerToken can release
      await this.releaseAssessmentLease(leaseKey, ownerToken);
    }
  }

  /**
   * Internal worker to assemble isolated context, call AI provider, and persist.
   * Strictly evaluates verified server-derived answer evidence artifacts.
   * Client-supplied answers are NEVER trusted or evaluated.
   */
  private async performAssessmentEvaluation(
    session: AiInterviewSession,
  ): Promise<AiInterviewAssessmentResponseDto> {
    // Assessment integrity: Final assessment must wait until all required answers have completed processing
    // Reload latest session state after pending answer processing completes
    const freshSession = await this.prisma.aiInterviewSession.findUnique({
      where: { id: session.id },
    });
    const effectiveSession = freshSession || session;

    const plan = effectiveSession.questionPlan as unknown as PreparedQuestionPlan;
    const questionsToAssess = await this.getVerifiedTranscriptAnswers(effectiveSession.id, plan);
    if (!questionsToAssess) {
      throw new ConflictException('Assessment is unavailable until every required answer has a valid transcript');
    }

    let aiResult: StructuredAiAssessmentResult;

    // Strict Mode Isolation & Context Building
    if (session.mode === AiInterviewMode.RESUME_ONLY) {
      // MODE A: STRICT RESUME ONLY
      // Strictly passes candidate profile data + verified answer evidence. Zero job description data.
      const profile = await this.prisma.candidateProfile.findUnique({
        where: { id: session.candidateProfileId },
      });

      if (!profile) {
        throw new NotFoundException('Candidate profile not found for session');
      }

      const candidateContext: GroundedCandidateContext = extractGroundedCandidateContext(profile);

      aiResult = await this.aiService.assessInterviewResumeOnly(
        session.id,
        candidateContext,
        questionsToAssess,
      );
    } else {
      // MODE B: STRICT RECRUITER_L1
      // Strictly passes frozen job snapshot + verified answer evidence. Zero candidate resume data.
      const snapshot = session.jobSnapshot as unknown as JobDescriptionSnapshot | null;
      if (!snapshot || !snapshot.title) {
        throw new BadRequestException('Session lacks valid frozen jobSnapshot for RECRUITER_L1 assessment');
      }

      const jobContext: GroundedJobContext = {
        title: snapshot.title,
        description: snapshot.description,
        responsibilities: snapshot.responsibilities,
        requiredSkills: snapshot.requiredSkills || [],
        preferredSkills: snapshot.preferredSkills || [],
        experienceMin: snapshot.experienceMin,
        experienceMax: snapshot.experienceMax,
        employmentType: snapshot.employmentType,
      };

      aiResult = await this.aiService.assessInterviewJobOnly(
        session.id,
        jobContext,
        questionsToAssess,
      );
    }

    // Usage counters only (no content); every answer is COMPLETED at this point, so no
    // concurrent progression write can race this merge.
    const progressionWithUsage = aiResult.usage
      ? ({
          ...((effectiveSession.sessionProgression as Record<string, unknown> | null) || {}),
          assessmentUsage: aiResult.usage,
        } as unknown as Prisma.InputJsonValue)
      : undefined;

    // A COMPLETED assessment must carry a real score; anything else is a provider/validation defect.
    if (
      typeof aiResult.overallScore !== 'number' ||
      !Number.isFinite(aiResult.overallScore) ||
      aiResult.overallScore < 0 ||
      aiResult.overallScore > 100
    ) {
      throw new Error('Assessment overallScore is missing or outside the 0-100 range');
    }

    // Database Persistence with Race Condition Protection
    try {
      const [createdAssessment] = await this.prisma.$transaction([
        this.prisma.aiInterviewAssessment.create({
          data: {
            aiInterviewSessionId: session.id,
            mode: session.mode,
            status: AiInterviewAssessmentStatus.COMPLETED,
            overallScore: aiResult.overallScore,
            summary: aiResult.summary,
            // Versioned envelope so legacy (flat) rows stay distinguishable from rubric v2 rows.
            dimensions: {
              rubricVersion: aiResult.rubricVersion,
              weights: aiResult.dimensionWeights,
              scores: aiResult.dimensions,
            } as Prisma.InputJsonValue,
            strengths: aiResult.strengths,
            gaps: aiResult.gaps,
            recommendations: aiResult.recommendations,
            // Includes per-dimension evidence quotes: retained for the lifetime of this
            // assessment row and only served through formatAssessmentResponse (see AI_CONTEXT.md).
            questionAssessments: aiResult.questionAssessments as unknown as Prisma.InputJsonValue,
            candidateFeedback: aiResult.candidateImprovementReport as unknown as Prisma.InputJsonValue,
          },
        }),
        this.prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: {
            status: AiInterviewSessionStatus.COMPLETED,
            completedAt: session.completedAt || new Date(),
            ...(progressionWithUsage ? { sessionProgression: progressionWithUsage } : {}),
          },
        }),
        this.prisma.aiInterviewAnswerSubmission.updateMany({
          where: { aiInterviewSessionId: session.id },
          data: {
            transcriptCiphertext: null,
            transcriptIv: null,
            transcriptAuthTag: null,
          },
        }),
      ]);

      this.logger.log(
        `Successfully created AI assessment ${createdAssessment.id} for session ${session.id} (mode: ${session.mode})`,
      );

      return this.formatAssessmentResponse(createdAssessment);
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        // Race condition: another concurrent process persisted the assessment first
        const reloaded = await this.prisma.aiInterviewAssessment.findUnique({
          where: { aiInterviewSessionId: session.id },
        });
        if (reloaded && reloaded.status === AiInterviewAssessmentStatus.COMPLETED) {
          return this.formatAssessmentResponse(reloaded);
        }
      }
      this.logger.error(`Failed to persist assessment for session ${session.id}: ${err?.message}`);
      throw err;
    }
  }

  /**
   * Formats database assessment record into public API response DTO.
   */
  /**
   * Formats the full (scored) assessment. Served only to recruiters for invitation-linked
   * RECRUITER_L1 sessions and to candidates for their own RESUME_ONLY practice sessions.
   * Missing values are reported as null, never defaulted.
   */
  private formatAssessmentResponse(
    assessment: AiInterviewAssessment,
  ): AiInterviewAssessmentResponseDto {
    const stored = (assessment.dimensions as Record<string, any> | null) || {};
    const isVersioned = typeof stored.rubricVersion === 'string' && stored.scores && typeof stored.scores === 'object';
    const rawScores: Record<string, unknown> = isVersioned ? stored.scores : stored;
    // Status-based: legacy FAILED rows stored overallScore 0 and zeroed dimensions; never expose them as scores.
    const isFailed = assessment.status === AiInterviewAssessmentStatus.FAILED;
    const dimensions: Record<string, number | null> = {};
    for (const [key, value] of Object.entries(rawScores)) {
      dimensions[key] = !isFailed && typeof value === 'number' && Number.isFinite(value) ? value : null;
    }

    return {
      id: assessment.id,
      sessionId: assessment.aiInterviewSessionId,
      mode: assessment.mode,
      status: assessment.status,
      overallScore:
        !isFailed && typeof assessment.overallScore === 'number' && Number.isFinite(assessment.overallScore)
          ? assessment.overallScore
          : null,
      summary: assessment.summary,
      rubricVersion: isVersioned ? stored.rubricVersion : null,
      dimensionWeights: isVersioned && stored.weights && typeof stored.weights === 'object' ? stored.weights : null,
      dimensions,
      strengths: assessment.strengths || [],
      gaps: assessment.gaps || [],
      recommendations: assessment.recommendations || [],
      questionAssessments: (assessment.questionAssessments as any) || [],
      evaluatedAt: assessment.evaluatedAt,
      createdAt: assessment.createdAt,
    };
  }
}
