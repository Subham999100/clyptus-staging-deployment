import { buildDatabaseUrl, PrismaService } from './prisma.service';

describe('buildDatabaseUrl', () => {
  it('appends default pool settings when absent', () => {
    const url = buildDatabaseUrl('postgresql://u:p@h:5432/db?schema=public', {});
    expect(url).toContain('schema=public');
    expect(url).toContain('connection_limit=10');
    expect(url).toContain('pool_timeout=10');
  });
  it('honours env overrides and keeps explicit URL values', () => {
    const url = buildDatabaseUrl('postgresql://u:p@h/db?connection_limit=3', { DB_POOL_SIZE: '20', DB_POOL_TIMEOUT: '5' } as any);
    expect(url).toContain('connection_limit=3');
    expect(url).toContain('pool_timeout=5');
  });
  it('passes through undefined', () => {
    expect(buildDatabaseUrl(undefined, {})).toBeUndefined();
  });
});

describe('PrismaService startup', () => {
  const originalEnv = process.env;
  afterEach(() => {
    process.env = originalEnv;
  });

  it('fails fast (throws) when the initial connection fails outside tests', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/db' };
    const svc = new PrismaService();
    jest.spyOn(svc, '$connect').mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(svc.onModuleInit()).rejects.toThrow('ECONNREFUSED');
  });

  it('tolerates connection failure under NODE_ENV=test', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/db' };
    const svc = new PrismaService();
    jest.spyOn(svc, '$connect').mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(svc.onModuleInit()).resolves.toBeUndefined();
  });

  it('disconnects on destroy', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/db' };
    const svc = new PrismaService();
    const spy = jest.spyOn(svc, '$disconnect').mockResolvedValue();
    await svc.onModuleDestroy();
    expect(spy).toHaveBeenCalled();
  });
});
