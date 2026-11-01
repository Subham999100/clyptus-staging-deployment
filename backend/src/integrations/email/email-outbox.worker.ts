// ============================================================
// Email outbox worker: retries due PENDING rows. Multi-instance safe via the
// maintenance_leases table plus the per-row atomic claim in EmailService.attempt().
// ============================================================

import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { EmailService } from './email.service';

const LEASE_KEY = 'email_outbox_worker_lease';
const LEASE_SECONDS = 60;
const DEFAULT_INTERVAL_MS = 30_000;
const DEFAULT_BATCH = 20;

@Injectable()
export class EmailOutboxWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmailOutboxWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private shuttingDown = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap() {
    if ((this.config.get<string>('EMAIL_OUTBOX_WORKER_ENABLED') ?? 'true') === 'false') return;
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    const interval = Number(this.config.get<string>('EMAIL_OUTBOX_INTERVAL_MS')) || DEFAULT_INTERVAL_MS;
    this.timer = setInterval(() => void this.runOnce(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    this.shuttingDown = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async acquireLease(ownerToken: string): Promise<boolean> {
    const rows: any = await this.prisma.$queryRawUnsafe(
      `INSERT INTO "maintenance_leases" ("key", "owner_token", "acquired_at", "expires_at")
       VALUES ($1, $2, NOW(), NOW() + ($3 || ' seconds')::interval)
       ON CONFLICT ("key") DO UPDATE
         SET "owner_token" = EXCLUDED."owner_token",
             "acquired_at" = EXCLUDED."acquired_at",
             "expires_at" = EXCLUDED."expires_at"
       WHERE "maintenance_leases"."expires_at" < NOW()
       RETURNING "key"`,
      LEASE_KEY,
      ownerToken,
      String(LEASE_SECONDS),
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  async releaseLease(ownerToken: string): Promise<void> {
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2`,
      LEASE_KEY,
      ownerToken,
    );
  }

  async runOnce(): Promise<{ processed: number; delivered: number; skipped?: boolean }> {
    if (this.running || this.shuttingDown || !this.email.isConfigured()) {
      return { processed: 0, delivered: 0, skipped: true };
    }
    this.running = true;
    const owner = `${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    let leased = false;
    try {
      try {
        leased = await this.acquireLease(owner);
      } catch (err: any) {
        this.logger.warn(`Email outbox lease unavailable: ${err?.message}`);
        return { processed: 0, delivered: 0, skipped: true };
      }
      if (!leased) return { processed: 0, delivered: 0, skipped: true };

      const batch = Number(this.config.get<string>('EMAIL_OUTBOX_BATCH_SIZE')) || DEFAULT_BATCH;
      const ids = await this.email.findDueOutboxIds(batch);
      let delivered = 0;
      for (const id of ids) {
        if (this.shuttingDown) break;
        const res = await this.email.attempt(id);
        if (res.delivered) delivered++;
      }
      return { processed: ids.length, delivered };
    } catch (err: any) {
      this.logger.error(`Email outbox sweep failed: ${err?.message}`);
      return { processed: 0, delivered: 0 };
    } finally {
      this.running = false;
      if (leased) {
        try {
          await this.releaseLease(owner);
        } catch (e: any) {
          this.logger.warn(`Email outbox lease release failed: ${e?.message}`);
        }
      }
    }
  }
}
