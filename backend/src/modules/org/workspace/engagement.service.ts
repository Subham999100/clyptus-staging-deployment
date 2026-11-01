// ============================================================
// ORGANISATION PORTAL — Notifications, announcements, tasks and
// candidate messaging. Admins can only read other members'
// messages when the org's privacy policy (messageOversight) allows it.
// ============================================================

import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { EmailService } from '../../../integrations/email/email.service';
import { toEmailDeliveryDto } from '../../../integrations/email/email.types';
import { escapeHtml, escapeHtmlWithBreaks } from '../../../integrations/email/escape-html.util';
import { OrgContext, can } from '../common/org-context';
import { OrgTokenService } from '../common/org-token.service';
import { NOTIFICATION_TYPES, OrgEventsService } from '../common/org-events.service';
import { pageResult, paging, userSummaries } from '../common/org-helpers';
import { MessageDto, MessagePageDto, NotificationQueryDto, TaskInputDto, TaskQueryDto } from './dto';

function decodeMessageCursor(cursor?: string): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const [date, id] = Buffer.from(cursor, 'base64url').toString().split('|');
    const createdAt = new Date(date);
    return id && !Number.isNaN(createdAt.getTime()) ? { createdAt, id } : null;
  } catch { return null; }
}
function encodeMessageCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url');
}

@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: OrgEventsService,
    private readonly email: EmailService,
    private readonly tokens: OrgTokenService,
  ) {}

  // ---------------- notifications ----------------

  async notifications(ctx: OrgContext, q: NotificationQueryDto) {
    const { page, limit, skip } = paging(q);
    const where: Prisma.OrgNotificationWhereInput = { organisationId: ctx.organisationId, userId: ctx.userId };
    if (q.unread === 'true') where.readAt = null;
    const [total, rows, unread] = await Promise.all([
      this.prisma.orgNotification.count({ where }),
      this.prisma.orgNotification.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.orgNotification.count({ where: { userId: ctx.userId, readAt: null } }),
    ]);
    return { ...pageResult(rows, total, page, limit), unread };
  }

  async markRead(ctx: OrgContext, id: string) {
    await this.prisma.orgNotification.updateMany({ where: { id, userId: ctx.userId, readAt: null }, data: { readAt: new Date() } });
    return { id, read: true };
  }

  async markAllRead(ctx: OrgContext) {
    const res = await this.prisma.orgNotification.updateMany({ where: { userId: ctx.userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }

  async preferences(ctx: OrgContext) {
    const p = await this.prisma.orgMemberProfile.findUnique({ where: { userId: ctx.userId }, select: { mutedNotificationTypes: true } });
    return { types: NOTIFICATION_TYPES, muted: p?.mutedNotificationTypes ?? [] };
  }

  async updatePreferences(ctx: OrgContext, muted: string[]) {
    const valid = [...new Set(muted)].filter((t) => (NOTIFICATION_TYPES as readonly string[]).includes(t));
    await this.prisma.orgMemberProfile.update({ where: { userId: ctx.userId }, data: { mutedNotificationTypes: valid } });
    return { types: NOTIFICATION_TYPES, muted: valid };
  }

  async announce(ctx: OrgContext, title: string, body?: string) {
    const members = await this.prisma.orgMemberProfile.findMany({
      where: { organisationId: ctx.organisationId, status: 'ACTIVE' },
      select: { userId: true },
    });
    await this.events.notify(ctx.organisationId, members.map((m) => m.userId), { type: 'announcement', title, body });
    await this.events.audit(ctx, 'ANNOUNCEMENT_SENT', 'ORGANISATION', ctx.organisationId, { title, recipients: members.length });
    return { recipients: members.length };
  }

  // ---------------- tasks ----------------

  private async assertMember(ctx: OrgContext, userId: string) {
    const m = await this.prisma.orgMemberProfile.findFirst({ where: { userId, organisationId: ctx.organisationId, status: 'ACTIVE' } });
    if (!m) throw new BadRequestException('Assignee must be an active member of your organisation');
  }

  private async findTask(ctx: OrgContext, id: string) {
    const t = await this.prisma.orgTask.findFirst({
      where: { id, organisationId: ctx.organisationId, OR: [{ assigneeId: ctx.userId }, { createdById: ctx.userId }] },
    });
    if (!t) throw new NotFoundException('Task not found');
    return t;
  }

  async tasks(ctx: OrgContext, q: TaskQueryDto) {
    const { page, limit, skip } = paging(q);
    const where: Prisma.OrgTaskWhereInput = { organisationId: ctx.organisationId };
    if (q.scope === 'created') where.createdById = ctx.userId;
    else where.assigneeId = ctx.userId;
    if (q.status) where.status = q.status;
    if (q.search) where.title = { contains: q.search, mode: 'insensitive' };
    const [total, rows] = await Promise.all([
      this.prisma.orgTask.count({ where }),
      this.prisma.orgTask.findMany({ where, skip, take: limit, orderBy: [{ status: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }] }),
    ]);
    const users = await userSummaries(this.prisma, ctx.organisationId, rows.flatMap((r) => [r.assigneeId, r.createdById]));
    return pageResult(
      rows.map((t) => ({
        ...t,
        assignee: users.get(t.assigneeId)?.name ?? 'Former member',
        createdBy: users.get(t.createdById)?.name ?? 'Former member',
        overdue: t.status === 'OPEN' && !!t.dueAt && t.dueAt < new Date(),
      })),
      total,
      page,
      limit,
    );
  }

  async createTask(ctx: OrgContext, dto: TaskInputDto) {
    const assigneeId = dto.assigneeId ?? ctx.userId;
    if (assigneeId !== ctx.userId) await this.assertMember(ctx, assigneeId);
    const task = await this.prisma.orgTask.create({
      data: {
        organisationId: ctx.organisationId,
        title: dto.title.trim(),
        description: dto.description,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        assigneeId,
        createdById: ctx.userId,
        relatedType: dto.relatedType,
        relatedId: dto.relatedId,
      },
    });
    this.events.emitToUser(assigneeId, 'task.updated', { taskId: task.id });
    await this.events.notify(ctx.organisationId, [assigneeId], { type: 'task.assigned', title: `New task: ${task.title}`, link: '/org/tasks' }, ctx.userId);
    return task;
  }

  async updateTask(ctx: OrgContext, id: string, dto: Partial<TaskInputDto>) {
    const t = await this.findTask(ctx, id);
    if (dto.assigneeId && dto.assigneeId !== t.assigneeId) await this.assertMember(ctx, dto.assigneeId);
    const task = await this.prisma.orgTask.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        description: dto.description,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        assigneeId: dto.assigneeId,
      },
    });
    this.events.emitToUser(task.assigneeId, 'task.updated', { taskId: id });
    return task;
  }

  async toggleTask(ctx: OrgContext, id: string) {
    const t = await this.findTask(ctx, id);
    const done = t.status === 'OPEN';
    const task = await this.prisma.orgTask.update({
      where: { id },
      data: { status: done ? 'DONE' : 'OPEN', completedAt: done ? new Date() : null },
    });
    this.events.emitToUser(t.createdById, 'task.updated', { taskId: id });
    this.events.emitToUser(t.assigneeId, 'task.updated', { taskId: id });
    return task;
  }

  async deleteTask(ctx: OrgContext, id: string) {
    const t = await this.findTask(ctx, id);
    if (t.createdById !== ctx.userId) throw new ForbiddenException('Only the creator can delete a task');
    await this.prisma.orgTask.delete({ where: { id } });
    return { id, deleted: true };
  }

  // ---------------- messaging ----------------

  private async canOversee(ctx: OrgContext) {
    if (!can(ctx, 'messages.oversee')) return false;
    const s = await this.prisma.orgSettings.findUnique({ where: { organisationId: ctx.organisationId } });
    return !!s?.messageOversight;
  }

  async conversations(ctx: OrgContext, query: MessagePageDto = {}) {
    const oversee = await this.canOversee(ctx);
    const cursor = decodeMessageCursor(query.cursor);
    if (query.cursor && !cursor) throw new BadRequestException('Invalid message cursor');
    const limit = Math.min(50, Math.max(1, query.limit ?? 25));
    const visibility = oversee ? Prisma.empty : Prisma.sql`AND (m."senderId" = ${ctx.userId} OR m."threadKey" LIKE ${`${ctx.organisationId}:${ctx.userId}:%`})`;
    const cursorClause = cursor ? Prisma.sql`WHERE (last."createdAt", last.id) < (${cursor.createdAt}, ${cursor.id})` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<Array<{ id: string; candidateId: string; firstName: string; lastName: string; headline: string | null; body: string; createdAt: Date; unreadCount: number }>>`
      WITH latest AS (
        SELECT DISTINCT ON (m."candidateId") m.id, m."candidateId", m.body, m."createdAt"
        FROM candidate_messages m
        JOIN candidates c ON c.id = m."candidateId" AND c."organisationId" = ${ctx.organisationId}
        WHERE m."organisationId" = ${ctx.organisationId} ${visibility}
        ORDER BY m."candidateId", m."createdAt" DESC, m.id DESC
      )
      SELECT last.id, last."candidateId", c."firstName", c."lastName", c.headline, last.body, last."createdAt",
        (SELECT count(*)::int FROM candidate_messages unread
          WHERE unread."organisationId" = ${ctx.organisationId} AND unread."candidateId" = c.id
            AND unread."readAt" IS NULL AND c."userId" IS NOT NULL AND unread."senderId" = c."userId"
            ${oversee ? Prisma.empty : Prisma.sql`AND unread."threadKey" = ${`${ctx.organisationId}:${ctx.userId}:`} || c.id`}) AS "unreadCount"
      FROM latest last JOIN candidates c ON c.id = last."candidateId"
      ${cursorClause}
      ORDER BY last."createdAt" DESC, last.id DESC LIMIT ${limit + 1}`;
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const last = pageRows.at(-1);
    return {
      oversight: oversee,
      conversations: pageRows.map((m) => ({ candidate: { id: m.candidateId, name: `${m.firstName} ${m.lastName}`, headline: m.headline }, lastMessage: m.body.slice(0, 140), lastAt: m.createdAt, unreadCount: m.unreadCount })),
      nextCursor: hasMore && last ? encodeMessageCursor(last) : null,
    };
  }

  async thread(ctx: OrgContext, candidateId: string, query: MessagePageDto = {}) {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: candidateId, organisationId: ctx.organisationId },
      select: { id: true, userId: true, firstName: true, lastName: true, headline: true },
    });
    if (!candidate) throw new NotFoundException('Candidate not found');
    const oversee = await this.canOversee(ctx);
    const cursor = decodeMessageCursor(query.cursor);
    if (query.cursor && !cursor) throw new BadRequestException('Invalid message cursor');
    const limit = Math.min(50, Math.max(1, query.limit ?? 30));
    // Opening the authorised thread is the read action for candidate replies.
    await this.prisma.candidateMessage.updateMany({
      where: {
        organisationId: ctx.organisationId,
        candidateId,
        ...(candidate.userId ? { senderId: candidate.userId } : { id: '__no_candidate_user__' }),
        readAt: null,
        ...(oversee ? {} : { threadKey: `${ctx.organisationId}:${ctx.userId}:${candidateId}` }),
      },
      data: { readAt: new Date() },
    });
    const threadWhere: Prisma.CandidateMessageWhereInput = {
        organisationId: ctx.organisationId, candidateId,
        AND: [
          ...(oversee ? [] : [{ OR: [
          { senderId: ctx.userId },
          { threadKey: `${ctx.organisationId}:${ctx.userId}:${candidateId}` },
          ] }]),
          ...(cursor ? [{ OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ] }] : []),
        ],
    };
    const rows = await this.prisma.candidateMessage.findMany({
      where: threadWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const oldest = pageRows.at(-1);
    const users = await userSummaries(this.prisma, ctx.organisationId, pageRows.map((r) => r.senderId));
    return {
      candidate: { ...candidate, name: `${candidate.firstName} ${candidate.lastName}` },
      messages: pageRows.reverse().map((m) => ({
        ...m,
        sender: m.senderId === candidate.userId
          ? `${candidate.firstName} ${candidate.lastName || ''}`.trim()
          : (users.get(m.senderId)?.name ?? 'Former member'),
        mine: m.senderId === ctx.userId,
      })),
      nextCursor: hasMore && oldest ? encodeMessageCursor(oldest) : null,
    };
  }

  /** Recruiter starts a conversation for 2 tokens; all later messages/replies are free.
   * A stable per-thread advisory lock serializes simultaneous first sends. */
  async send(ctx: OrgContext, candidateId: string, dto: MessageDto) {
    if (!can(ctx, 'messages.use')) throw new ForbiddenException('Missing permission: messages.use');
    const body = dto.body?.trim();
    if (!body) throw new BadRequestException('Message cannot be empty');
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: candidateId, organisationId: ctx.organisationId },
      select: { id: true, userId: true, email: true },
    });
    if (!candidate) throw new NotFoundException('Candidate not found');

    if (ctx.role === UserRole.RECRUITER) {
      if (!dto.requestId) throw new BadRequestException('requestId (UUID) is required for safe retry');
      if (!candidate.userId) throw new BadRequestException('Candidate has no registered inbox');
      const [user, profile, applied] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: candidate.userId }, select: { role: true, isActive: true } }),
        this.prisma.candidateProfile.findUnique({ where: { userId: candidate.userId }, select: { visibleToRecruiters: true, blockedOrganisations: true } }),
        this.prisma.application.count({ where: { organisationId: ctx.organisationId, candidateId } }),
      ]);
      if (!user?.isActive || user.role !== UserRole.CANDIDATE) throw new BadRequestException('Candidate inbox is unavailable');
      if (profile?.blockedOrganisations.includes(ctx.organisationId)) throw new ForbiddenException('Candidate blocked this organisation');
      if (!applied && !profile?.visibleToRecruiters) throw new ForbiddenException('Candidate has not enabled recruiter outreach');
      const threadKey = `${ctx.organisationId}:${ctx.userId}:${candidateId}`;
      const matches = (m: { organisationId: string; senderId: string; candidateId: string; body: string; subject: string | null }) =>
        m.organisationId === ctx.organisationId && m.senderId === ctx.userId && m.candidateId === candidateId &&
        m.body === body && m.subject === (dto.subject?.trim() || null);
      const prior = await this.prisma.candidateMessage.findUnique({ where: { id: dto.requestId } });
      if (prior) {
        if (!matches(prior)) throw new BadRequestException('Request ID belongs to another message');
        return { ...prior, sender: `${ctx.firstName} ${ctx.lastName}`, mine: true, chargedTokens: 0, duplicate: true };
      }

      let result: { message: Awaited<ReturnType<typeof this.prisma.candidateMessage.create>>; chargedTokens: number; charge?: Awaited<ReturnType<OrgTokenService['consume']>> };
      try {
        result = await this.prisma.$transaction(async (tx) => {
          // Prevent two concurrent first messages from each being considered a new conversation.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${threadKey}))::text`;
          const retry = await tx.candidateMessage.findUnique({ where: { id: dto.requestId! } });
          if (retry) {
            if (!matches(retry)) throw new BadRequestException('Request ID belongs to another message');
            return { message: retry, chargedTokens: 0 };
          }
          // Earlier messages count as an existing conversation; no retroactive charges.
          const existingThread = await tx.candidateMessage.findFirst({
            where: { organisationId: ctx.organisationId, candidateId, senderId: ctx.userId },
            select: { id: true },
          });
          let chargedTokens = 0;
          let charge: Awaited<ReturnType<OrgTokenService['consume']>> | undefined;
          if (!existingThread) {
            charge = await this.tokens.consume(
              { organisationId: ctx.organisationId, userId: ctx.userId, role: ctx.role },
              { feature: 'RECRUITER_CONVERSATION_OPEN', amount: 2,
                idempotencyKey: `recruiter-conversation:${threadKey}`,
                referenceId: candidateId, reason: 'Opening recruiter/candidate conversation' },
              tx,
            );
            chargedTokens = charge.charged ? 2 : 0;
          }
          const message = await tx.candidateMessage.create({
            data: { id: dto.requestId!, organisationId: ctx.organisationId, candidateId,
              senderId: ctx.userId, subject: dto.subject?.trim() || null, body, threadKey },
          });
          return { message, chargedTokens, charge };
        }, { maxWait: 15000, timeout: 20000 });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const retry = await this.prisma.candidateMessage.findUnique({ where: { id: dto.requestId } });
          if (retry && matches(retry))
            return { ...retry, sender: `${ctx.firstName} ${ctx.lastName}`, mine: true, chargedTokens: 0, duplicate: true };
        }
        throw error;
      }
      if (result.charge) void this.tokens.publishCommittedSpend(ctx.organisationId, result.charge);
      await this.events.audit(ctx, 'RECRUITER_DIRECT_MESSAGE_SENT', 'CANDIDATE', candidateId,
        { messageId: result.message.id, chargedTokens: result.chargedTokens });
      this.events.emitToUser(candidate.userId, 'candidate.message.received', { id: result.message.id });
      return { ...result.message, sender: `${ctx.firstName} ${ctx.lastName}`, mine: true,
        chargedTokens: result.chargedTokens };
    }

    // Legacy org-admin communications remain as they were before this feature.
    const message = await this.prisma.candidateMessage.create({
      data: { organisationId: ctx.organisationId, candidateId, senderId: ctx.userId, subject: dto.subject, body },
    });
    const delivery = await this.email.send({
      to: candidate.email,
      subject: dto.subject || `Message from ${ctx.organisationName}`,
      html: `<p>${escapeHtmlWithBreaks(body)}</p><p>— ${escapeHtml(`${ctx.firstName} ${ctx.lastName}`)}, ${escapeHtml(ctx.organisationName)}</p>`,
      text: body,
      idempotencyKey: `candidate-message:${message.id}`,
    });
    await this.events.audit(ctx, 'CANDIDATE_MESSAGE_SENT', 'CANDIDATE', candidateId, { messageId: message.id });
    this.events.emitToUser(ctx.userId, 'message.created', { candidateId });
    return { ...message, sender: `${ctx.firstName} ${ctx.lastName}`, mine: true, emailDelivery: toEmailDeliveryDto(delivery) };
  }
}
