import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('liveness does not touch the database', () => {
    const prisma = { $queryRaw: jest.fn() };
    const res = new HealthController(prisma as any).live();
    expect(res).toEqual({ success: true, status: 'ok' });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('readiness succeeds when SELECT 1 succeeds', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    await expect(new HealthController(prisma as any).ready()).resolves.toEqual({
      success: true,
      status: 'ok',
      database: 'up',
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('readiness returns 503 when the database errors, without leaking the error', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValue(new Error('password authentication failed for user x')) };
    const p = new HealthController(prisma as any).ready();
    await expect(p).rejects.toBeInstanceOf(ServiceUnavailableException);
    await p.catch((e) => expect(JSON.stringify(e.getResponse())).not.toContain('password'));
  });

  it('readiness returns 503 when the database hangs past the timeout', async () => {
    jest.useFakeTimers();
    try {
      const prisma = { $queryRaw: jest.fn().mockReturnValue(new Promise(() => undefined)) };
      const p = new HealthController(prisma as any).ready();
      const assertion = expect(p).rejects.toBeInstanceOf(ServiceUnavailableException);
      await jest.advanceTimersByTimeAsync(2500);
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });
});
