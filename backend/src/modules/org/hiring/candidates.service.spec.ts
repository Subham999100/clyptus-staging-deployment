import { NotFoundException } from '@nestjs/common';
import {
  CandidatesService,
  sanitizeCandidatePublicJson,
  sanitizeCandidatePublicText,
  generalCandidateLocation,
} from './candidates.service';
import { OrgContext } from '../common/org-context';

const ctx = { organisationId: 'org-a', userId: 'member-a', role: 'RECRUITER', permissions: ['candidates.read', 'candidates.search', 'candidates.resume.view'] } as OrgContext;

describe('CandidatesService tenant access', () => {
  const setup = () => {
    const prisma: any = {
      candidate: { findFirst: jest.fn().mockResolvedValue(null) },
      candidateProfile: { findFirst: jest.fn().mockResolvedValue(null) },
      application: { count: jest.fn().mockResolvedValue(0) },
      tokenTransaction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { prisma, service: new CandidatesService(prisma, {} as any, {} as any) };
  };

  it('does not resolve a foreign ATS candidate and scopes the lookup to the caller organisation', async () => {
    const { prisma, service } = setup();
    await expect(service.findCandidateForView(ctx, 'foreign-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.candidate.findFirst).toHaveBeenCalledWith({ where: { id: 'foreign-id', organisationId: 'org-a' } });
  });

  it('rejects hidden or blocked global profiles without an applicant relationship', async () => {
    const { prisma, service } = setup();
    prisma.candidateProfile.findFirst.mockResolvedValue({
      id: 'profile-id', userId: 'candidate-user', blockedOrganisations: ['org-a'], visibleToRecruiters: false,
      user: { id: 'candidate-user', firstName: 'Candidate', lastName: 'Person', isActive: true, role: 'CANDIDATE' },
    });
    await expect(service.findCandidateForView(ctx, 'profile-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.application.count).not.toHaveBeenCalled();
  });

  it('does not grant global profile discovery to members with candidate-read permission only', async () => {
    const { prisma, service } = setup();
    const readOnly = { ...ctx, permissions: ['candidates.read'] } as OrgContext;
    await expect(service.findCandidateForView(readOnly, 'profile-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.candidateProfile.findFirst).not.toHaveBeenCalled();
  });

  it('scopes resume entitlements by organisation', async () => {
    const { prisma, service } = setup();
    await service.unlockedSet('org-a', ['candidate-id']);
    expect(prisma.tokenTransaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organisationId: 'org-a', idempotencyKey: { in: ['resume:candidate-id'] } }),
    }));
  });

  it('reopens an unlocked resume through the same idempotency key without another charge', async () => {
    const prisma: any = {
      candidate: { findFirst: jest.fn().mockResolvedValue({
        id: 'candidate-id', firstName: 'Candidate', lastName: 'Person',
        email: 'candidate@example.com', phone: null, resumeUrl: 'r2/resumes/current.pdf', resumeText: 'search text',
      }) },
      application: { count: jest.fn().mockResolvedValue(0) },
    };
    const tokens = { consume: jest.fn()
      .mockResolvedValueOnce({ charged: true })
      .mockResolvedValueOnce({ charged: false }) };
    const events = { audit: jest.fn().mockResolvedValue(undefined) };
    const service = new CandidatesService(prisma, events as any, tokens as any);

    const first = await service.unlock(ctx, 'candidate-id');
    const reopened = await service.unlock(ctx, 'candidate-id');

    expect(first.charged).toBe(true);
    expect(reopened.charged).toBe(false);
    expect(tokens.consume).toHaveBeenCalledTimes(2);
    expect(tokens.consume.mock.calls[0][1]).toEqual(expect.objectContaining({
      idempotencyKey: 'resume:candidate-id',
      amount: 2,
    }));
    expect(tokens.consume.mock.calls[1][1].idempotencyKey).toBe('resume:candidate-id');
  });

  it('returns a free professional preview without contact, storage keys, links, or unsanitized free text', async () => {
    const profile = {
      id: 'profile-id', userId: 'candidate-user', visibleToRecruiters: true, blockedOrganisations: [],
      headline: 'Senior engineer', currentJobTitle: 'Platform Engineer', currentCompany: 'Example Inc',
      location: '123 Main Street, Bengaluru, Karnataka, India', experienceYears: 8, experienceMonths: 2,
      skills: ['TypeScript', 'name@example.com'], bio: 'Builds reliable systems. Email me at person@example.com or https://linkedin.com/in/private.',
      education: [{ title: 'BSc Computer Science', organisation: 'City University', description: 'Contact 9876543210 for details' }],
      experience: [{ title: 'Platform Engineer', organisation: 'Example Inc', period: '2020–Present' }],
      certifications: [], preferredLocations: ['Bengaluru, India'], preferredJobTypes: ['FULL_TIME'],
      preferredWorkModes: ['HYBRID'], openToWork: true, noticePeriod: '30 days',
      currentSalary: 100000, expectedSalary: 120000, resumeStorageKey: 'r2/resumes/private.pdf',
      resumeText: 'private parsed text', socialLinks: { linkedin: 'https://linkedin.com/in/private' },
      user: { id: 'candidate-user', firstName: 'Asha', lastName: 'Kumar', email: 'private@example.com', isActive: true, role: 'CANDIDATE' },
      createdAt: new Date(), updatedAt: new Date(),
    };
    let candidateFind = 0;
    const prisma: any = {
      candidate: { findFirst: jest.fn().mockImplementation(() => ++candidateFind === 1 ? null : null) },
      candidateProfile: {
        findFirst: jest.fn().mockResolvedValue(profile),
        findUnique: jest.fn().mockResolvedValue({ ...profile, user: { email: 'private@example.com' } }),
      },
      application: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      candidateNote: { findMany: jest.fn().mockResolvedValue([]) },
      savedCandidate: { findUnique: jest.fn().mockResolvedValue(null) },
      candidateMessage: { count: jest.fn().mockResolvedValue(0) },
      aiRun: { findMany: jest.fn().mockResolvedValue([]) },
      tokenTransaction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new CandidatesService(prisma, {} as any, {} as any);

    const result = await service.get(ctx, 'candidate-user');

    expect(result.contact).toBeNull();
    expect(result.unlocked).toBe(false);
    expect(result.hasResume).toBe(true);
    expect(result.location).toBe('Karnataka, India');
    expect(result.professional.summary).toBe('Builds reliable systems.');
    expect(result.professional.availability).toBe(true);
    expect(result.professional.currentSalary).toBeNull();
    expect(result.professional.education[0].description).toBe('Contact for details');
    expect(JSON.stringify(result)).not.toContain('private@example.com');
    expect(JSON.stringify(result)).not.toContain('r2/resumes/private.pdf');
    expect(JSON.stringify(result)).not.toContain('private parsed text');
    expect(sanitizeCandidatePublicText('Call +1 (415) 555-1212 for work')).toBe('Call for work');
    expect(sanitizeCandidatePublicText('Call 555-1234 for work')).toBe('Call for work');
    expect(sanitizeCandidatePublicText('Graduated 2020-2024')).toBe('Graduated 2020-2024');
    expect(generalCandidateLocation('123 Main Street, Bengaluru')).toBe('Bengaluru');
    expect(sanitizeCandidatePublicJson({ socialLinks: { linkedin: 'https://example.com' }, title: 'Engineer' })).toEqual({ title: 'Engineer' });
  });
});
