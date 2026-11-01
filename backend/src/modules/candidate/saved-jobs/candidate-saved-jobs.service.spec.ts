import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Prisma, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { CandidateSavedJobsController } from './candidate-saved-jobs.controller';
import { CandidateSavedJobsService } from './candidate-saved-jobs.service';

const JOB_A = '11111111-1111-4111-8111-111111111111';
const JOB_CLOSED = '22222222-2222-4222-8222-222222222222';

function makeFake() {
  const rows: any[] = [];
  const jobs: any[] = [
    { id: JOB_A, organisationId: 'org1', status: 'PUBLISHED', title: 'Dev', workMode: 'REMOTE', currency: 'INR', location: null },
    { id: JOB_CLOSED, organisationId: 'org1', status: 'PUBLISHED', title: 'Old', workMode: 'ONSITE', currency: 'INR', location: 'X' },
  ];
  let seq = 0;
  const prisma: any = {
    job: {
      findFirst: jest.fn(async ({ where }: any) => jobs.find((j) => j.id === where.id && j.status === where.status) ?? null),
    },
    organisation: {
      findFirst: jest.fn(async ({ where }: any) => (where.id === 'org1' ? { id: 'org1' } : null)),
      findMany: jest.fn(async () => [{ id: 'org1', name: 'Acme', status: 'ACTIVE' }]),
    },
    candidateSavedJob: {
      count: jest.fn(async ({ where }: any) => rows.filter((r) => r.userId === where.userId).length),
      findMany: jest.fn(async ({ where, skip, take }: any) =>
        rows
          .filter((r) => r.userId === where.userId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(skip, skip + take)
          .map((r) => ({ ...r, job: jobs.find((j) => j.id === r.jobId) })),
      ),
      upsert: jest.fn(async ({ where, create }: any) => {
        const k = where.userId_jobId;
        let r = rows.find((x) => x.userId === k.userId && x.jobId === k.jobId);
        if (!r) {
          r = { id: `s${++seq}`, ...create, createdAt: new Date(2026, 0, 1, 0, 0, seq) };
          rows.push(r);
        }
        return r;
      }),
      findUnique: jest.fn(),
      deleteMany: jest.fn(async ({ where }: any) => {
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i].userId === where.userId && rows[i].jobId === where.jobId) rows.splice(i, 1);
        return { count: before - rows.length };
      }),
    },
  };
  return { prisma, rows, jobs };
}

describe('CandidateSavedJobsService', () => {
  it('saves idempotently (no duplicate rows)', async () => {
    const { prisma, rows } = makeFake();
    const svc = new CandidateSavedJobsService(prisma);
    const a = await svc.save('u1', JOB_A);
    const b = await svc.save('u1', JOB_A);
    expect(rows).toHaveLength(1);
    expect(a.savedAt).toBe(b.savedAt);
    expect(prisma.candidateSavedJob.upsert.mock.calls[0][0].create).toEqual({ userId: 'u1', jobId: JOB_A });
  });

  it('recovers from a unique-constraint race', async () => {
    const { prisma } = makeFake();
    const existing = { createdAt: new Date('2026-01-01T00:00:00Z') };
    prisma.candidateSavedJob.upsert.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    prisma.candidateSavedJob.findUnique.mockResolvedValueOnce(existing);
    const res = await new CandidateSavedJobsService(prisma).save('u1', JOB_A);
    expect(res.savedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('rejects unknown, unpublished or inactive-org jobs', async () => {
    const { prisma, jobs } = makeFake();
    const svc = new CandidateSavedJobsService(prisma);
    await expect(svc.save('u1', '33333333-3333-4333-8333-333333333333')).rejects.toBeInstanceOf(NotFoundException);
    jobs[1].status = 'CLOSED';
    await expect(svc.save('u1', JOB_CLOSED)).rejects.toBeInstanceOf(NotFoundException);
    jobs[0].organisationId = 'orgX';
    await expect(svc.save('u1', JOB_A)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('isolates users: list and delete only touch the caller own rows (IDOR)', async () => {
    const { prisma, rows } = makeFake();
    const svc = new CandidateSavedJobsService(prisma);
    await svc.save('u1', JOB_A);
    await svc.save('u2', JOB_A);
    expect((await svc.list('u1')).total).toBe(1);
    await svc.remove('u2', JOB_A);
    expect(rows.map((r) => r.userId)).toEqual(['u1']);
    expect(prisma.candidateSavedJob.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u2', jobId: JOB_A } });
    // removing something not saved is a harmless no-op
    await expect(svc.remove('u2', JOB_A)).resolves.toEqual({ saved: false, jobId: JOB_A });
  });

  it('paginates newest first and clamps limits', async () => {
    const { prisma, jobs } = makeFake();
    const svc = new CandidateSavedJobsService(prisma);
    await svc.save('u1', JOB_A);
    await svc.save('u1', JOB_CLOSED);
    const p1 = await svc.list('u1', 1, 1);
    expect(p1).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(p1.items[0].jobId).toBe(JOB_CLOSED);
    const p2 = await svc.list('u1', 2, 1);
    expect(p2.items[0].jobId).toBe(JOB_A);
    expect((await svc.list('u1', -5, 9999)).limit).toBe(100);
    // saved jobs that were later closed still list, flagged
    jobs[1].status = 'CLOSED';
    const all = await svc.list('u1');
    expect(all.items.find((i) => i.jobId === JOB_CLOSED)).toMatchObject({ isOpen: false, jobStatus: 'CLOSED' });
    expect(all.items.find((i) => i.jobId === JOB_A)).toMatchObject({ isOpen: true, companyName: 'Acme', location: 'Remote' });
  });
});

describe('CandidateSavedJobsController', () => {
  it('requires the candidate JWT + role guards and takes identity from the token', async () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, CandidateSavedJobsController);
    expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata('roles', CandidateSavedJobsController)).toEqual([UserRole.CANDIDATE]);
    const service: any = { save: jest.fn(), remove: jest.fn(), list: jest.fn() };
    const ctrl = new CandidateSavedJobsController(service);
    const actor: any = { userId: 'tok-user' };
    ctrl.save(actor, JOB_A);
    ctrl.remove(actor, JOB_A);
    ctrl.list(actor, { page: 2, limit: 5 });
    expect(service.save).toHaveBeenCalledWith('tok-user', JOB_A);
    expect(service.remove).toHaveBeenCalledWith('tok-user', JOB_A);
    expect(service.list).toHaveBeenCalledWith('tok-user', 2, 5);
  });
});
