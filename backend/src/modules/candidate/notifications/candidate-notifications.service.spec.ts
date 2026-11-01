import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { OrgEventsService } from '../../org/common/org-events.service';
import { CandidateNotificationsController } from './candidate-notifications.controller';
import { CandidateNotificationsService } from './candidate-notifications.service';

const ID = '11111111-1111-4111-8111-111111111111';

function makeFake() {
  const rows: any[] = [];
  for (let i = 0; i < 5; i++) rows.push({ id: `n${i}`, userId: 'u1', type: 'SYSTEM', title: `t${i}`, body: null, data: null, readAt: null, createdAt: new Date(2026, 0, 1, 0, 0, i) });
  rows.push({ id: ID, userId: 'u2', type: 'SYSTEM', title: 'other', body: null, data: null, readAt: null, createdAt: new Date() });
  const match = (r: any, w: any) => Object.entries(w).every(([k, v]) => (v === null ? r[k] === null : r[k] === v));
  const prisma: any = {
    candidateNotification: {
      count: jest.fn(async ({ where }: any) => rows.filter((r) => match(r, where)).length),
      findMany: jest.fn(async ({ where, skip, take }: any) =>
        rows.filter((r) => match(r, where)).sort((a, b) => b.createdAt - a.createdAt).slice(skip, skip + take)),
      findFirst: jest.fn(async ({ where }: any) => rows.find((r) => match(r, where)) ?? null),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const hit = rows.filter((r) => match(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
  };
  return { prisma, rows };
}

describe('CandidateNotificationsService', () => {
  it('lists newest first with pagination and unreadCount, scoped to the user', async () => {
    const { prisma } = makeFake();
    const svc = new CandidateNotificationsService(prisma);
    const res = await svc.list('u1', 1, 2);
    expect(res).toMatchObject({ total: 5, unreadCount: 5, totalPages: 3, page: 1, limit: 2 });
    expect(res.items.map((i) => i.title)).toEqual(['t4', 't3']);
    expect(res.items[0].read).toBe(false);
  });

  it('marks one read, and cannot touch another user notification (IDOR)', async () => {
    const { prisma, rows } = makeFake();
    const svc = new CandidateNotificationsService(prisma);
    await expect(svc.markRead('u1', ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(rows.find((r) => r.id === ID).readAt).toBeNull();
    await svc.markRead('u1', 'n0');
    expect((await svc.list('u1')).unreadCount).toBe(4);
  });

  it('read-all only updates the caller rows', async () => {
    const { prisma, rows } = makeFake();
    const svc = new CandidateNotificationsService(prisma);
    await expect(svc.markAllRead('u1')).resolves.toEqual({ ok: true, updated: 5 });
    expect(rows.find((r) => r.id === ID).readAt).toBeNull();
    expect((await svc.list('u1')).unreadCount).toBe(0);
  });

  it('controller is candidate-guarded and uses the token identity', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, CandidateNotificationsController)).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata('roles', CandidateNotificationsController)).toEqual([UserRole.CANDIDATE]);
    const service: any = { list: jest.fn(), markRead: jest.fn(), markAllRead: jest.fn() };
    const c = new CandidateNotificationsController(service);
    c.readOne({ userId: 'tok' } as any, ID);
    c.readAll({ userId: 'tok' } as any);
    expect(service.markRead).toHaveBeenCalledWith('tok', ID);
    expect(service.markAllRead).toHaveBeenCalledWith('tok');
  });
});

describe('OrgEventsService.notifyCandidateForApplication', () => {
  const build = (userId: string | null, createImpl?: any) => {
    const prisma: any = {
      application: { findUnique: jest.fn(async () => ({ id: 'a1', candidate: { userId } })) },
      candidateNotification: { create: createImpl ?? jest.fn(async () => ({})) },
    };
    const realtime: any = { toUser: jest.fn() };
    return { prisma, realtime, svc: new OrgEventsService(prisma, {} as any, realtime) };
  };

  it('persists a notification for the candidate user', async () => {
    const { prisma, svc } = build('u1');
    await svc.notifyCandidateForApplication('a1', { type: 'APPLICATION_STATUS', title: 'x', data: { stage: 'OFFER' } });
    expect(prisma.candidateNotification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'u1', type: 'APPLICATION_STATUS', data: { applicationId: 'a1', stage: 'OFFER' } }),
    });
  });

  it('skips org-created candidates without an account and never throws', async () => {
    const none = build(null);
    await none.svc.notifyCandidateForApplication('a1', { type: 'X', title: 't' });
    expect(none.prisma.candidateNotification.create).not.toHaveBeenCalled();
    const failing = build('u1', jest.fn(async () => { throw new Error('db down'); }));
    await expect(failing.svc.notifyCandidateForApplication('a1', { type: 'X', title: 't' })).resolves.toBeUndefined();
  });
});
