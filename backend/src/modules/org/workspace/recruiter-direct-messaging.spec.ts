import { UserRole } from '@prisma/client';
import { EngagementService } from './engagement.service';

const ctx = { organisationId: 'org1', userId: 'recruiter1', role: UserRole.RECRUITER,
  permissions: ['messages.use'], firstName: 'Recruiter', lastName: 'One', organisationName: 'Org One' } as any;
const requestId = '2a95053d-b063-429e-b403-e987142025ba';
const message = { id: requestId, organisationId: 'org1', candidateId: 'cand1', senderId: 'recruiter1', body: 'Hello candidate', subject: null };

function setup() {
  let transactionCommitted = false;
  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    candidate: { findFirst: jest.fn().mockResolvedValue({ id: 'cand1', userId: 'canduser1', email: 'candidate@test.local' }) },
    user: { findUnique: jest.fn().mockResolvedValue({ role: UserRole.CANDIDATE, isActive: true }) },
    candidateProfile: { findUnique: jest.fn().mockResolvedValue({ visibleToRecruiters: true, blockedOrganisations: [] }) },
    application: { count: jest.fn().mockResolvedValue(0) },
    candidateMessage: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(message),
    },
  };
  prisma.$transaction = jest.fn(async (callback: (tx: any) => unknown) => {
    const result = await callback(prisma);
    transactionCommitted = true;
    return result;
  });
  const events: any = { audit: jest.fn(), emitToUser: jest.fn() };
  const tokens: any = {
    consume: jest.fn().mockResolvedValue({ charged: true, balanceBefore: 20, balanceAfter: 18 }),
    publishCommittedSpend: jest.fn(async () => {
      expect(transactionCommitted).toBe(true);
    }),
  };
  const email: any = { sendMail: jest.fn() };
  return { prisma, tokens, events, email, service: new EngagementService(prisma, events, email, tokens) };
}

describe('recruiter-initiated conversation: one-time 2-token charge', () => {
  it('charges 2 tokens once and saves the opening message in the same transaction', async () => {
    const { prisma, tokens, service, email } = setup();
    const result = await service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' });
    expect(result.chargedTokens).toBe(2);
    expect(tokens.consume).toHaveBeenCalledWith(
      expect.objectContaining({ organisationId: 'org1', userId: 'recruiter1' }),
      expect.objectContaining({ amount: 2, feature: 'RECRUITER_CONVERSATION_OPEN' }), prisma,
    );
    expect(prisma.candidateMessage.create).toHaveBeenCalledTimes(1);
    expect(tokens.publishCommittedSpend).toHaveBeenCalledWith('org1', expect.objectContaining({ charged: true }));
    expect(email.sendMail).not.toHaveBeenCalled();
  });
  it('does not charge again after the conversation exists', async () => {
    const { prisma, tokens, service } = setup();
    prisma.candidateMessage.findFirst.mockResolvedValue({ id: 'older-message' });
    const result = await service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' });
    expect(result.chargedTokens).toBe(0);
    expect(tokens.consume).not.toHaveBeenCalled();
    expect(tokens.publishCommittedSpend).not.toHaveBeenCalled();
  });
  it('returns a retry safely without charging', async () => {
    const { prisma, tokens, service } = setup();
    prisma.candidateMessage.findUnique.mockResolvedValue(message);
    const result = await service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' });
    expect(result.duplicate).toBe(true);
    expect(tokens.consume).not.toHaveBeenCalled();
    expect(tokens.publishCommittedSpend).not.toHaveBeenCalled();
  });
  it('rejects reused IDs with mismatched content', async () => {
    const { prisma, service } = setup();
    prisma.candidateMessage.findUnique.mockResolvedValue(message);
    await expect(service.send(ctx, 'cand1', { requestId, body: 'Different text' })).rejects.toThrow('Request ID');
  });
  it('blocks unregistered candidates without charging', async () => {
    const { prisma, service, tokens } = setup();
    prisma.candidate.findFirst.mockResolvedValue({ id: 'cand1', userId: null });
    await expect(service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' })).rejects.toThrow('registered inbox');
    expect(tokens.consume).not.toHaveBeenCalled();
  });
  it('blocks opted-out candidate without charging', async () => {
    const { prisma, service, tokens } = setup();
    prisma.candidateProfile.findUnique.mockResolvedValue({ visibleToRecruiters: false, blockedOrganisations: [] });
    await expect(service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' })).rejects.toThrow('not enabled recruiter outreach');
    expect(tokens.consume).not.toHaveBeenCalled();
  });
  it('saves nothing when the opening charge is rejected', async () => {
    const { prisma, service, tokens } = setup();
    tokens.consume.mockRejectedValue(new Error('Insufficient tokens'));
    await expect(service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' })).rejects.toThrow('Insufficient');
    expect(prisma.candidateMessage.create).not.toHaveBeenCalled();
    expect(tokens.publishCommittedSpend).not.toHaveBeenCalled();
  });
  it('does not publish a spend notification when message creation rolls back the transaction', async () => {
    const { prisma, service, tokens } = setup();
    prisma.candidateMessage.create.mockRejectedValue(new Error('message insert failed'));
    await expect(service.send(ctx, 'cand1', { requestId, body: 'Hello candidate' })).rejects.toThrow('message insert failed');
    expect(tokens.consume).toHaveBeenCalledTimes(1);
    expect(tokens.publishCommittedSpend).not.toHaveBeenCalled();
  });
  it('rejects org-foreign candidate', async () => {
    const { prisma, service } = setup();
    prisma.candidate.findFirst.mockResolvedValue(null);
    await expect(service.send(ctx, 'not-my-candidate', { requestId, body: 'Hello candidate' })).rejects.toThrow('not found');
  });
});
