// ============================================================
// Clyptus Job Portal - Candidate AI Interview Assessment Scheduler Spec
// Unit Test: CandidateAiInterviewAssessmentSchedulerService
// ============================================================

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiInterviewMode, AiInterviewSessionStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import { CandidateAiInterviewAssessmentSchedulerService } from './candidate-ai-interview-assessment-scheduler.service';

describe('CandidateAiInterviewAssessmentSchedulerService', () => {
  let scheduler: CandidateAiInterviewAssessmentSchedulerService;
  let prisma: any;
  let assessmentService: any;
  let configService: any;

  beforeEach(async () => {
    prisma = {
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      $queryRawUnsafe: jest.fn(),
      aiInterviewSession: {
        findMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    assessmentService = {
      assessSessionAutomatically: jest.fn(),
    };

    configService = {
      get: jest.fn((key: string) => {
        if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_ENABLED') return 'true';
        if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_INTERVAL_MS') return 60000;
        if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_LEASE_KEY') return 'test_reconciliation_lease';
        if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_LEASE_DURATION_SECONDS') return 60;
        if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_BATCH_SIZE') return 5;
        return undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidateAiInterviewAssessmentSchedulerService,
        { provide: PrismaService, useValue: prisma },
        { provide: CandidateAiInterviewAssessmentService, useValue: assessmentService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    scheduler = module.get<CandidateAiInterviewAssessmentSchedulerService>(
      CandidateAiInterviewAssessmentSchedulerService,
    );
  });

  afterEach(() => {
    scheduler.onModuleDestroy();
    jest.clearAllMocks();
  });

  it('1. should recover eligible missed assessments in COMPLETION_PENDING without assessment', async () => {
    // Mock successful lease acquisition
    prisma.$queryRawUnsafe.mockResolvedValue([
      { key: 'test_reconciliation_lease', owner_token: 'tok-1', expires_at: new Date() },
    ]);

    // Mock finding 2 unassessed sessions
    const eligible = [
      { id: 'session-missed-1' },
      { id: 'session-missed-2' },
    ];
    prisma.aiInterviewSession.findMany.mockResolvedValue(eligible);
    assessmentService.assessSessionAutomatically.mockResolvedValue({ id: 'asmt-ok', status: 'COMPLETED' });

    const result = await scheduler.runReconciliationOnce();

    expect(result.discovered).toBe(2);
    expect(result.processed).toBe(2);
    expect(result.failed).toBe(0);
    expect(assessmentService.assessSessionAutomatically).toHaveBeenCalledWith('session-missed-1');
    expect(assessmentService.assessSessionAutomatically).toHaveBeenCalledWith('session-missed-2');
    // Verify lease was safely released
    expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM "maintenance_leases" WHERE "key" = $1 AND "owner_token" = $2'),
      'test_reconciliation_lease',
      expect.any(String),
    );
  });

  it('2. scans a window wider than the configured batch so waiting sessions cannot starve later ones', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
    prisma.aiInterviewSession.findMany.mockResolvedValue([]);

    await scheduler.runReconciliationOnce();

    expect(prisma.aiInterviewSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 50,
        where: expect.objectContaining({
          status: AiInterviewSessionStatus.COMPLETION_PENDING,
          assessment: null,
        }),
      }),
    );
  });

  it('3. should safely skip reconciliation when another cluster replica holds the lease', async () => {
    // Conflict: another replica currently holds active lease
    prisma.$queryRawUnsafe.mockResolvedValue([]);

    const result = await scheduler.runReconciliationOnce();

    expect(result.skipped).toBe(true);
    expect(prisma.aiInterviewSession.findMany).not.toHaveBeenCalled();
    expect(assessmentService.assessSessionAutomatically).not.toHaveBeenCalled();
  });

  it('4. should prevent overlapping sweeps in the same process', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
    prisma.aiInterviewSession.findMany.mockImplementation(async () => {
      // Simulate delay during sweep
      await new Promise((r) => setTimeout(r, 50));
      return [];
    });

    // Fire first sweep
    const firstSweep = scheduler.runReconciliationOnce();
    // Fire second sweep concurrently in same process
    const secondSweep = scheduler.runReconciliationOnce();

    const [res1, res2] = await Promise.all([firstSweep, secondSweep]);

    expect(res1.skipped).toBe(false);
    expect(res2.skipped).toBe(true);
  });

  it('5. should ensure failure of one session does not fail remaining batch items', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
    prisma.aiInterviewSession.findMany.mockResolvedValue([
      { id: 'session-fail-1' },
      { id: 'session-ok-2' },
    ]);

    assessmentService.assessSessionAutomatically
      .mockRejectedValueOnce(new Error('AI provider error'))
      .mockResolvedValueOnce({ id: 'asmt-2', status: 'COMPLETED' });

    const result = await scheduler.runReconciliationOnce();

    expect(result.discovered).toBe(2);
    expect(result.processed).toBe(1);
    expect(result.failed).toBe(1);
    expect(assessmentService.assessSessionAutomatically).toHaveBeenCalledWith('session-ok-2');
  });

  it('6. should respect configuration disabled switch on application bootstrap', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'AI_INTERVIEW_ASSESSMENT_RECONCILIATION_ENABLED') return 'false';
      return undefined;
    });

    await scheduler.onApplicationBootstrap();

    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });
  it('7. sessions still waiting for answers do not starve later ready sessions', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
    const waiting = Array.from({ length: 6 }, (_, i) => ({ id: `waiting-${i}` }));
    prisma.aiInterviewSession.findMany.mockResolvedValue([...waiting, { id: 'ready-late' }]);
    assessmentService.assessSessionAutomatically.mockImplementation(async (id: string) =>
      id === 'ready-late' ? { id: 'asmt-late', status: 'COMPLETED' } : null,
    );

    const result = await scheduler.runReconciliationOnce();

    expect(assessmentService.assessSessionAutomatically).toHaveBeenCalledWith('ready-late');
    expect(result.processed).toBe(1);
  });

  it('8. bounds assessment work per sweep to the configured batch size', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
    prisma.aiInterviewSession.findMany.mockResolvedValue(
      Array.from({ length: 12 }, (_, i) => ({ id: `ready-${i}` })),
    );
    assessmentService.assessSessionAutomatically.mockResolvedValue({ id: 'asmt', status: 'COMPLETED' });

    const result = await scheduler.runReconciliationOnce();

    expect(result.processed).toBe(5);
    expect(assessmentService.assessSessionAutomatically).toHaveBeenCalledTimes(5);
  });

  it('9. expires never-revisited IN_PROGRESS sessions past deadline + grace so their evidence is cleaned up', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-28T12:00:00.000Z'));
    try {
      prisma.$queryRawUnsafe.mockResolvedValue([{ key: 'test_reconciliation_lease' }]);
      prisma.aiInterviewSession.findMany.mockResolvedValue([]);
      prisma.aiInterviewSession.updateMany.mockResolvedValue({ count: 2 });

      await scheduler.runReconciliationOnce();

      expect(prisma.aiInterviewSession.updateMany).toHaveBeenCalledWith({
        where: {
          status: AiInterviewSessionStatus.IN_PROGRESS,
          deadlineAt: { lte: new Date('2026-10-28T11:59:30.000Z') },
        },
        data: { status: AiInterviewSessionStatus.EXPIRED, completedAt: expect.any(Date) },
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
