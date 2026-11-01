import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RecruiterService } from './recruiter.service';
import { OrgContext } from '../common/org-context';
import { CandidatesService } from '../hiring/candidates.service';
const ctx = {
  organisationId: 'org-a',
  userId: 'member-a',
  permissions: ['candidates.read'],
  role: 'RECRUITER',
} as OrgContext;
function setup() {
  const prisma: any = {
    recruiterFolder: { findFirst: jest.fn() },
    candidate: { count: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    recruiterFolderCandidate: { createMany: jest.fn(), deleteMany: jest.fn() },
    recruiterSavedSearch: {
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
    },
    recruiterDownload: { upsert: jest.fn().mockResolvedValue({}) },
    candidateProfile: { findUnique: jest.fn().mockResolvedValue(null) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn().mockResolvedValue([[{ total: 0n }], []]),
  };
  const candidates: any = {
    findInOrg: jest.fn().mockResolvedValue({ id: 'candidate-a', skills: ['Java'] }),
    findCandidateForView: jest.fn().mockResolvedValue({ id: 'candidate-a', skills: ['Java'] }),
    isUnlocked: jest.fn().mockResolvedValue(false),
  };
  const cloudStorage = {
    retrievePrivateObject: jest.fn().mockResolvedValue({
      buffer: Buffer.from('%PDF-1.4 mock content'),
      contentType: 'application/pdf',
      contentLength: 22,
    }),
  };
  const events = { audit: jest.fn().mockResolvedValue(undefined) };
  return {
    prisma,
    candidates,
    cloudStorage,
    events,
    service: new RecruiterService(prisma as never, candidates as never, events as never, {} as never, cloudStorage as never),
  };
}
describe('Recruiter tenant and owner boundaries', () => {
  it('rejects private folder access before searching', async () => {
    const { service, prisma } = setup();
    prisma.recruiterFolder.findFirst.mockResolvedValue(null);
    await expect(service.search(ctx, { folderId: 'other', page: 1, limit: 20 })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.recruiterFolder.findFirst).toHaveBeenCalledWith({
      where: { id: 'other', organisationId: 'org-a', userId: 'member-a' },
    });
  });
  it('rejects a mixed-tenant bulk selection without partial writes', async () => {
    const { service, prisma } = setup();
    prisma.recruiterFolder.findFirst.mockResolvedValue({});
    prisma.candidate.count.mockResolvedValue(1);
    await expect(
      service.folderCandidates(ctx, 'folder', { candidateIds: ['own', 'foreign'] }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.recruiterFolderCandidate.createMany).not.toHaveBeenCalled();
  });
  it('does not delete another member’s search', async () => {
    const { service, prisma } = setup();
    prisma.recruiterSavedSearch.findFirst.mockResolvedValue(null);
    await expect(service.deleteSearch(ctx, 'other')).rejects.toThrow(NotFoundException);
  });
  it('removes private filters when sharing searches', async () => {
    const { service, prisma } = setup();
    await service.saveSearch(ctx, {
      name: 'Backend',
      shared: true,
      filters: { search: 'Java', folderId: 'private', saved: 'true', hideViewed: 'true', page: 4, limit: 20 },
    });
    expect(prisma.recruiterSavedSearch.create.mock.calls[0][0].data.filters).toEqual({
      search: 'Java',
      page: 1,
      limit: 20,
    });
  });
  it('requires job-read permission before job matching', async () => {
    const { service } = setup();
    await expect(service.similar(ctx, 'candidate-a', 'job')).rejects.toThrow(ForbiddenException);
  });
  it('scopes even an empty search and adds stable pagination', async () => {
    const { service, prisma } = setup();
    await service.search(ctx, { page: 2, limit: 20 });
    const sql = prisma.$queryRaw.mock.calls[1][0];
    expect(sql.values).toContain('org-a');
    expect(sql.values.slice(-2)).toEqual([20, 20]);
    expect(sql.text).toContain('c.id ASC');
  });
  it('rejects inverted ranges before executing a query', async () => {
    const { service, prisma } = setup();
    await expect(
      service.search(ctx, { minExperience: 10, maxExperience: 2, page: 1, limit: 20 }),
    ).rejects.toThrow();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
describe('Contact unlock permission regression', () => {
  it('hides contact data after resume permission is removed even if org previously unlocked', async () => {
    const prisma = {
      candidate: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            id: 'c',
            firstName: 'A',
            lastName: 'B',
            email: 'private@example.test',
            skills: [],
          }),
      },
      tokenTransaction: { findMany: jest.fn().mockResolvedValue([{ idempotencyKey: 'resume:c' }]) },
      application: { findMany: jest.fn().mockResolvedValue([]) },
      candidateNote: { findMany: jest.fn().mockResolvedValue([]) },
      savedCandidate: { findUnique: jest.fn().mockResolvedValue(null) },
      candidateMessage: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new CandidatesService(prisma as never, {} as never, {} as never);
    const result = await service.get(ctx, 'c');
    expect(result.contact).toBeNull();
    expect(result.unlocked).toBe(false);
    expect(prisma.tokenTransaction.findMany).not.toHaveBeenCalled();
  });
});

describe('Recruiter downloadResume authenticated streaming', () => {
  it('rejects download when candidate contact is not unlocked', async () => {
    const { service, candidates } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'c-1', firstName: 'Jane', lastName: 'Doe', resumeUrl: 'resumes/c1.pdf' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(false);

    const mockRes = { setHeader: jest.fn(), send: jest.fn() };
    await expect(service.downloadResume(ctx, 'c-1', mockRes as never)).rejects.toThrow(ForbiddenException);
  });

  it('rejects preview when candidate contact is not unlocked', async () => {
    const { service, candidates, cloudStorage } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'c-1', resumeUrl: 'r2/resumes/c1.pdf' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(false);
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };
    await expect(service.previewResume(ctx, 'c-1', mockRes as never)).rejects.toThrow(ForbiddenException);
    expect(cloudStorage.retrievePrivateObject).not.toHaveBeenCalled();
  });

  it('rejects download when user lacks candidates.resume.view permission', async () => {
    const { service, candidates } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'c-1', firstName: 'Jane', lastName: 'Doe', resumeUrl: 'resumes/c1.pdf' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(true);

    const noPermCtx = { ...ctx, permissions: ['candidates.read'] } as OrgContext;
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };
    await expect(service.downloadResume(noPermCtx, 'c-1', mockRes as never)).rejects.toThrow(ForbiddenException);
  });

  it('streams resume buffer with headers and records download when unlocked and permitted', async () => {
    const { service, candidates, cloudStorage, prisma } = setup();
    prisma.recruiterDownload = { upsert: jest.fn().mockResolvedValue({}) };
    candidates.findCandidateForView.mockResolvedValue({
      id: 'c-1',
      firstName: 'Jane',
      lastName: 'Doe',
      resumeUrl: 'resumes/c1.pdf',
    });
    candidates.isUnlocked = jest.fn().mockResolvedValue(true);

    const permittedCtx = { ...ctx, permissions: ['candidates.resume.view'] } as OrgContext;
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };

    await service.downloadResume(permittedCtx, 'c-1', mockRes as never);

    expect(cloudStorage.retrievePrivateObject).toHaveBeenCalledWith('resumes/c1.pdf');
    expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="Jane_Doe_Resume.pdf"');
    expect(mockRes.send).toHaveBeenCalledWith(expect.any(Buffer));
    expect(prisma.recruiterDownload.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_candidateId: { userId: 'member-a', candidateId: 'c-1' } },
      }),
    );
  });

  it('previews the original PDF for an unlocked recruiter without counting a download', async () => {
    const { service, candidates, cloudStorage, prisma } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'c-1', firstName: 'Jane', lastName: 'Doe', resumeUrl: 'private://r2/resumes/c1.pdf' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(true);
    const permittedCtx = { ...ctx, permissions: ['candidates.resume.view'] } as OrgContext;
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };

    await service.previewResume(permittedCtx, 'c-1', mockRes as never);

    expect(cloudStorage.retrievePrivateObject).toHaveBeenCalledWith('r2/resumes/c1.pdf');
    expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Disposition', 'inline; filename="Jane_Doe_Resume.pdf"');
    expect(mockRes.send).toHaveBeenCalledWith(Buffer.from('%PDF-1.4 mock content'));
    expect(prisma.recruiterDownload.upsert).not.toHaveBeenCalled();
  });

  it('uses a linked candidate profile resume after replacement and propagates storage errors', async () => {
    const { service, candidates, cloudStorage, prisma } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'bridge-1', userId: 'candidate-user', resumeUrl: 'r2/resumes/old.pdf', resumeText: 'search-only text' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(true);
    prisma.candidateProfile.findUnique.mockResolvedValue({ resumeStorageKey: 'private://r2/resumes/current.pdf' });
    cloudStorage.retrievePrivateObject.mockRejectedValue(new Error('R2 unavailable'));
    const permittedCtx = { ...ctx, permissions: ['candidates.resume.view'] } as OrgContext;
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };

    await expect(service.previewResume(permittedCtx, 'bridge-1', mockRes as never)).rejects.toThrow('R2 unavailable');
    expect(cloudStorage.retrievePrivateObject).toHaveBeenCalledWith('r2/resumes/current.pdf');
    expect(mockRes.send).not.toHaveBeenCalled();
  });

  it('does not return extracted resume text when the original download fails', async () => {
    const { service, candidates, cloudStorage } = setup();
    candidates.findCandidateForView.mockResolvedValue({ id: 'c-1', resumeUrl: 'r2/resumes/c1.pdf', resumeText: 'search-only text' });
    candidates.isUnlocked = jest.fn().mockResolvedValue(true);
    cloudStorage.retrievePrivateObject.mockRejectedValue(new Error('R2 unavailable'));
    const permittedCtx = { ...ctx, permissions: ['candidates.resume.view'] } as OrgContext;
    const mockRes = { setHeader: jest.fn(), send: jest.fn() };

    await expect(service.downloadResume(permittedCtx, 'c-1', mockRes as never)).rejects.toThrow('R2 unavailable');
    expect(mockRes.send).not.toHaveBeenCalled();
  });
});

describe('Recruiter search targeting resume text', () => {
  it('targets resumeText column when searchIn is resume', async () => {
    const { service, prisma } = setup();
    await service.search(ctx, { search: 'DockerKubernetesCert', searchIn: 'resume', page: 1, limit: 20 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    const countSql = prisma.$queryRaw.mock.calls[0][0];
    const dataSql = prisma.$queryRaw.mock.calls[1][0];
    expect(countSql.text).toContain('coalesce(c."resumeText", \'\')');
    expect(dataSql.text).toContain('coalesce(c."resumeText", \'\')');
  });
});

