// ============================================================
// Clyptus Job Portal - Candidate AI Interview Assessment Scheduler
// Automated, resilient background worker for recovering and reconciling
// candidate improvement report assessments for COMPLETION_PENDING sessions.
// Coordinated across replicas via PostgreSQL maintenance_leases.
// ============================================================

import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiInterviewSessionStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import { deadlineGraceCutoff } from './candidate-ai-interview.constants';

const DEFAULT_RECONCILIATION_INTERVAL_MS = 60 * 1000; // 60 seconds
const DEFAULT_RECONCILIATION_LEASE_KEY = 'ai_assessment_reconciliation_lease';
const DEFAULT_RECONCILIATION_LEASE_DURATION_SECONDS = 60;
const DEFAULT_RECONCILIATION_BATCH_SIZE = 5;
const RECONCILIATION_SCAN_MULTIPLIER = 10;

@Injectable()
export class CandidateAiInterviewAssessmentSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CandidateAiInterviewAssessmentSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private isSweepInProgress = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly assessmentService: CandidateAiInterviewAssessmentService,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    const isEnabled =
      this.configService.get<string>('AI_INTERVIEW_ASSESSMENT_RECONCILIATION_ENABLED') !== 'false';

    if (!isEnabled) {
      this.logger.log('AI Interview Assessment reconciliation scheduler is disabled via configuration.');
      return;
    }

    try {
      await this.ensureLeaseTable();
    } catch (tableErr: any) {
      this.logger.warn(`Could not verify maintenance_leases table on startup: ${tableErr?.message}`);
    }

    const intervalMs =
      Number(
        this.configService.get<number>('AI_INTERVIEW_ASSESSMENT_RECONCILIATION_INTERVAL_MS'),
      ) || DEFAULT_RECONCILIATION_INTERVAL_MS;

    this.logger.log(
      `AI Interview Assessment reconciliation scheduler registered (interval: ${intervalMs} ms). Multi-replica execution coordinated via PostgreSQL maintenance_leases table.`,
    );

    // Initial delayed run after application startup (15 seconds)
    const initialDelay = 15 * 1000;
    this.initialTimer = setTimeout(() => {
      if (!this.isShuttingDown) {
        void this.runReconciliationOnce();
      }
    }, initialDelay);
    if (this.initialTimer && typeof this.initialTimer.unref === 'function') {
      this.initialTimer.unref();
    }

    // Periodic scheduled interval
    this.timer = setInterval(() => {
      if (!this.isShuttingDown) {
        void this.runReconciliationOnce();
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
      this.logger.log('AI Interview Assessment reconciliation scheduler stopped.');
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
   * Conditionally releases the maintenance lease with owner token safety.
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
   * Executes a single reconciliation pass over unassessed COMPLETION_PENDING sessions.
   * Processes a bounded batch, protects against concurrency with other nodes,
   * and logs structured diagnostics without sensitive candidate data.
   */
  async runReconciliationOnce(): Promise<{
    discovered: number;
    processed: number;
    failed: number;
    skipped?: boolean;
  }> {
    // 1. Guard against overlapping sweeps in the same process
    if (this.isSweepInProgress) {
      this.logger.debug(
        'Assessment reconciliation sweep skipped: sweep already in progress in this process.',
      );
      return { discovered: 0, processed: 0, failed: 0, skipped: true };
    }

    this.isSweepInProgress = true;

    const leaseKey =
      this.configService.get<string>('AI_INTERVIEW_ASSESSMENT_RECONCILIATION_LEASE_KEY') ||
      DEFAULT_RECONCILIATION_LEASE_KEY;
    const leaseDurationSeconds =
      Number(
        this.configService.get<number>(
          'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_LEASE_DURATION_SECONDS',
        ),
      ) || DEFAULT_RECONCILIATION_LEASE_DURATION_SECONDS;
    const batchSize =
      Number(
        this.configService.get<number>(
          'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_BATCH_SIZE',
        ),
      ) || DEFAULT_RECONCILIATION_BATCH_SIZE;

    const ownerToken = `${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    let leaseAcquired = false;

    try {
      // 2. Acquire atomic cluster maintenance lease
      try {
        leaseAcquired = await this.acquireLease(leaseKey, ownerToken, leaseDurationSeconds);
      } catch (lockErr: any) {
        this.logger.warn(`Failed to acquire reconciliation maintenance lease: ${lockErr?.message}`);
        return { discovered: 0, processed: 0, failed: 0, skipped: true };
      }

      if (!leaseAcquired) {
        this.logger.debug(
          'Assessment reconciliation sweep skipped: another replica holds the cluster lease.',
        );
        return { discovered: 0, processed: 0, failed: 0, skipped: true };
      }

      // 3. Expire started interviews whose deadline + grace passed without anyone revisiting
      // them (expiry is otherwise lazy). The answer worker then clears their transcripts/audio.
      const expired = await this.prisma.aiInterviewSession.updateMany({
        where: {
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: deadlineGraceCutoff() },
        },
        data: { status: AiInterviewSessionStatus.EXPIRED, completedAt: new Date() },
      });
      if (expired.count > 0) {
        this.logger.log(`Expired ${expired.count} overdue in-progress interview session(s)`);
      }

      // 4. Discover submitted interviews without an assessment. The assessment service
      // independently verifies every required transcript before invoking the LLM. The scan
      // window is wider than the batch so sessions still waiting for answers cannot starve
      // later ones; sessions that can never complete are marked FAILED and leave the queue.
      const gracePeriodThreshold = new Date(Date.now() - 5000);
      const candidates = await this.prisma.aiInterviewSession.findMany({
        where: {
          status: AiInterviewSessionStatus.COMPLETION_PENDING,
          assessment: null,
          updatedAt: { lte: gracePeriodThreshold },
        },
        orderBy: { createdAt: 'asc' },
        take: batchSize * RECONCILIATION_SCAN_MULTIPLIER,
        select: { id: true },
      });

      if (candidates.length === 0) {
        return { discovered: 0, processed: 0, failed: 0, skipped: false };
      }

      this.logger.log(
        `Discovered ${candidates.length} submitted interviews for assessment reconciliation`,
      );

      let processed = 0;
      let failed = 0;

      for (const candidate of candidates) {
        if (this.isShuttingDown) break;
        // Bound LLM work per sweep; waiting sessions cost only a few queries each.
        if (processed >= batchSize) break;
        try {
          const result = await this.assessmentService.assessSessionAutomatically(candidate.id);
          if (result) {
            processed++;
          }
        } catch (itemErr: any) {
          failed++;
          this.logger.error(
            `Failed to reconcile assessment for session ${candidate.id}: ${itemErr?.message}`,
          );
        }
      }

      this.logger.log(
        `Reconciliation sweep completed: ${processed} assessed, ${failed} failed (batch size: ${candidates.length})`,
      );

      return {
        discovered: candidates.length,
        processed,
        failed,
        skipped: false,
      };
    } catch (sweepErr: any) {
      this.logger.error(`Error during assessment reconciliation sweep: ${sweepErr?.message}`);
      return { discovered: 0, processed: 0, failed: 1, skipped: false };
    } finally {
      this.isSweepInProgress = false;
      if (leaseAcquired) {
        try {
          await this.releaseLease(leaseKey, ownerToken);
        } catch (releaseErr: any) {
          this.logger.warn(`Failed to release reconciliation maintenance lease: ${releaseErr?.message}`);
        }
      }
    }
  }
}
