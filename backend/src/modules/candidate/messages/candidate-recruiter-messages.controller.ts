import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole, Prisma } from '@prisma/client';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';

class CandidateReplyDto {
  @IsUUID() requestId: string;
  @IsString() @IsNotEmpty() @MaxLength(5000) body: string;
}

/** Candidates can reply to an existing recruiter message, never initiate a conversation. */
@ApiTags('Candidate · Recruiter messages')
@ApiBearerAuth()
@Controller('candidate/recruiter-messages')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CANDIDATE)
export class CandidateRecruiterMessagesController {
  constructor(private readonly prisma: PrismaService) {}

  private async recruiterMessage(actor: AuthenticatedUser, id: string) {
    const message = await this.prisma.candidateMessage.findFirst({
      where: { id, candidate: { userId: actor.userId } },
    });
    if (!message) throw new NotFoundException('Recruiter message not found');
    const recruiter = await this.prisma.user.findUnique({
      where: { id: message.senderId },
      select: { id: true, role: true, firstName: true, lastName: true, isActive: true, organisationId: true },
    });
    if (!recruiter || recruiter.role !== UserRole.RECRUITER || recruiter.organisationId !== message.organisationId) {
      throw new ForbiddenException('You can reply only to an existing recruiter conversation');
    }
    return { message, recruiter, threadKey: `${message.organisationId}:${recruiter.id}:${message.candidateId}` };
  }

  @Get()
  async list(@CurrentUser() actor: AuthenticatedUser) {
    const rows = await this.prisma.candidateMessage.findMany({
      where: { candidate: { userId: actor.userId }, senderId: { not: actor.userId } },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, organisationId: true, senderId: true, body: true, createdAt: true, readAt: true },
    });
    const [orgs, senders] = await Promise.all([
      this.prisma.organisation.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.organisationId))] } }, select: { id: true, name: true } }),
      this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.senderId))] }, role: UserRole.RECRUITER }, select: { id: true, firstName: true, lastName: true } }),
    ]);
    const orgNames = new Map(orgs.map((org) => [org.id, org.name]));
    const recruiterNames = new Map(senders.map((user) => [user.id, `${user.firstName} ${user.lastName || ''}`.trim()]));
    return rows.filter((r) => recruiterNames.has(r.senderId)).map((row) => ({
      id: `recruiter-message-${row.id}`,
      messageId: row.id,
      title: `Message from ${recruiterNames.get(row.senderId)} · ${orgNames.get(row.organisationId) ?? 'Organisation'}`,
      message: row.body,
      type: 'RECRUITER_MESSAGE' as const,
      read: !!row.readAt,
      canReply: true,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  @Get(':id/thread')
  async thread(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    const { message, recruiter, threadKey } = await this.recruiterMessage(actor, id);
    const rows = await this.prisma.candidateMessage.findMany({
      where: {
        organisationId: message.organisationId, candidateId: message.candidateId,
        OR: [{ threadKey }, { id: message.id }],
      },
      orderBy: { createdAt: 'asc' }, take: 200,
    });
    return {
      recruiter: `${recruiter.firstName} ${recruiter.lastName || ''}`.trim(),
      messages: rows.map((m) => ({
        id: m.id, body: m.body, createdAt: m.createdAt.toISOString(), mine: m.senderId === actor.userId,
      })),
    };
  }

  @Post(':id/reply')
  async reply(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: CandidateReplyDto) {
    const body = dto.body?.trim();
    if (!body) throw new BadRequestException('Reply cannot be empty');
    const { message, recruiter, threadKey } = await this.recruiterMessage(actor, id);
    const previous = await this.prisma.candidateMessage.findUnique({ where: { id: dto.requestId } });
    if (previous) {
      if (previous.senderId !== actor.userId || previous.threadKey !== threadKey || previous.body !== body)
        throw new BadRequestException('Request ID already belongs to another message');
      return { ...previous, duplicate: true, chargedTokens: 0 };
    }
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.candidateMessage.create({
          data: { id: dto.requestId, organisationId: message.organisationId, candidateId: message.candidateId,
            senderId: actor.userId, threadKey, body },
        });
        if (recruiter.isActive) await tx.orgNotification.create({
          data: { organisationId: message.organisationId, userId: recruiter.id,
            type: 'message.reply', title: 'Candidate replied to your message',
            body: body.slice(0, 500), link: `/org/messages?candidate=${encodeURIComponent(message.candidateId)}` },
        });
        return row;
      });
      return { ...created, chargedTokens: 0 };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const retry = await this.prisma.candidateMessage.findUnique({ where: { id: dto.requestId } });
        if (retry && retry.senderId === actor.userId && retry.threadKey === threadKey && retry.body === body)
          return { ...retry, duplicate: true, chargedTokens: 0 };
      }
      throw err;
    }
  }

  @Patch('read-all')
  async readAll(@CurrentUser() actor: AuthenticatedUser) {
    await this.prisma.candidateMessage.updateMany({
      where: { candidate: { userId: actor.userId }, senderId: { not: actor.userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  @Patch(':id/read')
  async readOne(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    await this.prisma.candidateMessage.updateMany({
      where: { id, candidate: { userId: actor.userId }, senderId: { not: actor.userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }
}
