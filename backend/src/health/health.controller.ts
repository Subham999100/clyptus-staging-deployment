import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

const READINESS_TIMEOUT_MS = 2000;

/**
 * Unauthenticated container healthchecks. Returned bodies are intentionally minimal and
 * contain no sensitive details. Responses include `success` so TransformInterceptor passes them through unchanged.
 * Final paths: GET /api/v1/health (liveness), GET /api/v1/health/ready (readiness, DB ping).
 */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @HttpCode(200)
  live() {
    return { success: true, status: 'ok' };
  }

  @Get('ready')
  async ready() {
    let timer: NodeJS.Timeout;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), READINESS_TIMEOUT_MS);
        }),
      ]);
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    } finally {
      clearTimeout(timer);
    }
    return { success: true, status: 'ok', database: 'up' };
  }
}
