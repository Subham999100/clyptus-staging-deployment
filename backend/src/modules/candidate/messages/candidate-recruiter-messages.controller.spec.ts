import { UserRole } from '@prisma/client';
import { CandidateRecruiterMessagesController } from './candidate-recruiter-messages.controller';

const actor = { userId: 'candidate-user-A' } as any;
const base = { id: 'msg1', organisationId: 'org1', candidateId: 'cand1', senderId: 'recruiter1', subject: null, body: 'Hello', threadKey: 'org1:recruiter1:cand1', readAt: null, createdAt: new Date() };
function setup() {
  const prisma: any = {
    candidateMessage: {
      findMany: jest.fn().mockResolvedValue([base]),
      findFirst: jest.fn().mockResolvedValue(base),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ ...base, id: 'reply1', senderId: actor.userId, body: 'Thanks' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'recruiter1', role: UserRole.RECRUITER, organisationId: 'org1', firstName: 'Recruiter', lastName: 'One', isActive: true }),
      findMany: jest.fn().mockResolvedValue([{ id: 'recruiter1', firstName: 'Recruiter', lastName: 'One' }]) },
    organisation: { findMany: jest.fn().mockResolvedValue([{ id: 'org1', name: 'Acme' }]) },
    orgNotification: { create: jest.fn().mockResolvedValue({}) },
  };
  prisma.$transaction = jest.fn(async (fn: (tx: any) => unknown) => fn(prisma));
  return { prisma, controller: new CandidateRecruiterMessagesController(prisma) };
}

describe('candidate may reply, but never initiate', () => {
  it('shows only recruiter-originated messages for this signed-in candidate', async () => {
    const { prisma, controller } = setup();
    const data = await controller.list(actor);
    expect(data[0]).toEqual(expect.objectContaining({ id: 'recruiter-message-msg1', canReply: true, messageId: 'msg1' }));
    expect(prisma.candidateMessage.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ candidate: { userId: actor.userId } }) }));
  });
  it('stores a free reply only when a recruiter initiated the conversation', async () => {
    const { prisma, controller } = setup();
    const result = await controller.reply(actor, 'msg1', { requestId: 'fc030d5e-f98d-4955-9b91-901f238543f1', body: 'Thanks' });
    expect(result.chargedTokens).toBe(0);
    expect(prisma.candidateMessage.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ senderId: actor.userId, threadKey: 'org1:recruiter1:cand1' }) }));
    expect(prisma.orgNotification.create).toHaveBeenCalled();
  });
  it('cannot reply to a message without a valid recruiter', async () => {
    const { prisma, controller } = setup();
    prisma.user.findUnique.mockResolvedValue({ id: 'admin1', role: UserRole.ORGANISATION_ADMIN, organisationId: 'org1' });
    await expect(controller.reply(actor, 'msg1', { requestId: 'fc030d5e-f98d-4955-9b91-901f238543f1', body: 'Hello' })).rejects.toThrow('only to an existing recruiter');
  });
  it('mark-read remains scoped to this candidate', async () => {
    const { prisma, controller } = setup();
    await controller.readOne(actor, 'msg1');
    expect(prisma.candidateMessage.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ candidate: { userId: actor.userId } }) }));
  });
});
