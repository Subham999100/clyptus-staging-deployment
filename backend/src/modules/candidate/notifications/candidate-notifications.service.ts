// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Candidate in-app notifications (owned by the JWT user)
// ============================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

@Injectable()
export class CandidateNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, pageInput?: number, limitInput?: number) {
    const page = Math.max(1, Math.floor(pageInput || 1));
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(limitInput || DEFAULT_LIMIT)));
    const where = { userId };
    const [total, unreadCount, rows] = await Promise.all([
      this.prisma.candidateNotification.count({ where }),
      this.prisma.candidateNotification.count({ where: { userId, readAt: null } }),
      this.prisma.candidateNotification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        data: r.data,
        read: !!r.readAt,
        createdAt: r.createdAt.toISOString(),
      })),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      unreadCount,
    };
  }

  async markRead(userId: string, id: string) {
    const existing = await this.prisma.candidateNotification.findFirst({ where: { id, userId }, select: { id: true } });
    if (!existing) throw new NotFoundException('Notification not found');
    await this.prisma.candidateNotification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.candidateNotification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true, updated: res.count };
  }
}
