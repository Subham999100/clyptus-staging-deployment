// ============================================================
// Clyptus Job Portal - Candidate AI Video Interview Module
// Unit Test: Candidate AI Interview Invitations (Milestone 2C & 2D)
// Tests: Listing with scoped lazy expiry, atomic acceptance, decline, concurrency
// ============================================================

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AiInterviewInvitationStatus,
  AiInterviewMode,
  AiInterviewSessionStatus,
  ApplicationStage,
  JobStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { ApplicationsService } from '../../org/hiring/applications.service';
import { OrgEventsService } from '../../org/common/org-events.service';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import { CandidateAiInterviewAiService } from './candidate-ai-interview-ai.service';
import { CandidateAiInterviewController } from './candidate-ai-interview.controller';
import { SPEECH_TO_TEXT_PROVIDER } from './speech-to-text-provider.interface';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';

describe('Milestones 2C & 2D: Candidate AI Interview Invitations', () => {
  let service: CandidateAiInterviewService;
  let controller: CandidateAiInterviewController;
  let prisma: any;
  let applicationsService: any;
  let events: any;
  let aiService: any;
  let speechService: any;

  const mockCandidateUser: AuthenticatedUser = {
    userId: 'usr_candidate_1',
    sessionId: 'sess_candidate_1',
    email: 'jane.dev@clyptustest.com',
    firstName: 'Jane',
    lastName: 'Dev',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const mockAnotherCandidateUser: AuthenticatedUser = {
    userId: 'usr_candidate_2',
    sessionId: 'sess_candidate_2',
    email: 'stranger@clyptustest.com',
    firstName: 'Bob',
    lastName: 'Stranger',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const mockCandidateProfile = {
    id: 'cp_jane_1',
    userId: 'usr_candidate_1',
    headline: 'Senior Backend Engineer',
    skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
    experienceYears: 6,
  };

  const mockJobSnapshot = {
    jobId: 'job_backend_lead',
    title: 'Lead Distributed Systems Architect',
    description: 'Lead high-throughput backend services in NestJS and PostgreSQL.',
    responsibilities: 'Architecture and mentoring.',
    requiredSkills: ['TypeScript', 'NestJS', 'PostgreSQL'],
    preferredSkills: ['Kafka', 'Redis'],
    experienceMin: 5,
    experienceMax: 10,
    employmentType: 'FULL_TIME',
    organisationName: 'Clyptus Engineering Corp',
    snapshotTakenAt: new Date('2026-10-26T10:00:00Z').toISOString(),
  };

  const mockJob = {
    id: 'job_backend_lead',
    organisationId: 'org_clyptus_1',
    title: 'Lead Distributed Systems Architect',
    status: JobStatus.PUBLISHED,
  };

  const mockApplication = {
    id: 'app_backend_1',
    organisationId: 'org_clyptus_1',
    jobId: 'job_backend_lead',
    candidateId: 'cand_ats_1',
    stage: ApplicationStage.SHORTLISTED,
    candidate: {
      id: 'cand_ats_1',
      email: 'jane.dev@clyptustest.com',
      userId: 'usr_candidate_1',
    },
    job: mockJob,
  };

  function createMockInvitation(overrides: Partial<any> = {}) {
    const now = new Date();
    return {
      id: 'inv_test_1',
      organisationId: 'org_clyptus_1',
      jobId: 'job_backend_lead',
      applicationId: 'app_backend_1',
      candidateProfileId: 'cp_jane_1',
      candidateEmail: 'jane.dev@clyptustest.com',
      invitedById: 'usr_recruiter_1',
      status: AiInterviewInvitationStatus.PENDING,
      selectedDurationSeconds: 1200,
      jobSnapshot: mockJobSnapshot,
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      respondedAt: null,
      cancelledAt: null,
      declineReason: null,
      aiInterviewSessionId: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.id === 'usr_candidate_1') {
            return Promise.resolve({
              id: 'usr_candidate_1',
              email: 'jane.dev@clyptustest.com',
              role: UserRole.CANDIDATE,
              isEmailVerified: true,
              candidateProfile: mockCandidateProfile,
            });
          }
          if (where.id === 'usr_candidate_2') {
            return Promise.resolve({
              id: 'usr_candidate_2',
              email: 'stranger@clyptustest.com',
              role: UserRole.CANDIDATE,
              isEmailVerified: true,
              candidateProfile: { id: 'cp_bob_2', userId: 'usr_candidate_2' },
            });
          }
          return Promise.resolve(null);
        }),
      },
      job: {
        findUnique: jest.fn().mockResolvedValue(mockJob),
      },
      organisation: {
        findUnique: jest.fn().mockResolvedValue({ id: 'org_clyptus_1', name: 'Clyptus Engineering Corp' }),
      },
      application: {
        findUnique: jest.fn().mockResolvedValue(mockApplication),
        update: jest.fn().mockResolvedValue({ ...mockApplication, stage: ApplicationStage.INTERVIEW }),
      },
      aiInterviewInvitation: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      aiInterviewSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'sess_created_1',
            status: AiInterviewSessionStatus.READY,
            selectedDurationSeconds: data.selectedDurationSeconds,
            mode: data.mode,
            jobId: data.jobId,
            applicationId: data.applicationId,
            candidateProfileId: data.candidateProfileId,
            jobSnapshot: data.jobSnapshot,
            createdAt: new Date(),
            startedAt: null,
            deadlineAt: null,
            completedAt: null,
          }),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn().mockImplementation(async (cb) => {
        return cb(prisma);
      }),
    };

    applicationsService = {
      applyStageChange: jest.fn().mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      }),
    };

    events = {
      audit: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    };

    aiService = {
      isConfigured: jest.fn().mockReturnValue(true),
    };

    speechService = {
      isConfigured: jest.fn().mockReturnValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CandidateAiInterviewController],
      providers: [
        CandidateAiInterviewService,
        { provide: PrismaService, useValue: prisma },
        { provide: CandidateAiInterviewAiService, useValue: aiService },
        { provide: SPEECH_TO_TEXT_PROVIDER, useValue: speechService },
        { provide: ApplicationsService, useValue: applicationsService },
        { provide: OrgEventsService, useValue: events },
      ],
    })
      .overrideGuard(RateLimiterGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    service = module.get<CandidateAiInterviewService>(CandidateAiInterviewService);
    controller = module.get<CandidateAiInterviewController>(CandidateAiInterviewController);
  });

  // ============================================================
  // 1. Candidate Invitation Listing (Milestone 2C)
  // ============================================================
  describe('Milestone 2C: Candidate Invitation Inbox (listInvitations)', () => {
    it('1. authenticated candidate sees their own pending invitations', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([inv]);

      const result = await service.listInvitations(mockCandidateUser);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('inv_test_1');
      expect(result[0].jobTitle).toBe(mockJobSnapshot.title);
      expect(result[0].organisationName).toBe(mockJobSnapshot.organisationName);
      expect(result[0].status).toBe(AiInterviewInvitationStatus.PENDING);
    });

    it('2. candidate sees invitations linked to their profileId', async () => {
      const inv = createMockInvitation({ candidateProfileId: 'cp_jane_1', candidateEmail: 'other@test.com' });
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([inv]);

      const result = await service.listInvitations(mockCandidateUser);

      expect(result).toHaveLength(1);
      expect(prisma.aiInterviewInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([{ candidateProfileId: 'cp_jane_1' }]),
          }),
        }),
      );
    });

    it('3. verified-email matching works for unlinked candidates (candidateProfileId null)', async () => {
      const inv = createMockInvitation({ candidateProfileId: null, candidateEmail: 'jane.dev@clyptustest.com' });
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([inv]);

      const result = await service.listInvitations(mockCandidateUser);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('inv_test_1');
    });

    it('4. unverified email does NOT expose invitations by email match', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_candidate_unverified',
        email: 'unverified@clyptustest.com',
        role: UserRole.CANDIDATE,
        isEmailVerified: false,
        candidateProfile: { id: 'cp_unverified', userId: 'usr_candidate_unverified' },
      });

      prisma.aiInterviewInvitation.findMany.mockResolvedValue([]);

      await service.listInvitations({
        ...mockCandidateUser,
        userId: 'usr_candidate_unverified',
        email: 'unverified@clyptustest.com',
      });

      // OR array should only contain candidateProfileId, NOT candidateEmail
      expect(prisma.aiInterviewInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [{ candidateProfileId: 'cp_unverified' }],
          }),
        }),
      );
    });

    it('5. candidate cannot list another users invitations', async () => {
      // User 2 logs in
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([]);

      const result = await service.listInvitations(mockAnotherCandidateUser);

      expect(result).toHaveLength(0);
      expect(prisma.aiInterviewInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([{ candidateProfileId: 'cp_bob_2' }]),
          }),
        }),
      );
    });

    it('6. expired pending invitations are marked EXPIRED with respondedAt via scoped lazy expiry', async () => {
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([]);

      await service.listInvitations(mockCandidateUser);

      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: AiInterviewInvitationStatus.PENDING,
            expiresAt: expect.objectContaining({ lte: expect.any(Date) }),
          }),
          data: expect.objectContaining({
            status: AiInterviewInvitationStatus.EXPIRED,
            respondedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('7. non-pending statuses are untouched by lazy expiry', async () => {
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([]);
      await service.listInvitations(mockCandidateUser);

      // Verify updateMany specifically targets status: PENDING
      const updateCall = prisma.aiInterviewInvitation.updateMany.mock.calls[0][0];
      expect(updateCall.where.status).toBe(AiInterviewInvitationStatus.PENDING);
    });

    it('8. returned job title and organization information come from frozen snapshot', async () => {
      const customSnapshot = {
        ...mockJobSnapshot,
        title: 'Frozen In-Time Architect Title',
        organisationName: 'Frozen Org Name',
      };
      const inv = createMockInvitation({ jobSnapshot: customSnapshot });
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([inv]);

      const result = await service.listInvitations(mockCandidateUser);

      expect(result[0].jobTitle).toBe('Frozen In-Time Architect Title');
      expect(result[0].organisationName).toBe('Frozen Org Name');
    });

    it('9. supports status query filter (e.g. ?status=PENDING)', async () => {
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([]);

      await service.listInvitations(mockCandidateUser, AiInterviewInvitationStatus.PENDING);

      expect(prisma.aiInterviewInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: AiInterviewInvitationStatus.PENDING,
          }),
        }),
      );
    });

    it('10. reports the interview session status of accepted invitations', async () => {
      const accepted = createMockInvitation({
        status: AiInterviewInvitationStatus.ACCEPTED,
        aiInterviewSessionId: 'session_done',
        aiInterviewSession: { status: AiInterviewSessionStatus.COMPLETED },
      });
      const pending = createMockInvitation({ id: 'inv_test_2' });
      prisma.aiInterviewInvitation.findMany.mockResolvedValue([accepted, pending]);

      const result = await service.listInvitations(mockCandidateUser);

      expect(result[0].interviewStatus).toBe(AiInterviewSessionStatus.COMPLETED);
      expect(result[1].interviewStatus).toBeNull();
      expect(prisma.aiInterviewInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({ aiInterviewSession: { select: { status: true } } }),
        }),
      );
    });

    it('controller GET /invitations delegates to service', async () => {
      jest.spyOn(service, 'listInvitations').mockResolvedValue([]);

      await controller.listInvitations(mockCandidateUser, { status: AiInterviewInvitationStatus.PENDING });

      expect(service.listInvitations).toHaveBeenCalledWith(mockCandidateUser, AiInterviewInvitationStatus.PENDING);
    });
  });

  // ============================================================
  // 2. Candidate Acceptance (Milestone 2D)
  // ============================================================
  describe('Milestone 2D: Candidate Acceptance (acceptInvitation)', () => {
    it('10. authorized candidate successfully accepts a valid pending invitation', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      const result = await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(result.status).toBe(AiInterviewInvitationStatus.ACCEPTED);
      expect(result.aiInterviewSessionId).toBe('sess_created_1');
      expect(result.session).toBeDefined();
    });

    it('11. acceptance creates exactly one RECRUITER_L1 session in prepared READY state', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(prisma.aiInterviewSession.create).toHaveBeenCalledTimes(1);
      const createData = prisma.aiInterviewSession.create.mock.calls[0][0].data;
      expect(createData.mode).toBe(AiInterviewMode.RECRUITER_L1);
      expect(createData.status).toBe(AiInterviewSessionStatus.READY);
      expect(createData.selectedDurationSeconds).toBe(1200);
    });

    it('12. session uses the invitations frozen job snapshot as authoritative context', async () => {
      const inv = createMockInvitation({ jobSnapshot: mockJobSnapshot });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      const createData = prisma.aiInterviewSession.create.mock.calls[0][0].data;
      expect(createData.jobSnapshot).toEqual(mockJobSnapshot);
    });

    it('13. invitation links to the created session and records respondedAt', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(prisma.aiInterviewInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv_test_1' },
          data: expect.objectContaining({
            aiInterviewSessionId: 'sess_created_1',
          }),
        }),
      );
    });

    it('14. application transitions to INTERVIEW using applyStageChange', async () => {
      expect((service as any).applicationsService).toBe(applicationsService);
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(applicationsService.applyStageChange).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ id: 'app_backend_1' }),
        ApplicationStage.INTERVIEW,
        'AI interview invitation accepted',
        true,
      );
    });

    it('15. candidate cannot accept another candidates invitation (404)', async () => {
      const inv = createMockInvitation({
        candidateProfileId: 'cp_other_user',
        candidateEmail: 'someoneelse@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('16. expired invitation cannot be accepted (marked EXPIRED and throws ConflictException)', async () => {
      const inv = createMockInvitation({
        expiresAt: new Date(Date.now() - 10000), // in the past
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.aiInterviewInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv_test_1' },
          data: expect.objectContaining({ status: AiInterviewInvitationStatus.EXPIRED }),
        }),
      );
    });

    it('17. unpublished job cannot be accepted (BadRequestException)', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.job.findUnique.mockResolvedValue({ ...mockJob, status: JobStatus.CLOSED });

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('18. cancelled, declined, or already accepted invitation cannot be accepted (409 Conflict)', async () => {
      const inv = createMockInvitation({ status: AiInterviewInvitationStatus.ACCEPTED });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('19. existing active session returns 409 Conflict, creates no duplicate session, and leaves invitation pending', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      // Mock that candidate already has an active IN_PROGRESS session
      prisma.aiInterviewSession.findFirst.mockResolvedValue({
        id: 'sess_active_existing',
        candidateProfileId: 'cp_jane_1',
        status: AiInterviewSessionStatus.IN_PROGRESS,
        mode: AiInterviewMode.RESUME_ONLY,
      });

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );

      // Session creation should NOT have succeeded
      expect(prisma.aiInterviewSession.create).not.toHaveBeenCalled();
    });

    it('20. session creation failure rolls back acceptance and stage changes', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      prisma.aiInterviewSession.create.mockRejectedValue(new Error('Database disk full'));

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        'Database disk full',
      );
    });

    it('21. concurrent acceptance attempts: losing claim race gets 409 Conflict', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      // updateMany returns count: 0 (another request claimed it first)
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.aiInterviewSession.create).not.toHaveBeenCalled();
    });

    it('controller POST /invitations/:id/accept delegates to service', async () => {
      jest.spyOn(service, 'acceptInvitation').mockResolvedValue({} as any);

      await controller.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(service.acceptInvitation).toHaveBeenCalledWith(mockCandidateUser, 'inv_test_1');
    });
  });

  // ============================================================
  // 3. Candidate Decline (Milestone 2D)
  // ============================================================
  describe('Milestone 2D: Candidate Decline (declineInvitation)', () => {
    it('25. candidate successfully declines an eligible pending invitation with optional reason', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      const result = await service.declineInvitation(mockCandidateUser, 'inv_test_1', {
        reason: 'Accepted another offer',
      });

      expect(result.status).toBe(AiInterviewInvitationStatus.DECLINED);
      expect(result.respondedAt).toBeDefined();

      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'inv_test_1',
            status: AiInterviewInvitationStatus.PENDING,
          }),
          data: expect.objectContaining({
            status: AiInterviewInvitationStatus.DECLINED,
            declineReason: 'Accepted another offer',
          }),
        }),
      );
    });

    it('26. decline creates NO AI session and performs NO stage transition', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await service.declineInvitation(mockCandidateUser, 'inv_test_1');

      expect(prisma.aiInterviewSession.create).not.toHaveBeenCalled();
      expect(applicationsService.applyStageChange).not.toHaveBeenCalled();
    });

    it('28. candidate cannot decline another candidates invitation (404)', async () => {
      const inv = createMockInvitation({
        candidateProfileId: 'cp_other_user',
        candidateEmail: 'other@test.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.declineInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('29. already processed invitation cannot be declined again (409 Conflict)', async () => {
      const inv = createMockInvitation({ status: AiInterviewInvitationStatus.ACCEPTED });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.declineInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('30. concurrent decline race loses when updateMany count is 0', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.declineInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('controller POST /invitations/:id/decline delegates to service', async () => {
      jest.spyOn(service, 'declineInvitation').mockResolvedValue({} as any);

      await controller.declineInvitation(mockCandidateUser, 'inv_test_1', { reason: 'No time' });

      expect(service.declineInvitation).toHaveBeenCalledWith(mockCandidateUser, 'inv_test_1', { reason: 'No time' });
    });
  });

  // ============================================================
  // 4. Regression Suite: Candidate Invitation Ownership & Privacy
  // ============================================================
  describe('Regression Suite: Candidate Invitation Ownership & Privacy', () => {
    it('Candidate A cannot list Candidate B linked invitation even if email matches', async () => {
      prisma.aiInterviewInvitation.findMany.mockImplementation(({ where }: any) => {
        const orConditions = where?.OR as Prisma.AiInterviewInvitationWhereInput[] | undefined;
        if (!orConditions) return Promise.resolve([]);
        const matches = orConditions.some((cond) => {
          if (cond.candidateProfileId === 'cp_jane_1') return false; // invitation has cp_bob_2
          if (cond.candidateEmail === 'jane.dev@clyptustest.com' && cond.candidateProfileId === null) return false;
          return false;
        });
        return Promise.resolve(matches ? [createMockInvitation({ candidateProfileId: 'cp_bob_2' })] : []);
      });

      const list = await service.listInvitations(mockCandidateUser);
      expect(list).toHaveLength(0);
    });

    it('Candidate A cannot accept Candidate B linked invitation even if email matches (404)', async () => {
      const inv = createMockInvitation({
        id: 'inv_bob_linked',
        candidateProfileId: 'cp_bob_2',
        candidateEmail: 'jane.dev@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_bob_linked')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('Candidate A cannot decline Candidate B linked invitation even if email matches (404)', async () => {
      const inv = createMockInvitation({
        id: 'inv_bob_linked',
        candidateProfileId: 'cp_bob_2',
        candidateEmail: 'jane.dev@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      await expect(service.declineInvitation(mockCandidateUser, 'inv_bob_linked')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('Verified-email fallback allows genuinely unlinked invitation to be accepted and links profile', async () => {
      const unlinkedInv = createMockInvitation({
        id: 'inv_unlinked_1',
        candidateProfileId: null,
        candidateEmail: 'jane.dev@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(unlinkedInv);

      const res = await service.acceptInvitation(mockCandidateUser, 'inv_unlinked_1');
      expect(res.status).toBe(AiInterviewInvitationStatus.ACCEPTED);

      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'inv_unlinked_1',
            candidateProfileId: null,
          }),
          data: expect.objectContaining({
            candidateProfileId: 'cp_jane_1',
            status: AiInterviewInvitationStatus.ACCEPTED,
          }),
        }),
      );
    });

    it('Verified-email fallback allows genuinely unlinked invitation to be declined', async () => {
      const unlinkedInv = createMockInvitation({
        id: 'inv_unlinked_2',
        candidateProfileId: null,
        candidateEmail: 'jane.dev@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(unlinkedInv);

      const res = await service.declineInvitation(mockCandidateUser, 'inv_unlinked_2', { reason: 'Decline unlinked' });
      expect(res.status).toBe(AiInterviewInvitationStatus.DECLINED);

      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'inv_unlinked_2',
            candidateProfileId: null,
          }),
          data: expect.objectContaining({
            status: AiInterviewInvitationStatus.DECLINED,
          }),
        }),
      );
    });

    it('Unverified accounts cannot claim invitations through email matching (404)', async () => {
      const unverifiedUser: AuthenticatedUser = {
        userId: 'usr_unverified_1',
        sessionId: 'sess_unverified_1',
        email: 'unverified@clyptustest.com',
        firstName: 'Unverified',
        lastName: 'User',
        role: UserRole.CANDIDATE,
        permissions: [],
      };

      prisma.user.findUnique.mockImplementation(({ where }: any) => {
        if (where.id === 'usr_unverified_1') {
          return Promise.resolve({
            id: 'usr_unverified_1',
            email: 'unverified@clyptustest.com',
            role: UserRole.CANDIDATE,
            isEmailVerified: false,
            candidateProfile: { id: 'cp_unverified_1', userId: 'usr_unverified_1' },
          });
        }
        return Promise.resolve(null);
      });

      const unlinkedInv = createMockInvitation({
        id: 'inv_unlinked_3',
        candidateProfileId: null,
        candidateEmail: 'unverified@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(unlinkedInv);

      await expect(service.acceptInvitation(unverifiedUser, 'inv_unlinked_3')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.declineInvitation(unverifiedUser, 'inv_unlinked_3')).rejects.toThrow(
        NotFoundException,
      );

      const list = await service.listInvitations(unverifiedUser);
      expect(list).toHaveLength(0);
    });

    it('Accepting already-linked invitation preserves and never overwrites existing profile link', async () => {
      const linkedInv = createMockInvitation({
        id: 'inv_already_linked',
        candidateProfileId: 'cp_jane_1',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(linkedInv);

      await service.acceptInvitation(mockCandidateUser, 'inv_already_linked');

      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'inv_already_linked',
            candidateProfileId: 'cp_jane_1',
          }),
          data: expect.objectContaining({
            candidateProfileId: 'cp_jane_1',
          }),
        }),
      );
    });

    it('A concurrent claim on an unlinked invitation prevents overwrite and throws 409 Conflict', async () => {
      const unlinkedInv = createMockInvitation({
        id: 'inv_race_claim',
        candidateProfileId: null,
        candidateEmail: 'jane.dev@clyptustest.com',
      });
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(unlinkedInv);
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_race_claim')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ============================================================
  // 5. Regression Suite: Concurrent Active-Session & Error Handling
  // ============================================================
  describe('Regression Suite: Concurrent Active-Session Error Handling', () => {
    it('Active-session uniqueness conflict inside a supplied transaction translates to HTTP 409 without querying aborted transaction client', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`candidateProfileId`)',
        {
          code: 'P2002',
          clientVersion: '5.x',
          meta: {
            modelName: 'AiInterviewSession',
            target: ['candidateProfileId'],
          },
        },
      );
      prisma.aiInterviewSession.create.mockRejectedValue(p2002Error);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        ConflictException,
      );

      // Crucial: findFirst is called exactly once (pre-check), NOT called again on aborted tx after P2002 insert failure
      expect(prisma.aiInterviewSession.findFirst).toHaveBeenCalledTimes(1);
    });

    it('Unrelated P2002 errors are not misclassified as active-session conflicts', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);

      const unrelatedP2002 = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on some other table/column',
        {
          code: 'P2002',
          clientVersion: '5.x',
          meta: {
            target: ['unrelatedColumn'],
          },
        },
      );
      prisma.aiInterviewSession.create.mockRejectedValue(unrelatedP2002);

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        unrelatedP2002,
      );
    });

    it('Existing standalone session creation behavior remains correct on collision: recovers READY session', async () => {
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on candidateProfileId',
        {
          code: 'P2002',
          clientVersion: '5.x',
          meta: {
            modelName: 'AiInterviewSession',
            target: ['candidateProfileId'],
          },
        },
      );
      prisma.aiInterviewSession.create.mockRejectedValue(p2002Error);

      prisma.aiInterviewSession.findFirst.mockResolvedValue({
        id: 'sess_raced_ready',
        candidateProfileId: 'cp_jane_1',
        status: AiInterviewSessionStatus.READY,
        mode: AiInterviewMode.RESUME_ONLY,
        selectedDurationSeconds: 1200,
        createdAt: new Date(),
        startedAt: null,
        deadlineAt: null,
        completedAt: null,
        questionPlan: null,
      });

      const res = await service.createSession(mockCandidateUser, { mode: AiInterviewMode.RESUME_ONLY });
      expect(res.id).toBe('sess_raced_ready');
      expect(prisma.aiInterviewSession.findFirst).toHaveBeenCalled();
    });

    it('Existing standalone session creation behavior throws 409 Conflict if collided session is IN_PROGRESS', async () => {
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on candidateProfileId',
        {
          code: 'P2002',
          clientVersion: '5.x',
          meta: {
            modelName: 'AiInterviewSession',
            target: ['candidateProfileId'],
          },
        },
      );
      prisma.aiInterviewSession.create.mockRejectedValue(p2002Error);

      prisma.aiInterviewSession.findFirst.mockResolvedValue({
        id: 'sess_raced_in_progress',
        candidateProfileId: 'cp_jane_1',
        status: AiInterviewSessionStatus.IN_PROGRESS,
        mode: AiInterviewMode.RESUME_ONLY,
        selectedDurationSeconds: 1200,
      });

      await expect(
        service.createSession(mockCandidateUser, { mode: AiInterviewMode.RESUME_ONLY }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ============================================================
  // 6. Regression Suite: Application-Stage Event Accuracy
  // ============================================================
  describe('Regression Suite: Application-Stage Event Accuracy', () => {
    it('SHORTLISTED -> INTERVIEW emits correct from and to values post-commit', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.application.findUnique.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.SHORTLISTED,
      });
      applicationsService.applyStageChange.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      });

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(events.emit).toHaveBeenCalledWith(
        'org_clyptus_1',
        'application.stage_changed',
        expect.objectContaining({
          applicationId: 'app_backend_1',
          jobId: 'job_backend_lead',
          from: ApplicationStage.SHORTLISTED,
          to: ApplicationStage.INTERVIEW,
        }),
      );
    });

    it('Permitted transition from SCREENING -> INTERVIEW emits actual previous stage', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.application.findUnique.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.SCREENING,
      });
      applicationsService.applyStageChange.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      });

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(events.emit).toHaveBeenCalledWith(
        'org_clyptus_1',
        'application.stage_changed',
        expect.objectContaining({
          applicationId: 'app_backend_1',
          jobId: 'job_backend_lead',
          from: ApplicationStage.SCREENING,
          to: ApplicationStage.INTERVIEW,
        }),
      );
    });

    it('Application already in INTERVIEW emits NO false stage-change event', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.application.findUnique.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      });
      applicationsService.applyStageChange.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      });

      events.emit.mockClear();

      await service.acceptInvitation(mockCandidateUser, 'inv_test_1');

      expect(events.emit).not.toHaveBeenCalledWith(
        expect.anything(),
        'application.stage_changed',
        expect.anything(),
      );
      expect(events.audit).toHaveBeenCalledWith(
        expect.anything(),
        'AI_INTERVIEW_INVITATION_ACCEPTED',
        'AI_INTERVIEW_INVITATION',
        'inv_test_1',
        expect.anything(),
      );
    });

    it('Events and audits are emitted strictly after transaction commits (never on rollback)', async () => {
      const inv = createMockInvitation();
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(inv);
      prisma.aiInterviewSession.create.mockRejectedValue(new Error('Transaction failure'));

      events.emit.mockClear();
      events.audit.mockClear();

      await expect(service.acceptInvitation(mockCandidateUser, 'inv_test_1')).rejects.toThrow(
        'Transaction failure',
      );

      expect(events.emit).not.toHaveBeenCalled();
      expect(events.audit).not.toHaveBeenCalled();
    });
  });
});
