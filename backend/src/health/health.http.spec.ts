import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import { PrismaService } from '../database/prisma.service';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { buildHelmetOptions } from '../config/http.config';
import { HealthController } from './health.controller';

describe('Health endpoints over HTTP (global prefix, interceptor, filter, helmet)', () => {
  let app: INestApplication;
  let base: string;
  const prisma = { $queryRaw: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prisma }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(helmet(buildHelmetOptions({ NODE_ENV: 'production' } as any) as any));
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  });
  afterAll(async () => app.close());

  it('GET /api/v1/health -> 200 unwrapped, helmet headers present', async () => {
    const res = await fetch(`${base}/api/v1/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, status: 'ok' });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('GET /api/v1/health/ready -> 200 when DB up, 503 when down', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ x: 1 }]);
    const ok = await fetch(`${base}/api/v1/health/ready`);
    expect(ok.status).toBe(200);
    expect((await ok.json()).database).toBe('up');

    prisma.$queryRaw.mockRejectedValueOnce(new Error('connect ECONNREFUSED secret-host'));
    const down = await fetch(`${base}/api/v1/health/ready`);
    expect(down.status).toBe(503);
    const text = await down.text();
    expect(text).not.toContain('secret-host');
  });
});
