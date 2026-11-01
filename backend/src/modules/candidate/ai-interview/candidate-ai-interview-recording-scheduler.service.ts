// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording Scheduler
// Automated, resilient background worker for retention enforcement and
// abandoned upload cleanup. Coordinated across replicas via PostgreSQL maintenance_leases.
// ============================================================

import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { CandidateAiInterviewRecordingService } from './candidate-ai-interview-recording.service';
import {
  CLEANUP_LEASE_KEY,
  DEFAULT_CLEANUP_LEASE_DURATION_SECONDS,
} from './candidate-ai-interview-recording.constants';

const DEFAULT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class CandidateAiInterviewRecordingSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CandidateAiInterviewRecordingSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private isSweepInProgress = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly recordingService: CandidateAiInterviewRecordingService,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    const isEnabled =
      this.configService.get<string>('AI_INTERVIEW_RECORDING_CLEANUP_ENABLED') !== 'false';

    if (!isEnabled) {
      this.logger.log('AI Interview Recording cleanup scheduler is disabled via configuration.');
      return;
    }

    try {
      await this.ensureLeaseTable();
    } catch (tableErr: any) {
      this.logger.warn(`Could not verify maintenance_leases table on startup: ${tableErr?.message}`);
    }

    const intervalMs =
      Number(
        this.configService.get<number>('AI_INTERVIEW_RECORDING_CLEANUP_INTERVAL_MS'),
      ) || DEFAULT_CLEANUP_INTERVAL_MS;

    this.logger.log(
      `AI Interview Recording cleanup scheduler registered (interval: ${intervalMs} ms). Multi-replica execution coordinated via PostgreSQL maintenance_leases table.`,
    );

    // Initial delayed run after application startup (60 seconds)
    const initialDelay = 60 * 1000;
    this.initialTimer = setTimeout(() => {
      if (!this.isShuttingDown) {
        void this.runCleanupOnce();
      }
    }, initialDelay);
    if (this.initialTimer && typeof this.initialTimer.unref === 'function') {
      this.initialTimer.unref();
    }

    // Periodic scheduled interval
    this.timer = setInterval(() => {
      if (!this.isShuttingDown) {
        void this.runCleanupOnce();
      }
    }, intervalMs);
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    this.isShuttingDown = true;
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.log('AI Interview Recording cleanup scheduler interval stopped.');
    }
  }

  /**
   * Ensure the maintenance_leases table exists in PostgreSQL.
   */
  async ensureLeaseTable(): Promise<void> {
    await this.prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "maintenance_leases" (
        "key" VARCHAR(100) NOT NULL,
        "owner_token" VARCHAR(100) NOT NULL,
        "acquired_at" TIMESTAMPTZ(3) NOT NULL,
        "expires_at" TIMESTAMPTZ(3) NOT NULL,
        CONSTRAINT "maintenance_leases_pkey" PRIMARY KEY ("key")
      );
    `);
  }

  /**
   * Atomically acquires a distributed maintenance lease.
   * If no lease exists or the current lease has expired (expires_at < NOW()),
   * claims the lease for durationSeconds.
   *
   * Independent of Prisma connection pooling or PgBouncer session affinity.
   */
  async acquireLease(
    leaseKey: string,
    ownerToken: string,
    durationSeconds: number,
  ): Promise<boolean> {
    const rows: any = await this.prisma.$queryRawUnsafe(
      `INSERT INTO "maintenance_leases" ("key", "owner_token", "acquired_at", "expires_at")
       VALUES ($1, $2, NOW(), NOW() + ($3 || ' seconds')::interval)
       ON CONFLICT ("key") DO UPDATE
         SET "owner_token" = EXCLUDED."owner_token",
             "acquired_at" = EXCLUDED."acquired_at",
             "expires_at" = EXCLUDED."expires_at"
       WHERE "maintenance_leases"."expires_at" < NOW()
       RETURNING "key", "owner_token", "expires_at"`,
      leaseKey,
      ownerToken,
      String(durationSeconds),
    );

    return Array.isArray(rows) && rows.length > 0;
  }

  /**
   * Conditionally releases the maintenance lease.
   * Only deletes the lease row if the owner_token matches, ensuring that a stale
   * runner whose lease expired cannot accidentally delete a newer owner's active lease.
   */
  async releaseLease(leaseKey: string, ownerToken: string): Promise<number> {
    const count: any = await this.prisma.$executeRawUnsafe(
      `DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2`,
      leaseKey,
      ownerToken,
    );
    return Number(count) || 0;
  }

  /**
   * Executes a single cleanup run for both expired recordings and abandoned uploads.
   * Uses an atomic database-backed lease to guarantee that in multi-replica deployments,
   * only ONE replica executes the job per cycle, with bounded duration and safe recovery.
   */
  async runCleanupOnce(): Promise<{
    expiredCleaned: number;
    expiredFailed: number;
    abandonedCleaned: number;
    abandonedFailed: number;
    skipped?: boolean;
  }> {
    // 1. Guard against overlapping sweeps in the same process
    if (this.isSweepInProgress) {
      this.logger.debug(
        'Scheduled AI interview recording cleanup skipped: sweep already in progress in this process.',
      );
      return {
        expiredCleaned: 0,
        expiredFailed: 0,
        abandonedCleaned: 0,
        abandonedFailed: 0,
        skipped: true,
      };
    }

    const leaseKey =
      this.configService.get<string>('AI_INTERVIEW_RECORDING_CLEANUP_LEASE_KEY') ||
      CLEANUP_LEASE_KEY;
    const leaseDurationSeconds =
      Number(
        this.configService.get<number>(
          'AI_INTERVIEW_RECORDING_CLEANUP_LEASE_DURATION_SECONDS',
        ),
      ) || DEFAULT_CLEANUP_LEASE_DURATION_SECONDS;

    const ownerToken = `${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    // 2. Acquire atomic PostgreSQL lease to coordinate across all cluster pods/replicas
    let leaseAcquired = false;
    try {
      leaseAcquired = await this.acquireLease(leaseKey, ownerToken, leaseDurationSeconds);
    } catch (lockErr: any) {
      this.logger.warn(`Failed to acquire PostgreSQL maintenance lease: ${lockErr?.message}`);
      // Fallback: If DB query fails, abort this cycle rather than risking uncoordinated runs
      return {
        expiredCleaned: 0,
        expiredFailed: 0,
        abandonedCleaned: 0,
        abandonedFailed: 0,
        skipped: true,
      };
    }

    if (!leaseAcquired) {
      this.logger.debug(
        'Scheduled AI interview recording cleanup skipped: another replica currently holds the cluster maintenance lease.',
      );
      return {
        expiredCleaned: 0,
        expiredFailed: 0,
        abandonedCleaned: 0,
        abandonedFailed: 0,
        skipped: true,
      };
    }

    this.isSweepInProgress = true;
    try {
      this.logger.log('Acquired cluster maintenance lease. Starting AI interview recording maintenance sweep...');

      // 3. Cleanup expired recordings past retention policy
      const expiredRes = await this.recordingService.cleanupExpiredRecordings();

      // 4. Cleanup stale incomplete uploads
      const abandonedRes = await this.recordingService.cleanupAbandonedUploads();

      this.logger.log(
        `Maintenance sweep completed: ${expiredRes.cleanedCount} expired purged (${expiredRes.failedCount} retained/failed), ` +
          `${abandonedRes.cleanedCount} abandoned incomplete uploads cleaned (${abandonedRes.failedCount} failed).`,
      );

      return {
        expiredCleaned: expiredRes.cleanedCount,
        expiredFailed: expiredRes.failedCount,
        abandonedCleaned: abandonedRes.cleanedCount,
        abandonedFailed: abandonedRes.failedCount,
        skipped: false,
      };
    } catch (sweepErr: any) {
      this.logger.error(`Error during AI interview recording maintenance sweep: ${sweepErr?.message}`, sweepErr?.stack);
      return {
        expiredCleaned: 0,
        expiredFailed: 1,
        abandonedCleaned: 0,
        abandonedFailed: 1,
        skipped: false,
      };
    } finally {
      this.isSweepInProgress = false;
      // 5. Always release lease conditionally for this owner token
      try {
        await this.releaseLease(leaseKey, ownerToken);
      } catch (releaseErr: any) {
        this.logger.warn(`Failed to release PostgreSQL maintenance lease: ${releaseErr?.message}`);
      }
    }
  }
}

