// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Candidate AI Video Interview Session Management
// Authoritative server-side session lifecycle & deadline enforcement
// ============================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AiInterviewCampaignStatus,
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSession,
  AiInterviewSessionStatus,
  Application,
  ApplicationStage,
  JobStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { OrgContext } from '../../org/common/org-context';
import { OrgEventsService } from '../../org/common/org-events.service';
import { OrgRole } from '../../org/common/org-permissions';
import { ApplicationsService } from '../../org/hiring/applications.service';
import {
  ActiveQuestionDetails,
  AiInterviewSessionResponse,
  buildJobDescriptionSnapshot,
  CompleteReason,
  CurrentQuestionResponse,
  DEFAULT_SESSION_DURATION_SECONDS,
  deadlineGraceCutoff,
  isPastDeadlineWithGrace,
  JobDescriptionSnapshot,
  MAX_SESSION_DURATION_SECONDS,
  MIN_SESSION_DURATION_SECONDS,
  PreparedQuestionPlan,
  PrepareQuestionsResponse,
  SessionProgressionState,
} from './candidate-ai-interview.constants';
import {
  CandidateAiInterviewAiService,
  GroundedCandidateContext,
  GroundedJobContext,
} from './candidate-ai-interview-ai.service';
import {
  ISpeechToTextProvider,
  SPEECH_TO_TEXT_PROVIDER,
} from './speech-to-text-provider.interface';
import { CreateAiInterviewSessionDto } from './dto/create-ai-interview-session.dto';
import { CompleteAiInterviewSessionDto } from './dto/complete-ai-interview-session.dto';
import {
  AcceptAiInterviewInvitationResponseDto,
  CandidateAiInterviewInvitationResponseDto,
  CandidateInvitationQueryDto,
  DeclineAiInterviewInvitationDto,
} from './dto/candidate-ai-interview-invitation.dto';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';

/** Display fallbacks for campaign links, which carry no snapshot of their own. */
const CAMPAIGN_DISPLAY_INCLUDE = {
  campaign: { select: { title: true } },
  organisation: { select: { name: true } },
} satisfies Prisma.AiInterviewInvitationInclude;

@Injectable()
export class CandidateAiInterviewService {
  private readonly logger = new Logger(CandidateAiInterviewService.name);
  private readonly inFlightPreparations = new Map<string, Promise<PrepareQuestionsResponse>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: CandidateAiInterviewAiService,
    @Inject(SPEECH_TO_TEXT_PROVIDER)
    private readonly speechService: ISpeechToTextProvider,
    @Optional()
    @Inject(forwardRef(() => ApplicationsService))
    private readonly applicationsService?: ApplicationsService,
    @Optional()
    private readonly events?: OrgEventsService,
    @Optional()
    private readonly assessmentService?: CandidateAiInterviewAssessmentService,
  ) {}

  /**
   * Resolves the CandidateProfile for the authenticated principal.
   * Enforces that the actor is a CANDIDATE and owns a valid profile record.
   */
  private async resolveCandidateProfile(
    actor: AuthenticatedUser,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const user = await db.user.findUnique({
      where: { id: actor.userId },
      include: { candidateProfile: true },
    });

    if (!user || user.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Candidate account record not found');
    }

    if (!user.candidateProfile) {
      throw new NotFoundException('Candidate profile not found. Please complete profile setup first.');
    }

    return user.candidateProfile;
  }

  /**
   * Calculates remaining interview time in seconds strictly from server clock.
   * Client-side timestamps are never trusted.
   */
  private calculateRemainingSeconds(session: AiInterviewSession): number {
    if (session.status === AiInterviewSessionStatus.READY) {
      return session.selectedDurationSeconds;
    }

    if (session.status === AiInterviewSessionStatus.IN_PROGRESS && session.deadlineAt) {
      const remainingMs = session.deadlineAt.getTime() - Date.now();
      return Math.max(0, Math.floor(remainingMs / 1000));
    }

    return 0;
  }

  /**
   * Sanitizes database session record into candidate-facing DTO.
   * Strips internal metadata and foreign keys not required by the candidate.
   */
  private formatSessionResponse(session: AiInterviewSession): AiInterviewSessionResponse {
    const plan = session.questionPlan as any;
    const questionCount =
      plan && Array.isArray(plan.questions) ? plan.questions.length : undefined;

    return {
      id: session.id,
      mode: (session.mode as AiInterviewMode) || AiInterviewMode.RESUME_ONLY,
      status: session.status,
      selectedDurationSeconds: session.selectedDurationSeconds,
      startedAt: session.startedAt,
      deadlineAt: session.deadlineAt,
      completedAt: session.completedAt,
      remainingSeconds: this.calculateRemainingSeconds(session),
      jobId: session.jobId,
      applicationId: session.applicationId,
      createdAt: session.createdAt,
      questionsPreparedAt: session.questionsPreparedAt ?? null,
      questionCount,
    };
  }

  /**
   * A. Creates an AI interview session in the prepared (READY) state.
   * Derives and validates job association, enforces uniqueness of active sessions,
   * and prepares timer boundaries without starting the clock.
   */
  async createSession(
    actor: AuthenticatedUser,
    dto: CreateAiInterviewSessionDto,
    options?: {
      tx?: Prisma.TransactionClient;
      frozenJobSnapshot?: Prisma.InputJsonValue;
      /** Set only by acceptInvitation after it has verified and claimed the invitation. */
      invitationId?: string;
    },
  ): Promise<AiInterviewSessionResponse> {
    const db = options?.tx ?? this.prisma;
    const profile = await this.resolveCandidateProfile(actor, db);

    // Recruiter interviews and application-linked sessions exist only through an accepted
    // invitation. Request bodies can never create them directly, so a practice session can
    // never be attached to (or shadow) a recruiter-visible application interview.
    const requestedMode = dto.mode ?? AiInterviewMode.RESUME_ONLY;
    if (!options?.invitationId) {
      if (requestedMode === AiInterviewMode.RECRUITER_L1) {
        throw new ForbiddenException(
          'Recruiter interviews can only be started by accepting a recruiter invitation',
        );
      }
      if (dto.applicationId) {
        throw new BadRequestException(
          'Practice interviews cannot be linked to a job application',
        );
      }
    }

    // Validate duration bounds (default 20m, 300s min to 1500s max)
    const duration = dto.durationSeconds ?? DEFAULT_SESSION_DURATION_SECONDS;
    if (duration < MIN_SESSION_DURATION_SECONDS) {
      throw new BadRequestException(
        `Interview duration must be at least ${MIN_SESSION_DURATION_SECONDS} seconds (5 minutes)`,
      );
    }
    if (duration > MAX_SESSION_DURATION_SECONDS) {
      throw new BadRequestException(
        `Interview duration cannot exceed ${MAX_SESSION_DURATION_SECONDS} seconds (25 minutes)`,
      );
    }

    // Determine requested interview mode (defaults to RESUME_ONLY)
    const targetMode = dto.mode ?? AiInterviewMode.RESUME_ONLY;

    // Resolve and validate mode-specific context
    let resolvedJobId: string | null = null;
    let resolvedApplicationId: string | null = null;
    let jobSnapshot: JobDescriptionSnapshot | null = null;

    let targetJobId = dto.jobId?.trim() || null;
    let loadedJob: any = null;

    if (dto.applicationId) {
      const app = await db.application.findUnique({
        where: { id: dto.applicationId },
        include: { candidate: true, job: true },
      });
      if (!app) {
        throw new NotFoundException('The requested application was not found');
      }

      const isOwner =
        app.candidate.userId === actor.userId ||
        app.candidate.email.toLowerCase() === actor.email.toLowerCase();

      if (!isOwner) {
        throw new NotFoundException('The requested application was not found');
      }

      if (!app.job || app.job.status !== JobStatus.PUBLISHED) {
        throw new NotFoundException('The requested job is not available for an interview');
      }

      if (dto.jobId && app.jobId !== dto.jobId) {
        throw new BadRequestException('The specified application does not match the provided job');
      }

      targetJobId = dto.jobId ?? app.jobId;
      resolvedApplicationId = app.id;
      resolvedJobId = app.jobId;
      loadedJob = app.job;
    }

    if (targetMode === AiInterviewMode.RECRUITER_L1 && !targetJobId) {
      // Standalone campaign interview: no posted job. Reachable only from acceptInvitation, which
      // has verified and claimed the campaign invitation and supplies its frozen JD snapshot.
      if (!options?.invitationId || !options.frozenJobSnapshot) {
        throw new BadRequestException('A valid jobId is required for RECRUITER_L1 interview mode');
      }
      jobSnapshot = options.frozenJobSnapshot as unknown as JobDescriptionSnapshot;
    } else if (targetMode === AiInterviewMode.RECRUITER_L1) {
      const job = loadedJob ?? (await db.job.findUnique({
        where: { id: targetJobId },
      }));

      if (!job || job.status !== JobStatus.PUBLISHED) {
        throw new NotFoundException('The requested job is not available for an interview');
      }

      resolvedJobId = targetJobId;

      if (options?.frozenJobSnapshot) {
        // Authoritative frozen snapshot from invitation
        jobSnapshot = options.frozenJobSnapshot as unknown as JobDescriptionSnapshot;
      } else {
        let organisationName: string | null = null;
        const orgId = job.organisationId;
        if (orgId) {
          const org = await db.organisation.findUnique({
            where: { id: orgId },
            select: { name: true },
          });
          organisationName = org?.name || null;
        }
        jobSnapshot = buildJobDescriptionSnapshot(job, organisationName);
      }
    } else {
      // Mode A: RESUME_ONLY
      // Job ID is optional for practice sessions.
      // If provided, record the reference for user history, but never create a jobSnapshot.
      // AI question generation and evaluation will strictly isolate context using resume only.
      if (targetJobId && !resolvedJobId) {
        const job = await db.job.findUnique({
          where: { id: targetJobId },
        });
        if (!job || job.status !== JobStatus.PUBLISHED) {
          throw new NotFoundException('The requested job is not available for an interview');
        }
        resolvedJobId = job.id;
      }
      jobSnapshot = null;
    }

    // Reconcile any overdue in-progress session for this candidate so expired sessions do not block new ones
    await db.aiInterviewSession.updateMany({
      where: {
        candidateProfileId: profile.id,
        status: AiInterviewSessionStatus.IN_PROGRESS,
        deadlineAt: { lte: deadlineGraceCutoff() },
      },
      data: {
        status: AiInterviewSessionStatus.EXPIRED,
        completedAt: new Date(),
      },
    });

    // Check for existing active session (prevent concurrent duplicates)
    const existingActive = await db.aiInterviewSession.findFirst({
      where: {
        candidateProfileId: profile.id,
        status: {
          in: [AiInterviewSessionStatus.READY, AiInterviewSessionStatus.IN_PROGRESS],
        },
      },
    });

    if (existingActive) {
      // If candidate has an unstarted prepared session with matching mode & job, return it idempotently.
      // Never on the invitation path: each invitation gets its own session (two standalone campaigns
      // both have jobId null and must not share one).
      if (existingActive.status === AiInterviewSessionStatus.READY && !options?.invitationId) {
        const sameMode = existingActive.mode === targetMode;
        const sameJob =
          targetMode === AiInterviewMode.RESUME_ONLY ||
          existingActive.jobId === resolvedJobId;

        if (sameMode && sameJob) {
          return this.formatSessionResponse(existingActive);
        }
      }
      throw new ConflictException(
        'You already have an active interview session. Please finish or abandon it before creating a new one.',
      );
    }

    // Create session in prepared state: timer is NOT started
    // Database partial unique index protects against concurrent insertion races
    try {
      const session = await db.aiInterviewSession.create({
        data: {
          candidateProfileId: profile.id,
          jobId: resolvedJobId,
          applicationId: resolvedApplicationId,
          mode: targetMode,
          jobSnapshot: jobSnapshot as unknown as Prisma.InputJsonValue,
          status: AiInterviewSessionStatus.READY,
          selectedDurationSeconds: duration,
        },
      });

      this.logger.log(`Created AI interview session ${session.id} (READY, mode: ${targetMode}) for candidateProfile ${profile.id}`);
      return this.formatSessionResponse(session);
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const metaTarget = (err.meta as any)?.target;
        const isCandidateProfileConflict =
          Array.isArray(metaTarget)
            ? metaTarget.includes('candidateProfileId')
            : typeof metaTarget === 'string'
              ? metaTarget.includes('candidateProfileId') || metaTarget.includes('active_candidate')
              : true;

        if (!isCandidateProfileConflict) {
          throw err;
        }

        // Inside a transaction (e.g. acceptance), PostgreSQL marks the transaction as aborted.
        // Do NOT execute follow-up queries on the aborted transaction client; throw 409 Conflict immediately.
        if (options?.tx) {
          throw new ConflictException(
            'You already have an active interview session. Please finish or abandon it before creating a new one.',
          );
        }

        // Standalone createSession: safe to inspect raced session for idempotent recovery
        const racedSession = await db.aiInterviewSession.findFirst({
          where: {
            candidateProfileId: profile.id,
            status: {
              in: [AiInterviewSessionStatus.READY, AiInterviewSessionStatus.IN_PROGRESS],
            },
          },
        });
        if (racedSession && racedSession.status === AiInterviewSessionStatus.READY) {
          const sameMode = racedSession.mode === targetMode;
          const sameJob =
            targetMode === AiInterviewMode.RESUME_ONLY ||
            racedSession.jobId === resolvedJobId;

          if (sameMode && sameJob) {
            return this.formatSessionResponse(racedSession);
          }
        }
        throw new ConflictException(
          'You already have an active interview session. Please finish or abandon it before creating a new one.',
        );
      }
      throw err;
    }
  }

  /**
   * B. Starts the interview session.
   * Sets authoritative server startedAt and deadlineAt (startedAt + selectedDurationSeconds).
   * Idempotent for an active session; rejects terminal sessions.
   */
  async startSession(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewSessionResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // Idempotency: if already IN_PROGRESS, return current state without modifying timestamps
    if (session.status === AiInterviewSessionStatus.IN_PROGRESS) {
      // An overdue started interview is incomplete: it expires exactly as the status,
      // complete and current-question paths do (never COMPLETION_PENDING).
      if (isPastDeadlineWithGrace(session.deadlineAt)) {
        await this.prisma.aiInterviewSession.updateMany({
          where: {
            id: sessionId,
            status: AiInterviewSessionStatus.IN_PROGRESS,
            deadlineAt: { lte: deadlineGraceCutoff() },
          },
          data: {
            status: AiInterviewSessionStatus.EXPIRED,
            completedAt: session.deadlineAt,
          },
        });
        throw new ConflictException('Interview session deadline has expired');
      }
      return this.formatSessionResponse(session);
    }

    // Disallow starting completed, completion pending, expired, or abandoned sessions
    if (session.status !== AiInterviewSessionStatus.READY) {
      throw new ConflictException(`Cannot start interview session in '${session.status}' status`);
    }

    const now = new Date();
    const deadlineAt = new Date(now.getTime() + session.selectedDurationSeconds * 1000);

    // Concurrency-safe atomic state transition:
    // Only updates if status is still READY, preventing race condition double-starts
    const updateResult = await this.prisma.aiInterviewSession.updateMany({
      where: {
        id: sessionId,
        candidateProfileId: profile.id,
        status: AiInterviewSessionStatus.READY,
      },
      data: {
        status: AiInterviewSessionStatus.IN_PROGRESS,
        startedAt: now,
        deadlineAt,
      },
    });

    if (updateResult.count === 0) {
      // A simultaneous request changed the status first. Reload and return current state
      const reloaded = await this.prisma.aiInterviewSession.findUnique({
        where: { id: sessionId },
      });
      if (reloaded?.status === AiInterviewSessionStatus.IN_PROGRESS) {
        return this.formatSessionResponse(reloaded);
      }
      throw new ConflictException('The interview session was updated concurrently by another request');
    }

    const startedSession = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });
    if (!startedSession || startedSession.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    this.logger.log(
      `Started AI interview session ${session.id}: startedAt=${now.toISOString()}, deadlineAt=${deadlineAt.toISOString()} (${session.selectedDurationSeconds}s)`,
    );

    return this.formatSessionResponse(startedSession);
  }

  /**
   * C. Retrieves current session status with server-calculated remaining time.
   * Authoritatively reconciles expiry on access.
   */
  async getSessionStatus(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewSessionResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    let session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // A deadline closes an incomplete interview without treating partial evidence as submitted.
    if (
      session.status === AiInterviewSessionStatus.IN_PROGRESS &&
      isPastDeadlineWithGrace(session.deadlineAt)
    ) {
      await this.prisma.aiInterviewSession.updateMany({
        where: {
          id: sessionId,
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: deadlineGraceCutoff() },
        },
        data: {
          status: AiInterviewSessionStatus.EXPIRED,
          completedAt: session.deadlineAt,
        },
      });

      const reloaded = await this.prisma.aiInterviewSession.findUnique({
        where: { id: sessionId },
      });
      if (!reloaded || reloaded.candidateProfileId !== profile.id) {
        throw new NotFoundException('Interview session not found');
      }
      session = reloaded;

    }

    return this.formatSessionResponse(session);
  }

  /**
   * D. Requests voluntary or interrupted completion.
   * Product Rules:
   * - Candidates can voluntarily complete the interview at any time during active progress.
   * - No 5-minute minimum requirement blocks candidate-requested completion.
   * - Interrupted/abandoned sessions transition into ABANDONED.
   * - An incomplete interview at the deadline is EXPIRED.
   * - Idempotent for already-completed or pending sessions.
   */
  async completeSession(
    actor: AuthenticatedUser,
    sessionId: string,
    dto: CompleteAiInterviewSessionDto = {},
  ): Promise<AiInterviewSessionResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const reason = dto.reason ?? CompleteReason.VOLUNTARY;

    // Disallow completing an unstarted session unless abandoning
    if (session.status === AiInterviewSessionStatus.READY) {
      if (reason === CompleteReason.ABANDONED) {
        // Guarded transition: a concurrent start that already moved the session to
        // IN_PROGRESS must not be overwritten by a stale READY -> ABANDONED write.
        const abandoned = await this.prisma.aiInterviewSession.updateMany({
          where: {
            id: sessionId,
            candidateProfileId: profile.id,
            status: AiInterviewSessionStatus.READY,
          },
          data: { status: AiInterviewSessionStatus.ABANDONED, completedAt: new Date() },
        });
        const current = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
        if (!current || current.candidateProfileId !== profile.id) {
          throw new NotFoundException('Interview session not found');
        }
        if (abandoned.count !== 1 && current.status !== AiInterviewSessionStatus.ABANDONED) {
          throw new ConflictException(
            `Interview session changed to '${current.status}' before it could be abandoned; refresh and retry`,
          );
        }
        return this.formatSessionResponse(current);
      }
      throw new BadRequestException('Cannot complete an interview session that has not started');
    }

    // Idempotency: if already completed, pending completion, or terminal, return directly
    if (
      session.status === AiInterviewSessionStatus.COMPLETION_PENDING ||
      session.status === AiInterviewSessionStatus.COMPLETED ||
      session.status === AiInterviewSessionStatus.EXPIRED ||
      session.status === AiInterviewSessionStatus.ABANDONED
    ) {
      return this.formatSessionResponse(session);
    }

    // Must be in IN_PROGRESS
    if (session.status !== AiInterviewSessionStatus.IN_PROGRESS) {
      throw new ConflictException(`Cannot complete session in '${session.status}' status`);
    }

    if (isPastDeadlineWithGrace(session.deadlineAt)) {
      await this.prisma.aiInterviewSession.updateMany({
        where: {
          id: sessionId,
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: deadlineGraceCutoff() },
        },
        data: {
          status: AiInterviewSessionStatus.EXPIRED,
          completedAt: session.deadlineAt,
        },
      });
      const updated = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
      if (!updated || updated.candidateProfileId !== profile.id) {
        throw new NotFoundException('Interview session not found');
      }
      return this.formatSessionResponse(updated);
    }

    // An explicit early exit is an incomplete interview, not a submitted assessment.
    // Keeping IN_PROGRESS on navigation/refresh preserves resumability until the deadline.
    if (reason === CompleteReason.ABANDONED || reason === CompleteReason.INTERRUPTED || reason === CompleteReason.VOLUNTARY) {
      await this.prisma.aiInterviewSession.updateMany({
        where: {
          id: sessionId,
          status: AiInterviewSessionStatus.IN_PROGRESS,
        },
        data: {
          status: AiInterviewSessionStatus.ABANDONED,
          completedAt: new Date(),
        },
      });

      const updated = await this.prisma.aiInterviewSession.findUnique({
        where: { id: sessionId },
      });
      if (!updated || updated.candidateProfileId !== profile.id) {
        throw new NotFoundException('Interview session not found');
      }
      return this.formatSessionResponse(updated);
    }

    throw new ConflictException('Incomplete interviews remain resumable until the deadline or may be abandoned explicitly');
  }

  /**
   * Extracts and normalizes CandidateProfile data into grounded candidate context.
   * Handles JSON arrays for experience, projects, education safely.
   */
  private extractCandidateContext(profile: any): GroundedCandidateContext {
    let experienceSummary = '';
    if (Array.isArray(profile.experience) && profile.experience.length > 0) {
      experienceSummary = profile.experience
        .map((exp: any) => {
          const title = exp.jobTitle || exp.title || '';
          const company = exp.company || exp.employer || '';
          const desc = exp.description || '';
          return `${title} at ${company}: ${desc}`.trim();
        })
        .filter(Boolean)
        .join('; ');
    }

    let projectsSummary = '';
    if (Array.isArray(profile.projects) && profile.projects.length > 0) {
      projectsSummary = profile.projects
        .map((proj: any) => {
          const name = proj.name || proj.title || '';
          const techs = Array.isArray(proj.technologies)
            ? proj.technologies.join(', ')
            : proj.technologies || '';
          const desc = proj.description || '';
          return `${name} (${techs}): ${desc}`.trim();
        })
        .filter(Boolean)
        .join('; ');
    }

    let educationSummary = '';
    if (Array.isArray(profile.education) && profile.education.length > 0) {
      educationSummary = profile.education
        .map((edu: any) => {
          const degree = edu.degree || edu.course || '';
          const inst = edu.institution || edu.university || '';
          return `${degree} from ${inst}`.trim();
        })
        .filter(Boolean)
        .join('; ');
    }

    let certificationsSummary = '';
    if (Array.isArray(profile.certifications) && profile.certifications.length > 0) {
      certificationsSummary = profile.certifications
        .map((cert: any) => {
          const name = cert.name || cert.title || '';
          const issuer = cert.issuer || cert.organization || '';
          return `${name} (${issuer})`.trim();
        })
        .filter(Boolean)
        .join('; ');
    }

    return {
      headline: profile.headline,
      skills: Array.isArray(profile.skills) ? profile.skills : [],
      experienceYears: profile.experienceYears,
      experienceSummary: experienceSummary || null,
      projectsSummary: projectsSummary || null,
      educationSummary: educationSummary || null,
      certificationsSummary: certificationsSummary || null,
      languages: Array.isArray(profile.languages) ? profile.languages : [],
      resumeSnippet: profile.resumeText ? profile.resumeText.slice(0, 4000) : null,
    };
  }

  /**
   * Asserts that the candidate has sufficient verified data (resume or skills+experience/projects/headline)
   * to ground question generation without inventing credentials or experience.
   */
  private hasSufficientCandidateData(context: GroundedCandidateContext): boolean {
    const hasResume = !!(context.resumeSnippet && context.resumeSnippet.trim().length >= 30);
    const hasSkills = !!(context.skills && context.skills.length > 0);
    const hasWorkOrProjects = !!(
      (context.experienceSummary && context.experienceSummary.trim().length > 0) ||
      (context.projectsSummary && context.projectsSummary.trim().length > 0)
    );
    const hasHeadlineOrBio = !!(context.headline && context.headline.trim().length > 0);

    return hasResume || (hasSkills && (hasWorkOrProjects || hasHeadlineOrBio));
  }

  /**
   * Prepares a structured, grounded question plan before the interview starts.
   * Enforces candidate ownership, valid published job context, sufficient candidate data,
   * bounded duration-aware question counts, idempotency, state requirements,
   * in-process concurrent request deduplication, and multi-instance atomic CAS persistence.
   */
  async prepareQuestions(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<PrepareQuestionsResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // Question plan must be prepared before starting the interview
    if (session.status !== AiInterviewSessionStatus.READY) {
      throw new ConflictException(
        `Cannot prepare questions for interview session in '${session.status}' status. Questions must be prepared in READY state before start.`,
      );
    }

    // Idempotency: if questions were already prepared for this session, return existing plan
    if (session.questionPlan) {
      this.logger.log(
        `Returning existing prepared question plan for session ${sessionId} (idempotent)`,
      );
      return {
        sessionId: session.id,
        status: session.status,
        questionsPreparedAt: session.questionsPreparedAt ?? session.updatedAt,
        questionPlan: session.questionPlan as unknown as PreparedQuestionPlan,
      };
    }

    // Concurrency Deduplication: check if an identical preparation is already in-flight in this process
    const existingInFlight = this.inFlightPreparations.get(sessionId);
    if (existingInFlight) {
      this.logger.log(
        `Coalescing concurrent request: attaching to in-flight question preparation for session ${sessionId}`,
      );
      return existingInFlight;
    }

    // Create and track the in-flight preparation promise
    const preparationPromise = this.executeQuestionPreparation(profile, session);
    this.inFlightPreparations.set(sessionId, preparationPromise);

    try {
      return await preparationPromise;
    } finally {
      // Clean up only if the map entry still holds this exact promise instance
      if (this.inFlightPreparations.get(sessionId) === preparationPromise) {
        this.inFlightPreparations.delete(sessionId);
      }
    }
  }

  /**
   * Internal worker for question preparation.
   * Performs validation, AI provider generation, and atomic compare-and-swap database persistence.
   */
  private async executeQuestionPreparation(
    profile: any,
    session: AiInterviewSession,
  ): Promise<PrepareQuestionsResponse> {
    const sessionMode = (session.mode as AiInterviewMode) || AiInterviewMode.RESUME_ONLY;
    let questionPlan: PreparedQuestionPlan;
    const prepStartTime = Date.now();

    this.logger.log(
      `[Question Preparation] Starting preparation for session ${session.id} (mode: ${sessionMode}, duration: ${session.selectedDurationSeconds}s)`,
    );

    if (sessionMode === AiInterviewMode.RESUME_ONLY) {
      // Mode A: strictly uses candidate resume/profile data.
      // Zero job data queried or passed to AI service.
      const candidateContext = this.extractCandidateContext(profile);
      if (!this.hasSufficientCandidateData(candidateContext)) {
        throw new BadRequestException(
          'Insufficient resume or profile details. Please upload a resume or add skills and experience to your profile before preparing interview questions.',
        );
      }

      questionPlan = await this.aiService.generateResumeOnlyQuestionPlan(
        session.id,
        session.selectedDurationSeconds,
        candidateContext,
      );
    } else {
      // Mode B: RECRUITER_L1 strictly uses frozen job snapshot.
      // Zero candidate resume, skills, or experience data passed to AI service.
      const snapshot = session.jobSnapshot as unknown as JobDescriptionSnapshot | null;

      if (!snapshot || !snapshot.title) {
        // Enforce compatibility policy: do not silently substitute a live job description when snapshot is missing.
        throw new BadRequestException(
          'Interview session lacks a frozen job description snapshot. Questions cannot be prepared for this recruiter interview.',
        );
      }

      const groundedJob: GroundedJobContext = {
        title: snapshot.title,
        description: snapshot.description,
        responsibilities: snapshot.responsibilities,
        requiredSkills: snapshot.requiredSkills || [],
        preferredSkills: snapshot.preferredSkills || [],
        experienceMin: snapshot.experienceMin,
        experienceMax: snapshot.experienceMax,
        employmentType: snapshot.employmentType,
      };

      questionPlan = await this.aiService.generateJobOnlyQuestionPlan(
        session.id,
        session.selectedDurationSeconds,
        groundedJob,
      );
    }

    const aiDurationMs = Date.now() - prepStartTime;
    this.logger.log(
      `[Question Preparation] AI generated ${questionPlan.questions.length} questions in ${aiDurationMs}ms for session ${session.id}`,
    );

    const questionsPreparedAt = new Date();

    // Atomic Compare-And-Swap (CAS):
    // Only update if session is still in READY status and questionPlan is still database SQL NULL
    const updateResult = await this.prisma.aiInterviewSession.updateMany({
      where: {
        id: session.id,
        status: AiInterviewSessionStatus.READY,
        questionPlan: { equals: Prisma.DbNull },
      },
      data: {
        questionPlan: questionPlan as unknown as Prisma.InputJsonValue,
        questionsPreparedAt,
      },
    });

    const totalDurationMs = Date.now() - prepStartTime;

    if (updateResult.count === 0) {
      // Lost CAS race or status changed: reload session to check if another request won the race
      const reloaded = await this.prisma.aiInterviewSession.findUnique({
        where: { id: session.id },
      });

      if (reloaded?.questionPlan) {
        this.logger.log(
          `Concurrent preparation won by another request for session ${session.id} (${totalDurationMs}ms); returning winning persisted plan`,
        );
        return {
          sessionId: reloaded.id,
          status: reloaded.status,
          questionsPreparedAt: reloaded.questionsPreparedAt ?? reloaded.updatedAt,
          questionPlan: reloaded.questionPlan as unknown as PreparedQuestionPlan,
        };
      }

      if (!reloaded) {
        throw new NotFoundException('Interview session not found');
      }

      throw new ConflictException(
        `Cannot save prepared questions: session transitioned to '${reloaded.status}' status during generation`,
      );
    }

    this.logger.log(
      `[Question Preparation] Successfully persisted question plan in ${totalDurationMs}ms for session ${session.id}`,
    );

    return {
      sessionId: session.id,
      status: session.status,
      questionsPreparedAt,
      questionPlan,
    };
  }

  /**
   * Retrieves the previously prepared question plan for an interview session.
   * Verifies candidate ownership and ensures questions have been prepared.
   */
  async getQuestions(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<PrepareQuestionsResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    if (!session.questionPlan) {
      throw new NotFoundException(
        'Interview question plan has not been prepared yet. Please prepare questions before accessing the plan.',
      );
    }

    return {
      sessionId: session.id,
      status: session.status,
      questionsPreparedAt: session.questionsPreparedAt ?? session.updatedAt,
      questionPlan: session.questionPlan as unknown as PreparedQuestionPlan,
    };
  }

  /**
   * Helper: Resolves active question details from plan and progression state.
   */
  private getActiveQuestionDetails(
    session: AiInterviewSession,
    progression: SessionProgressionState,
  ): ActiveQuestionDetails | null {
    if (!progression.currentQuestionId) {
      return null;
    }

    if (
      progression.activeFollowUp &&
      progression.activeFollowUp.id === progression.currentQuestionId
    ) {
      return progression.activeFollowUp;
    }

    const plan = session.questionPlan as unknown as PreparedQuestionPlan;
    if (!plan || !Array.isArray(plan.questions)) {
      return null;
    }

    const found = plan.questions.find((q) => q.id === progression.currentQuestionId);
    if (!found) {
      return null;
    }

    return {
      id: found.id,
      order: found.order,
      category: found.category,
      prompt: found.prompt,
      competency: found.competency,
      groundingContext: found.groundingContext,
      isFollowUp: false,
      parentQuestionId: null,
    };
  }

  /**
   * Helper: Gets existing progression state or initializes progression if not yet set.
   */
  private async getOrInitializeProgression(session: AiInterviewSession): Promise<{
    progression: SessionProgressionState;
    progressionVersion: number;
  }> {
    if (session.sessionProgression) {
      const plan = session.questionPlan as unknown as PreparedQuestionPlan;
      const existing = session.sessionProgression as unknown as SessionProgressionState;
      const questionIds = new Set((plan?.questions || []).map((question) => question.id));
      const completedQuestionIds = (existing.completedQuestionIds || []).filter((id) => questionIds.has(id));
      const currentQuestionId = existing.currentQuestionId === null
        ? null
        : questionIds.has(existing.currentQuestionId || '')
          ? existing.currentQuestionId
          : plan?.questions.find((question) => !completedQuestionIds.includes(question.id))?.id ?? null;
      const progression: SessionProgressionState = {
        ...existing,
        currentQuestionId,
        completedQuestionIds,
        activeFollowUp: null,
        followUpCounts: {},
        maxQuestionCap: plan?.questions.length || 0,
        totalQuestionsAsked: Math.max(completedQuestionIds.length + (currentQuestionId ? 1 : 0), 1),
      };
      let progressionVersion = session.progressionVersion;
      if (
        existing.currentQuestionId !== progression.currentQuestionId ||
        existing.activeFollowUp ||
        Object.keys(existing.followUpCounts || {}).length ||
        existing.maxQuestionCap !== progression.maxQuestionCap ||
        completedQuestionIds.length !== (existing.completedQuestionIds || []).length
      ) {
        const normalized = await this.prisma.aiInterviewSession.updateMany({
          where: { id: session.id, progressionVersion: session.progressionVersion },
          data: {
            sessionProgression: progression as any,
            progressionVersion: { increment: 1 },
          },
        });
        if (normalized.count === 1) progressionVersion += 1;
        else {
          const latest = await this.prisma.aiInterviewSession.findUnique({ where: { id: session.id } });
          if (latest && latest.progressionVersion !== session.progressionVersion) {
            return this.getOrInitializeProgression(latest);
          }
        }
      }
      return {
        progression,
        progressionVersion,
      };
    }

    const plan = session.questionPlan as unknown as PreparedQuestionPlan;
    if (!plan || !Array.isArray(plan.questions) || plan.questions.length === 0) {
      throw new BadRequestException(
        'Interview session has no prepared question plan. Please prepare questions first.',
      );
    }

    const firstQuestion = plan.questions[0];
    const initialProgression: SessionProgressionState = {
      currentQuestionId: firstQuestion.id,
      completedQuestionIds: [],
      followUpCounts: {},
      totalQuestionsAsked: 1,
      maxQuestionCap: plan.questions.length,
      activeFollowUp: null,
      lastSubmissionToken: null,
      lastSubmissionOutcome: null,
    };

    const initialVersion = 1;
    await this.prisma.aiInterviewSession.updateMany({
      where: {
        id: session.id,
        progressionVersion: session.progressionVersion,
      },
      data: {
        sessionProgression: initialProgression as any,
        progressionVersion: initialVersion,
      },
    });

    return {
      progression: initialProgression,
      progressionVersion: initialVersion,
    };
  }

  /**
   * E. Retrieves the current active interview question, server-calculated remaining time,
   * and progress counters.
   */
  async getCurrentQuestion(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<CurrentQuestionResponse> {
    const profile = await this.resolveCandidateProfile(actor);

    let session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    if (session.status === AiInterviewSessionStatus.READY) {
      throw new ConflictException(
        'Interview session has not been started yet. Call start first before accessing the current question.',
      );
    }

    // A deadline closes an incomplete interview without treating partial evidence as submitted.
    if (
      session.status === AiInterviewSessionStatus.IN_PROGRESS &&
      isPastDeadlineWithGrace(session.deadlineAt)
    ) {
      await this.prisma.aiInterviewSession.updateMany({
        where: {
          id: sessionId,
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: deadlineGraceCutoff() },
        },
        data: {
          status: AiInterviewSessionStatus.EXPIRED,
          completedAt: session.deadlineAt,
        },
      });

      session = (await this.prisma.aiInterviewSession.findUnique({
        where: { id: sessionId },
      }))!;

    }

    const plan = session.questionPlan as unknown as PreparedQuestionPlan;
    const totalRootQuestions = plan && Array.isArray(plan.questions) ? plan.questions.length : 0;

    // If session is in a terminal or pending state, return finished state without an active question
    if (
      session.status === AiInterviewSessionStatus.COMPLETION_PENDING ||
      session.status === AiInterviewSessionStatus.COMPLETED ||
      session.status === AiInterviewSessionStatus.EXPIRED ||
      session.status === AiInterviewSessionStatus.ABANDONED
    ) {
      return {
        sessionId: session.id,
        status: session.status,
        remainingSeconds: this.calculateRemainingSeconds(session),
        question: null,
        progress: {
          currentQuestionIndex: totalRootQuestions,
          totalRootQuestions,
          totalQuestionsAsked: session.sessionProgression
            ? (session.sessionProgression as any).totalQuestionsAsked || totalRootQuestions
            : totalRootQuestions,
          maxQuestionCap: totalRootQuestions,
          canRetry: false,
        },
        isFinished: true,
        message: 'Interview session is no longer accepting answers (session finished or expired).',
      };
    }

    const { progression } = await this.getOrInitializeProgression(session);

    if (!progression.currentQuestionId) {
      return {
        sessionId: session.id,
        status: session.status,
        remainingSeconds: this.calculateRemainingSeconds(session),
        question: null,
        progress: {
          currentQuestionIndex: totalRootQuestions,
          totalRootQuestions,
          totalQuestionsAsked: progression.totalQuestionsAsked,
          maxQuestionCap: progression.maxQuestionCap,
          canRetry: false,
        },
        isFinished: true,
        message: 'All interview questions have been completed.',
      };
    }

    const questionDetails = this.getActiveQuestionDetails(session, progression);
    const rootIndex = plan.questions.findIndex(
      (q) => q.id === (questionDetails?.parentQuestionId || questionDetails?.id),
    );

    return {
      sessionId: session.id,
      status: session.status,
      remainingSeconds: this.calculateRemainingSeconds(session),
      question: questionDetails,
      progress: {
        currentQuestionIndex: Math.max(0, rootIndex),
        totalRootQuestions,
        totalQuestionsAsked: progression.totalQuestionsAsked,
        maxQuestionCap: progression.maxQuestionCap,
        canRetry: true,
      },
      isFinished: false,
    };
  }

  // ============================================================
  // Milestone 2C: Candidate AI Interview Invitation Inbox
  // ============================================================

  /**
   * Lists AI interview invitations for the authenticated candidate.
   * Performs scoped lazy expiry for stale pending invitations.
   * Uses frozen snapshot for job and organisation details.
   */
  async listInvitations(
    actor: AuthenticatedUser,
    status?: AiInterviewInvitationStatus,
  ): Promise<CandidateAiInterviewInvitationResponseDto[]> {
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

    const profile = user.candidateProfile;
    const normalizedEmail = user.email.trim().toLowerCase();
    const isEmailVerified = user.isEmailVerified === true;

    const candidateOrConditions: Prisma.AiInterviewInvitationWhereInput[] = [];
    if (profile?.id) {
      candidateOrConditions.push({ candidateProfileId: profile.id });
    }
    if (isEmailVerified && normalizedEmail) {
      // Email fallback allowed ONLY for genuinely unlinked invitations
      candidateOrConditions.push({
        candidateEmail: normalizedEmail,
        candidateProfileId: null,
      });
    }

    if (candidateOrConditions.length === 0) {
      return [];
    }

    const now = new Date();

    // Lazy expiry: update stale pending invitations for this authenticated candidate
    await this.prisma.aiInterviewInvitation.updateMany({
      where: {
        OR: candidateOrConditions,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: { lte: now },
      },
      data: {
        status: AiInterviewInvitationStatus.EXPIRED,
        respondedAt: now,
      },
    });

    const where: Prisma.AiInterviewInvitationWhereInput = {
      OR: candidateOrConditions,
      ...(status ? { status } : {}),
    };

    const invitations = await this.prisma.aiInterviewInvitation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { ...CAMPAIGN_DISPLAY_INCLUDE, aiInterviewSession: { select: { status: true } } },
    });

    return invitations.map((inv) => {
      const snapshot = inv.jobSnapshot as unknown as JobDescriptionSnapshot | null;
      return {
        id: inv.id,
        status: inv.status,
        jobTitle: snapshot?.title || inv.campaign?.title || 'Unknown Job',
        organisationName: snapshot?.organisationName || inv.organisation?.name || null,
        selectedDurationSeconds: inv.selectedDurationSeconds,
        expiresAt: inv.expiresAt,
        createdAt: inv.createdAt,
        respondedAt: inv.respondedAt,
        aiInterviewSessionId: inv.aiInterviewSessionId,
        interviewStatus: inv.aiInterviewSession?.status ?? null,
      };
    });
  }

  // ============================================================
  // Milestone 2D: Accept and Decline Invitations
  // ============================================================

  /**
   * Declines a pending AI interview invitation.
   * Atomically transitions PENDING to DECLINED and records response time.
   */
  async declineInvitation(
    actor: AuthenticatedUser,
    invitationId: string,
    dto?: DeclineAiInterviewInvitationDto,
  ): Promise<CandidateAiInterviewInvitationResponseDto> {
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

    const profile = user.candidateProfile;
    const normalizedEmail = user.email.trim().toLowerCase();
    const isEmailVerified = user.isEmailVerified === true;

    const invitation = await this.prisma.aiInterviewInvitation.findUnique({
      where: { id: invitationId },
      include: CAMPAIGN_DISPLAY_INCLUDE,
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    const isLinkedToThisCandidate = Boolean(profile?.id && invitation.candidateProfileId === profile.id);
    const isUnlinkedEmailMatch = Boolean(
      invitation.candidateProfileId === null &&
      isEmailVerified &&
      invitation.candidateEmail &&
      invitation.candidateEmail.trim().toLowerCase() === normalizedEmail,
    );
    const isOwner = isLinkedToThisCandidate || isUnlinkedEmailMatch;

    if (!isOwner) {
      throw new NotFoundException('Invitation not found');
    }

    if (invitation.status !== AiInterviewInvitationStatus.PENDING) {
      throw new ConflictException(`Invitation is not pending (current status: ${invitation.status})`);
    }

    const now = new Date();
    if (invitation.expiresAt <= now) {
      await this.prisma.aiInterviewInvitation.update({
        where: { id: invitation.id },
        data: {
          status: AiInterviewInvitationStatus.EXPIRED,
          respondedAt: now,
        },
      });
      throw new ConflictException('This invitation has expired');
    }

    const updateResult = await this.prisma.aiInterviewInvitation.updateMany({
      where: {
        id: invitation.id,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: { gt: now },
        ...(invitation.candidateProfileId
          ? { candidateProfileId: profile!.id }
          : { candidateProfileId: null }),
      },
      data: {
        status: AiInterviewInvitationStatus.DECLINED,
        respondedAt: now,
        declineReason: dto?.reason?.trim() || null,
        candidateProfileId: invitation.candidateProfileId ?? profile?.id,
      },
    });

    if (updateResult.count !== 1) {
      throw new ConflictException('Invitation is no longer pending or has expired');
    }

    if (this.events) {
      const stageCtx: OrgContext = {
        organisationId: invitation.organisationId,
        organisationName: '',
        userId: actor.userId,
        role: UserRole.RECRUITER as OrgRole,
        permissions: [],
        email: actor.email,
        firstName: actor.firstName,
        lastName: actor.lastName,
      };
      await this.events.audit(
        stageCtx,
        'AI_INTERVIEW_INVITATION_DECLINED',
        'AI_INTERVIEW_INVITATION',
        invitation.id,
        {
          applicationId: invitation.applicationId,
          jobId: invitation.jobId,
          reason: dto?.reason?.trim() || null,
        },
      );
    }

    const snapshot = invitation.jobSnapshot as unknown as JobDescriptionSnapshot | null;

    return {
      id: invitation.id,
      status: AiInterviewInvitationStatus.DECLINED,
      jobTitle: snapshot?.title || invitation.campaign?.title || 'Unknown Job',
      organisationName: snapshot?.organisationName || invitation.organisation?.name || null,
      selectedDurationSeconds: invitation.selectedDurationSeconds,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      respondedAt: now,
      aiInterviewSessionId: null,
    };
  }

  /**
   * Accepts a pending AI interview invitation.
   * Runs in an atomic transaction:
   * 1. Claims invitation PENDING -> ACCEPTED
   * 2. Creates RECRUITER_L1 session with frozen jobSnapshot
   * 3. Links session to invitation
   * 4. Transitions ATS application stage to INTERVIEW
   */
  async acceptInvitation(
    actor: AuthenticatedUser,
    invitationId: string,
  ): Promise<AcceptAiInterviewInvitationResponseDto> {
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
    const normalizedEmail = user.email.trim().toLowerCase();
    const isEmailVerified = user.isEmailVerified === true;

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Read invitation
      const invitation = await tx.aiInterviewInvitation.findUnique({
        where: { id: invitationId },
      });

      if (!invitation) {
        throw new NotFoundException('Invitation not found');
      }

      // 2. Validate ownership:
      // A linked invitation is accessible only to the candidate whose authenticated profile matches candidateProfileId.
      // Email fallback is allowed only when email is verified, normalized emails match, and candidateProfileId === null.
      // An unclaimed campaign link has neither a profile nor an email: it must be claimed first.
      const isLinkedToThisCandidate = Boolean(profile.id && invitation.candidateProfileId === profile.id);
      const isUnlinkedEmailMatch = Boolean(
        invitation.candidateProfileId === null &&
        isEmailVerified &&
        invitation.candidateEmail &&
        invitation.candidateEmail.trim().toLowerCase() === normalizedEmail,
      );
      const isOwner = isLinkedToThisCandidate || isUnlinkedEmailMatch;

      if (!isOwner) {
        throw new NotFoundException('Invitation not found');
      }

      // 3. Validate status
      if (invitation.status !== AiInterviewInvitationStatus.PENDING) {
        throw new ConflictException(`Invitation is no longer pending (current status: ${invitation.status})`);
      }

      // 4. Validate expiry
      const now = new Date();
      if (invitation.expiresAt <= now) {
        await tx.aiInterviewInvitation.update({
          where: { id: invitation.id },
          data: {
            status: AiInterviewInvitationStatus.EXPIRED,
            respondedAt: now,
          },
        });
        throw new ConflictException('This invitation has expired');
      }

      // 5. A campaign that has been closed accepts no further interviews. Campaign links store
      // no snapshot of their own: the campaign's frozen JD snapshot is the authoritative one.
      let frozenJobSnapshot = invitation.jobSnapshot ?? null;
      if (invitation.campaignId) {
        const campaign = await tx.aiInterviewCampaign.findUnique({
          where: { id: invitation.campaignId },
          select: { status: true, organisationId: true, jobSnapshot: true },
        });
        if (!campaign || campaign.organisationId !== invitation.organisationId) {
          throw new NotFoundException('Invitation not found');
        }
        if (campaign.status !== AiInterviewCampaignStatus.ACTIVE) {
          throw new ConflictException('This interview campaign is closed');
        }
        frozenJobSnapshot = frozenJobSnapshot ?? campaign.jobSnapshot;
      }

      // 6. Job-linked invitations require the published job and its application. Standalone
      // campaign links have neither: their recruiter-pasted JD is frozen on the invitation.
      let app: (Application & { candidate: unknown }) | null = null;
      if (invitation.jobId || invitation.applicationId) {
        const job = invitation.jobId
          ? await tx.job.findUnique({ where: { id: invitation.jobId } })
          : null;
        if (!job || job.status !== JobStatus.PUBLISHED) {
          throw new BadRequestException('The job for this invitation is no longer published');
        }

        app = invitation.applicationId
          ? await tx.application.findUnique({
              where: { id: invitation.applicationId },
              include: { candidate: true },
            })
          : null;
        if (!app) {
          throw new NotFoundException('Application not found');
        }
      } else if (!invitation.campaignId || !invitation.tokenHash) {
        throw new BadRequestException('This invitation is not linked to a job or an interview campaign');
      }

      const previousStage = app?.stage ?? null;

      // 7. Atomically claim invitation from PENDING -> ACCEPTED
      const claimResult = await tx.aiInterviewInvitation.updateMany({
        where: {
          id: invitation.id,
          status: AiInterviewInvitationStatus.PENDING,
          expiresAt: { gt: now },
          ...(invitation.candidateProfileId
            ? { candidateProfileId: profile.id }
            : { candidateProfileId: null }),
        },
        data: {
          status: AiInterviewInvitationStatus.ACCEPTED,
          respondedAt: now,
          candidateProfileId: invitation.candidateProfileId ?? profile.id, // Never overwrite existing profile link!
        },
      });

      if (claimResult.count !== 1) {
        throw new ConflictException('Invitation is no longer pending or has expired');
      }

      // 8. Create RECRUITER_L1 AI interview session using existing createSession
      const sessionDto: CreateAiInterviewSessionDto = {
        mode: AiInterviewMode.RECRUITER_L1,
        jobId: invitation.jobId ?? undefined,
        applicationId: invitation.applicationId ?? undefined,
        durationSeconds: invitation.selectedDurationSeconds,
      };

      const session = await this.createSession(actor, sessionDto, {
        tx,
        frozenJobSnapshot: frozenJobSnapshot ?? undefined,
        invitationId: invitation.id,
      });

      // 9. Link session to invitation
      await tx.aiInterviewInvitation.update({
        where: { id: invitation.id },
        data: {
          aiInterviewSessionId: session.id,
        },
      });

      // 10. Move ATS application to INTERVIEW using applyStageChange (job-linked invitations only)
      let updatedApp: any = app;
      if (!app) {
        // Standalone campaign link: there is no ATS application to move.
      } else if (this.applicationsService) {
        const stageCtx: OrgContext = {
          organisationId: app.organisationId,
          organisationName: '',
          userId: actor.userId,
          role: UserRole.RECRUITER as OrgRole,
          permissions: [],
          email: actor.email,
          firstName: actor.firstName,
          lastName: actor.lastName,
        };

        updatedApp = await this.applicationsService.applyStageChange(
          tx,
          stageCtx,
          app,
          ApplicationStage.INTERVIEW,
          'AI interview invitation accepted',
          true,
        );
      } else if (app.stage !== ApplicationStage.INTERVIEW) {
        await tx.application.update({
          where: { id: app.id },
          data: { stage: ApplicationStage.INTERVIEW },
        });
        updatedApp = { ...app, stage: ApplicationStage.INTERVIEW };
      }

      return {
        invitation: {
          ...invitation,
          jobSnapshot: frozenJobSnapshot,
          status: AiInterviewInvitationStatus.ACCEPTED,
          respondedAt: now,
          candidateProfileId: invitation.candidateProfileId ?? profile.id,
          aiInterviewSessionId: session.id,
        },
        session,
        application: updatedApp,
        previousStage,
      };
    });

    // 11. Audit events after commit
    if (this.events) {
      const stageCtx: OrgContext = {
        organisationId: result.invitation.organisationId,
        organisationName: '',
        userId: actor.userId,
        role: UserRole.RECRUITER as OrgRole,
        permissions: [],
        email: actor.email,
        firstName: actor.firstName,
        lastName: actor.lastName,
      };
      await this.events.audit(
        stageCtx,
        'AI_INTERVIEW_INVITATION_ACCEPTED',
        'AI_INTERVIEW_INVITATION',
        result.invitation.id,
        {
          applicationId: result.invitation.applicationId,
          jobId: result.invitation.jobId,
          campaignId: result.invitation.campaignId,
          aiInterviewSessionId: result.session.id,
        },
      );

      const stageTransitionOccurred =
        result.application !== null &&
        result.previousStage !== ApplicationStage.INTERVIEW &&
        result.application.stage === ApplicationStage.INTERVIEW;

      if (stageTransitionOccurred) {
        this.events.emit(result.application.organisationId, 'application.stage_changed', {
          applicationId: result.application.id,
          jobId: result.application.jobId,
          from: result.previousStage,
          to: ApplicationStage.INTERVIEW,
        });
      }
    }

    const snapshot = result.invitation.jobSnapshot as unknown as JobDescriptionSnapshot | null;

    return {
      id: result.invitation.id,
      status: AiInterviewInvitationStatus.ACCEPTED,
      jobTitle: snapshot?.title || 'Unknown Job',
      organisationName: snapshot?.organisationName || null,
      selectedDurationSeconds: result.invitation.selectedDurationSeconds,
      expiresAt: result.invitation.expiresAt,
      createdAt: result.invitation.createdAt,
      respondedAt: result.invitation.respondedAt,
      aiInterviewSessionId: result.session.id,
      session: result.session,
    };
  }
}

