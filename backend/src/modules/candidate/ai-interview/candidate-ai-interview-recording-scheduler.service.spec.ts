// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording Scheduler Unit Tests
// Tests: Atomic database lease coordination, multi-replica deduplication,
// lease expiry recovery, stale release protection, and error handling
// ============================================================

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { CandidateAiInterviewRecordingService } from './candidate-ai-interview-recording.service';
import { CandidateAiInterviewRecordingSchedulerService } from './candidate-ai-interview-recording-scheduler.service';
import {
  CLEANUP_LEASE_KEY,
  DEFAULT_CLEANUP_LEASE_DURATION_SECONDS,
} from './candidate-ai-interview-recording.constants';

describe('CandidateAiInterviewRecordingSchedulerService', () => {
  let scheduler: CandidateAiInterviewRecordingSchedulerService;
  let prisma: any;
  let recordingService: any;
  let configService: any;

  beforeEach(async () => {
    prisma = {
      $queryRawUnsafe: jest.fn(),
      $executeRawUnsafe: jest.fn(),
    };

    recordingService = {
      cleanupExpiredRecordings: jest.fn().mockResolvedValue({ cleanedCount: 5, failedCount: 0 }),
      cleanupAbandonedUploads: jest.fn().mockResolvedValue({ cleanedCount: 2, failedCount: 0 }),
    };

    configService = {
      get: jest.fn((key: string) => {
        if (key === 'AI_INTERVIEW_RECORDING_CLEANUP_ENABLED') return 'true';
        if (key === 'AI_INTERVIEW_RECORDING_CLEANUP_INTERVAL_MS') return 3600000;
        return null;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidateAiInterviewRecordingSchedulerService,
        { provide: PrismaService, useValue: prisma },
        { provide: CandidateAiInterviewRecordingService, useValue: recordingService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    scheduler = module.get<CandidateAiInterviewRecordingSchedulerService>(
      CandidateAiInterviewRecordingSchedulerService,
    );
  });

  afterEach(() => {
    scheduler.onModuleDestroy();
    jest.clearAllMocks();
  });

  describe('1. Atomic Lease Acquisition & Sweep Execution', () => {
    it('acquires database lease, runs both cleanups, and releases lease on success', async () => {
      // 1. Mock atomic INSERT ... ON CONFLICT DO UPDATE RETURNING
      prisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          key: CLEANUP_LEASE_KEY,
          owner_token: 'test_token',
          expires_at: new Date(Date.now() + 900000),
        },
      ]);
      // 2. Mock DELETE release
      prisma.$executeRawUnsafe.mockResolvedValueOnce(1);

      const result = await scheduler.runCleanupOnce();

      expect(result.skipped).toBe(false);
      expect(result.expiredCleaned).toBe(5);
      expect(result.abandonedCleaned).toBe(2);

      // Verify acquire SQL query
      expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO "maintenance_leases"'),
        CLEANUP_LEASE_KEY,
        expect.any(String),
        String(DEFAULT_CLEANUP_LEASE_DURATION_SECONDS),
      );

      expect(recordingService.cleanupExpiredRecordings).toHaveBeenCalledTimes(1);
      expect(recordingService.cleanupAbandonedUploads).toHaveBeenCalledTimes(1);

      // Verify conditional release SQL query with owner token
      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
        'DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2',
        CLEANUP_LEASE_KEY,
        expect.any(String),
      );
    });
  });

  describe('2. Multi-Replica Concurrency & Competing Runner Skipping', () => {
    it('skips execution gracefully when another replica holds an active lease (0 rows returned)', async () => {
      // Competing runner: query returns 0 rows because active lease has not expired
      prisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      const result = await scheduler.runCleanupOnce();

      expect(result.skipped).toBe(true);
      expect(result.expiredCleaned).toBe(0);
      expect(result.abandonedCleaned).toBe(0);

      // Should NOT execute cleanups or attempt release
      expect(recordingService.cleanupExpiredRecordings).not.toHaveBeenCalled();
      expect(recordingService.cleanupAbandonedUploads).not.toHaveBeenCalled();
      expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
    });

    it('prevents overlapping sweeps within the same process', async () => {
      // Simulate an ongoing sweep by setting isSweepInProgress to true
      (scheduler as any).isSweepInProgress = true;

      const result = await scheduler.runCleanupOnce();

      expect(result.skipped).toBe(true);
      expect(prisma.$queryRawUnsafe).not.toHaveBeenCalled();
      expect(recordingService.cleanupExpiredRecordings).not.toHaveBeenCalled();
    });
  });

  describe('3. Lease Release on Success and Failure', () => {
    it('always releases the lease even if a cleanup service method throws an error', async () => {
      prisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          key: CLEANUP_LEASE_KEY,
          owner_token: 'test_token',
          expires_at: new Date(Date.now() + 900000),
        },
      ]);
      prisma.$executeRawUnsafe.mockResolvedValueOnce(1);

      recordingService.cleanupExpiredRecordings.mockRejectedValueOnce(
        new Error('R2 network timeout during sweep'),
      );

      const result = await scheduler.runCleanupOnce();

      expect(result.expiredFailed).toBe(1);
      // Lease release must still be called in finally block
      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
        'DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2',
        CLEANUP_LEASE_KEY,
        expect.any(String),
      );
    });
  });

  describe('4. Safe Expiry and Crash Recovery', () => {
    it('allows a new runner to acquire the lease when a previous crashed owner lease has expired', async () => {
      // The WHERE "maintenance_leases"."expires_at" < NOW() clause matched an expired lease,
      // and atomically updated it to the new owner token
      const newOwnerToken = 'recovered_worker_token';
      prisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          key: CLEANUP_LEASE_KEY,
          owner_token: newOwnerToken,
          expires_at: new Date(Date.now() + 900000),
        },
      ]);
      prisma.$executeRawUnsafe.mockResolvedValueOnce(1);

      const result = await scheduler.runCleanupOnce();

      expect(result.skipped).toBe(false);
      expect(result.expiredCleaned).toBe(5);
      expect(recordingService.cleanupExpiredRecordings).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Stale Owner Conditional Release Protection', () => {
    it('stale owner cannot delete a newer owner lease (scoped by owner_token in WHERE clause)', async () => {
      const leaseKey = 'test_key';
      const staleToken = 'stale_token_A';

      // Mock releaseLease returning 0 rows deleted because row has owner_token = newer_token_B
      prisma.$executeRawUnsafe.mockResolvedValueOnce(0);

      const deletedCount = await scheduler.releaseLease(leaseKey, staleToken);

      expect(deletedCount).toBe(0);
      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
        'DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2',
        leaseKey,
        staleToken,
      );
    });
  });

  describe('6. Resiliency and Lifecycle Handling', () => {
    it('handles database query error gracefully without throwing or crashing process', async () => {
      prisma.$queryRawUnsafe.mockRejectedValueOnce(
        new Error('PostgreSQL connection pool exhausted'),
      );

      const result = await scheduler.runCleanupOnce();

      expect(result.skipped).toBe(true);
      expect(recordingService.cleanupExpiredRecordings).not.toHaveBeenCalled();
    });

    it('respects AI_INTERVIEW_RECORDING_CLEANUP_ENABLED=false and skips scheduler interval', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'AI_INTERVIEW_RECORDING_CLEANUP_ENABLED') return 'false';
        return null;
      });

      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      await scheduler.onApplicationBootstrap();

      expect(setIntervalSpy).not.toHaveBeenCalled();
      setIntervalSpy.mockRestore();
    });

    it('cleans up interval timer cleanly on onModuleDestroy', async () => {
      const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
      await scheduler.onApplicationBootstrap();
      scheduler.onModuleDestroy();

      expect(clearIntervalSpy).toHaveBeenCalled();
      clearIntervalSpy.mockRestore();
    });

    it('ensures maintenance_leases table exists during bootstrap', async () => {
      prisma.$executeRawUnsafe.mockResolvedValueOnce(1);

      await scheduler.ensureLeaseTable();

      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS "maintenance_leases"'),
      );
    });
  });
});
