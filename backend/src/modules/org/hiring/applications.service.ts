// ============================================================
// ORGANISATION PORTAL — Applications & ATS pipeline
// Every stage change: allowed-transition check → optimistic
// update (WHERE stage = from) → history row → audit → WS event.
// ============================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  AiInterviewInvitationStatus,
  Application,
  ApplicationStage,
  JobStatus,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { OrgContext } from "../common/org-context";
import { OrgEventsService } from "../common/org-events.service";
import {
  applicationScope,
  jobScope,
  pageResult,
  paging,
  userSummaries,
} from "../common/org-helpers";
import {
  ATS_STAGES,
  ATS_TRANSITIONS,
  canMoveStage,
} from "../common/org-workflows";
import {
  DEFAULT_SESSION_DURATION_SECONDS,
  MAX_SESSION_DURATION_SECONDS,
  MIN_SESSION_DURATION_SECONDS,
} from "../../candidate/ai-interview/candidate-ai-interview.constants";
import { buildJobDescriptionSnapshot } from "../../candidate/ai-interview/job-snapshot.helper";
import { CandidateAiInterviewRecordingService } from "../../candidate/ai-interview/candidate-ai-interview-recording.service";
import { CandidateAiInterviewAssessmentService } from "../../candidate/ai-interview/candidate-ai-interview-assessment.service";
import { EmailService } from "../../../integrations/email/email.service";
import { toEmailDeliveryDto } from "../../../integrations/email/email.types";
import { escapeHtml, safeUrlAttr } from "../../../integrations/email/escape-html.util";
import { resolveAppPublicUrl } from "../../../integrations/email/app-url.util";
import { AiInterviewRecordingResponseDto } from "../../candidate/ai-interview/dto/ai-interview-recording.dto";
import {
  AssessAiInterviewSessionDto,
  AiInterviewAssessmentResponseDto,
} from "../../candidate/ai-interview/dto/ai-interview-assessment.dto";
import {
  AiInterviewInvitationResponseDto,
  ApplicationQueryDto,
  CreateAiInterviewInvitationDto,
  CreateApplicationDto,
} from "./dto";

type Tx = Prisma.TransactionClient;

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: OrgEventsService,
    @Optional()
    private readonly recordingService?: CandidateAiInterviewRecordingService,
    @Optional()
    private readonly assessmentService?: CandidateAiInterviewAssessmentService,
    @Optional()
    private readonly emailService?: EmailService,
  ) {}

  async findScoped(ctx: OrgContext, id: string) {
    const app = await this.prisma.application.findFirst({
      where: { AND: [{ id }, applicationScope(ctx)] },
    });
    if (!app) throw new NotFoundException("Application not found");
    return app;
  }

  private async assertActiveMember(ctx: OrgContext, userId: string) {
    const member = await this.prisma.orgMemberProfile.findFirst({
      where: { userId, organisationId: ctx.organisationId, status: "ACTIVE" },
    });
    if (!member)
      throw new BadRequestException(
        "Assignee must be an active member of your organisation",
      );
  }

  async list(ctx: OrgContext, q: ApplicationQueryDto) {
    const { page, limit, skip } = paging(q);
    const and: Prisma.ApplicationWhereInput[] = [applicationScope(ctx)];
    if (q.jobId) and.push({ jobId: q.jobId });
    if (q.stage) and.push({ stage: q.stage });
    if (q.assignedToId)
      and.push({
        assignedToId: q.assignedToId === "me" ? ctx.userId : q.assignedToId,
      });
    if (q.search) {
      const s = q.search.trim();
      and.push({
        OR: [
          { candidate: { firstName: { contains: s, mode: "insensitive" } } },
          { candidate: { lastName: { contains: s, mode: "insensitive" } } },
          { job: { title: { contains: s, mode: "insensitive" } } },
        ],
      });
    }
    const where = { AND: and };
    const [total, rows] = await Promise.all([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: "desc" },
        include: {
          candidate: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              headline: true,
            },
          },
          job: { select: { id: true, title: true } },
        },
      }),
    ]);
    const users = await userSummaries(
      this.prisma,
      ctx.organisationId,
      rows.map((r) => r.assignedToId),
    );
    return pageResult(
      rows.map((a) => ({
        id: a.id,
        stage: a.stage,
        matchScore: a.matchScore,
        candidate: {
          id: a.candidate.id,
          name: `${a.candidate.firstName} ${a.candidate.lastName}`,
          headline: a.candidate.headline,
        },
        job: a.job,
        assignedTo: a.assignedToId ? (users.get(a.assignedToId) ?? null) : null,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      })),
      total,
      page,
      limit,
    );
  }

  async pipeline(ctx: OrgContext, jobId: string, q: ApplicationQueryDto = {}) {
    const job = await this.prisma.job.findFirst({
      where: { AND: [{ id: jobId }, jobScope(ctx)] },
      select: { id: true, title: true, status: true },
    });
    if (!job) throw new NotFoundException("Job not found");
    const { page: requestedPage, limit } = paging(q);
    const and: Prisma.ApplicationWhereInput[] = [
      applicationScope(ctx),
      { jobId },
    ];
    // Match full names as well as single names. Counts use the same search scope.
    for (const term of (q.search ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 20)) {
      and.push({
        OR: [
          { candidate: { firstName: { contains: term, mode: "insensitive" } } },
          { candidate: { lastName: { contains: term, mode: "insensitive" } } },
        ],
      });
    }
    if (q.assignedToId)
      and.push({
        assignedToId: q.assignedToId === "me" ? ctx.userId : q.assignedToId,
      });
    const [grouped, settings] = await Promise.all([
      this.prisma.application.groupBy({
        by: ["stage"],
        where: { AND: and },
        _count: { _all: true },
      }),
      this.prisma.orgSettings.findUnique({
        where: { organisationId: ctx.organisationId },
      }),
    ]);
    const counts = Object.fromEntries(
      ATS_STAGES.map((stage) => [
        stage,
        grouped.find((g) => g.stage === stage)?._count._all ?? 0,
      ]),
    );
    const total = q.stage
      ? counts[q.stage]
      : grouped.reduce((sum, g) => sum + g._count._all, 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requestedPage, totalPages);
    const apps = await this.prisma.application.findMany({
      where: { AND: [...and, ...(q.stage ? [{ stage: q.stage }] : [])] },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        candidate: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            headline: true,
            skills: true,
            experienceYears: true,
          },
        },
      },
    });
    const users = await userSummaries(
      this.prisma,
      ctx.organisationId,
      apps.map((a) => a.assignedToId),
    );
    return {
      job,
      stages: ATS_STAGES,
      transitions: ATS_TRANSITIONS,
      rejectReasonRequired: settings?.rejectReasonRequired ?? true,
      counts,
      pagination: { page, limit, total, totalPages },
      applications: apps.map((a) => ({
        id: a.id,
        stage: a.stage,
        matchScore: a.matchScore,
        updatedAt: a.updatedAt,
        candidate: {
          id: a.candidate.id,
          name: `${a.candidate.firstName} ${a.candidate.lastName}`,
          headline: a.candidate.headline,
          skills: a.candidate.skills.slice(0, 5),
          experienceYears: a.candidate.experienceYears,
        },
        assignedTo: a.assignedToId ? (users.get(a.assignedToId) ?? null) : null,
      })),
    };
  }

  async create(ctx: OrgContext, dto: CreateApplicationDto) {
    const job = await this.prisma.job.findFirst({
      where: { AND: [{ id: dto.jobId }, jobScope(ctx)] },
    });
    if (!job) throw new NotFoundException("Job not found");
    if (job.status !== "PUBLISHED")
      throw new BadRequestException(
        "Candidates can only be added to published jobs",
      );
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: dto.candidateId, organisationId: ctx.organisationId },
    });
    if (!candidate) throw new NotFoundException("Candidate not found");
    if (dto.assignedToId) await this.assertActiveMember(ctx, dto.assignedToId);
    const exists = await this.prisma.application.findUnique({
      where: {
        jobId_candidateId: { jobId: job.id, candidateId: candidate.id },
      },
    });
    if (exists)
      throw new ConflictException("This candidate already applied to this job");

    const app = await this.prisma.$transaction(async (tx) => {
      const created = await tx.application.create({
        data: {
          organisationId: ctx.organisationId,
          jobId: job.id,
          candidateId: candidate.id,
          assignedToId: dto.assignedToId ?? null,
          createdById: ctx.userId,
          source: "RECRUITER_ADDED",
        },
      });
      await tx.applicationStageHistory.create({
        data: {
          organisationId: ctx.organisationId,
          applicationId: created.id,
          toStage: "APPLIED",
          actorId: ctx.userId,
        },
      });
      return created;
    });
    await this.events.audit(ctx, "APPLICATION_CREATED", "APPLICATION", app.id, {
      jobId: job.id,
      candidateId: candidate.id,
    });
    this.events.emit(ctx.organisationId, "application.created", {
      applicationId: app.id,
      jobId: job.id,
    });
    if (dto.assignedToId) {
      await this.events.notify(
        ctx.organisationId,
        [dto.assignedToId],
        {
          type: "application.assigned",
          title: `${candidate.firstName} ${candidate.lastName} (${job.title}) was assigned to you`,
          link: `/org/applications/${app.id}`,
        },
        ctx.userId,
      );
    }
    return app;
  }

  async get(ctx: OrgContext, id: string) {
    const app = await this.prisma.application.findFirst({
      where: { AND: [{ id }, applicationScope(ctx)] },
      include: {
        candidate: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
            headline: true,
            skills: true,
            experienceYears: true,
            location: true,
            email: true,
            phone: true,
            resumeText: true,
            resumeUrl: true,
          },
        },
        job: {
          select: { id: true, title: true, status: true, requiredSkills: true },
        },
        history: { orderBy: { createdAt: "asc" } },
        interviews: {
          orderBy: { scheduledAt: "desc" },
          select: {
            id: true,
            title: true,
            scheduledAt: true,
            status: true,
            mode: true,
          },
        },
        offers: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            status: true,
            salary: true,
            currency: true,
          },
        },
      },
    });
    if (!app) throw new NotFoundException("Application not found");
    const [notes, lastMatch, settings] = await Promise.all([
      this.prisma.candidateNote.findMany({
        where: { organisationId: ctx.organisationId, applicationId: id },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.aiRun.findFirst({
        where: {
          organisationId: ctx.organisationId,
          feature: "AI_MATCH",
          status: "SUCCEEDED",
          referenceId: id,
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.orgSettings.findUnique({
        where: { organisationId: ctx.organisationId },
      }),
    ]);
    const users = await userSummaries(this.prisma, ctx.organisationId, [
      app.assignedToId,
      ...app.history.map((h) => h.actorId),
      ...notes.map((n) => n.authorId),
    ]);
    return {
      id: app.id,
      stage: app.stage,
      rejectReason: app.rejectReason,
      matchScore: app.matchScore,
      match: lastMatch
        ? {
            score: app.matchScore,
            explanation: lastMatch.explanation,
            at: lastMatch.createdAt,
          }
        : null,
      candidate: {
        id: app.candidate.id,
        name: `${app.candidate.firstName} ${app.candidate.lastName}`,
        firstName: app.candidate.firstName,
        lastName: app.candidate.lastName,
        headline: app.candidate.headline,
        skills: app.candidate.skills,
        experienceYears: app.candidate.experienceYears,
        location: app.candidate.location,
        contact: {
          email: app.candidate.email,
          phone: app.candidate.phone,
        },
        resumeUrl: app.candidate.resumeUrl,
        resumeText: app.candidate.resumeText,
      },
      job: app.job,
      assignedTo: app.assignedToId
        ? (users.get(app.assignedToId) ?? null)
        : null,
      allowedMoves: ATS_TRANSITIONS[app.stage],
      rejectReasonRequired: settings?.rejectReasonRequired ?? true,
      history: app.history.map((h) => ({
        ...h,
        actor:
          app.candidate.userId && h.actorId === app.candidate.userId
            ? "Applicant"
            : (users.get(h.actorId)?.name ?? "Former member"),
      })),
      interviews: app.interviews,
      offers: app.offers,
      notes: notes.map((n) => ({
        id: n.id,
        body: n.body,
        author: users.get(n.authorId)?.name ?? "Former member",
        createdAt: n.createdAt,
      })),
      createdAt: app.createdAt,
    };
  }

  /**
   * Validates and applies a stage change. Shared by manual moves, bulk moves,
   * interview scheduling (→ INTERVIEW) and offer acceptance (→ HIRED).
   */
  async applyStageChange(
    tx: Tx,
    ctx: OrgContext,
    app: Application,
    to: ApplicationStage,
    reason?: string,
    system = false,
  ) {
    if (app.stage === to) return app;
    if (!canMoveStage(app.stage, to)) {
      throw new BadRequestException(
        `Cannot move from ${app.stage.toLowerCase()} to ${to.toLowerCase()}`,
      );
    }
    if (!system) {
      const settings = await tx.orgSettings.findUnique({
        where: { organisationId: ctx.organisationId },
      });
      if (
        to === "REJECTED" &&
        (settings?.rejectReasonRequired ?? true) &&
        !reason?.trim()
      ) {
        throw new BadRequestException("A rejection reason is required");
      }
      if (to === "HIRED") {
        const accepted = await tx.offer.count({
          where: { applicationId: app.id, status: "ACCEPTED" },
        });
        if (!accepted)
          throw new BadRequestException(
            "Record the accepted offer before marking the candidate as hired",
          );
      }
    }
    const res = await tx.application.updateMany({
      where: {
        id: app.id,
        organisationId: ctx.organisationId,
        stage: app.stage,
      },
      data: {
        stage: to,
        rejectReason: to === "REJECTED" ? (reason?.trim() ?? null) : null,
      },
    });
    if (!res.count)
      throw new ConflictException(
        "This application was just moved by someone else. Refresh to see the latest stage.",
      );
    await tx.applicationStageHistory.create({
      data: {
        organisationId: ctx.organisationId,
        applicationId: app.id,
        fromStage: app.stage,
        toStage: to,
        actorId: ctx.userId,
        reason: reason?.trim() || null,
      },
    });
    return { ...app, stage: to };
  }

  private async afterMove(
    ctx: OrgContext,
    app: Application,
    from: ApplicationStage,
    to: ApplicationStage,
    reason?: string,
  ) {
    await this.events.audit(
      ctx,
      "APPLICATION_STAGE_CHANGED",
      "APPLICATION",
      app.id,
      { from, to, reason },
    );
    this.events.emit(ctx.organisationId, "application.stage_changed", {
      applicationId: app.id,
      jobId: app.jobId,
      from,
      to,
    });
    await this.events.notifyCandidateForApplication(app.id, {
      type: "APPLICATION_STATUS",
      title: `Your application is now ${to.toLowerCase()}`,
      data: { jobId: app.jobId, stage: to },
    });
    if (app.assignedToId) {
      await this.events.notify(
        ctx.organisationId,
        [app.assignedToId],
        {
          type: "application.stage",
          title: `An application moved to ${to.toLowerCase()}`,
          link: `/org/applications/${app.id}`,
        },
        ctx.userId,
      );
    }
  }

  async move(
    ctx: OrgContext,
    id: string,
    to: ApplicationStage,
    reason?: string,
  ) {
    const app = await this.findScoped(ctx, id);
    const from = app.stage;
    await this.prisma.$transaction((tx) =>
      this.applyStageChange(tx, ctx, app, to, reason),
    );
    await this.afterMove(ctx, app, from, to, reason);
    return { id, stage: to };
  }

  async bulkMove(
    ctx: OrgContext,
    ids: string[],
    to: ApplicationStage,
    reason?: string,
  ) {
    const moved: string[] = [];
    const failed: { id: string; reason: string }[] = [];
    for (const id of [...new Set(ids)]) {
      try {
        await this.move(ctx, id, to, reason);
        moved.push(id);
      } catch (err) {
        failed.push({ id, reason: (err as Error).message });
      }
    }
    return { moved, failed };
  }

  async assign(ctx: OrgContext, id: string, userId: string) {
    const app = await this.findScoped(ctx, id);
    await this.assertActiveMember(ctx, userId);
    await this.prisma.application.update({
      where: { id },
      data: { assignedToId: userId },
    });
    await this.events.audit(ctx, "APPLICATION_ASSIGNED", "APPLICATION", id, {
      from: app.assignedToId,
      to: userId,
    });
    this.events.emit(ctx.organisationId, "application.stage_changed", {
      applicationId: id,
      jobId: app.jobId,
    });
    await this.events.notify(
      ctx.organisationId,
      [userId],
      {
        type: "application.assigned",
        title: "An application was assigned to you",
        link: `/org/applications/${id}`,
      },
      ctx.userId,
    );
    return { id, assignedToId: userId };
  }

  /** Guard used by other services before acting on an application. */
  assertStage(app: Application, allowed: ApplicationStage[], action: string) {
    if (!allowed.includes(app.stage)) {
      throw new ForbiddenException(
        `You can only ${action} for candidates in ${allowed.map((s) => s.toLowerCase()).join(" or ")} stage`,
      );
    }
  }

  /**
   * Milestone 2B: Recruiter-initiated AI interview invitation creation.
   * Creates a pending invitation associated with an authorized ATS application.
   * Strictly preserves mode isolation, validates published job, normalizes candidate email,
   * lazily cleans up stale pending invitations, and catches partial unique index collisions.
   */
  async createAiInterviewInvitation(
    ctx: OrgContext,
    applicationId: string,
    dto: CreateAiInterviewInvitationDto,
  ): Promise<AiInterviewInvitationResponseDto> {
    const app = await this.prisma.application.findFirst({
      where: { AND: [{ id: applicationId }, applicationScope(ctx)] },
      include: {
        candidate: true,
        job: true,
      },
    });

    if (!app) {
      throw new NotFoundException("Application not found");
    }

    if (
      app.organisationId !== ctx.organisationId ||
      app.job.organisationId !== ctx.organisationId
    ) {
      throw new NotFoundException("Application not found");
    }

    this.assertStage(
      app,
      [ApplicationStage.SHORTLISTED, ApplicationStage.INTERVIEW],
      "send AI interview invitations",
    );

    if (app.job.status !== JobStatus.PUBLISHED) {
      throw new BadRequestException(
        "The requested job is not published or available for an interview",
      );
    }

    if (!app.candidate || !app.candidate.email) {
      throw new BadRequestException(
        "Candidate email is required on the application record",
      );
    }

    const normalizedEmail = app.candidate.email.trim().toLowerCase();

    // Link candidateProfileId ONLY if candidate has a verified, matching User account
    let candidateProfileId: string | null = null;
    if (app.candidate.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: app.candidate.userId },
        include: { candidateProfile: { select: { id: true } } },
      });
      if (
        user &&
        user.isEmailVerified &&
        user.email.trim().toLowerCase() === normalizedEmail &&
        user.candidateProfile
      ) {
        candidateProfileId = user.candidateProfile.id;
      }
    }

    // Resolve organisation name from the job's related organisation record
    let organisationName: string | null = null;
    if (app.job.organisationId) {
      const org = await this.prisma.organisation.findUnique({
        where: { id: app.job.organisationId },
        select: { name: true },
      });
      organisationName = org?.name || null;
    }

    // Freeze complete canonical job description snapshot
    const jobSnapshot = buildJobDescriptionSnapshot(
      app.job,
      organisationName,
    );

    const duration = dto.durationSeconds ?? DEFAULT_SESSION_DURATION_SECONDS;
    if (
      duration < MIN_SESSION_DURATION_SECONDS ||
      duration > MAX_SESSION_DURATION_SECONDS
    ) {
      throw new BadRequestException(
        `Interview duration must be between ${MIN_SESSION_DURATION_SECONDS} and ${MAX_SESSION_DURATION_SECONDS} seconds`,
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    let invitation: any;
    try {
      invitation = await this.prisma.$transaction(async (tx) => {
        // Step 1: Immediately before create, expire stale pending invitations for this application
        await tx.aiInterviewInvitation.updateMany({
          where: {
            applicationId: app.id,
            status: AiInterviewInvitationStatus.PENDING,
            expiresAt: { lte: now },
          },
          data: {
            status: AiInterviewInvitationStatus.EXPIRED,
            respondedAt: now,
          },
        });

        // Step 2: Check for existing active pending invitation (expiresAt > now)
        const existingActivePending = await tx.aiInterviewInvitation.findFirst({
          where: {
            applicationId: app.id,
            status: AiInterviewInvitationStatus.PENDING,
            expiresAt: { gt: now },
          },
        });

        if (existingActivePending) {
          throw new ConflictException(
            "A pending AI interview invitation already exists for this application",
          );
        }

        // Step 3: Create the new pending invitation
        return tx.aiInterviewInvitation.create({
          data: {
            organisationId: ctx.organisationId,
            jobId: app.jobId,
            applicationId: app.id,
            candidateProfileId,
            candidateEmail: normalizedEmail,
            invitedById: ctx.userId,
            status: AiInterviewInvitationStatus.PENDING,
            selectedDurationSeconds: duration,
            jobSnapshot: jobSnapshot as unknown as Prisma.InputJsonValue,
            expiresAt,
          },
        });
      });
    } catch (err: any) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        const target = err.meta?.target;
        const isPendingAppIndex =
          Array.isArray(target)
            ? target.includes("applicationId") ||
              target.includes("ai_interview_invitations_active_app_idx")
            : typeof target === "string" &&
              (target.includes("applicationId") ||
                target.includes("ai_interview_invitations_active_app_idx"));

        if (isPendingAppIndex) {
          throw new ConflictException(
            "A pending AI interview invitation already exists for this application",
          );
        }
      }
      throw err;
    }

    // Record audit event
    await this.events.audit(
      ctx,
      "AI_INTERVIEW_INVITATION_CREATED",
      "AI_INTERVIEW_INVITATION",
      invitation.id,
      {
        applicationId: app.id,
        jobId: app.jobId,
        selectedDurationSeconds: invitation.selectedDurationSeconds,
        expiresAt: invitation.expiresAt.toISOString(),
      },
    );
    await this.events.notifyCandidateForApplication(app.id, {
      type: "INTERVIEW_INVITE",
      title: `AI interview invitation: ${app.job.title}`,
      body: `Complete your AI interview before ${invitation.expiresAt.toISOString()}.`,
      data: { jobId: app.jobId, invitationId: invitation.id },
    });

    // Invitation email (best effort): the in-app invitation already exists; never fail creation on SMTP.
    let emailDelivery: ReturnType<typeof toEmailDeliveryDto> | undefined;
    if (this.emailService) {
      try {
        const interviewUrl = `${resolveAppPublicUrl()}/interview`;
        const result = await this.emailService.send({
          to: invitation.candidateEmail,
          subject: `${organisationName || "A company"} invited you to an AI interview`,
          html: `<p>Hi ${escapeHtml(app.candidate.firstName || "there")},</p><p>${escapeHtml(organisationName || "A hiring team")} invited you to complete an AI interview for <b>${escapeHtml(app.job.title)}</b>. Sign in to your Clyptus account to accept it before ${escapeHtml(invitation.expiresAt.toUTCString())}.</p><p><a href="${safeUrlAttr(interviewUrl)}">Open my interview invitations</a></p>`,
          idempotencyKey: `ai-interview-invitation:${invitation.id}`,
        });
        emailDelivery = toEmailDeliveryDto(result);
      } catch {
        emailDelivery = { delivered: false, status: "FAILED", reason: "EXCEPTION" } as any;
      }
    }

    return {
      id: invitation.id,
      status: invitation.status,
      candidateEmail: invitation.candidateEmail,
      jobId: invitation.jobId,
      jobTitle: app.job.title,
      applicationId: invitation.applicationId,
      selectedDurationSeconds: invitation.selectedDurationSeconds,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      ...(emailDelivery ? { emailDelivery } : {}),
    };
  }

  /**
   * Milestone 2E: Recruiter-initiated cancellation of a pending AI interview invitation.
   * Atomically transitions PENDING to CANCELLED and records audit event.
   */
  async cancelAiInterviewInvitation(
    ctx: OrgContext,
    applicationId: string,
    invitationId: string,
  ): Promise<AiInterviewInvitationResponseDto> {
    const app = await this.prisma.application.findFirst({
      where: { AND: [{ id: applicationId }, applicationScope(ctx)] },
      include: { job: true },
    });

    if (!app || app.organisationId !== ctx.organisationId) {
      throw new NotFoundException("Application not found");
    }

    const invitation = await this.prisma.aiInterviewInvitation.findUnique({
      where: { id: invitationId },
    });

    if (
      !invitation ||
      invitation.applicationId !== app.id ||
      invitation.organisationId !== ctx.organisationId
    ) {
      throw new NotFoundException("Invitation not found");
    }

    if (invitation.status !== AiInterviewInvitationStatus.PENDING) {
      throw new ConflictException(
        `Cannot cancel invitation with status ${invitation.status}`,
      );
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
      throw new ConflictException("Cannot cancel an expired invitation");
    }

    const updateResult = await this.prisma.aiInterviewInvitation.updateMany({
      where: {
        id: invitation.id,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: { gt: now },
      },
      data: {
        status: AiInterviewInvitationStatus.CANCELLED,
        cancelledAt: now,
      },
    });

    if (updateResult.count !== 1) {
      throw new ConflictException("Invitation is no longer pending or has expired");
    }

    await this.events.audit(
      ctx,
      "AI_INTERVIEW_INVITATION_CANCELLED",
      "AI_INTERVIEW_INVITATION",
      invitation.id,
      {
        applicationId: app.id,
        jobId: invitation.jobId,
        cancelledAt: now.toISOString(),
      },
    );

    return {
      id: invitation.id,
      status: AiInterviewInvitationStatus.CANCELLED,
      candidateEmail: invitation.candidateEmail,
      jobId: invitation.jobId,
      jobTitle: app.job.title,
      applicationId: invitation.applicationId,
      selectedDurationSeconds: invitation.selectedDurationSeconds,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
    };
  }

  /**
   * Milestone 3C: Recruiter-authorized playback retrieval for an application's AI interview recording.
   * Scoped to the recruiter's organization and permissions.
   */
  async getAiInterviewRecording(
    ctx: OrgContext,
    applicationId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    if (!this.recordingService) {
      throw new InternalServerErrorException("Recording service is not configured");
    }
    return this.recordingService.getRecruiterRecording(ctx, applicationId);
  }

  /**
   * Recruiter-authorized AI interview assessment evaluation for an application.
   * Scoped to the recruiter's organization and permissions; strictly isolated from RESUME_ONLY sessions.
   */
  async assessAiInterview(
    ctx: OrgContext,
    applicationId: string,
    dto: AssessAiInterviewSessionDto = {},
  ): Promise<AiInterviewAssessmentResponseDto> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException("Assessment service is not configured");
    }
    return this.assessmentService.assessRecruiterSession(ctx, applicationId, dto);
  }

  /**
   * Recruiter-authorized AI interview assessment retrieval for an application.
   * Scoped to the recruiter's organization and permissions; strictly isolated from RESUME_ONLY sessions.
   */
  async getAiInterviewAssessment(
    ctx: OrgContext,
    applicationId: string,
  ): Promise<AiInterviewAssessmentResponseDto> {
    if (!this.assessmentService) {
      throw new InternalServerErrorException("Assessment service is not configured");
    }
    return this.assessmentService.getRecruiterAssessment(ctx, applicationId);
  }
}