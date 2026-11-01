// ============================================================
// Clyptus Job Portal - Platform Super Admin
// Prisma Persistence Service
// ============================================================

import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export const DEFAULT_DB_POOL_SIZE = 10;
export const DEFAULT_DB_POOL_TIMEOUT_SECONDS = 10;

/**
 * Appends connection_limit / pool_timeout to the DATABASE_URL when they are absent.
 * Explicit values already in the URL always win. Env overrides: DB_POOL_SIZE, DB_POOL_TIMEOUT (seconds).
 * Defaults (10 connections, 10s wait) keep several API replicas within a typical Postgres max_connections.
 */
export function buildDatabaseUrl(rawUrl: string | undefined, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (!rawUrl) return rawUrl;
  const [base, query = ''] = rawUrl.split('?');
  const params = new URLSearchParams(query);
  if (!params.has('connection_limit')) params.set('connection_limit', env.DB_POOL_SIZE?.trim() || String(DEFAULT_DB_POOL_SIZE));
  if (!params.has('pool_timeout')) params.set('pool_timeout', env.DB_POOL_TIMEOUT?.trim() || String(DEFAULT_DB_POOL_TIMEOUT_SECONDS));
  return `${base}?${params.toString()}`;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const url = buildDatabaseUrl(process.env.DATABASE_URL);
    super(url ? { datasources: { db: { url } } } : undefined);
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Prisma connected to PostgreSQL successfully');
    } catch (err) {
      const message = (err as Error).message;
      if (process.env.NODE_ENV === 'test') {
        this.logger.warn(`Prisma connection error (tolerated in test): ${message}`);
        return;
      }
      // Fail fast: abort startup so the orchestrator restarts / reports an unhealthy deploy.
      this.logger.error(`Prisma could not connect to the database: ${message}`);
      throw err;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Prisma disconnected gracefully');
  }
}
