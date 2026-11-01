import { OrgTokenService } from './org-token.service';

describe('OrgTokenService idempotent consumption', () => {
  it('does not debit again when the same key commits while a request waits for the wallet lock', async () => {
    const existing = {
      organisationId: 'org-a',
      balanceBefore: 10,
      balanceAfter: 8,
    };
    const tx: any = {
      tokenTransaction: {
        findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existing),
        create: jest.fn(),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ balance: 8 }]),
      tokenAllocation: { findUnique: jest.fn(), update: jest.fn() },
      organisationTokenBalance: { update: jest.fn() },
      memberTokenEntry: { create: jest.fn() },
    };
    const prisma: any = { $transaction: jest.fn((run) => run(tx)) };
    const events: any = { emit: jest.fn() };
    const service = new OrgTokenService(prisma, events);

    const result = await service.consume(
      { organisationId: 'org-a', userId: 'member-a', role: 'RECRUITER' as any },
      { feature: 'RESUME_VIEW', amount: 2, idempotencyKey: 'resume:candidate-a' },
    );

    expect(result).toEqual({ charged: false, balanceBefore: 10, balanceAfter: 8 });
    expect(tx.tokenTransaction.findUnique).toHaveBeenCalledTimes(2);
    expect(tx.tokenAllocation.update).not.toHaveBeenCalled();
    expect(tx.organisationTokenBalance.update).not.toHaveBeenCalled();
    expect(tx.tokenTransaction.create).not.toHaveBeenCalled();
  });
});
