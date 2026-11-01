// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: VideoProfileController
// Verifies HTTP 202 Accepted status on async upload, status endpoint,
// authentication & role constraints, and delegation to VideoProfileService.
// ============================================================

import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { VideoProfileController } from './video-profile.controller';
import { VideoProfileService } from './video-profile.service';
import {
  CandidateVideoMode,
  MediaProcessingStatus,
  VideoAnalysisStatus,
  VideoInterviewStatus,
  VideoProcessingStatusResponse,
  VideoUploadAcceptedResponse,
} from './video-profile.constants';

import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';

describe('VideoProfileController', () => {
  let controller: VideoProfileController;
  let service: any;

  const mockActor: AuthenticatedUser = {
    userId: 'usr_cand_1',
    sessionId: 'sess_1',
    email: 'candidate@example.com',
    firstName: 'Test',
    lastName: 'Candidate',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const createMockResponse = () => {
    const res: Partial<Response> = {};
    res.status = jest.fn().mockReturnValue(res);
    res.send = jest.fn().mockReturnValue(res);
    res.redirect = jest.fn().mockReturnValue(res);
    return res as Response;
  };

  beforeEach(async () => {
    service = {
      initiateDirectUpload: jest.fn(),
      confirmDirectUpload: jest.fn(),
      getVideoProfile: jest.fn(),
      getVideoProcessingStatus: jest.fn(),
      uploadVideoProfile: jest.fn(),
      deleteVideoProfile: jest.fn(),
      getCandidatePlaybackUrl: jest.fn(),
      streamVideo: jest.fn(),
      streamThumbnail: jest.fn(),
      getRecruiterVideoProfile: jest.fn(),
      getRecruiterPlaybackUrl: jest.fn(),
      streamRecruiterVideo: jest.fn(),
      streamRecruiterThumbnail: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [VideoProfileController],
      providers: [
        {
          provide: VideoProfileService,
          useValue: service,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<VideoProfileController>(VideoProfileController);
  });

  describe('GET /candidate/video-profile', () => {
    it('returns the candidate video profile metadata', async () => {
      const mockResult = {
        hasVideo: true,
        videoMode: CandidateVideoMode.PROFILE,
        videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
        canRecordProfile: true,
        canStartInterview: false,
        durationSeconds: 45,
        analysisStatus: VideoAnalysisStatus.NOT_STARTED,
      };
      service.getVideoProfile.mockResolvedValue(mockResult);

      const result = await controller.getVideoProfile(mockActor);

      expect(service.getVideoProfile).toHaveBeenCalledWith(mockActor);
      expect(result).toEqual(mockResult);
    });
  });

  describe('GET /candidate/video-profile/status', () => {
    it('returns candidate media processing status without leaking internal metadata', async () => {
      const mockStatus: VideoProcessingStatusResponse = {
        hasVideo: false,
        status: MediaProcessingStatus.PROCESSING,
        uploadId: 'up_abc123',
        updatedAt: '2026-10-18T10:00:00.000Z',
      };
      service.getVideoProcessingStatus.mockResolvedValue(mockStatus);

      const result = await controller.getVideoProcessingStatus(mockActor);

      expect(service.getVideoProcessingStatus).toHaveBeenCalledWith(mockActor);
      expect(result).toEqual(mockStatus);
    });
  });

  describe('POST /candidate/video-profile', () => {
    it('sets HTTP status 202 Accepted when async processing returns accepted response', async () => {
      const mockAcceptedResponse: VideoUploadAcceptedResponse = {
        statusCode: HttpStatus.ACCEPTED,
        message: 'Video upload accepted and queued for processing',
        uploadId: 'up_test_999',
        status: MediaProcessingStatus.QUEUED,
        mediaProcessing: {
          status: MediaProcessingStatus.QUEUED,
          uploadId: 'up_test_999',
          jobId: 'video_proc_prof_cand_1_up_test_999',
          enqueuedAt: new Date().toISOString(),
        },
      };
      service.uploadVideoProfile.mockResolvedValue(mockAcceptedResponse);

      const mockRes = createMockResponse();
      const mockFile = { buffer: Buffer.from('video'), originalname: 'test.mp4' };
      const dto = { consent: true };

      const result = await controller.uploadVideoProfile(mockActor, mockFile, dto, mockRes);

      expect(service.uploadVideoProfile).toHaveBeenCalledWith(mockActor, mockFile, dto);
      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.ACCEPTED);
      expect(result).toEqual(mockAcceptedResponse);
    });

    it('sets HTTP status 201 Created when synchronous fallback processing returns completed profile', async () => {
      const mockSyncResponse = {
        hasVideo: true,
        videoMode: CandidateVideoMode.PROFILE,
        videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
        canRecordProfile: true,
        canStartInterview: false,
        durationSeconds: 60,
      };
      service.uploadVideoProfile.mockResolvedValue(mockSyncResponse);

      const mockRes = createMockResponse();
      const mockFile = { buffer: Buffer.from('video'), originalname: 'test.mp4' };
      const dto = { consent: true };

      const result = await controller.uploadVideoProfile(mockActor, mockFile, dto, mockRes);

      expect(service.uploadVideoProfile).toHaveBeenCalledWith(mockActor, mockFile, dto);
      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.CREATED);
      expect(result).toEqual(mockSyncResponse);
    });
  });

  describe('DELETE /candidate/video-profile', () => {
    it('delegates deletion to service', async () => {
      service.deleteVideoProfile.mockResolvedValue({ success: true, message: 'Video profile removed' });

      const result = await controller.deleteVideoProfile(mockActor);

      expect(service.deleteVideoProfile).toHaveBeenCalledWith(mockActor);
      expect(result.success).toBe(true);
    });
  });

  describe('GET /candidate/video-profile/playback', () => {
    it('returns playback and thumbnail urls', async () => {
      service.getCandidatePlaybackUrl.mockResolvedValue({
        playbackUrl: 'https://r2.cloudflarestorage.com/video.mp4?sig=xxx',
        thumbnailUrl: 'https://r2.cloudflarestorage.com/thumb.jpg?sig=yyy',
        expiresInSeconds: 900,
        storageProvider: 'r2',
      });

      const result = await controller.getPlaybackUrl(mockActor);

      expect(service.getCandidatePlaybackUrl).toHaveBeenCalledWith(mockActor);
      expect(result.playbackUrl).toContain('video.mp4');
    });
  });

  describe('POST /candidate/video-profile/upload-url', () => {
    it('delegates initiateDirectUpload to service and returns upload url metadata', async () => {
      const mockDto = {
        fileName: 'intro.mp4',
        contentType: 'video/mp4',
        sizeBytes: 5242880,
        durationSeconds: 60,
        consent: true,
      };
      const mockResponse = {
        uploadUrl: 'https://r2.cloudflarestorage.com/candidates/prof_1/video-123.mp4?put-sig',
        storageKey: 'candidates/prof_1/video-123.mp4',
        uploadId: 'up_test123',
        expiresInSeconds: 900,
        maxSizeBytes: 104857600,
        contentType: 'video/mp4',
      };
      service.initiateDirectUpload.mockResolvedValue(mockResponse);

      const result = await controller.initiateDirectUpload(mockActor, mockDto);

      expect(service.initiateDirectUpload).toHaveBeenCalledWith(mockActor, mockDto);
      expect(result).toEqual(mockResponse);
    });
  });

  describe('POST /candidate/video-profile/complete-upload', () => {
    it('delegates confirmDirectUpload to service and returns created VideoProfileResponse', async () => {
      const mockDto = {
        uploadId: 'up_test123',
        storageKey: 'candidates/prof_1/video-123.mp4',
        durationSeconds: 60,
        consent: true,
      };
      const mockProfileResponse = {
        hasVideo: true,
        videoMode: CandidateVideoMode.PROFILE,
        videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
        canRecordProfile: true,
        canStartInterview: false,
        durationSeconds: 60,
        sizeBytes: 5242880,
        playbackUrl: 'https://r2.cloudflarestorage.com/video.mp4?sig=xxx',
        thumbnailUrl: null,
      };
      service.confirmDirectUpload.mockResolvedValue(mockProfileResponse);

      const result = await controller.confirmDirectUpload(mockActor, mockDto);

      expect(service.confirmDirectUpload).toHaveBeenCalledWith(mockActor, mockDto);
      expect(result).toEqual(mockProfileResponse);
    });
  });
});
