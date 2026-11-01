// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: CandidateOnboardingService
// Tests: Onboarding status retrieval and Step 5 video intro completion
// ============================================================

import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CandidateVideoMode, OnboardingStatus, UserRole, VideoInterviewStatus } from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { CandidateOnboardingService } from './candidate-onboarding.service';
import { CandidateScoringService } from './candidate-scoring.service';

describe('CandidateOnboardingService', () => {
  let service: CandidateOnboardingService;
  let prisma: any;
  let scoringService: any;

  const mockCandidateActor: AuthenticatedUser = {
    userId: 'usr_cand_1',
    sessionId: 'sess_1',
    email: 'cand@example.com',
    firstName: 'Aarav',
    lastName: 'Sharma',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      candidateProfile: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };

    scoringService = {
      calculateScore: jest.fn().mockReturnValue({
        score: 75,
        breakdown: {},
        isComplete: true,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidateOnboardingService,
        { provide: PrismaService, useValue: prisma },
        { provide: CandidateScoringService, useValue: scoringService },
      ],
    }).compile();

    service = module.get<CandidateOnboardingService>(CandidateOnboardingService);
  });

  describe('getStatus', () => {
    it('returns onboarding status including videoProfile if available', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_cand_1',
        email: 'cand@example.com',
        firstName: 'Aarav',
        lastName: 'Sharma',
        role: UserRole.CANDIDATE,
        isEmailVerified: true,
        candidateProfile: {
          id: 'prof_cand_1',
          userId: 'usr_cand_1',
          onboardingStatus: OnboardingStatus.IN_PROGRESS,
          onboardingStep: 5,
          videoMode: CandidateVideoMode.PROFILE,
          videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
          videoProfile: {
            id: 'vp_1',
            storageKey: 'candidates/prof_cand_1/video.mp4',
            thumbnailKey: 'candidates/prof_cand_1/thumb.jpg',
            durationSeconds: 120,
          },
        },
      });

      const res = await service.getStatus(mockCandidateActor);

      expect(res.onboardingStep).toBe(5);
      expect(res.profile.videoProfile).toBeDefined();
      expect(res.profile.videoProfile.id).toBe('vp_1');
      expect(res.profile.videoMode).toBe(CandidateVideoMode.PROFILE);
    });

    it('rejects unauthenticated or non-candidate caller', async () => {
      const recruiterActor = { ...mockCandidateActor, role: UserRole.RECRUITER };
      await expect(service.getStatus(recruiterActor)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('saveStep5 (Video Interview & Self-Introduction Completion)', () => {
    it('marks onboarding COMPLETE and preserves videoInterviewStatus when candidate has a video profile', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_cand_1',
        role: UserRole.CANDIDATE,
        candidateProfile: {
          id: 'prof_cand_1',
          userId: 'usr_cand_1',
          videoMode: CandidateVideoMode.PROFILE,
          videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
          videoProfile: {
            id: 'vp_1',
            storageKey: 'candidates/prof_cand_1/video.mp4',
            durationSeconds: 95,
          },
        },
      });

      prisma.candidateProfile.update.mockResolvedValue({
        id: 'prof_cand_1',
        userId: 'usr_cand_1',
        onboardingStatus: OnboardingStatus.COMPLETE,
        onboardingStep: 5,
        videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
      });

      const res = await service.saveStep5(mockCandidateActor, { action: 'COMPLETE' });

      expect(res.success).toBe(true);
      expect(res.onboardingStatus).toBe(OnboardingStatus.COMPLETE);
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'usr_cand_1' },
          data: expect.objectContaining({
            onboardingStatus: OnboardingStatus.COMPLETE,
            onboardingStep: 5,
            videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
          }),
        }),
      );
    });

    it('marks videoInterviewStatus as SKIPPED when candidate finishes without a video profile', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'usr_cand_1',
        role: UserRole.CANDIDATE,
        candidateProfile: {
          id: 'prof_cand_1',
          userId: 'usr_cand_1',
          videoMode: CandidateVideoMode.NONE,
          videoInterviewStatus: VideoInterviewStatus.NOT_STARTED,
          videoProfile: null,
        },
      });

      prisma.candidateProfile.update.mockResolvedValue({
        id: 'prof_cand_1',
        userId: 'usr_cand_1',
        onboardingStatus: OnboardingStatus.COMPLETE,
        onboardingStep: 5,
        videoInterviewStatus: VideoInterviewStatus.SKIPPED,
      });

      const res = await service.saveStep5(mockCandidateActor, { action: 'SKIP' });

      expect(res.success).toBe(true);
      expect(res.onboardingStatus).toBe(OnboardingStatus.COMPLETE);
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'usr_cand_1' },
          data: expect.objectContaining({
            onboardingStatus: OnboardingStatus.COMPLETE,
            videoInterviewStatus: VideoInterviewStatus.SKIPPED,
          }),
        }),
      );
    });

    it('rejects non-candidate callers with UnauthorizedException', async () => {
      const nonCandidate = { ...mockCandidateActor, role: UserRole.PLATFORM_SUPER_ADMIN };
      await expect(service.saveStep5(nonCandidate, { action: 'SKIP' })).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
