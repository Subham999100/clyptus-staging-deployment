// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording Service
// Unit Test: CandidateAiInterviewRecordingService (Milestones 3A, 3B, 3C)
// Full coverage for Lifecycle, Upload Security, Consent, Scoped Playback, and Retention Deletion
// ============================================================

import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AiInterviewMode,
  AiInterviewRecordingStatus,
  AiInterviewSessionStatus,
  UserRole,
} from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { R2StorageService } from '../../../integrations/storage/r2-storage.service';
import { AuditService } from '../../audit/audit.service';
import { OrgContext } from '../../org/common/org-context';
import { CandidateAiInterviewRecordingService } from './candidate-ai-interview-recording.service';

describe('CandidateAiInterviewRecordingService', () => {
  let service: CandidateAiInterviewRecordingService;
  let prisma: any;
  let configService: any;
  let r2Storage: any;
  let auditService: any;

  const mockCandidateUser: AuthenticatedUser = {
    userId: 'usr_candidate_1',
    sessionId: 'sess_user_1',
    email: 'candidate1@clyptus.test',
    firstName: 'Jane',
    lastName: 'Dev',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const otherCandidateUser: AuthenticatedUser = {
    userId: 'usr_candidate_2',
    sessionId: 'sess_user_2',
    email: 'candidate2@clyptus.test',
    firstName: 'John',
    lastName: 'Hacker',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const mockCandidateProfile = {
    id: 'cp_1',
    userId: 'usr_candidate_1',
    headline: 'Senior Full Stack Engineer',
  };

  const otherCandidateProfile = {
    id: 'cp_2',
    userId: 'usr_candidate_2',
    headline: 'Malicious Candidate',
  };

  const mockSession = {
    id: 'session_1',
    candidateProfileId: 'cp_1',
    status: AiInterviewSessionStatus.READY,
    selectedDurationSeconds: 1200,
    applicationId: 'app_1',
  };

  const mockOrgContext: OrgContext = {
    organisationId: 'org_1',
    organisationName: 'Acme Corp',
    userId: 'recruiter_1',
    email: 'recruiter1@acme.test',
    firstName: 'Alice',
    lastName: 'Recruiter',
    role: 'RECRUITER' as any,
    permissions: ['interviews.read', 'applications.read.all'],
  };

  const otherOrgContext: OrgContext = {
    organisationId: 'org_2',
    organisationName: 'Other Corp',
    userId: 'recruiter_2',
    email: 'recruiter2@other.test',
    firstName: 'Bob',
    lastName: 'Recruiter',
    role: 'RECRUITER' as any,
    permissions: ['interviews.read', 'applications.read.all'],
  };

  const mockApplication = {
    id: 'app_1',
    organisationId: 'org_1',
    candidateProfileId: 'cp_1',
    jobId: 'job_1',
    job: {
      id: 'job_1',
      title: 'Senior Engineer',
      organisationId: 'org_1',
    },
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      candidateProfile: {
        findUnique: jest.fn(),
      },
      aiInterviewSession: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      aiInterviewInvitation: {
        findFirst: jest.fn(),
      },
      aiInterviewRecording: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        upsert: jest.fn(),
        delete: jest.fn(),
      },
      application: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
    };

    prisma.user.findUnique.mockImplementation(({ where }: any) => {
      if (where.id === 'usr_candidate_1') {
        return Promise.resolve({
          id: 'usr_candidate_1',
          role: UserRole.CANDIDATE,
          candidateProfile: mockCandidateProfile,
        });
      }
      if (where.id === 'usr_candidate_2') {
        return Promise.resolve({
          id: 'usr_candidate_2',
          role: UserRole.CANDIDATE,
          candidateProfile: otherCandidateProfile,
        });
      }
      return Promise.resolve(null);
    });

    configService = {
      get: jest.fn((key: string) => {
        if (key === 'AI_INTERVIEW_RECORDING_MAX_SIZE_BYTES') return 100 * 1024 * 1024; // 100 MB
        if (key === 'AI_INTERVIEW_RECORDING_RETENTION_DAYS') return 90;
        if (key === 'AI_INTERVIEW_RECORDING_UPLOAD_TTL_SECONDS') return 900;
        if (key === 'AI_INTERVIEW_RECORDING_PLAYBACK_TTL_SECONDS') return 3600;
        return null;
      }),
    };

    r2Storage = {
      isConfigured: jest.fn().mockReturnValue(true),
      bucketName: 'clyptus-private-recordings',
      getPresignedUploadUrl: jest.fn().mockResolvedValue('https://r2.clyptus.test/presigned-upload-url'),
      getPresignedPlaybackUrl: jest.fn().mockResolvedValue('https://r2.clyptus.test/presigned-playback-url?token=shortlived'),
      headObject: jest.fn().mockResolvedValue({ contentLength: 10485760, contentType: 'video/webm' }),
      deleteObject: jest.fn().mockResolvedValue(undefined),
      getObjectRange: jest.fn().mockResolvedValue(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])),
    };

    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidateAiInterviewRecordingService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: configService },
        { provide: R2StorageService, useValue: r2Storage },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = module.get<CandidateAiInterviewRecordingService>(CandidateAiInterviewRecordingService);
  });

  // ============================================================
  // 1. Consent and Ownership Enforcement
  // ============================================================
  describe('Consent and Ownership Enforcement', () => {
    it('throws BadRequestException if candidate does not grant explicit consent', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: false,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws UnauthorizedException if authenticated user is not a CANDIDATE role', async () => {
      const recruiterUser = { ...mockCandidateUser, role: UserRole.RECRUITER };
      await expect(
        service.initializeRecording(recruiterUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws NotFoundException if candidate profile does not exist', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'usr_candidate_1',
        role: UserRole.CANDIDATE,
        candidateProfile: null,
      });
      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when candidate attempts to record against another candidate session', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(otherCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession); // belongs to cp_1

      await expect(
        service.initializeRecording(otherCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('records an audit entry when explicit consent is granted', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue(null);
      prisma.aiInterviewRecording.upsert.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        mimeType: 'video/webm',
        storageKey: 'interviews/session_1/recording-test.webm',
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.initializeRecording(mockCandidateUser, mockSession.id, {
        consentGiven: true,
        consentVersion: 'v1.0',
        mimeType: 'video/webm',
        expectedSizeBytes: 5 * 1024 * 1024,
      });

      expect(res.uploadUrl).toBe('https://r2.clyptus.test/presigned-upload-url');
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: mockCandidateUser.userId,
          action: 'AI_INTERVIEW_RECORDING_CONSENT_GRANTED',
          entityId: mockSession.id,
        }),
      );
    });
  });

  // ============================================================
  // 2. Lifecycle and Upload Validation
  // ============================================================
  describe('Lifecycle and Upload Validation', () => {
    it('throws ConflictException if session is not in READY or IN_PROGRESS status', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue({
        ...mockSession,
        status: AiInterviewSessionStatus.COMPLETED,
      });

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects unsupported media MIME types', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'audio/mp3',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects oversized expected upload sizes', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
          expectedSizeBytes: 200 * 1024 * 1024, // 200 MB exceeds 100 MB
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate initialization if a recording is already COMPLETED', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_existing',
        status: AiInterviewRecordingStatus.COMPLETED,
      });

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws InternalServerErrorException if Cloudflare R2 is unconfigured', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue(null);
      r2Storage.isConfigured.mockReturnValue(false);

      await expect(
        service.initializeRecording(mockCandidateUser, mockSession.id, {
          consentGiven: true,
          mimeType: 'video/webm',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ============================================================
  // 3. Complete Upload Verification
  // ============================================================
  describe('Complete Upload Verification', () => {
    it('is idempotent if recording is already marked COMPLETED with valid object', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        confirmedSizeBytes: 10485760,
        storageKey: 'interviews/session_1/recording.webm',
        expiresAt: new Date(Date.now() + 90 * 86400000),
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.completeRecording(mockCandidateUser, mockSession.id);
      expect(res.status).toBe(AiInterviewRecordingStatus.COMPLETED);
      expect(prisma.aiInterviewRecording.update).not.toHaveBeenCalled();
    });

    it('fails completion if object is missing in R2 (empty contentLength)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
      });

      r2Storage.headObject.mockResolvedValue(null);

      await expect(
        service.completeRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('fails completion and deletes object if uploaded file is 0 bytes (empty upload)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
      });

      r2Storage.headObject.mockResolvedValue({ contentLength: 0, contentType: 'video/webm' });

      await expect(
        service.completeRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(BadRequestException);

      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_1/recording.webm');
      expect(prisma.aiInterviewRecording.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: AiInterviewRecordingStatus.FAILED }),
        }),
      );
    });

    it('fails completion and cleans up R2 if confirmed size exceeds server maximum limit', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
      });

      r2Storage.headObject.mockResolvedValue({
        contentLength: 150 * 1024 * 1024, // 150 MB exceeds 100 MB limit
        contentType: 'video/webm',
      });

      await expect(
        service.completeRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(BadRequestException);

      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_1/recording.webm');
    });

    it('marks recording COMPLETED and computes authoritative expiresAt timestamp', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
        uploadUrlExpiresAt: new Date(Date.now() + 600000), // valid
      });

      r2Storage.headObject.mockResolvedValue({
        contentLength: 20485760,
        contentType: 'video/webm',
      });

      const updatedRecord = {
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        sizeBytes: 20485760,
        durationSeconds: 300,
        expiresAt: new Date(Date.now() + 90 * 86400000),
        storageKey: 'interviews/session_1/recording.webm',
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 1 });
      prisma.aiInterviewRecording.findUniqueOrThrow.mockResolvedValue(updatedRecord);

      const res = await service.completeRecording(mockCandidateUser, mockSession.id, {
        durationSeconds: 300,
      });

      expect(res.status).toBe(AiInterviewRecordingStatus.COMPLETED);
      expect(res.sizeBytes).toBe(20485760);
      expect(prisma.aiInterviewRecording.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'rec_1',
            status: {
              in: [
                AiInterviewRecordingStatus.INITIALIZED,
                AiInterviewRecordingStatus.UPLOADING,
              ],
            },
          }),
          data: expect.objectContaining({
            status: AiInterviewRecordingStatus.COMPLETED,
            sizeBytes: 20485760,
            durationSeconds: 300,
          }),
        }),
      );
    });

    it('rejects completion with ConflictException if upload session and grace period have expired', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
        // Expired 3 hours ago (grace period is 2 hours)
        uploadUrlExpiresAt: new Date(Date.now() - 3 * 3600 * 1000),
      });

      await expect(
        service.completeRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(ConflictException);
    });

    it('handles race condition: throws ConflictException if recording was concurrently aborted/failed', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique
        .mockResolvedValueOnce({
          id: 'rec_1',
          aiInterviewSessionId: mockSession.id,
          candidateProfileId: mockCandidateProfile.id,
          status: AiInterviewRecordingStatus.INITIALIZED,
          storageKey: 'interviews/session_1/recording.webm',
        })
        .mockResolvedValueOnce({
          id: 'rec_1',
          status: AiInterviewRecordingStatus.FAILED,
          failureReason: 'Aborted concurrently',
        });

      r2Storage.headObject.mockResolvedValue({
        contentLength: 10485760,
        contentType: 'video/webm',
      });

      // CAS updateMany failed because abort set status to FAILED in the background
      prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(ConflictException);
    });

    it('handles duplicate completion race: idempotently returns if recording was concurrently completed', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique
        .mockResolvedValueOnce({
          id: 'rec_1',
          aiInterviewSessionId: mockSession.id,
          candidateProfileId: mockCandidateProfile.id,
          status: AiInterviewRecordingStatus.INITIALIZED,
          storageKey: 'interviews/session_1/recording.webm',
        })
        .mockResolvedValueOnce({
          id: 'rec_1',
          aiInterviewSessionId: mockSession.id,
          candidateProfileId: mockCandidateProfile.id,
          status: AiInterviewRecordingStatus.COMPLETED,
          sizeBytes: 10485760,
          storageKey: 'interviews/session_1/recording.webm',
          consentGiven: true,
          consentVersion: 'v1.0',
          consentGivenAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        });

      r2Storage.headObject.mockResolvedValue({
        contentLength: 10485760,
        contentType: 'video/webm',
      });

      // CAS updateMany affected 0 rows because another worker already set COMPLETED
      prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 0 });

      const res = await service.completeRecording(mockCandidateUser, mockSession.id);
      expect(res.status).toBe(AiInterviewRecordingStatus.COMPLETED);
    });
  });

  // ============================================================
  // 4. Authorized Playback
  // ============================================================
  describe('Authorized Candidate and Recruiter Playback', () => {
    it('returns playback URL only to the candidate who owns the session', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
        expiresAt: new Date(Date.now() + 86400000), // expires in 1 day
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.getRecording(mockCandidateUser, mockSession.id);
      expect(res.playbackUrl).toContain('shortlived');
      expect(res.playbackUrlExpiresInSeconds).toBe(3600);
    });

    it('denies playback if another candidate attempts to access the recording', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(otherCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession); // owned by cp_1

      await expect(
        service.getRecording(otherCandidateUser, mockSession.id),
      ).rejects.toThrow(NotFoundException);
    });

    it('does not return playbackUrl if recording is not COMPLETED (e.g. INITIALIZED)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.getRecording(mockCandidateUser, mockSession.id);
      expect(res.playbackUrl).toBeNull();
    });

    it('denies playback with ConflictException if recording has expired', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
        expiresAt: new Date(Date.now() - 10000), // expired 10 seconds ago
      });

      await expect(
        service.getRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(ConflictException);

      expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: AiInterviewRecordingStatus.EXPIRED },
        }),
      );
    });

    it('allows recruiter playback if application belongs to their organization', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      prisma.aiInterviewInvitation.findFirst.mockResolvedValue({
        id: 'inv_1',
        aiInterviewSession: { ...mockSession, mode: AiInterviewMode.RECRUITER_L1 },
      });
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
        expiresAt: new Date(Date.now() + 86400000),
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.getRecruiterRecording(mockOrgContext, mockApplication.id);
      expect(res.playbackUrl).toBe('https://r2.clyptus.test/presigned-playback-url?token=shortlived');
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: mockOrgContext.userId,
          action: 'AI_INTERVIEW_RECORDING_ACCESSED',
        }),
      );
    });

    it('never exposes a RESUME_ONLY practice recording through the recruiter lookup', async () => {
      prisma.application.findFirst.mockResolvedValue(mockApplication);
      // Newest session on the application is a candidate practice session.
      prisma.aiInterviewSession.findFirst.mockResolvedValue({ ...mockSession, mode: AiInterviewMode.RESUME_ONLY });
      prisma.aiInterviewInvitation.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'inv_x', aiInterviewSession: { ...mockSession, mode: AiInterviewMode.RESUME_ONLY } });

      await expect(service.getRecruiterRecording(mockOrgContext, mockApplication.id)).rejects.toThrow(NotFoundException);
      await expect(service.getRecruiterRecording(mockOrgContext, mockApplication.id)).rejects.toThrow(NotFoundException);

      expect(prisma.aiInterviewSession.findFirst).not.toHaveBeenCalled();
      expect(prisma.aiInterviewRecording.findUnique).not.toHaveBeenCalled();
      expect(r2Storage.getPresignedPlaybackUrl).not.toHaveBeenCalled();
    });

    it('denies recruiter playback if application is from a different organization', async () => {
      // Application belongs to org_1, recruiter is from org_2
      prisma.application.findFirst.mockResolvedValue(null);

      await expect(
        service.getRecruiterRecording(otherOrgContext, mockApplication.id),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ============================================================
  // 5. Abort, Deletion, and Safe Retention Cleanup
  // ============================================================
  describe('Abort, Deletion, and Safe Retention Cleanup', () => {
    it('safely aborts an incomplete recording and deletes orphaned partial R2 object', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording.webm',
      });
      const updatedRecord = {
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        status: AiInterviewRecordingStatus.FAILED,
        failureReason: 'Candidate aborted session',
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 1 });
      prisma.aiInterviewRecording.findUniqueOrThrow.mockResolvedValue(updatedRecord);

      const res = await service.abortRecording(mockCandidateUser, mockSession.id, {
        reason: 'Candidate aborted session',
      });

      expect(res.status).toBe(AiInterviewRecordingStatus.FAILED);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_1/recording.webm');
    });

    it('throws ConflictException if trying to abort a COMPLETED recording', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
      });

      await expect(
        service.abortRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(ConflictException);

      expect(r2Storage.deleteObject).not.toHaveBeenCalled();
    });

    it('handles race condition: abort fails with ConflictException and DOES NOT delete R2 object if completion concurrently won', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique
        .mockResolvedValueOnce({
          id: 'rec_1',
          aiInterviewSessionId: mockSession.id,
          candidateProfileId: mockCandidateProfile.id,
          status: AiInterviewRecordingStatus.INITIALIZED,
          storageKey: 'interviews/session_1/recording.webm',
        })
        .mockResolvedValueOnce({
          id: 'rec_1',
          aiInterviewSessionId: mockSession.id,
          candidateProfileId: mockCandidateProfile.id,
          status: AiInterviewRecordingStatus.COMPLETED,
          storageKey: 'interviews/session_1/recording.webm',
        });

      // CAS updateMany affected 0 rows because completeRecording finished first
      prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.abortRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(ConflictException);

      // CRITICAL: Must NOT delete R2 object if completed won the race!
      expect(r2Storage.deleteObject).not.toHaveBeenCalled();
    });

    it('safely deletes recording from R2 and updates status to DELETED', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
      });
      r2Storage.deleteObject.mockResolvedValue(true);
      prisma.aiInterviewRecording.update.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        status: AiInterviewRecordingStatus.DELETED,
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.deleteRecording(mockCandidateUser, mockSession.id);
      expect(res.status).toBe(AiInterviewRecordingStatus.DELETED);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_1/recording.webm');
    });

    it('retains retryable state: throws InternalServerErrorException if R2 deletion fails and does not update DB to DELETED', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
      });
      // R2 deletion fails and object still exists
      r2Storage.deleteObject.mockResolvedValue(false);
      r2Storage.headObject.mockResolvedValue({ contentLength: 1000 });

      await expect(
        service.deleteRecording(mockCandidateUser, mockSession.id),
      ).rejects.toThrow(InternalServerErrorException);

      // Must NOT have updated DB status to DELETED
      expect(prisma.aiInterviewRecording.update).not.toHaveBeenCalled();
    });

    it('handles already-absent R2 object idempotently when deleting', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/session_1/recording.webm',
      });
      // R2 delete returned false, but headObject confirmed 404 (already absent)
      r2Storage.deleteObject.mockResolvedValue(false);
      r2Storage.headObject.mockRejectedValue(new NotFoundException('Object not found'));

      prisma.aiInterviewRecording.update.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        status: AiInterviewRecordingStatus.DELETED,
      });

      const res = await service.deleteRecording(mockCandidateUser, mockSession.id);
      expect(res.status).toBe(AiInterviewRecordingStatus.DELETED);
      expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: AiInterviewRecordingStatus.DELETED }),
        }),
      );
    });

    it('is safe on repeated deletion requests (already deleted)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.DELETED,
        storageKey: null,
        consentGiven: true,
        consentVersion: 'v1.0',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.deleteRecording(mockCandidateUser, mockSession.id);
      expect(res.status).toBe(AiInterviewRecordingStatus.DELETED);
      expect(r2Storage.deleteObject).not.toHaveBeenCalled();
    });

    it('purgeRecordingForSession safely deletes R2 object before session deletion', async () => {
      prisma.aiInterviewRecording.findUnique.mockResolvedValue({
        id: 'rec_1',
        aiInterviewSessionId: 'sess_to_delete',
        status: AiInterviewRecordingStatus.COMPLETED,
        storageKey: 'interviews/sess_to_delete/recording.webm',
      });
      r2Storage.deleteObject.mockResolvedValue(true);
      prisma.aiInterviewRecording.update.mockResolvedValue({});

      const result = await service.purgeRecordingForSession('sess_to_delete');
      expect(result.deleted).toBe(true);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/sess_to_delete/recording.webm');
      expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: AiInterviewRecordingStatus.DELETED }),
        }),
      );
    });

    it('purgeRecordingForSession returns false when session has no recording', async () => {
      prisma.aiInterviewRecording.findUnique.mockResolvedValue(null);

      const result = await service.purgeRecordingForSession('sess_without_recording');
      expect(result.deleted).toBe(false);
      expect(r2Storage.deleteObject).not.toHaveBeenCalled();
    });

    it('cleanupExpiredRecordings sweeps expired recordings in bounded batches and deletes R2 objects', async () => {
      const expiredRecordings = [
        {
          id: 'rec_exp_1',
          storageKey: 'interviews/session_exp_1/recording.webm',
          status: AiInterviewRecordingStatus.COMPLETED,
        },
        {
          id: 'rec_exp_2',
          storageKey: 'interviews/session_exp_2/recording.webm',
          status: AiInterviewRecordingStatus.COMPLETED,
        },
      ];

      prisma.aiInterviewRecording.findMany
        .mockResolvedValueOnce(expiredRecordings)
        .mockResolvedValueOnce([]); // next batch empty
      r2Storage.deleteObject.mockResolvedValue(true);
      prisma.aiInterviewRecording.update.mockResolvedValue({});

      const result = await service.cleanupExpiredRecordings({ batchSize: 2 });

      expect(result.cleanedCount).toBe(2);
      expect(result.failedCount).toBe(0);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_exp_1/recording.webm');
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_exp_2/recording.webm');
      // Assert that keys only touch interviews/ and never candidates/ video profiles
      for (const call of r2Storage.deleteObject.mock.calls) {
        expect(call[0]).toMatch(/^interviews\//);
        expect(call[0]).not.toMatch(/^candidates\//);
      }
    });

    it('cleanupExpiredRecordings retains retryable state when R2 deletion fails on one record', async () => {
      const expiredRecordings = [
        {
          id: 'rec_fail_1',
          storageKey: 'interviews/session_fail_1/recording.webm',
          status: AiInterviewRecordingStatus.COMPLETED,
        },
      ];

      prisma.aiInterviewRecording.findMany
        .mockResolvedValueOnce(expiredRecordings)
        .mockResolvedValueOnce([]);
      // R2 deletion fails and object still present
      r2Storage.deleteObject.mockResolvedValue(false);
      r2Storage.headObject.mockResolvedValue({ contentLength: 5000 });
      prisma.aiInterviewRecording.update.mockResolvedValue({});

      const result = await service.cleanupExpiredRecordings();

      expect(result.cleanedCount).toBe(0);
      expect(result.failedCount).toBe(1);
      // Confirms failure diagnostic was persisted without changing status to EXPIRED
      expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            failureReason: expect.stringContaining('R2 deletion error'),
          }),
        }),
      );
    });

    it('cleanupAbandonedUploads purges stale INITIALIZED and UPLOADING records past grace period', async () => {
      const abandonedRecordings = [
        {
          id: 'rec_abandoned_1',
          storageKey: 'interviews/session_ab_1/recording.webm',
          status: AiInterviewRecordingStatus.INITIALIZED,
          uploadUrlExpiresAt: new Date(Date.now() - 3 * 3600 * 1000), // 3 hours ago
        },
        {
          id: 'rec_abandoned_2',
          storageKey: 'interviews/session_ab_2/recording.webm',
          status: AiInterviewRecordingStatus.UPLOADING,
          uploadUrlExpiresAt: new Date(Date.now() - 4 * 3600 * 1000), // 4 hours ago
        },
      ];

      prisma.aiInterviewRecording.findMany
        .mockResolvedValueOnce(abandonedRecordings)
        .mockResolvedValueOnce([]);
      r2Storage.deleteObject.mockResolvedValue(true);
      prisma.aiInterviewRecording.update.mockResolvedValue({});

      const result = await service.cleanupAbandonedUploads({ gracePeriodMinutes: 120 });

      expect(result.cleanedCount).toBe(2);
      expect(result.failedCount).toBe(0);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_ab_1/recording.webm');
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_ab_2/recording.webm');
      expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: AiInterviewRecordingStatus.FAILED,
            failureReason: expect.stringContaining('Upload abandoned'),
          }),
        }),
      );
    });

    it('cleanupAbandonedUploads query strictly excludes COMPLETED recordings', async () => {
      prisma.aiInterviewRecording.findMany.mockResolvedValue([]);

      await service.cleanupAbandonedUploads();

      expect(prisma.aiInterviewRecording.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: {
              in: [
                AiInterviewRecordingStatus.INITIALIZED,
                AiInterviewRecordingStatus.UPLOADING,
              ],
            },
          }),
        }),
      );
    });
  });

  // ============================================================
  // AI-04 / AI-05: exact MIME allow-list, mandatory signed size, content verification
  // ============================================================
  describe('AI-04/AI-05 recording MIME and size hardening', () => {
    const initWith = (mimeType: string, expectedSizeBytes?: number) =>
      service.initializeRecording(mockCandidateUser, mockSession.id, { consentGiven: true, mimeType, expectedSizeBytes });

    beforeEach(() => {
      prisma.candidateProfile.findUnique.mockResolvedValue(mockCandidateProfile);
      prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
      prisma.aiInterviewRecording.findUnique.mockResolvedValue(null);
      prisma.aiInterviewRecording.upsert.mockImplementation(async ({ create }: any) => ({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...create,
      }));
    });

    it.each(['video/webm', 'video/webm;codecs=vp9,opus', 'VIDEO/WEBM; codecs=vp8', 'video/mp4', 'video/ogg'])(
      'accepts allowed type %s',
      async (mime) => {
        await expect(initWith(mime)).resolves.toBeDefined();
      },
    );

    it.each(['video', 'v', 'vid', 'video/', 'video/webmx', 'video/web', 'video/mp4x', 'video/webm;codecs=vp8,"x', 'text/html', 'audio/webm', 'application/octet-stream'])(
      'rejects prefix/invalid type %s',
      async (mime) => {
        await expect(initWith(mime)).rejects.toThrow(BadRequestException);
        expect(r2Storage.getPresignedUploadUrl).not.toHaveBeenCalled();
      },
    );

    it('does not issue an upload URL at initialization when the size is unknown', async () => {
      const res = await initWith('video/webm');
      expect(res.uploadUrl).toBeNull();
      expect(r2Storage.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    describe('signRecordingUpload', () => {
      const existing = () => ({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording-test.webm',
        mimeType: 'video/webm',
        consentGiven: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      beforeEach(() => {
        prisma.aiInterviewRecording.findUnique.mockResolvedValue(existing());
        prisma.aiInterviewRecording.update.mockImplementation(async ({ data }: any) => ({ ...existing(), ...data }));
      });

      it('signs Content-Length and Content-Type for an in-range size', async () => {
        const res = await service.signRecordingUpload(mockCandidateUser, mockSession.id, {
          expectedSizeBytes: 5_000_000,
          mimeType: 'video/webm;codecs=vp9,opus',
        });
        expect(res.uploadUrl).toBe('https://r2.clyptus.test/presigned-upload-url');
        expect(r2Storage.getPresignedUploadUrl).toHaveBeenCalledWith(
          'interviews/session_1/recording-test.webm',
          'video/webm;codecs=vp9,opus',
          900,
          5_000_000,
        );
        expect(prisma.aiInterviewRecording.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ expectedSizeBytes: 5_000_000 }) }),
        );
      });

      it.each([0, -5, 1023, 1.5, 100 * 1024 * 1024 + 1, Number.NaN])('rejects size %s', async (size) => {
        await expect(
          service.signRecordingUpload(mockCandidateUser, mockSession.id, { expectedSizeBytes: size }),
        ).rejects.toThrow(BadRequestException);
        expect(r2Storage.getPresignedUploadUrl).not.toHaveBeenCalled();
      });

      it('rejects a disallowed mime at sign time', async () => {
        await expect(
          service.signRecordingUpload(mockCandidateUser, mockSession.id, { expectedSizeBytes: 5000, mimeType: 'video/webmx' }),
        ).rejects.toThrow(BadRequestException);
      });

      it('refuses another candidate session and non-uploadable statuses', async () => {
        prisma.aiInterviewSession.findUnique.mockResolvedValue({ ...mockSession, candidateProfileId: 'someone_else' });
        await expect(
          service.signRecordingUpload(mockCandidateUser, mockSession.id, { expectedSizeBytes: 5000 }),
        ).rejects.toThrow(NotFoundException);
        prisma.aiInterviewSession.findUnique.mockResolvedValue(mockSession);
        prisma.aiInterviewRecording.findUnique.mockResolvedValue({ ...existing(), status: AiInterviewRecordingStatus.COMPLETED });
        await expect(
          service.signRecordingUpload(mockCandidateUser, mockSession.id, { expectedSizeBytes: 5000 }),
        ).rejects.toThrow(ConflictException);
      });
    });

    describe('completeRecording content verification', () => {
      const rec = (over: Record<string, unknown> = {}) => ({
        id: 'rec_1',
        aiInterviewSessionId: mockSession.id,
        candidateProfileId: mockCandidateProfile.id,
        status: AiInterviewRecordingStatus.INITIALIZED,
        storageKey: 'interviews/session_1/recording-test.webm',
        mimeType: 'video/webm',
        expectedSizeBytes: 10485760,
        ...over,
      });
      beforeEach(() => {
        prisma.aiInterviewRecording.findUnique.mockResolvedValue(rec());
        prisma.aiInterviewRecording.updateMany.mockResolvedValue({ count: 1 });
        prisma.aiInterviewRecording.findUniqueOrThrow.mockResolvedValue({ ...rec(), status: AiInterviewRecordingStatus.COMPLETED, createdAt: new Date(), updatedAt: new Date() });
      });

      const expectRejectedAndDeleted = async () => {
        await expect(service.completeRecording(mockCandidateUser, mockSession.id)).rejects.toThrow(BadRequestException);
        expect(r2Storage.deleteObject).toHaveBeenCalledWith('interviews/session_1/recording-test.webm');
        expect(prisma.aiInterviewRecording.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ status: AiInterviewRecordingStatus.FAILED }) }),
        );
      };

      it('completes when type, size and WebM signature all match', async () => {
        await expect(service.completeRecording(mockCandidateUser, mockSession.id)).resolves.toBeDefined();
        expect(r2Storage.getObjectRange).toHaveBeenCalledWith('interviews/session_1/recording-test.webm', 0, 15);
        expect(r2Storage.deleteObject).not.toHaveBeenCalled();
      });

      it('rejects and deletes when the stored content type is not allowed', async () => {
        r2Storage.headObject.mockResolvedValue({ contentLength: 10485760, contentType: 'text/html' });
        await expectRejectedAndDeleted();
      });

      it('rejects and deletes when the stored content type is a prefix attack', async () => {
        r2Storage.headObject.mockResolvedValue({ contentLength: 10485760, contentType: 'video/webmx' });
        await expectRejectedAndDeleted();
      });

      it('rejects and deletes when the stored content type is missing', async () => {
        r2Storage.headObject.mockResolvedValue({ contentLength: 10485760 });
        await expectRejectedAndDeleted();
      });

      it('rejects and deletes when the size differs from the declared size', async () => {
        r2Storage.headObject.mockResolvedValue({ contentLength: 2048, contentType: 'video/webm' });
        await expectRejectedAndDeleted();
      });

      it('rejects and deletes when a webm object does not start with the EBML signature', async () => {
        r2Storage.getObjectRange.mockResolvedValue(Buffer.from('<html><body>'));
        await expectRejectedAndDeleted();
      });

      it('accepts an MP4 only with ftyp at offset 4', async () => {
        r2Storage.headObject.mockResolvedValue({ contentLength: 10485760, contentType: 'video/mp4' });
        r2Storage.getObjectRange.mockResolvedValue(Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0, 0]));
        await expect(service.completeRecording(mockCandidateUser, mockSession.id)).resolves.toBeDefined();
        r2Storage.getObjectRange.mockResolvedValue(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]));
        await expectRejectedAndDeleted();
      });

      it('keeps the recording retryable (no delete) when the signature read fails on infrastructure', async () => {
        r2Storage.getObjectRange.mockRejectedValue(new InternalServerErrorException('r2 down'));
        await expect(service.completeRecording(mockCandidateUser, mockSession.id)).rejects.toThrow(InternalServerErrorException);
        expect(r2Storage.deleteObject).not.toHaveBeenCalled();
      });
    });
  });

});
