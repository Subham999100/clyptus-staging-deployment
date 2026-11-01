import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { OrgAuthService, hashToken } from './org-auth.service';

const TOKEN = 'a'.repeat(40);

function build(inv: any, opts: { claimed?: number } = {}) {
  const tx: any = {
    orgInvitation: {
      updateMany: jest.fn(async () => ({ count: opts.claimed ?? 1 })),
      update: jest.fn(),
    },
    user: { create: jest.fn(async ({ data }: any) => ({ id: 'u1', ...data })), update: jest.fn() },
  };
  const prisma: any = {
    orgInvitation: {
      findUnique: jest.fn(async ({ where }: any) => (inv && where.tokenHash === hashToken(TOKEN) ? inv : null)),
      update: jest.fn(),
    },
    organisation: { findUnique: jest.fn(async () => ({ id: 'org1', name: 'Acme', status: 'ACTIVE', recruiterLimit: 5 })) },
    user: { findUnique: jest.fn(async () => null) },
    orgMemberProfile: { count: jest.fn(async () => 0) },
    platformSession: { updateMany: jest.fn() },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const events: any = { notify: jest.fn(), emit: jest.fn() };
  const audit: any = { record: jest.fn() };
  const svc = new OrgAuthService(prisma, {} as any, {} as any, audit, events, {} as any);
  return { svc, prisma, tx, events };
}

const pending = (over: any = {}) => ({
  id: 'i1',
  organisationId: 'org1',
  email: 'new@acme.test',
  role: 'ORGANISATION_ADMIN',
  permissions: [],
  invitedById: 'inviter',
  status: 'PENDING',
  expiresAt: new Date(Date.now() + 3600_000),
  ...over,
});
const dto = { token: TOKEN, firstName: 'A', lastName: 'B', password: 'Str0ng-password!' };

describe('organisation invitation preview + accept', () => {
  it('previews a valid invitation without exposing the token hash', async () => {
    const { svc } = build(pending());
    const res = await svc.previewInvitation(TOKEN);
    expect(res).toEqual({ email: 'new@acme.test', role: 'ORGANISATION_ADMIN', organisationName: 'Acme', expiresAt: expect.any(Date) });
  });

  it('accepts a valid invitation and creates the member once', async () => {
    const { svc, tx, events } = build(pending());
    await expect(svc.acceptInvitation(dto)).resolves.toEqual({ accepted: true, email: 'new@acme.test' });
    expect(tx.user.create).toHaveBeenCalledTimes(1);
    expect(tx.orgInvitation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'i1', status: 'PENDING' }, data: expect.objectContaining({ status: 'ACCEPTED' }) }),
    );
    expect(events.notify).toHaveBeenCalled();
  });

  it('rejects an expired invitation and marks it expired', async () => {
    const { svc, prisma, tx } = build(pending({ expiresAt: new Date(Date.now() - 1000) }));
    await expect(svc.acceptInvitation(dto)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.orgInvitation.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { status: 'EXPIRED' } });
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('rejects an already-used invitation', async () => {
    const { svc, tx } = build(pending({ status: 'ACCEPTED' }));
    await expect(svc.acceptInvitation(dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('loses a concurrent double-accept race with a conflict and creates no user', async () => {
    const { svc, tx } = build(pending(), { claimed: 0 });
    await expect(svc.acceptInvitation(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid, unknown or too-short token', async () => {
    const { svc } = build(pending());
    await expect(svc.acceptInvitation({ ...dto, token: 'b'.repeat(40) })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.acceptInvitation({ ...dto, token: 'short' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.previewInvitation('')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to accept into a suspended organisation', async () => {
    const { svc, prisma } = build(pending());
    prisma.organisation.findUnique.mockResolvedValue({ id: 'org1', status: 'SUSPENDED' });
    await expect(svc.acceptInvitation(dto)).rejects.toBeInstanceOf(BadRequestException);
  });
});
