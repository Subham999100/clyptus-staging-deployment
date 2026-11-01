// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: VideoProfileService
// Tests: Mutual exclusivity rule and duration validation (server)
// ============================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { CloudStorageService } from '../../../integrations/storage/storage.service';
import { R2StorageService } from '../../../integrations/storage/r2-storage.service';
import { VideoProfileResponse, VideoProfileService } from './video-profile.service';
import { OrgTokenService } from '../../org/common/org-token.service';
import {
  CandidateVideoMode,
  MediaProcessingStatus,
  VideoInterviewStatus,
} from './video-profile.constants';

jest.mock('fs/promises', () => ({
  writeFile: jest.fn().mockResolvedValue(undefined),
  readFile: jest.fn().mockResolvedValue(Buffer.from('mock_video_bytes')),
  unlink: jest.fn().mockResolvedValue(undefined),
  rm: jest.fn().mockResolvedValue(undefined),
}));

describe('VideoProfileService (Phase 1)', () => {
  let service: VideoProfileService;
  let prisma: any;
  let storage: any;
  let r2Storage: any;
  let tokens: any;

  const mockActor: AuthenticatedUser = {
    userId: 'usr_cand_1',
    sessionId: 'sess_1',
    email: 'test.candidate@clyptus.com',
    firstName: 'Test',
    lastName: 'Candidate',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const mockRecruiterActor: AuthenticatedUser = {
    userId: 'usr_recruiter_1',
    sessionId: 'sess_rec_1',
    email: 'recruiter@acme.com',
    firstName: 'Priya',
    lastName: 'Sharma',
    role: UserRole.RECRUITER,
    organisationId: 'org_acme',
    permissions: ['candidates.read'],
  };

  const createMockUser = (overrides: any = {}) => ({
    id: 'usr_cand_1',
    email: 'test.candidate@clyptus.com',
    firstName: 'Test',
    lastName: 'Candidate',
    role: UserRole.CANDIDATE,
    candidateProfile: {
      id: 'prof_cand_1',
      userId: 'usr_cand_1',
      videoMode: CandidateVideoMode.NONE,
      videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
      videoProfile: null,
      ...overrides,
    },
  });

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(async (cbOrArr: any) => {
        if (typeof cbOrArr === 'function') {
          return cbOrArr(prisma);
        }
        return Promise.all(cbOrArr);
      }),
      user: {
        findUnique: jest.fn().mockImplementation(({ where }: any) => where?.id === 'usr_recruiter_1' ? Promise.resolve({
          orgMemberProfile: { status: 'ACTIVE', organisationId: 'org_acme', permissions: ['candidates.read'] },
          organisation: { id: 'org_acme', name: 'Acme', status: 'ACTIVE' }, mustChangePassword: false,
        }) : Promise.resolve(undefined)),
      },
      candidate: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      candidateProfile: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'usr_global_pool', visibleToRecruiters: true, blockedOrganisations: [], user: { role: UserRole.CANDIDATE, isActive: true } }),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      videoProfile: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      recruiterVideoUnlock: { findUnique: jest.fn().mockResolvedValue({ id: 'unlock-existing' }), create: jest.fn() },
    };

    storage = {
      uploadFile: jest.fn().mockResolvedValue({ key: 'mock_key', url: 'private://mock_key' }),
      deletePrivateObject: jest.fn().mockResolvedValue(true),
      retrievePrivateObject: jest.fn().mockResolvedValue({ buffer: Buffer.from('mock'), contentType: 'video/mp4' }),
    };

    r2Storage = {
      isConfigured: jest.fn().mockReturnValue(true),
      bucketName: 'clyptus-candidate-media',
      ttlSeconds: 900,
      endpoint: 'https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com',
      generateVideoKey: jest.fn().mockReturnValue('candidates/prof_cand_1/video-mock-uuid.mp4'),
      generateThumbnailKey: jest.fn().mockReturnValue('candidates/prof_cand_1/thumb-mock-uuid.jpg'),
      uploadVideo: jest.fn().mockResolvedValue({ key: 'candidates/prof_cand_1/video-mock-uuid.mp4', bucket: 'clyptus-candidate-media' }),
      uploadThumbnail: jest.fn().mockResolvedValue({ key: 'candidates/prof_cand_1/thumb-mock-uuid.jpg', bucket: 'clyptus-candidate-media' }),
      getPresignedUploadUrl: jest.fn().mockImplementation((key) => Promise.resolve(`https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/${key}?X-Amz-Signature=mock-put`)),
      headObject: jest.fn().mockResolvedValue({ contentLength: 5242880, contentType: 'video/mp4' }),
      validateObjectKey: jest.fn().mockImplementation((key: string) => {
        if (!key) throw new BadRequestException('Storage key is required');
        if (key.includes('..') || key.startsWith('/') || key.startsWith('\\')) {
          throw new BadRequestException('Invalid storage key: path traversal detected');
        }
      }),
      getPresignedPlaybackUrl: jest.fn().mockImplementation((key) => Promise.resolve(`https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/${key}?X-Amz-Signature=mock`)),
      deleteObject: jest.fn().mockResolvedValue(true),
    };

    tokens = { consume: jest.fn().mockResolvedValue({ charged: true, balanceBefore: 3, balanceAfter: 2 }), publishCommittedSpend: jest.fn().mockResolvedValue(undefined) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VideoProfileService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudStorageService, useValue: storage },
        { provide: R2StorageService, useValue: r2Storage },
        { provide: OrgTokenService, useValue: tokens },
      ],
    }).compile();

    service = module.get<VideoProfileService>(VideoProfileService);
  });

  describe('Mutual Exclusivity Rule', () => {
    it('should return canRecordProfile=true and canStartInterview=true when mode is NONE', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const res = await service.getVideoProfile(mockActor);

      expect(res.videoMode).toBe(CandidateVideoMode.NONE);
      expect(res.hasVideo).toBe(false);
      expect(res.canRecordProfile).toBe(true);
      expect(res.canStartInterview).toBe(true);
    });

    it('should return canRecordProfile=true and canStartInterview=false when video profile exists', async () => {
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: {
          id: 'vp_1',
          durationSeconds: 45,
          storageKey: 'video_key.mp4',
          mimeType: 'video/mp4',
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const res = await service.getVideoProfile(mockActor);

      expect(res.videoMode).toBe(CandidateVideoMode.PROFILE);
      expect(res.hasVideo).toBe(true);
      expect(res.canRecordProfile).toBe(true); // Can replace
      expect(res.canStartInterview).toBe(false); // Interview locked out
      expect(res.modeConflictNote).toContain('Delete your video profile');
    });

    it('should reject video upload with 409 Conflict if candidate has videoMode INTERVIEW', async () => {
      const user = createMockUser({
        videoMode: CandidateVideoMode.INTERVIEW,
        videoInterviewStatus: VideoInterviewStatus.IN_PROGRESS,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const mockFile = {
        buffer: Buffer.from('fake-video-bytes'),
        mimetype: 'video/mp4',
        size: 10 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { consentGiven: true, durationSeconds: 60 }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject video upload with 409 Conflict if interview is IN_PROGRESS or COMPLETED', async () => {
      const user = createMockUser({
        videoMode: CandidateVideoMode.NONE,
        videoInterviewStatus: VideoInterviewStatus.COMPLETED,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const mockFile = {
        buffer: Buffer.from('fake-video-bytes'),
        mimetype: 'video/mp4',
        size: 10 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { consentGiven: true, durationSeconds: 60 }),
      ).rejects.toThrow(ConflictException);
    });

    it('deleting video profile resets videoMode to NONE and removes storage objects', async () => {
      const existingVideo = {
        id: 'vp_1',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'videos/vp_1.mp4',
        thumbnailKey: 'thumbnails/vp_1.jpg',
        snapshotKeys: ['s1.jpg', 's2.jpg'],
        reportPdfKey: 'reports/vp_1.pdf',
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: existingVideo,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});

      const result = await service.deleteVideoProfile(mockActor);

      expect(result.success).toBe(true);
      expect(storage.deletePrivateObject).toHaveBeenCalledWith(existingVideo.storageKey);
      expect(storage.deletePrivateObject).toHaveBeenCalledWith(existingVideo.thumbnailKey);
      expect(storage.deletePrivateObject).toHaveBeenCalledWith('s1.jpg');
      expect(storage.deletePrivateObject).toHaveBeenCalledWith('s2.jpg');
      expect(storage.deletePrivateObject).toHaveBeenCalledWith(existingVideo.reportPdfKey);
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith({
        where: { id: 'prof_cand_1' },
        data: { videoMode: CandidateVideoMode.NONE },
      });
    });

    it('deleting video profile is idempotent if no video profile exists', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser({ videoProfile: null }).candidateProfile);

      const result = await service.deleteVideoProfile(mockActor);

      expect(result.success).toBe(true);
      expect(result.message).toContain('No video profile');
    });

    it('handles P2025 gracefully when record was deleted concurrently', async () => {
      const user = createMockUser({
        videoProfile: {
          id: 'vp_concurrent',
          storageKey: 'candidates/prof_cand_1/video.mp4',
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      const p2025Error = new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: '5.x',
      });
      prisma.videoProfile.delete.mockRejectedValue(p2025Error);
      prisma.candidateProfile.update.mockResolvedValue({});

      const result = await service.deleteVideoProfile(mockActor);

      expect(result.success).toBe(true);
      expect(result.message).toContain('removed successfully');
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith({
        where: { id: 'prof_cand_1' },
        data: { videoMode: CandidateVideoMode.NONE },
      });
    });

    it('rethrows unexpected database errors during deletion', async () => {
      const user = createMockUser({
        videoProfile: {
          id: 'vp_err',
          storageKey: 'candidates/prof_cand_1/video.mp4',
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.videoProfile.delete.mockRejectedValue(new Error('Connection lost'));

      await expect(service.deleteVideoProfile(mockActor)).rejects.toThrow('Connection lost');
    });
  });

  describe('Duration and File Validation (Server-side)', () => {
    it('should reject video if consentGiven is false or missing', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video'),
        mimetype: 'video/mp4',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { consentGiven: false }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if file size exceeds MAX_FILE_MB (100 MB)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.alloc(101 * 1024 * 1024),
        mimetype: 'video/mp4',
        size: 101 * 1024 * 1024, // 101 MB
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if mimetype is not an allowed video format', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('fake image'),
        mimetype: 'image/jpeg',
        size: 2 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if file extension is unsupported (e.g. .avi, .flv)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video'),
        originalname: 'test.avi',
        mimetype: 'video/x-msvideo',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if mimetype is unsupported even if prefixed with video/', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video'),
        originalname: 'test.flv',
        mimetype: 'video/x-flv',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if client duration is missing or undefined', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video bytes'),
        mimetype: 'video/mp4',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { consentGiven: true } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if client duration is zero or negative', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video bytes'),
        mimetype: 'video/mp4',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 0, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: -15, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if client duration is non-finite (NaN or Infinity)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('video bytes'),
        mimetype: 'video/mp4',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: NaN, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: Infinity, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if client duration is less than MIN_SECONDS (30s)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('short video'),
        mimetype: 'video/mp4',
        size: 5 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 24, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject video if client duration is greater than MAX_SECONDS (300s / 5m)', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      const mockFile = {
        buffer: Buffer.from('long video'),
        mimetype: 'video/mp4',
        size: 50 * 1024 * 1024,
      };

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 305, consentGiven: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not invoke FFmpeg/FFprobe or BullMQ during direct video upload', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'new_vp_id',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: null,
        durationSeconds: 60,
        sizeBytes: 15 * 1024 * 1024,
        mimeType: 'video/mp4',
        analysisStatus: 'NOT_STARTED',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const mockFile = {
        buffer: Buffer.from('mock video bytes'),
        mimetype: 'video/mp4',
        size: 10 * 1024 * 1024,
      };

      const result = await service.uploadVideoProfile(mockActor, mockFile, {
        durationSeconds: 60,
        consentGiven: true,
      });

      expect(result.hasVideo).toBe(true);
    });

    it('should accept valid video between 30s and 300s, upload directly to R2 with thumbnailKey null and set mode PROFILE', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'new_vp_id',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.webm',
        mimeType: 'video/webm',
        durationSeconds: 60,
        sizeBytes: 15 * 1024 * 1024,
        thumbnailKey: null,
        analysisStatus: 'NOT_STARTED',
        consentGivenAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const mockFile = {
        buffer: Buffer.from('valid video raw'),
        mimetype: 'video/webm',
        size: 15 * 1024 * 1024,
      };

      const result = await service.uploadVideoProfile(mockActor, mockFile, {
        durationSeconds: 60,
        consentGiven: true,
      });

      expect(result.hasVideo).toBe(true);
      expect(result.durationSeconds).toBe(60);
      expect(result.hasThumbnail).toBe(false);
      expect(r2Storage.uploadVideo).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'candidates/prof_cand_1/video-mock-uuid.mp4',
          contentType: 'video/webm',
        }),
      );
      expect(r2Storage.uploadThumbnail).not.toHaveBeenCalled();
      expect(prisma.videoProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            thumbnailKey: null,
          }),
        }),
      );
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith({
        where: { id: 'prof_cand_1' },
        data: { videoMode: CandidateVideoMode.PROFILE },
      });
    });
  });

  describe('Recruiter Video: consent, free preview, one-token unlock', () => {
    const video = {
      id: 'vp_other', candidateProfileId: 'prof_other',
      storageKey: 'candidates/prof_other/video.mp4', thumbnailKey: 'candidates/prof_other/thumbnail.jpg',
      durationSeconds: 45, sizeBytes: 4000000, mimeType: 'video/mp4',
      consentGivenAt: new Date(), analysisStatus: 'NOT_STARTED', createdAt: new Date(), updatedAt: new Date(),
    };
    const candidate = {
      id: 'cand_other', firstName: 'Alex', lastName: 'Smith',
      user: { candidateProfile: { id: 'prof_other', videoMode: CandidateVideoMode.PROFILE,
        videoInterviewStatus: VideoInterviewStatus.NOT_STARTED, videoProfile: video } },
    };

    beforeEach(() => {
      prisma.candidate.findUnique.mockResolvedValue(candidate);
      prisma.user.findUnique.mockResolvedValue({
        organisation: { id: 'org_acme', name: 'Acme', status: 'ACTIVE' },
        orgMemberProfile: { status: 'ACTIVE', organisationId: 'org_acme', permissions: ['candidates.read'] },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue({ userId: 'usr_candidate', visibleToRecruiters: true, blockedOrganisations: [], user: { role: UserRole.CANDIDATE, isActive: true } });
      prisma.recruiterVideoUnlock = {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'unlock1' }),
      };
      prisma.application = { count: jest.fn().mockResolvedValue(0) };
      prisma.$queryRaw = jest.fn().mockResolvedValue([]);
    });

    it('shows metadata without a free full-video URL', async () => {
      const result = await service.getRecruiterVideoProfile(mockRecruiterActor, 'cand_other');
      expect(result.hasVideo).toBe(true);
      expect(result.unlocked).toBe(false);
      expect(result.unlockCost).toBe(1);
      expect(result.playbackUrl).toBeNull();
    });

    it('denies full video streaming before the one-token unlock', async () => {
      await expect(service.streamRecruiterVideo(mockRecruiterActor, 'cand_other', undefined, {} as any))
        .rejects.toThrow(ForbiddenException);
      await expect(service.getRecruiterPlaybackUrl(mockRecruiterActor, 'cand_other'))
        .rejects.toThrow(ForbiddenException);
    });

    it('charges exactly one token once when the organisation unlocks video', async () => {
      const response = await service.unlockRecruiterVideo(mockRecruiterActor, 'cand_other');
      expect(response.chargedTokens).toBe(1);
      expect(tokens.consume).toHaveBeenCalledWith(
        expect.objectContaining({ organisationId: 'org_acme' }),
        expect.objectContaining({ feature: 'RECRUITER_VIDEO_UNLOCK', amount: 1 }), prisma,
      );
      expect(prisma.recruiterVideoUnlock.create).toHaveBeenCalledTimes(1);
    });

    it('charges nothing if another recruiter already purchased the org-wide video unlock', async () => {
      prisma.recruiterVideoUnlock.findUnique.mockResolvedValue({ id: 'unlocked' });
      const response = await service.unlockRecruiterVideo(mockRecruiterActor, 'cand_other');
      expect(response.chargedTokens).toBe(0);
      expect(tokens.consume).not.toHaveBeenCalled();
    });

    it('permits playback after the organisation has unlocked this video', async () => {
      prisma.recruiterVideoUnlock.findUnique.mockResolvedValue({ id: 'unlock1' });
      const result = await service.getRecruiterPlaybackUrl(mockRecruiterActor, 'cand_other');
      expect(result.playbackUrl).toContain('/stream');
    });

    it('denies recruiter previews without candidate sharing consent', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue({ userId: 'usr_candidate', visibleToRecruiters: false, blockedOrganisations: [], user: { role: UserRole.CANDIDATE, isActive: true } });
      await expect(service.getRecruiterVideoProfile(mockRecruiterActor, 'cand_other'))
        .rejects.toThrow(ForbiddenException);
    });

    it('blocks the candidate role from using recruiter video endpoints', async () => {
      await expect(service.getRecruiterVideoProfile(mockActor, 'cand_other'))
        .rejects.toThrow(ForbiddenException);
    });

    it('does not stream non-existent videos', async () => {
      prisma.candidate.findUnique.mockResolvedValue({ id: 'empty', firstName: 'No', lastName: 'Video', user: { candidateProfile: { videoProfile: null } } });
      await expect(service.streamRecruiterVideo(mockRecruiterActor, 'empty', undefined, {} as any))
        .rejects.toThrow(NotFoundException);
    });
  });

  describe('Cloudflare R2 Video Lifecycle & Presigned Playback', () => {
    const mockFile = {
      originalname: 'intro.mp4',
      buffer: Buffer.from('mock_video_bytes'),
      mimetype: 'video/mp4',
      size: 5 * 1024 * 1024,
    };

    beforeEach(() => {
      r2Storage.isConfigured.mockReturnValue(true);
    });

    it('uploads video to R2 and generates presigned playback URL with thumbnailKey null', async () => {
      const user = createMockUser({ videoMode: CandidateVideoMode.NONE, videoProfile: null });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});

      const mockUpsertedVideo = {
        id: 'vp_r2_1',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: null,
        durationSeconds: 60,
        sizeBytes: 16,
        mimeType: 'video/mp4',
        metrics: { storageProvider: 'r2', r2Bucket: 'clyptus-candidate-media' },
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prisma.videoProfile.upsert.mockResolvedValue(mockUpsertedVideo);

      const result = (await service.uploadVideoProfile(mockActor, mockFile, {
        durationSeconds: 60,
        consentGiven: true,
      })) as VideoProfileResponse;

      expect(r2Storage.uploadVideo).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'candidates/prof_cand_1/video-mock-uuid.mp4',
          contentType: 'video/mp4',
        }),
      );
      expect(r2Storage.uploadThumbnail).not.toHaveBeenCalled();
      expect(prisma.videoProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
            thumbnailKey: null,
            metrics: expect.objectContaining({
              storageProvider: 'r2',
              r2Bucket: 'clyptus-candidate-media',
            }),
          }),
        }),
      );
      expect(result.storageProvider).toBe('r2');
      expect(result.playbackUrl).toContain('clyptus-candidate-media');
      expect(result.thumbnailUrl).toBeNull();
    });

    it('preserves previous video and does not write DB if R2 upload fails', async () => {
      const oldVideo = {
        id: 'vp_old',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/old-video.mp4',
        thumbnailKey: 'candidates/prof_cand_1/old-thumb.jpg',
        metrics: { storageProvider: 'r2' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldVideo,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      r2Storage.uploadVideo.mockRejectedValueOnce(new Error('R2 Network Timeout'));

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow('R2 Network Timeout');

      expect(prisma.videoProfile.upsert).not.toHaveBeenCalled();
      expect(r2Storage.deleteObject).not.toHaveBeenCalledWith(oldVideo.storageKey);
      expect(storage.deletePrivateObject).not.toHaveBeenCalled();
    });

    it('rolls back newly uploaded R2 files and preserves old video if DB upsert fails', async () => {
      const oldVideo = {
        id: 'vp_old',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'legacy_storage/old-video.mp4',
        thumbnailKey: 'legacy_storage/old-thumb.jpg',
        metrics: { storageProvider: 'local' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldVideo,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.videoProfile.upsert.mockRejectedValueOnce(new Error('Prisma unique constraint failure'));

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow('Prisma unique constraint failure');

      // Newly uploaded R2 object rolled back
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('candidates/prof_cand_1/video-mock-uuid.mp4');

      // Previous valid video is untouched
      expect(storage.deletePrivateObject).not.toHaveBeenCalledWith(oldVideo.storageKey);
      expect(storage.deletePrivateObject).not.toHaveBeenCalledWith(oldVideo.thumbnailKey);
    });

    it('rolls back transaction and deletes newly uploaded R2 object when candidateProfile update fails', async () => {
      const oldVideo = {
        id: 'vp_old',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'legacy_storage/old-video.mp4',
        thumbnailKey: 'legacy_storage/old-thumb.jpg',
        metrics: { storageProvider: 'local' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldVideo,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.videoProfile.upsert.mockResolvedValue({ id: 'vp_new' });
      prisma.candidateProfile.update.mockRejectedValueOnce(new Error('Candidate profile update failed in transaction'));

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow('Candidate profile update failed in transaction');

      // Newly uploaded R2 object rolled back
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('candidates/prof_cand_1/video-mock-uuid.mp4');

      // Previous valid video is untouched
      expect(storage.deletePrivateObject).not.toHaveBeenCalledWith(oldVideo.storageKey);
      expect(storage.deletePrivateObject).not.toHaveBeenCalledWith(oldVideo.thumbnailKey);
    });

    it('continues successfully if previous video artifact cleanup fails after replacement DB commit, but logs error', async () => {
      const oldR2Video = {
        id: 'vp_old_r2',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-old-uuid.mp4',
        thumbnailKey: null,
        metrics: { storageProvider: 'r2' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldR2Video,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'vp_new_r2',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: null,
        durationSeconds: 60,
        sizeBytes: 16,
        metrics: { storageProvider: 'r2' },
      });
      r2Storage.deleteObject.mockRejectedValueOnce(new Error('R2 network blip during old key deletion'));

      const result = await service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true });

      expect(result.hasVideo).toBe(true);
      expect(result.durationSeconds).toBe(60);
    });

    it('deletes previous local storage artifacts only AFTER replacement upload and DB update succeed', async () => {
      const oldVideo = {
        id: 'vp_old',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-profile-123.mp4',
        thumbnailKey: 'candidates/prof_cand_1/video-thumbnail-123.jpg',
        metrics: { storageProvider: 'local' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldVideo,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'vp_new',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: 'candidates/prof_cand_1/thumb-mock-uuid.jpg',
        durationSeconds: 60,
        sizeBytes: 16,
        metrics: { storageProvider: 'r2' },
      });

      await service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true });

      // Cleaned up old local files
      expect(storage.deletePrivateObject).toHaveBeenCalledWith(oldVideo.storageKey);
      expect(storage.deletePrivateObject).toHaveBeenCalledWith(oldVideo.thumbnailKey);
    });

    it('deletes previous R2 storage artifacts only AFTER replacement upload and DB update succeed', async () => {
      const oldR2Video = {
        id: 'vp_old_r2',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-old-uuid.mp4',
        thumbnailKey: 'candidates/prof_cand_1/thumb-old-uuid.jpg',
        metrics: { storageProvider: 'r2' },
      };
      const user = createMockUser({
        videoMode: CandidateVideoMode.PROFILE,
        videoProfile: oldR2Video,
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'vp_new_r2',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: 'candidates/prof_cand_1/thumb-mock-uuid.jpg',
        durationSeconds: 60,
        sizeBytes: 16,
        metrics: { storageProvider: 'r2' },
      });

      await service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true });

      // Cleaned up old R2 files
      expect(r2Storage.deleteObject).toHaveBeenCalledWith(oldR2Video.storageKey);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith(oldR2Video.thumbnailKey);
    });

    it('candidate can obtain short-lived presigned URL for own video profile', async () => {
      const user = createMockUser({
        videoProfile: {
          id: 'vp_1',
          storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
          thumbnailKey: 'candidates/prof_cand_1/thumb-mock-uuid.jpg',
          metrics: { storageProvider: 'r2' },
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const result = await service.getCandidatePlaybackUrl(mockActor);

      expect(result.storageProvider).toBe('r2');
      expect(result.playbackUrl).toContain('clyptus-candidate-media');
      expect(result.thumbnailUrl).toContain('clyptus-candidate-media');
      expect(result.expiresInSeconds).toBe(900);
      expect(r2Storage.getPresignedPlaybackUrl).toHaveBeenCalledWith('candidates/prof_cand_1/video-mock-uuid.mp4');
    });

    it('candidate cannot obtain playback URL if no video exists', async () => {
      const user = createMockUser({ videoProfile: null });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      await expect(service.getCandidatePlaybackUrl(mockActor)).rejects.toThrow(NotFoundException);
    });

    it('candidate cannot access another candidate video via self-service', async () => {
      // Actor is usr_cand_1, queries only userId: mockActor.userId
      prisma.candidateProfile.findUnique.mockResolvedValue(null);

      await expect(service.getCandidatePlaybackUrl(mockActor)).rejects.toThrow(NotFoundException);
      expect(prisma.candidateProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mockActor.userId },
        include: { videoProfile: true },
      });
    });

    it('authorized recruiter can obtain presigned playback URL for any candidate', async () => {
      prisma.candidate.findUnique.mockResolvedValue({
        id: 'cand_ats_1',
        firstName: 'Ananya',
        lastName: 'Patel',
        user: {
          candidateProfile: {
            id: 'prof_ananya',
            videoProfile: {
              id: 'vp_ananya',
              consentGivenAt: new Date(),
              storageKey: 'candidates/prof_ananya/video-uuid.mp4',
              thumbnailKey: 'candidates/prof_ananya/thumb-uuid.jpg',
              metrics: { storageProvider: 'r2' },
            },
          },
        },
      });

      const result = await service.getRecruiterPlaybackUrl(mockRecruiterActor, 'cand_ats_1');

      expect(result.candidateName).toBe('Ananya Patel');
      expect(result.storageProvider).toBe('r2');
      expect(result.playbackUrl).toContain('clyptus-candidate-media');
      expect(result.expiresInSeconds).toBe(900);
    });

    it('authorized recruiter can obtain presigned URL for unbridged talent pool candidate', async () => {
      prisma.candidate.findUnique.mockResolvedValue(null);
      prisma.candidateProfile.findFirst.mockResolvedValue({
        id: 'prof_global_pool',
        userId: 'usr_global_pool',
        user: { firstName: 'Global', lastName: 'Talent' },
        videoProfile: {
          id: 'vp_global',
          consentGivenAt: new Date(),
          storageKey: 'candidates/prof_global_pool/video-uuid.mp4',
          thumbnailKey: null,
          metrics: { storageProvider: 'r2' },
        },
      });

      const result = await service.getRecruiterPlaybackUrl(mockRecruiterActor, 'prof_global_pool');

      expect(result.candidateName).toBe('Global Talent');
      expect(result.storageProvider).toBe('r2');
      expect(result.thumbnailUrl).toBeNull();
    });

    it('unauthorized recruiter or missing organisation is denied playback URL', async () => {
      const recruiterNoOrg = { ...mockRecruiterActor, organisationId: undefined };

      await expect(
        service.getRecruiterPlaybackUrl(recruiterNoOrg, 'cand_1'),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.getRecruiterPlaybackUrl(mockActor, 'cand_1'), // Candidate role calling recruiter endpoint
      ).rejects.toThrow(ForbiddenException);
    });

    it('backward compatibility: legacy local videos return local streaming URLs and stream via pipe', async () => {
      const legacyVideo = {
        id: 'vp_legacy',
        storageKey: 'candidates/prof_cand_1/video-profile-123.mp4',
        thumbnailKey: 'candidates/prof_cand_1/video-thumbnail-123.jpg',
        metrics: { storageProvider: 'local' },
      };
      const user = createMockUser({ videoProfile: legacyVideo });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const urls = await service.getCandidatePlaybackUrl(mockActor);

      expect(urls.storageProvider).toBe('local');
      expect(urls.playbackUrl).toBe('/api/v1/candidate/video-profile/stream');
      expect(urls.thumbnailUrl).toBe('/api/v1/candidate/video-profile/thumbnail');
    });

    it('stream endpoints redirect with HTTP 307 when video is stored in R2', async () => {
      const user = createMockUser({
        videoProfile: {
          id: 'vp_r2',
          storageKey: 'candidates/prof_cand_1/video-r2.mp4',
          thumbnailKey: 'candidates/prof_cand_1/thumb-r2.jpg',
          metrics: { storageProvider: 'r2' },
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);

      const mockRes: any = {
        redirect: jest.fn(),
      };

      await service.streamVideo(mockActor, undefined, mockRes);
      expect(mockRes.redirect).toHaveBeenCalledWith(307, expect.stringContaining('clyptus-candidate-media'));

      await service.streamThumbnail(mockActor, mockRes);
      expect(mockRes.redirect).toHaveBeenCalledWith(307, expect.stringContaining('clyptus-candidate-media'));
    });

    it('recruiter stream endpoints redirect with HTTP 307 when video is stored in R2', async () => {
      prisma.candidate.findUnique.mockResolvedValue({
        id: 'cand_1',
        firstName: 'Test',
        lastName: 'Candidate',
        user: {
          candidateProfile: {
            videoProfile: {
              id: 'vp_r2',
              consentGivenAt: new Date(),
              storageKey: 'candidates/cand_1/video-r2.mp4',
              thumbnailKey: 'candidates/cand_1/thumb-r2.jpg',
              metrics: { storageProvider: 'r2' },
            },
          },
        },
      });

      const mockRes: any = {
        redirect: jest.fn(),
      };

      await service.streamRecruiterVideo(mockRecruiterActor, 'cand_1', undefined, mockRes);
      expect(mockRes.redirect).toHaveBeenCalledWith(307, expect.stringContaining('clyptus-candidate-media'));

      await service.streamRecruiterThumbnail(mockRecruiterActor, 'cand_1', mockRes);
      expect(mockRes.redirect).toHaveBeenCalledWith(307, expect.stringContaining('clyptus-candidate-media'));
    });

    it('deleteVideoProfile correctly deletes R2 objects when stored in R2', async () => {
      const user = createMockUser({
        videoProfile: {
          id: 'vp_r2',
          storageKey: 'candidates/prof_cand_1/video-r2.mp4',
          thumbnailKey: 'candidates/prof_cand_1/thumb-r2.jpg',
          metrics: { storageProvider: 'r2' },
        },
      });
      prisma.candidateProfile.findUnique.mockResolvedValue(user.candidateProfile);
      prisma.videoProfile.delete.mockResolvedValue({});
      prisma.candidateProfile.update.mockResolvedValue({});

      const result = await service.deleteVideoProfile(mockActor);

      expect(result.success).toBe(true);
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('candidates/prof_cand_1/video-r2.mp4');
      expect(r2Storage.deleteObject).toHaveBeenCalledWith('candidates/prof_cand_1/thumb-r2.jpg');
      expect(storage.deletePrivateObject).not.toHaveBeenCalled();
    });

    it('rejects video upload with ServiceUnavailableException if Cloudflare R2 is not configured', async () => {
      r2Storage.isConfigured.mockReturnValue(false);
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

      await expect(
        service.uploadVideoProfile(mockActor, mockFile, { durationSeconds: 60, consentGiven: true }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('accepts video up to 300 seconds (5 minutes) and persists R2 metadata', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
      prisma.candidateProfile.update.mockResolvedValue({});
      prisma.videoProfile.upsert.mockResolvedValue({
        id: 'vp_300s',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-mock-uuid.mp4',
        thumbnailKey: null,
        durationSeconds: 300,
        sizeBytes: 45 * 1024 * 1024,
        metrics: { storageProvider: 'r2', r2Bucket: 'clyptus-candidate-media' },
      });

      const result = (await service.uploadVideoProfile(mockActor, mockFile, {
        durationSeconds: 300,
        consentGiven: true,
      })) as VideoProfileResponse;

      expect(result.durationSeconds).toBe(300);
      expect(result.storageProvider).toBe('r2');
      expect(r2Storage.uploadVideo).toHaveBeenCalled();
    });

    it('updateVideoAnalysis merges metrics while preserving storageProvider and r2Bucket', async () => {
      const existingVideo = {
        id: 'vp_existing_r2',
        candidateProfileId: 'prof_cand_1',
        storageKey: 'candidates/prof_cand_1/video-1.mp4',
        metrics: {
          storageProvider: 'r2',
          r2Bucket: 'clyptus-candidate-media',
          uploadedAt: '2026-10-18T00:00:00.000Z',
        },
      };
      prisma.videoProfile.findUnique.mockResolvedValue(existingVideo);
      prisma.videoProfile.update.mockImplementation(({ data }: any) => Promise.resolve({ ...existingVideo, ...data }));

      const updated = await service.updateVideoAnalysis('vp_existing_r2', {
        analysisStatus: 'COMPLETED' as any,
        transcript: 'Hello, I am a senior engineer with 5 years experience...',
        fluencyScore: 92,
        communicationScore: 88,
        grammarScore: 95,
        metrics: {
          // Attempting to pass custom analysis metrics or accidentally overriding storageProvider
          speechPaceWpm: 140,
          storageProvider: 'overwritten_value', // should be protected
        },
      });

      expect(prisma.videoProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'vp_existing_r2' },
          data: expect.objectContaining({
            transcript: expect.stringContaining('Hello, I am a senior engineer'),
            fluencyScore: 92,
            metrics: expect.objectContaining({
              storageProvider: 'r2', // Protected!
              r2Bucket: 'clyptus-candidate-media', // Protected!
              speechPaceWpm: 140,
            }),
          }),
        }),
      );
      expect((updated.metrics as any).storageProvider).toBe('r2');
    });

    it('updateVideoAnalysis throws NotFoundException if video profile does not exist', async () => {
      prisma.videoProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.updateVideoAnalysis('non_existent_vp', { fluencyScore: 90 }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('Candidate Video Processing Status Endpoint (GET /candidate/video-profile/status)', () => {
    it('returns IDLE status when candidate has no video profile', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue({
        id: 'prof_cand_1',
        videoProfile: null,
      });

      const status = await service.getVideoProcessingStatus(mockActor);

      expect(status).toEqual({
        hasVideo: false,
        status: MediaProcessingStatus.IDLE,
      });
    });

    it('returns QUEUED / PROCESSING status for active background jobs without leaking staging paths or credentials', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue({
        id: 'prof_cand_1',
        videoProfile: {
          id: 'vp_1',
          storageKey: 'staging/candidates/prof_cand_1/staging-up_test123.webm',
          durationSeconds: 0,
          sizeBytes: 1000,
          updatedAt: new Date('2026-10-18T10:00:00Z'),
          metrics: {
            currentUploadId: 'up_test123',
            r2Bucket: 'clyptus-candidate-media', // internal - must not leak
            mediaProcessing: {
              status: MediaProcessingStatus.PROCESSING,
              uploadId: 'up_test123',
              jobId: 'job_456',
              stagingKey: 'staging/candidates/prof_cand_1/staging-up_test123.webm', // must not leak
            },
          },
        },
      });

      const status = await service.getVideoProcessingStatus(mockActor);

      expect(status.hasVideo).toBe(false);
      expect(status.status).toBe(MediaProcessingStatus.PROCESSING);
      expect(status.uploadId).toBe('up_test123');
      // SECURITY CHECK: internal staging key and bucket name must never be exposed
      expect((status as any).stagingKey).toBeUndefined();
      expect((status as any).storageKey).toBeUndefined();
      expect((status as any).r2Bucket).toBeUndefined();
      expect((status as any).jobId).toBeUndefined();
    });

    it('returns COMPLETED status with presigned playback URLs when worker has finished', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue({
        id: 'prof_cand_1',
        videoProfile: {
          id: 'vp_1',
          storageKey: 'candidates/prof_cand_1/video-up_test123.mp4',
          thumbnailKey: 'candidates/prof_cand_1/thumb-up_test123.jpg',
          durationSeconds: 65,
          sizeBytes: 5242880,
          updatedAt: new Date('2026-10-18T10:05:00Z'),
          metrics: {
            currentUploadId: 'up_test123',
            storageProvider: 'r2',
            mediaProcessing: {
              status: MediaProcessingStatus.COMPLETED,
              uploadId: 'up_test123',
            },
          },
        },
      });

      const status = await service.getVideoProcessingStatus(mockActor);

      expect(status.hasVideo).toBe(true);
      expect(status.status).toBe(MediaProcessingStatus.COMPLETED);
      expect(status.uploadId).toBe('up_test123');
      expect(status.durationSeconds).toBe(65);
      expect(status.sizeBytes).toBe(5242880);
      expect(status.playbackUrl).toContain('clyptus-candidate-media');
      expect(status.thumbnailUrl).toContain('clyptus-candidate-media');
    });

    it('returns FAILED status with sanitized error message when transcode failed', async () => {
      prisma.candidateProfile.findUnique.mockResolvedValue({
        id: 'prof_cand_1',
        videoProfile: {
          id: 'vp_1',
          storageKey: 'staging/candidates/prof_cand_1/staging-up_failed.webm',
          durationSeconds: 0,
          sizeBytes: 1000,
          updatedAt: new Date('2026-10-18T10:00:00Z'),
          metrics: {
            currentUploadId: 'up_failed',
            mediaProcessing: {
              status: MediaProcessingStatus.FAILED,
              uploadId: 'up_failed',
              error: 'FFmpeg transcode failed: corrupt video container',
            },
          },
        },
      });

      const status = await service.getVideoProcessingStatus(mockActor);

      expect(status.hasVideo).toBe(false);
      expect(status.status).toBe(MediaProcessingStatus.FAILED);
      expect(status.uploadId).toBe('up_failed');
      expect(status.error).toBe('FFmpeg transcode failed: corrupt video container');
    });

    it('requires CANDIDATE role authentication for status retrieval', async () => {
      await expect(
        service.getVideoProcessingStatus({ ...mockActor, role: UserRole.RECRUITER } as any),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

    describe('Direct Browser-to-R2 Uploads (Phase 1)', () => {
      describe('initiateDirectUpload', () => {
        it('requires valid candidate authentication', async () => {
          await expect(
            service.initiateDirectUpload(
              { ...mockActor, role: UserRole.RECRUITER } as any,
              { fileName: 'video.mp4', contentType: 'video/mp4', sizeBytes: 1048576, consent: true },
            ),
          ).rejects.toThrow(UnauthorizedException);
        });

        it('requires candidate consent', async () => {
          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 1048576,
              consent: false,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects missing or non-positive file size', async () => {
          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 0,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects oversized file (> 100MB)', async () => {
          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 106 * 1024 * 1024,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects unsupported file formats', async () => {
          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.exe',
              contentType: 'application/x-msdownload',
              sizeBytes: 1048576,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects duration outside 30s-300s window', async () => {
          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 1048576,
              durationSeconds: 15,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);

          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 1048576,
              durationSeconds: 350,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects upload when AI Video Interview is active (mutual exclusivity)', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue({
            ...createMockUser().candidateProfile,
            videoMode: CandidateVideoMode.INTERVIEW,
          });

          await expect(
            service.initiateDirectUpload(mockActor, {
              fileName: 'video.mp4',
              contentType: 'video/mp4',
              sizeBytes: 1048576,
              consent: true,
            }),
          ).rejects.toThrow(ConflictException);
        });

        it('generates candidate-scoped key and presigned upload URL', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          const result = await service.initiateDirectUpload(mockActor, {
            fileName: 'my-intro.mp4',
            contentType: 'video/mp4',
            sizeBytes: 5242880,
            durationSeconds: 60,
            consent: true,
          });

          expect(result.uploadUrl).toContain('clyptus-candidate-media');
          expect(result.uploadUrl).toContain('mock-put');
          expect(result.storageKey).toBe('candidates/prof_cand_1/video-mock-uuid.mp4');
          expect(result.uploadId).toMatch(/^up_/);
          expect(result.expiresInSeconds).toBe(900);
          expect(result.maxSizeBytes).toBe(104857600);
        });
      });

      describe('confirmDirectUpload', () => {
        it('requires valid candidate authentication', async () => {
          await expect(
            service.confirmDirectUpload(
              { ...mockActor, role: UserRole.RECRUITER } as any,
              { uploadId: 'up_123', storageKey: 'candidates/prof_cand_1/video-123.mp4', consent: true },
            ),
          ).rejects.toThrow(UnauthorizedException);
        });

        it('strictly rejects confirmation when explicit consent is missing or false', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: 'up_123',
              storageKey: 'candidates/prof_cand_1/video-123.mp4',
              consent: false,
            }),
          ).rejects.toThrow(new BadRequestException('Consent is required to save and analyze your video profile'));

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: 'up_123',
              storageKey: 'candidates/prof_cand_1/video-123.mp4',
            } as any),
          ).rejects.toThrow(new BadRequestException('Consent is required to save and analyze your video profile'));
        });

        it('prevents uploading or overwriting another candidate storage key', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: 'up_123',
              storageKey: 'candidates/prof_OTHER_cand/video-123.mp4',
              consent: true,
            }),
          ).rejects.toThrow(ForbiddenException);
        });

        it('rejects path traversal attempts in storageKey', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: 'up_123',
              storageKey: 'candidates/prof_cand_1/../../../secret.mp4',
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);
        });

        it('rejects forged or malformed upload IDs', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: 'up_forged_random_token',
              storageKey: 'candidates/prof_cand_1/video-123.mp4',
              consent: true,
            }),
          ).rejects.toThrow(new ForbiddenException('Invalid upload authorization: malformed or untrusted upload ID'));
        });

        it('rejects another candidate upload authorization token', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          // Token generated for a different candidate (prof_OTHER_cand)
          const otherCandidateUploadId = service.generateUploadAuthorization(
            'prof_OTHER_cand',
            'candidates/prof_cand_1/video-123.mp4',
          );

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: otherCandidateUploadId,
              storageKey: 'candidates/prof_cand_1/video-123.mp4',
              consent: true,
            }),
          ).rejects.toThrow(
            new ForbiddenException(
              'Invalid upload authorization: storage key or candidate identity does not match server authorization',
            ),
          );
        });

        it('rejects when storageKey does not match the server-generated authorization', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          // Token generated for video-authorized.mp4
          const uploadId = service.generateUploadAuthorization(
            'prof_cand_1',
            'candidates/prof_cand_1/video-authorized.mp4',
          );

          // Candidate attempts to confirm an arbitrary/different video-tampered.mp4
          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId,
              storageKey: 'candidates/prof_cand_1/video-tampered.mp4',
              consent: true,
            }),
          ).rejects.toThrow(
            new ForbiddenException(
              'Invalid upload authorization: storage key or candidate identity does not match server authorization',
            ),
          );
        });

        it('rejects expired upload authorizations', async () => {
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);

          // Generate token with negative TTL (already expired)
          const expiredUploadId = service.generateUploadAuthorization(
            'prof_cand_1',
            'candidates/prof_cand_1/video-123.mp4',
            -1000,
          );

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: expiredUploadId,
              storageKey: 'candidates/prof_cand_1/video-123.mp4',
              consent: true,
            }),
          ).rejects.toThrow(
            new BadRequestException('Upload authorization has expired. Please initiate a new upload.'),
          );
        });

        it('throws NotFoundException when object does not exist in R2', async () => {
          const storageKey = 'candidates/prof_cand_1/video-123.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
          r2Storage.headObject.mockRejectedValueOnce(new NotFoundException('Object not found in R2'));

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: validUploadId,
              storageKey,
              consent: true,
            }),
          ).rejects.toThrow(NotFoundException);
        });

        it('rejects empty object (0 bytes) and deletes orphaned object', async () => {
          const storageKey = 'candidates/prof_cand_1/video-123.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
          r2Storage.headObject.mockResolvedValueOnce({ contentLength: 0, contentType: 'video/mp4' });

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: validUploadId,
              storageKey,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);

          expect(r2Storage.deleteObject).toHaveBeenCalledWith(storageKey);
        });

        it('rejects oversized object (> 100MB) and deletes from R2', async () => {
          const storageKey = 'candidates/prof_cand_1/video-123.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);
          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
          r2Storage.headObject.mockResolvedValueOnce({
            contentLength: 106 * 1024 * 1024,
            contentType: 'video/mp4',
          });

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: validUploadId,
              storageKey,
              consent: true,
            }),
          ).rejects.toThrow(BadRequestException);

          expect(r2Storage.deleteObject).toHaveBeenCalledWith(storageKey);
        });

        it('successfully confirms direct upload, saves VideoProfile, and prevents replay attacks', async () => {
          const storageKey = 'candidates/prof_cand_1/video-mock-uuid.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);

          const previousProfile = {
            ...createMockUser().candidateProfile,
            videoProfile: {
              id: 'vp_old',
              storageKey: 'candidates/prof_cand_1/video-old.mp4',
              thumbnailKey: 'candidates/prof_cand_1/thumb-old.jpg',
              durationSeconds: 45,
              sizeBytes: 2000000,
              metrics: { storageProvider: 'r2' },
            },
          };
          prisma.candidateProfile.findUnique.mockResolvedValue(previousProfile);
          r2Storage.headObject.mockResolvedValueOnce({
            contentLength: 5242880,
            contentType: 'video/mp4',
          });

          const createdVideoProfile = {
            id: 'vp_new',
            candidateProfileId: 'prof_cand_1',
            storageKey,
            thumbnailKey: null,
            durationSeconds: 60,
            sizeBytes: 5242880,
            mimeType: 'video/mp4',
            consentGivenAt: new Date(),
            analysisStatus: 'NOT_STARTED',
            createdAt: new Date(),
            updatedAt: new Date(),
            metrics: { storageProvider: 'r2' },
          };
          prisma.videoProfile.upsert.mockResolvedValue(createdVideoProfile);

          const result = await service.confirmDirectUpload(mockActor, {
            uploadId: validUploadId,
            storageKey,
            durationSeconds: 60,
            consent: true,
          });

          expect(result.hasVideo).toBe(true);
          expect(result.videoMode).toBe(CandidateVideoMode.PROFILE);
          expect(result.sizeBytes).toBe(5242880);
          expect(result.hasThumbnail).toBe(false);
          expect(result.playbackUrl).toContain(storageKey);
          expect(r2Storage.deleteObject).toHaveBeenCalledWith('candidates/prof_cand_1/video-old.mp4');

          // Replay attempt with same consumed uploadId must be rejected
          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: validUploadId,
              storageKey,
              durationSeconds: 60,
              consent: true,
            }),
          ).rejects.toThrow(new BadRequestException('This upload authorization has already been completed'));
        });

        it('returns existing successful result idempotently when confirmation is retried for an already-committed upload', async () => {
          const storageKey = 'candidates/prof_cand_1/video-committed.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);

          const committedUser = createMockUser({
            videoMode: CandidateVideoMode.PROFILE,
            videoProfile: {
              id: 'vp_committed',
              candidateProfileId: 'prof_cand_1',
              storageKey,
              thumbnailKey: null,
              durationSeconds: 60,
              sizeBytes: 5242880,
              mimeType: 'video/mp4',
              consentGivenAt: new Date(),
              analysisStatus: 'NOT_STARTED',
              createdAt: new Date(),
              updatedAt: new Date(),
              metrics: { storageProvider: 'r2' },
            },
          });
          prisma.candidateProfile.findUnique.mockResolvedValue(committedUser.candidateProfile);

          // Mark upload authorization as already consumed (simulating lost HTTP response after commit)
          service.markUploadConsumed(validUploadId);

          const result = await service.confirmDirectUpload(mockActor, {
            uploadId: validUploadId,
            storageKey,
            durationSeconds: 60,
            consent: true,
          });

          expect(result.hasVideo).toBe(true);
          expect(result.id).toBe('vp_committed');
          expect(result.videoMode).toBe(CandidateVideoMode.PROFILE);
          expect(result.playbackUrl).toContain(storageKey);
          // Does not re-query R2 headObject or re-execute database transaction on retry
          expect(r2Storage.headObject).not.toHaveBeenCalled();
          expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('cleans up newly uploaded R2 object on database transaction failure', async () => {
          const storageKey = 'candidates/prof_cand_1/video-mock-uuid.mp4';
          const validUploadId = service.generateUploadAuthorization('prof_cand_1', storageKey);

          prisma.candidateProfile.findUnique.mockResolvedValue(createMockUser().candidateProfile);
          r2Storage.headObject.mockResolvedValueOnce({
            contentLength: 5242880,
            contentType: 'video/mp4',
          });
          prisma.$transaction.mockRejectedValueOnce(new Error('DB Connection Terminated'));

          await expect(
            service.confirmDirectUpload(mockActor, {
              uploadId: validUploadId,
              storageKey,
              durationSeconds: 60,
              consent: true,
            }),
          ).rejects.toThrow('DB Connection Terminated');

          expect(r2Storage.deleteObject).toHaveBeenCalledWith(storageKey);
        });
      });
    });
  });
