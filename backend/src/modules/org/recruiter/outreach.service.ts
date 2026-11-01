import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createTransport } from "nodemailer";
import { isEmail } from "class-validator";
import { PrismaService } from "../../../database/prisma.service";
import { OrgContext, assertCan } from "../common/org-context";
import {
  EmailDraftDto,
  WhatsAppPreviewDto,
  WhatsAppDispatchDto,
  SmsPreviewDto,
  SmsDispatchDto,
} from "./dto";

@Injectable()
export class RecruiterOutreachService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}
  private permission(ctx: OrgContext) {
    assertCan(ctx, "messages.use");
    assertCan(ctx, "candidates.read");
    assertCan(ctx, "candidates.resume.view");
  }
  configured() {
    const host = this.config.get("RECRUITER_SMTP_HOST");
    const from = this.config.get("RECRUITER_EMAIL_FROM");
    const user = this.config.get("RECRUITER_SMTP_USER");
    const password = this.config.get("RECRUITER_SMTP_PASSWORD");
    const port = Number(this.config.get("RECRUITER_SMTP_PORT") || 587);
    return !!host && isEmail(from) && Number.isInteger(port) && port > 0 && port < 65536 && (!user || !!password);
  }
  private async eligible(ctx: OrgContext, candidateIds: string[]) {
    const [rows, unlocks, applications] = await Promise.all([
      this.prisma.candidate.findMany({
        where: { organisationId: ctx.organisationId, id: { in: candidateIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          professional: { select: { searchDetails: true } },
        },
      }),
      this.prisma.tokenTransaction.findMany({
        where: {
          organisationId: ctx.organisationId,
          idempotencyKey: { in: candidateIds.map((id) => `resume:${id}`) },
          type: "CONSUMPTION",
        },
        select: { idempotencyKey: true },
      }),
      this.prisma.application.findMany({
        where: { organisationId: ctx.organisationId, candidateId: { in: candidateIds } },
        select: { candidateId: true }, distinct: ['candidateId'],
      }),
    ]);
    if (rows.length !== candidateIds.length)
      throw new BadRequestException(
        "One or more selected candidates are unavailable in your organisation",
      );
    const unlocked = new Set(unlocks.map((r) => r.idempotencyKey));
    const applicants = new Set(applications.map((row) => row.candidateId));
    return rows.map((c) => ({
      id: c.id,
      name: `${c.firstName} ${c.lastName}`,
      email: c.email,
      reason: !unlocked.has(`resume:${c.id}`) && !applicants.has(c.id)
        ? "Contact locked"
        : (c.professional?.searchDetails as Record<string, unknown>)
              ?.emailOptOut === true
          ? "Email opted out"
          : !isEmail(c.email)
            ? "Email unavailable"
            : null,
    }));
  }
  async preview(ctx: OrgContext, dto: EmailDraftDto) {
    this.permission(ctx);
    if (dto.scheduleAt) throw new ServiceUnavailableException('Scheduled email campaigns are unavailable because no durable scheduler is configured. This request was not queued and will not send immediately.');
    if (dto.followUpIntervalDays != null || dto.maxFollowUpAttempts != null || dto.stopFollowUpOnReply != null)
      throw new ServiceUnavailableException('Automated follow-ups are unavailable because no durable scheduler is configured.');
    if (dto.bannerUrl) throw new ServiceUnavailableException('Campaign banner images are not supported by the configured email provider.');
    if (!dto.subject.trim() || !dto.body.trim() || /[\r\n]/.test(dto.subject))
      throw new BadRequestException("Enter a single-line subject and message");
    const supportedTokens = new Set(['candidate_name', 'company_name', 'job_title', 'job_location', 'recruiter_name']);
    for (const match of `${dto.subject}\n${dto.body}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g))
      if (!supportedTokens.has(match[1])) throw new BadRequestException(`Unsupported email placeholder: {{${match[1]}}}`);
    if (`${dto.subject}\n${dto.body}`.includes('{{job_title}}') && !dto.jobDesignation?.trim()) throw new BadRequestException('Set the job title used by the {{job_title}} placeholder');
    if (`${dto.subject}\n${dto.body}`.includes('{{job_location}}') && !dto.jobLocations?.length) throw new BadRequestException('Set at least one job location used by the {{job_location}} placeholder');
    const settings = Object.fromEntries(Object.entries({
      campaignName: dto.campaignName?.trim() || null,
      folderId: dto.folderId || null,
      jobDesignation: dto.jobDesignation?.trim() || null,
      jobMode: dto.jobMode || null,
      jobLocations: dto.jobLocations ?? [],
      experienceMin: dto.experienceMin ?? null,
      experienceMax: dto.experienceMax ?? null,
      salaryMin: dto.salaryMin ?? null,
      salaryMax: dto.salaryMax ?? null,
      currency: dto.currency || null,
      signature: dto.signature?.trim() || null,
      replyTo: dto.replyTo?.trim() || null,
    }).filter(([, value]) => value != null && value !== '' && !(Array.isArray(value) && !value.length)));
    const rows = await this.eligible(ctx, dto.candidateIds);
    const old = await this.prisma.recruiterEmailBatch.findUnique({
      where: { requestId: dto.requestId },
      include: { recipients: { select: { candidateId: true } } },
    });
    if (old) {
      if (
        old.userId !== ctx.userId ||
        old.organisationId !== ctx.organisationId ||
        old.subject !== dto.subject.trim() ||
        old.body !== dto.body.trim() ||
        JSON.stringify(Object.entries((old.settings as Record<string, unknown> | null) ?? {}).sort(([a], [b]) => a.localeCompare(b))) !== JSON.stringify(Object.entries(settings).sort(([a], [b]) => a.localeCompare(b))) ||
        [...old.recipients.map((r) => r.candidateId)].sort().join(",") !==
          [...dto.candidateIds].sort().join(",")
      )
        throw new BadRequestException(
          "Use a new request ID for a changed draft",
        );
      return this.status(ctx, old.id);
    }
    const seen = new Set<string>();
    const batch = await this.prisma.recruiterEmailBatch.create({
      data: {
        organisationId: ctx.organisationId,
        userId: ctx.userId,
        requestId: dto.requestId,
        subject: dto.subject.trim(),
        body: dto.body.trim(),
        settings,
        recipients: {
          create: rows.map((r) => {
            const duplicate = seen.has(r.email.toLowerCase());
            if (!r.reason) seen.add(r.email.toLowerCase());
            const detail =
              r.reason || (duplicate ? "Duplicate email address" : null);
            return {
              candidateId: r.id,
              status: detail ? "SKIPPED" : "PENDING",
              detail,
            };
          }),
        },
      },
    });
    return this.status(ctx, batch.id);
  }
  async status(ctx: OrgContext, id: string) {
    this.permission(ctx);
    const batch = await this.prisma.recruiterEmailBatch.findFirst({
      where: { id, organisationId: ctx.organisationId, userId: ctx.userId },
      include: { recipients: { orderBy: { candidateId: "asc" } } },
    });
    if (!batch) throw new NotFoundException("Email draft not found");
    const candidates = await this.prisma.candidate.findMany({
      where: {
        organisationId: ctx.organisationId,
        id: { in: batch.recipients.map((r) => r.candidateId) },
      },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(
      candidates.map((c) => [c.id, `${c.firstName} ${c.lastName}`]),
    );
    return {
      id: batch.id,
      subject: batch.subject,
      body: batch.body,
      settings: (batch.settings as Record<string, unknown> | null) ?? {},
      configured: this.configured(),
      recipients: batch.recipients.map((r) => ({
        candidateId: r.candidateId,
        name: names.get(r.candidateId) || "Unavailable candidate",
        status: r.status,
        detail: r.detail,
      })),
      pending: batch.recipients.filter((r) => r.status === "PENDING").length,
    };
  }
  async dispatch(ctx: OrgContext, id: string) {
    this.permission(ctx);
    if (!this.configured())
      throw new ServiceUnavailableException(
        "Recruiter email is not configured. Ask your organisation administrator to configure SMTP.",
      );
    const snapshot = await this.status(ctx, id);
    const pending = snapshot.recipients
      .filter((r) => r.status === "PENDING")
      .slice(0, 1);
    if (!pending.length) return snapshot;
    // TLS required; transport is never created during preview or tests unless dispatch is called.
    const transport = createTransport({
      host: this.config.get<string>("RECRUITER_SMTP_HOST"),
      port: Number(this.config.get("RECRUITER_SMTP_PORT") || 587),
      secure: this.config.get("RECRUITER_SMTP_SECURE") === "true",
      requireTLS: true,
      auth: this.config.get("RECRUITER_SMTP_USER")
        ? {
            user: this.config.get<string>("RECRUITER_SMTP_USER"),
            pass: this.config.get<string>("RECRUITER_SMTP_PASSWORD"),
          }
        : undefined,
      connectionTimeout: 5000,
      socketTimeout: 10000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      for (const recipient of pending) {
        // A compare-and-set claim prevents duplicate sends from double-clicks/concurrent requests.
        const claim = await this.prisma.recruiterEmailRecipient.updateMany({
          where: {
            batchId: id,
            candidateId: recipient.candidateId,
            status: "PENDING",
          },
          data: {
            status: "SENDING",
            detail:
              "Delivery being attempted; do not resend while status is uncertain",
          },
        });
        if (!claim.count) continue;
        try {
          const [r] = await this.eligible(ctx, [recipient.candidateId]);
          if (r.reason) {
            await this.prisma.recruiterEmailRecipient.updateMany({
              where: { batchId: id, candidateId: r.id },
              data: { status: "SKIPPED", detail: r.reason },
            });
            continue;
          }
          const settings = snapshot.settings as Record<string, unknown>;
          const values: Record<string, string> = {
            candidate_name: r.name,
            company_name: ctx.organisationName,
            job_title: String(settings.jobDesignation || ''),
            job_location: Array.isArray(settings.jobLocations) ? settings.jobLocations.join(', ') : '',
            recruiter_name: `${ctx.firstName} ${ctx.lastName}`.trim(),
          };
          const personalize = (input: string) => input.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_match, key: string) => values[key] ?? '');
          const info = await transport.sendMail({
            from: this.config.get<string>("RECRUITER_EMAIL_FROM"),
            to: r.email,
            subject: personalize(snapshot.subject),
            text:
              personalize(snapshot.body) + (settings.signature ? `\n\n${String(settings.signature)}` : '') +
              "\n\nIf you do not want further recruitment emails, please reply to this email to let us know.",
            replyTo: String(settings.replyTo || this.config.get<string>("RECRUITER_EMAIL_REPLY_TO") || '') || undefined,
            messageId: `<${id}.${r.id}@clyptus-recruiter>`,
          });
          const accepted = info.accepted?.length > 0;
          await this.prisma.recruiterEmailRecipient.updateMany({
            where: { batchId: id, candidateId: r.id },
            data: {
              status: accepted ? "SENT" : "FAILED",
              detail: accepted
                ? "Accepted by email server; delivery is not yet confirmed"
                : "Email server rejected recipient",
            },
          });
        } catch {
          // Timeouts can occur after SMTP acceptance. Never silently retry or claim successful delivery.
          await this.prisma.recruiterEmailRecipient.updateMany({
            where: { batchId: id, candidateId: recipient.candidateId },
            data: {
              status: "UNCERTAIN",
              detail:
                "Could not confirm acceptance. Ask an administrator to check mail logs before sending again.",
            },
          });
        }
      }
    } finally {
      transport.close();
    }
    return this.status(ctx, id);
  }

  whatsappConfigured() {
    // Credentials alone do not provide a dispatch adapter or durable queue.
    return false;
  }

  async whatsappPreview(ctx: OrgContext, dto: WhatsAppPreviewDto) {
    this.permission(ctx);
    const [candidates, unlocks, applications] = await Promise.all([
      this.prisma.candidate.findMany({
        where: { organisationId: ctx.organisationId, id: { in: dto.candidateIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          currentCompany: true,
          headline: true,
          professional: { select: { searchDetails: true } },
        },
      }),
      this.prisma.tokenTransaction.findMany({
        where: {
          organisationId: ctx.organisationId,
          idempotencyKey: { in: dto.candidateIds.map((id) => `resume:${id}`) },
          type: "CONSUMPTION",
        },
        select: { idempotencyKey: true },
      }),
      this.prisma.application.findMany({
        where: { organisationId: ctx.organisationId, candidateId: { in: dto.candidateIds } },
        select: { candidateId: true }, distinct: ['candidateId'],
      }),
    ]);
    if (candidates.length !== dto.candidateIds.length) throw new BadRequestException('One or more selected candidates are unavailable in your organisation');

    const unlocked = new Set(unlocks.map((r) => r.idempotencyKey));
    const applicants = new Set(applications.map((row) => row.candidateId));
    let eligibleCount = 0;
    let lockedCount = 0;

    const recipients = candidates.map((c) => {
      const isUnlocked = unlocked.has(`resume:${c.id}`) || applicants.has(c.id);
      const hasPhone = !!c.phone;
      if (!isUnlocked) lockedCount++;
      if (hasPhone && isUnlocked) eligibleCount++;
      const maskedPhone = c.phone
        ? c.phone.slice(0, 3) + "•••••" + c.phone.slice(-3)
        : null;

      return {
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        phone: isUnlocked ? c.phone : maskedPhone,
        unlocked: isUnlocked,
        reason: !hasPhone
          ? "No phone number available"
          : !isUnlocked
            ? "Contact locked (requires 2 resume tokens)"
            : null,
      };
    });

    return {
      configured: this.whatsappConfigured(),
      providerName: "WhatsApp Cloud API",
      campaignName: dto.campaignName || "Untitled Campaign",
      jobTitle: dto.jobTitle || "",
      totalSelected: dto.candidateIds.length,
      eligibleCount,
      lockedCount,
      unlockedCount: dto.candidateIds.length - lockedCount,
      tokenCostPerUnlock: 2,
      totalUnlockTokens: lockedCount * 2,
      recipients,
    };
  }

  async whatsappSend(ctx: OrgContext, dto: WhatsAppDispatchDto) {
    this.permission(ctx);
    void dto;
    throw new ServiceUnavailableException("WhatsApp sending is unavailable: this project has no WhatsApp dispatch provider or durable queue. You can still prepare and preview a campaign.");
  }

  smsConfigured() {
    return false;
  }

  async smsPreview(ctx: OrgContext, dto: SmsPreviewDto) {
    this.permission(ctx);
    const [candidates, unlocks, applications] = await Promise.all([this.prisma.candidate.findMany({
      where: { organisationId: ctx.organisationId, id: { in: dto.candidateIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        headline: true,
      },
    }), this.prisma.tokenTransaction.findMany({
      where: { organisationId: ctx.organisationId, idempotencyKey: { in: dto.candidateIds.map((id) => `resume:${id}`) }, type: 'CONSUMPTION' },
      select: { idempotencyKey: true },
    }), this.prisma.application.findMany({
      where: { organisationId: ctx.organisationId, candidateId: { in: dto.candidateIds } },
      select: { candidateId: true }, distinct: ['candidateId'],
    })]);
    if (candidates.length !== dto.candidateIds.length) throw new BadRequestException('One or more selected candidates are unavailable in your organisation');
    const unlocked = new Set(unlocks.map((r) => r.idempotencyKey));
    const applicants = new Set(applications.map((row) => row.candidateId));

    let withPhone = 0;
    const recipients = candidates.map((c) => {
      const hasPhone = !!c.phone;
      const hasContactAccess = unlocked.has(`resume:${c.id}`) || applicants.has(c.id);
      if (hasPhone && hasContactAccess) withPhone++;
      return {
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        phone: !hasPhone ? "Missing phone" : hasContactAccess ? c.phone : "Locked",
        valid: hasPhone && hasContactAccess,
      };
    });

    const sampleText =
      dto.templateKey === "resume_shortlisted"
        ? `Dear ${candidates[0]?.firstName || "Candidate"}, your resume has been shortlisted for the ${dto.variables?.jobTitle || "Engineer"} position at ${dto.variables?.companyName || "Clyptus"}. Please contact ${dto.variables?.contactInfo || "HR"} or reply. - Clyptus`
        : `Notification from Clyptus recruitment team.`;

    const charCount = sampleText.length;
    const segments = Math.max(1, Math.ceil(charCount / 160));

    return {
      configured: this.smsConfigured(),
      totalSelected: dto.candidateIds.length,
      recipientsWithPhone: withPhone,
      recipientsMissingPhone: dto.candidateIds.length - withPhone,
      sampleText,
      charCount,
      segments,
      recipients,
    };
  }

  async smsSend(ctx: OrgContext, dto: SmsDispatchDto) {
    this.permission(ctx);
    void dto;
    throw new ServiceUnavailableException("SMS sending is unavailable: this project has no configured SMS provider adapter or durable queue. You can still prepare and preview a message.");
  }
}
