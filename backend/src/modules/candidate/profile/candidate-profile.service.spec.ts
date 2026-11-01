// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: CandidateProfileService
// ============================================================

import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { CloudStorageService } from '../../../integrations/storage/storage.service';
import { CandidateProfileService } from './candidate-profile.service';
import { CandidateScoringService } from './candidate-scoring.service';

describe('CandidateProfileService', () => {
  let service: CandidateProfileService;
  let prisma: any;

  const mockActor: AuthenticatedUser = {
    userId: 'usr_cand_1',
    sessionId: 'sess_1',
    email: 'hema.candidate@example.com',
    firstName: 'Hema',
    lastName: 'Candidate',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  const mockUser = {
    id: 'usr_cand_1',
    email: 'hema.candidate@example.com',
    firstName: 'Hema',
    lastName: 'Candidate',
    role: UserRole.CANDIDATE,
    isEmailVerified: false,
    candidateProfile: {
      id: 'prof_cand_1',
      userId: 'usr_cand_1',
      phone: '+919876543210',
      headline: 'Software Engineer',
      location: 'Hyderabad',
      experienceYears: 3,
      currentCompany: 'Tech Corp',
      skills: ['TypeScript', 'NestJS'],
      bio: 'Enthusiastic developer',
      education: [],
      experience: [],
      resumeStorageKey: 'resumes/cand_1/key.pdf',
      resumeFileName: 'hema-resume.pdf',
      resumeFileSize: 10240,
      resumeMimeType: 'application/pdf',
      resumeUploadedAt: new Date('2026-01-01'),
      resumeText: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-02'),
    },
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      candidateProfile: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
      },
      candidate: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidateProfileService,
        CandidateScoringService,
        {
          provide: CloudStorageService,
          useValue: {
            uploadFile: jest.fn().mockResolvedValue({ key: 'mock_key', url: 'mock_url' }),
            deletePrivateObject: jest.fn().mockResolvedValue(true),
          },
        },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<CandidateProfileService>(CandidateProfileService);
  });

  describe('getProfile', () => {
    it('should return authenticated candidate profile and identity data', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.getProfile(mockActor);

      expect(result).toBeDefined();
      expect(result.id).toBe('prof_cand_1');
      expect(result.userId).toBe('usr_cand_1');
      expect(result.fullName).toBe('Hema Candidate');
      expect(result.headline).toBe('Software Engineer');
      expect(result.skills).toEqual(['TypeScript', 'NestJS']);
      expect(result.resume.hasResume).toBe(true);
      expect(result.resume.fileName).toBe('hema-resume.pdf');
    });

    it('should auto-initialize candidate profile if missing', async () => {
      const userWithoutProfile = {
        ...mockUser,
        candidateProfile: null,
      };
      prisma.user.findUnique.mockResolvedValue(userWithoutProfile);
      prisma.candidateProfile.create.mockResolvedValue({
        id: 'prof_new_1',
        userId: 'usr_cand_1',
        phone: null,
        headline: null,
        location: null,
        experienceYears: null,
        currentCompany: null,
        skills: [],
        bio: null,
        education: [],
        experience: [],
        resumeStorageKey: null,
        resumeFileName: null,
        resumeFileSize: null,
        resumeMimeType: null,
        resumeUploadedAt: null,
        resumeText: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.getProfile(mockActor);

      expect(result).toBeDefined();
      expect(result.id).toBe('prof_new_1');
      expect(prisma.candidateProfile.create).toHaveBeenCalledWith({
        data: { userId: 'usr_cand_1' },
        include: { videoProfile: true },
      });
    });

    it('should throw UnauthorizedException if actor is missing or not a CANDIDATE', async () => {
      const invalidActor = { ...mockActor, role: UserRole.RECRUITER };
      await expect(service.getProfile(invalidActor)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw NotFoundException if user does not exist in DB', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getProfile(mockActor)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateProfile', () => {
    it('should update allowed candidate profile fields safely', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockResolvedValue({
        ...mockUser.candidateProfile,
        headline: 'Lead Engineer',
        location: 'Bengaluru',
        skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
      });

      const result = await service.updateProfile(mockActor, {
        headline: 'Lead Engineer',
        location: 'Bengaluru',
        skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
      });

      expect(result.headline).toBe('Lead Engineer');
      expect(result.location).toBe('Bengaluru');
      expect(prisma.candidateProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'prof_cand_1' },
          data: expect.objectContaining({
            headline: 'Lead Engineer',
            location: 'Bengaluru',
            skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
          }),
        }),
      );
    });

    it('should persist job preference and accomplishment fields, assigning ids and rounding salaries', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...mockUser.candidateProfile, ...data }),
      );

      const result = await service.updateProfile(mockActor, {
        targetRoles: [' Product Designer ', 'Product Designer', 'UX Lead'],
        willingToRelocate: true,
        relocationCities: ['Pune', ' Mumbai '],
        expectedSalary: 1800000.4,
        expectedSalaryMax: 2400000,
        accomplishments: [
          { title: 'Design Excellence Award', year: 2025 },
          { id: 'acc_1', title: 'UX Finalist', type: 'medal' },
          { title: '   ' },
        ],
      });

      const data = prisma.candidateProfile.update.mock.calls[0][0].data;
      expect(data.targetRoles).toEqual(['Product Designer', 'UX Lead']);
      expect(data.relocationCities).toEqual(['Pune', 'Mumbai']);
      expect(data.willingToRelocate).toBe(true);
      expect(data.expectedSalary).toBe(BigInt(1800000));
      expect(data.expectedSalaryMax).toBe(BigInt(2400000));
      expect(data.accomplishments).toHaveLength(2);
      expect(data.accomplishments[0]).toEqual(
        expect.objectContaining({ title: 'Design Excellence Award', year: 2025, type: 'award', id: expect.any(String) }),
      );
      expect(data.accomplishments[1].id).toBe('acc_1');

      expect(result.expectedSalaryMax).toBe(2400000);
      expect(result.targetRoles).toEqual(['Product Designer', 'UX Lead']);
      expect(result.accomplishments).toHaveLength(2);
    });

    it('should save jobSeekingStatus and keep openToWork in sync', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...mockUser.candidateProfile, ...data }),
      );

      const result = await service.updateProfile(mockActor, { jobSeekingStatus: 'OPEN_TO_OPPORTUNITIES' });
      let data = prisma.candidateProfile.update.mock.calls[0][0].data;
      expect(data.jobSeekingStatus).toBe('OPEN_TO_OPPORTUNITIES');
      expect(data.openToWork).toBe(true);
      expect(result.jobSeekingStatus).toBe('OPEN_TO_OPPORTUNITIES');

      await service.updateProfile(mockActor, { jobSeekingStatus: 'NOT_LOOKING' });
      data = prisma.candidateProfile.update.mock.calls[1][0].data;
      expect(data.openToWork).toBe(false);
    });

    it('should map the legacy openToWork boolean without downgrading OPEN_TO_OPPORTUNITIES', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        candidateProfile: { ...mockUser.candidateProfile, jobSeekingStatus: 'OPEN_TO_OPPORTUNITIES' },
      });
      prisma.candidateProfile.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...mockUser.candidateProfile, ...data }),
      );

      await service.updateProfile(mockActor, { openToWork: true });
      expect(prisma.candidateProfile.update.mock.calls[0][0].data.jobSeekingStatus).toBeUndefined();

      await service.updateProfile(mockActor, { openToWork: false });
      expect(prisma.candidateProfile.update.mock.calls[1][0].data.jobSeekingStatus).toBe('NOT_LOOKING');
    });

    it('should keep existing item ids and generate missing ones for list sections', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...mockUser.candidateProfile, ...data }),
      );

      await service.updateProfile(mockActor, {
        experience: [{ id: 'exp_1', company: 'Google' }, { company: 'Zomato' }],
        projects: [{ title: 'Fintech App', thumbnailUrl: 'https://cdn.example.com/a.png' }],
      });

      const data = prisma.candidateProfile.update.mock.calls[0][0].data;
      expect(data.experience[0].id).toBe('exp_1');
      expect(data.experience[1].id).toEqual(expect.any(String));
      expect(data.projects[0]).toEqual(
        expect.objectContaining({ id: expect.any(String), thumbnailUrl: 'https://cdn.example.com/a.png' }),
      );
    });

    it('should sync candidate-owned fields to CANDIDATE_PORTAL ATS records', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockResolvedValue({
        ...mockUser.candidateProfile,
        headline: 'Lead Engineer',
        location: 'Bengaluru',
        skills: ['TypeScript', 'NestJS'],
      });
      prisma.candidate.findMany.mockResolvedValue([
        {
          id: 'ats_cand_1',
          userId: mockActor.userId,
          source: 'CANDIDATE_PORTAL',
          headline: 'Junior Dev',
          location: 'Delhi',
          skills: ['JavaScript'],
        },
      ]);

      await service.updateProfile(mockActor, {
        headline: 'Lead Engineer',
        location: 'Bengaluru',
        skills: ['TypeScript', 'NestJS'],
      });

      expect(prisma.candidate.update).toHaveBeenCalledWith({
        where: { id: 'ats_cand_1' },
        data: expect.objectContaining({
          headline: 'Lead Engineer',
          location: 'Bengaluru',
          skills: ['TypeScript', 'NestJS'],
        }),
      });
    });

    it('should preserve recruiter-entered fields on SOURCED ATS records', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.candidateProfile.update.mockResolvedValue({
        ...mockUser.candidateProfile,
        headline: 'Lead Engineer',
        location: 'Bengaluru',
      });
      prisma.candidate.findMany.mockResolvedValue([
        {
          id: 'ats_cand_sourced',
          userId: mockActor.userId,
          source: 'SOURCED',
          headline: 'Recruiter Verified Staff Architect', // Non-empty recruiter field
          location: null, // Empty field
          skills: ['Rust'],
        },
      ]);

      await service.updateProfile(mockActor, {
        headline: 'Lead Engineer',
        location: 'Bengaluru',
      });

      expect(prisma.candidate.update).toHaveBeenCalledWith({
        where: { id: 'ats_cand_sourced' },
        data: {
          location: 'Bengaluru', // Only empty field filled
          resumeUrl: 'resumes/cand_1/key.pdf', // Empty resume filled from profile
        },
      });
    });

    it('should throw UnauthorizedException if actor is not a CANDIDATE', async () => {
      const invalidActor = { ...mockActor, role: UserRole.PLATFORM_ADMIN };
      await expect(service.updateProfile(invalidActor, {})).rejects.toThrow(UnauthorizedException);
    });
  });
});
