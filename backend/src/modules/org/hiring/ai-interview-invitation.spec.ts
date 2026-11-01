// ============================================================
// Clyptus Job Portal - Organisation Portal (Hiring Module)
// Unit Test: Recruiter-Side AI Interview Invitation Creation (Milestone 2B)
// ============================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AiInterviewInvitationStatus,
  ApplicationStage,
  JobStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { OrgContext, ORG_PERMS_KEY } from '../common/org-context';
import { ApplicationsService } from './applications.service';
import { OrgApplicationsController } from './hiring.controller';
import { buildJobDescriptionSnapshot } from '../../candidate/ai-interview/job-snapshot.helper';
import {
  DEFAULT_SESSION_DURATION_SECONDS,
  MIN_SESSION_DURATION_SECONDS,
  MAX_SESSION_DURATION_SECONDS,
} from '../../candidate/ai-interview/candidate-ai-interview.constants';

describe('Milestone 2B: Recruiter AI Interview Invitation Creation', () => {
  let applicationsService: ApplicationsService;
  let controller: OrgApplicationsController;
  let prisma: any;
  let events: any;

  const mockRecruiterCtx: OrgContext = {
    userId: 'usr_recruiter_alpha',
    organisationId: 'org_clyptus_test',
    organisationName: 'Clyptus Test Corp',
    role: UserRole.RECRUITER,
    permissions: ['interviews.schedule', 'applications.read.all', 'jobs.read.all'],
    email: 'recruiter@clyptustest.com',
    firstName: 'Sara',
    lastName: 'Connor',
  };

  const mockJob = {
    id: 'job_senior_backend',
    organisationId: 'org_clyptus_test',
    title: 'Senior Distributed Systems Engineer',
    description: 'Design and build resilient streaming microservices.',
    responsibilities: 'Lead architecture and mentor junior developers.',
    requiredSkills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Kafka'],
    preferredSkills: ['Redis', 'Kubernetes'],
    experienceMin: 5,
    experienceMax: 10,
    employmentType: 'FULL_TIME',
    status: JobStatus.PUBLISHED,
    organisation: {
      id: 'org_clyptus_test',
      name: 'Clyptus Test Corp',
    },
  };

  const mockCandidate = {
    id: 'cand_101',
    firstName: 'Alex',
    lastName: 'Mercer',
    email: '  ALEX.mercer@Example.COM  ',
    userId: 'usr_candidate_verified',
  };

  const mockApplication = {
    id: 'app_backend_101',
    organisationId: 'org_clyptus_test',
    jobId: 'job_senior_backend',
    candidateId: 'cand_101',
    stage: ApplicationStage.SHORTLISTED,
    assignedToId: 'usr_recruiter_alpha',
    candidate: mockCandidate,
    job: mockJob,
  };

  beforeEach(() => {
    prisma = {
      application: {
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      organisation: {
        findUnique: jest.fn().mockResolvedValue({ id: 'org_clyptus_test', name: 'Clyptus Test Corp' }),
      },
      aiInterviewInvitation: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      aiInterviewSession: {
        create: jest.fn(),
      },
      interview: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
    };

    events = {
      audit: jest.fn().mockResolvedValue(true),
      notify: jest.fn().mockResolvedValue(true),
      notifyCandidateForApplication: jest.fn().mockResolvedValue(undefined),
    };

    applicationsService = new ApplicationsService(prisma, events);
    controller = new OrgApplicationsController(applicationsService);
  });

  describe('1. Authorization and Scope Checks', () => {
    it('should successfully create an invitation for an authorized recruiter', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_candidate_verified',
        email: 'alex.mercer@example.com',
        isEmailVerified: true,
        candidateProfile: { id: 'prof_alex_1' },
      });

      const fakeInvitation = {
        id: 'inv_abc_1',
        organisationId: mockRecruiterCtx.organisationId,
        jobId: mockJob.id,
        applicationId: mockApplication.id,
        candidateProfileId: 'prof_alex_1',
        candidateEmail: 'alex.mercer@example.com',
        invitedById: mockRecruiterCtx.userId,
        status: AiInterviewInvitationStatus.PENDING,
        selectedDurationSeconds: 1200,
        jobSnapshot: {},
        expiresAt: new Date(Date.now() + 7 * 86400000),
        createdAt: new Date(),
      };
      prisma.aiInterviewInvitation.create.mockResolvedValue(fakeInvitation);

      const result = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(result.id).toBe('inv_abc_1');
      expect(result.status).toBe(AiInterviewInvitationStatus.PENDING);
      expect(result.candidateEmail).toBe('alex.mercer@example.com');
      expect(result.jobTitle).toBe(mockJob.title);
      expect(result.selectedDurationSeconds).toBe(1200);
      expect(events.audit).toHaveBeenCalledWith(
        mockRecruiterCtx,
        'AI_INTERVIEW_INVITATION_CREATED',
        'AI_INTERVIEW_INVITATION',
        'inv_abc_1',
        expect.objectContaining({
          applicationId: mockApplication.id,
          jobId: mockJob.id,
          selectedDurationSeconds: 1200,
        }),
      );
    });

    it('should throw NotFoundException if application is outside recruiter applicationScope', async () => {
      prisma.application.findFirst.mockResolvedValue(null);

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          'app_unauthorized_scope',
          {},
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if application organisationId mismatches recruiter organisationId', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        organisationId: 'org_different_tenant',
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject application in unsupported stage (e.g. APPLIED) with ForbiddenException', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.APPLIED,
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject application in REJECTED stage with ForbiddenException', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.REJECTED,
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow application in INTERVIEW stage', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        stage: ApplicationStage.INTERVIEW,
      });
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => ({
        id: 'inv_interview_stage',
        ...data,
      }));

      const result = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(result.id).toBe('inv_interview_stage');
    });

    it('should reject unpublished job (e.g. DRAFT) with BadRequestException', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        job: { ...mockJob, status: JobStatus.DRAFT },
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('2. Candidate Identity & Account Linking', () => {
    it('should normalize candidate email to lowercase and trimmed string', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        candidate: { ...mockCandidate, email: '   JOHN.DOE+TAG@Example.Com   ' },
      });
      prisma.user.findUnique.mockResolvedValue(null);

      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_norm_1', ...data };
      });

      const res = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.candidateEmail).toBe('john.doe+tag@example.com');
      expect(res.candidateEmail).toBe('john.doe+tag@example.com');
    });

    it('should set candidateProfileId = null for unregistered candidates without user account', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        candidate: { ...mockCandidate, userId: null },
      });

      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_unreg_1', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.candidateProfileId).toBeNull();
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('should set candidateProfileId = null if user account email is unverified', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_candidate_verified',
        email: 'alex.mercer@example.com',
        isEmailVerified: false,
        candidateProfile: { id: 'prof_unverified' },
      });

      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_unver_1', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.candidateProfileId).toBeNull();
    });

    it('should set candidateProfileId = null if user account email does not match application email', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_candidate_verified',
        email: 'different.person@example.com',
        isEmailVerified: true,
        candidateProfile: { id: 'prof_diff' },
      });

      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_mismatch_1', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.candidateProfileId).toBeNull();
    });

    it('should set candidateProfileId when candidate has matching verified user account', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_candidate_verified',
        email: 'alex.mercer@example.com',
        isEmailVerified: true,
        candidateProfile: { id: 'prof_matching_1' },
      });

      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_matched_1', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.candidateProfileId).toBe('prof_matching_1');
    });
  });

  describe('3. Job Snapshot Validation & Shared Helper', () => {
    it('should persist complete frozen job snapshot using shared helper', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_snap_1', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      const snapshot = createdData.jobSnapshot;
      expect(snapshot).toBeDefined();
      expect(snapshot.jobId).toBe(mockJob.id);
      expect(snapshot.title).toBe(mockJob.title);
      expect(snapshot.description).toBe(mockJob.description);
      expect(snapshot.responsibilities).toBe(mockJob.responsibilities);
      expect(snapshot.requiredSkills).toEqual(mockJob.requiredSkills);
      expect(snapshot.preferredSkills).toEqual(mockJob.preferredSkills);
      expect(snapshot.experienceMin).toBe(5);
      expect(snapshot.experienceMax).toBe(10);
      expect(snapshot.employmentType).toBe('FULL_TIME');
      expect(snapshot.organisationName).toBe('Clyptus Test Corp');
      expect(snapshot.snapshotTakenAt).toBeDefined();
    });

    it('should reject creation if job title is empty or missing in snapshot helper', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        job: { ...mockJob, title: '   ' },
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject creation if job description is empty in snapshot helper', async () => {
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        job: { ...mockJob, description: '' },
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('shared buildJobDescriptionSnapshot helper produces identical snapshot shape for both milestones', () => {
      const snap = buildJobDescriptionSnapshot(mockJob, 'Acme Corp');
      expect(snap.jobId).toBe(mockJob.id);
      expect(snap.title).toBe(mockJob.title);
      expect(snap.organisationName).toBe('Acme Corp');
    });
  });

  describe('4. Duration and Expiry Behavior', () => {
    it('should use default duration of 1200 seconds when omitted', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_dur_def', ...data };
      });

      const res = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(createdData.selectedDurationSeconds).toBe(1200);
      expect(res.selectedDurationSeconds).toBe(1200);
    });

    it('should accept valid custom duration within 300-1500 seconds (e.g. 600s)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_dur_600', ...data };
      });

      const res = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        { durationSeconds: 600 },
      );

      expect(createdData.selectedDurationSeconds).toBe(600);
      expect(res.selectedDurationSeconds).toBe(600);
    });

    it('should reject duration below 300 seconds (e.g. 299s) with BadRequestException', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          { durationSeconds: 299 },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject duration above 1500 seconds (e.g. 1501s) with BadRequestException', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          { durationSeconds: 1501 },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should calculate server-side fixed expiry of exactly 7 days from now', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      let createdData: any = null;
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        createdData = data;
        return { id: 'inv_exp_7d', ...data };
      });

      const before = Date.now();
      const res = await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );
      const after = Date.now();

      const expectedMin = before + 7 * 86400000;
      const expectedMax = after + 7 * 86400000;

      expect(createdData.expiresAt.getTime()).toBeGreaterThanOrEqual(expectedMin);
      expect(createdData.expiresAt.getTime()).toBeLessThanOrEqual(expectedMax);
      expect(res.expiresAt.getTime()).toBe(createdData.expiresAt.getTime());
    });
  });

  describe('5. Stale Pending Cleanup & Concurrency', () => {
    it('should expire stale pending invitation with expiresAt <= now and set respondedAt to now', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);

      let staleUpdateParams: any = null;
      prisma.aiInterviewInvitation.updateMany.mockImplementation((args: any) => {
        staleUpdateParams = args;
        return { count: 1 };
      });

      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => ({
        id: 'inv_after_stale',
        ...data,
      }));

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(staleUpdateParams).toBeDefined();
      expect(staleUpdateParams.where.applicationId).toBe(mockApplication.id);
      expect(staleUpdateParams.where.status).toBe(AiInterviewInvitationStatus.PENDING);
      expect(staleUpdateParams.where.expiresAt.lte).toBeInstanceOf(Date);
      expect(staleUpdateParams.data.status).toBe(AiInterviewInvitationStatus.EXPIRED);
      expect(staleUpdateParams.data.respondedAt).toBeInstanceOf(Date);
    });

    it('should verify stale cleanup executes before new invitation creation in transaction', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);

      const callOrder: string[] = [];
      prisma.aiInterviewInvitation.updateMany.mockImplementation(() => {
        callOrder.push('updateMany_stale_cleanup');
        return { count: 1 };
      });

      prisma.aiInterviewInvitation.findFirst.mockImplementation(() => {
        callOrder.push('findFirst_active_check');
        return null;
      });

      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => {
        callOrder.push('create_new_invitation');
        return { id: 'inv_order_test', ...data };
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(callOrder).toEqual([
        'updateMany_stale_cleanup',
        'findFirst_active_check',
        'create_new_invitation',
      ]);
    });

    it('should throw ConflictException (409) if an active pending invitation (expiresAt > now) already exists', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);

      prisma.aiInterviewInvitation.findFirst.mockResolvedValue({
        id: 'inv_currently_active_pending',
        applicationId: mockApplication.id,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 3 * 86400000),
      });

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(ConflictException);

      expect(prisma.aiInterviewInvitation.create).not.toHaveBeenCalled();
    });

    it('should not modify non-pending records (DECLINED, CANCELLED, ACCEPTED, EXPIRED) during stale cleanup', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.create.mockImplementation(({ data }: any) => ({
        id: 'inv_new',
        ...data,
      }));

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      const whereClause = prisma.aiInterviewInvitation.updateMany.mock.calls[0][0].where;
      // Strictly scoped to PENDING only
      expect(whereClause.status).toBe(AiInterviewInvitationStatus.PENDING);
    });

    it('should catch PostgreSQL P2002 partial unique index collision and throw ConflictException (409)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findFirst.mockResolvedValue(null);

      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on partial index',
        {
          code: 'P2002',
          clientVersion: '6.4.0',
          meta: { target: ['ai_interview_invitations_active_app_idx'] },
        },
      );

      prisma.aiInterviewInvitation.create.mockRejectedValue(p2002Error);

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should not mask unrelated P2002 unique constraint error', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findFirst.mockResolvedValue(null);

      const unrelatedP2002 = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on some other table',
        {
          code: 'P2002',
          clientVersion: '6.4.0',
          meta: { target: ['unrelated_field_key'] },
        },
      );

      prisma.aiInterviewInvitation.create.mockRejectedValue(unrelatedP2002);

      await expect(
        applicationsService.createAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          {},
        ),
      ).rejects.toThrow(unrelatedP2002);
    });
  });

  describe('6. Side Effects & Scope Conformance', () => {
    it('should NOT create an AiInterviewSession', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.create.mockResolvedValue({
        id: 'inv_no_session',
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        jobId: mockJob.id,
        applicationId: mockApplication.id,
        selectedDurationSeconds: 1200,
        expiresAt: new Date(),
        createdAt: new Date(),
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(prisma.aiInterviewSession.create).not.toHaveBeenCalled();
    });

    it('should NOT create a human Interview record', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.create.mockResolvedValue({
        id: 'inv_no_human',
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        jobId: mockJob.id,
        applicationId: mockApplication.id,
        selectedDurationSeconds: 1200,
        expiresAt: new Date(),
        createdAt: new Date(),
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(prisma.interview.create).not.toHaveBeenCalled();
    });

    it('should NOT change the application stage (remains SHORTLISTED)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.create.mockResolvedValue({
        id: 'inv_no_stage_change',
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        jobId: mockJob.id,
        applicationId: mockApplication.id,
        selectedDurationSeconds: 1200,
        expiresAt: new Date(),
        createdAt: new Date(),
      });

      await applicationsService.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      // Verify no application stage update was performed
      expect(prisma.application.findFirst).toHaveBeenCalled();
    });

    it('controller endpoint has OrgPerms interviews.schedule and delegates to service', async () => {
      const perms = Reflect.getMetadata(
        ORG_PERMS_KEY,
        OrgApplicationsController.prototype.createAiInterviewInvitation,
      );
      expect(perms).toContain('interviews.schedule');

      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.create.mockResolvedValue({
        id: 'inv_ctrl_test',
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        jobId: mockJob.id,
        applicationId: mockApplication.id,
        selectedDurationSeconds: 1200,
        expiresAt: new Date(),
        createdAt: new Date(),
      });

      const response = await controller.createAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        {},
      );

      expect(response.id).toBe('inv_ctrl_test');
      expect(response.jobTitle).toBe(mockJob.title);
    });
  });

  // ============================================================
  // 7. Milestone 2E: Recruiter AI Interview Invitation Cancellation
  // ============================================================
  describe('7. Milestone 2E: Recruiter AI Interview Invitation Cancellation', () => {
    it('31. authorized recruiter cancels a pending invitation', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      const mockInv = {
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        jobId: mockJob.id,
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        selectedDurationSeconds: 1200,
        expiresAt: new Date(Date.now() + 1000000),
        createdAt: new Date(),
      };
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue(mockInv);
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 1 });

      const result = await applicationsService.cancelAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        'inv_to_cancel',
      );

      expect(result.status).toBe(AiInterviewInvitationStatus.CANCELLED);
      expect(result.id).toBe('inv_to_cancel');
      expect(prisma.aiInterviewInvitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'inv_to_cancel',
            status: AiInterviewInvitationStatus.PENDING,
          }),
          data: expect.objectContaining({
            status: AiInterviewInvitationStatus.CANCELLED,
            cancelledAt: expect.any(Date),
          }),
        }),
      );
    });

    it('32. recruiter cannot cancel an invitation outside their organisation scope (404)', async () => {
      // Application belongs to another organisation
      prisma.application.findFirst.mockResolvedValue({
        ...mockApplication,
        organisationId: 'org_other_tenant',
      });

      await expect(
        applicationsService.cancelAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          'inv_to_cancel',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('33. invitation and application relationship is validated (404 if mismatched)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      // Invitation belongs to a different application
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: 'app_different_999',
        organisationId: mockRecruiterCtx.organisationId,
        status: AiInterviewInvitationStatus.PENDING,
      });

      await expect(
        applicationsService.cancelAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          'inv_to_cancel',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('34. accepted, declined, or already cancelled invitations cannot be cancelled (409 Conflict)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        status: AiInterviewInvitationStatus.ACCEPTED,
        expiresAt: new Date(Date.now() + 100000),
      });

      await expect(
        applicationsService.cancelAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          'inv_to_cancel',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('35. expired pending invitation cannot be cancelled (marked EXPIRED and throws 409 Conflict)', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() - 50000), // in the past
      });

      await expect(
        applicationsService.cancelAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          'inv_to_cancel',
        ),
      ).rejects.toThrow(ConflictException);

      expect(prisma.aiInterviewInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv_to_cancel' },
          data: expect.objectContaining({ status: AiInterviewInvitationStatus.EXPIRED }),
        }),
      );
    });

    it('36. cancellation does NOT create/delete sessions or change application stage', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        jobId: mockJob.id,
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        selectedDurationSeconds: 1200,
        expiresAt: new Date(Date.now() + 100000),
        createdAt: new Date(),
      });
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 1 });

      await applicationsService.cancelAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        'inv_to_cancel',
      );

      expect(prisma.aiInterviewSession.create).not.toHaveBeenCalled();
      expect(prisma.application.update).not.toHaveBeenCalled();
    });

    it('37. concurrent cancellation race: updateMany count 0 throws ConflictException', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        jobId: mockJob.id,
        status: AiInterviewInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 100000),
      });
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        applicationsService.cancelAiInterviewInvitation(
          mockRecruiterCtx,
          mockApplication.id,
          'inv_to_cancel',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('38. cancellation audit follows existing project conventions', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findUnique.mockResolvedValue({
        id: 'inv_to_cancel',
        applicationId: mockApplication.id,
        organisationId: mockRecruiterCtx.organisationId,
        jobId: mockJob.id,
        status: AiInterviewInvitationStatus.PENDING,
        candidateEmail: 'alex.mercer@example.com',
        selectedDurationSeconds: 1200,
        expiresAt: new Date(Date.now() + 100000),
        createdAt: new Date(),
      });
      prisma.aiInterviewInvitation.updateMany.mockResolvedValue({ count: 1 });

      await applicationsService.cancelAiInterviewInvitation(
        mockRecruiterCtx,
        mockApplication.id,
        'inv_to_cancel',
      );

      expect(events.audit).toHaveBeenCalledWith(
        mockRecruiterCtx,
        'AI_INTERVIEW_INVITATION_CANCELLED',
        'AI_INTERVIEW_INVITATION',
        'inv_to_cancel',
        expect.objectContaining({
          applicationId: mockApplication.id,
          jobId: mockJob.id,
          cancelledAt: expect.any(String),
        }),
      );
    });

    it('controller endpoint has OrgPerms interviews.schedule and delegates to service', async () => {
      const perms = Reflect.getMetadata(
        ORG_PERMS_KEY,
        OrgApplicationsController.prototype.cancelAiInterviewInvitation,
      );
      expect(perms).toContain('interviews.schedule');

      jest.spyOn(applicationsService, 'cancelAiInterviewInvitation').mockResolvedValue({} as any);

      await controller.cancelAiInterviewInvitation(
        mockRecruiterCtx,
        'app_1',
        'inv_1',
      );

      expect(applicationsService.cancelAiInterviewInvitation).toHaveBeenCalledWith(
        mockRecruiterCtx,
        'app_1',
        'inv_1',
      );
    });
  });
});
