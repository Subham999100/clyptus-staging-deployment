import { AiInterviewCampaignSource, AiInterviewCampaignStatus } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { AiInterviewCampaignsService } from './ai-interview-campaigns.service';
import { CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS } from '../../candidate/ai-interview/candidate-ai-interview.constants';

const ctx: any = {
  userId: 'recruiter-1',
  organisationId: 'org-1',
  organisationName: 'Clyptus',
  permissions: ['interviews.read', 'interviews.schedule', 'jobs.read.all'],
};

describe('AiInterviewCampaignsService', () => {
  const originalKey = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
  const validJobDescription = 'Build and maintain reliable backend services. '.repeat(4);

  beforeEach(() => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString('base64');
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    else process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = originalKey;
  });

  function setup() {
    const createMany = jest.fn().mockResolvedValue({ count: 3 });
    const campaign = {
      id: expect.any(String),
      organisationId: 'org-1',
      createdById: 'recruiter-1',
      source: AiInterviewCampaignSource.STANDALONE,
      jobId: null,
      title: 'Backend Engineer',
      jobSnapshot: expect.any(Object),
      selectedDurationSeconds: 1200,
      linkExpiresInDays: 30,
      status: AiInterviewCampaignStatus.ACTIVE,
      closedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: { id: 'recruiter-1', firstName: 'Rae', lastName: 'Cruiter' },
    };
    const tx = {
      aiInterviewCampaign: {
        create: jest.fn(({ data }: any) => ({ ...campaign, ...data })),
      },
      aiInterviewInvitation: { createMany },
    };
    const prisma = {
      organisation: { findUnique: jest.fn().mockResolvedValue({ name: 'Clyptus' }) },
      $transaction: jest.fn(async (callback: any) => callback(tx)),
      aiInterviewInvitation: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const events = { audit: jest.fn().mockResolvedValue(undefined) };
    const service = new AiInterviewCampaignsService(prisma as any, events as any, {} as any);
    return { service, prisma, tx, events, createMany };
  }

  it('creates a standalone campaign without Job or Application rows and returns N unique links', async () => {
    const { service, tx, createMany } = setup();
    const result = await service.create(ctx, {
      title: 'Backend Engineer',
      jobDescription: validJobDescription,
      durationSeconds: 1200,
      linkCount: 3,
    });

    const campaignData = tx.aiInterviewCampaign.create.mock.calls[0][0].data;
    const linkRows = createMany.mock.calls[0][0].data;
    expect(campaignData.source).toBe(AiInterviewCampaignSource.STANDALONE);
    expect(campaignData).not.toHaveProperty('jobId');
    expect(campaignData.jobSnapshot.description).toBe(validJobDescription.trim());
    expect(linkRows).toHaveLength(3);
    expect(linkRows.every((row: any) => row.campaignId === campaignData.id && !row.jobId && !row.applicationId)).toBe(true);
    expect(new Set(result.links.map((link: any) => link.token)).size).toBe(3);
    expect(result.links).toHaveLength(3);
  });

  it('rejects an oversized JD without truncating or creating a campaign', async () => {
    const { service, tx } = setup();
    await expect(
      service.create(ctx, {
        title: 'Backend Engineer',
        jobDescription: 'x'.repeat(CAMPAIGN_JOB_DESCRIPTION_MAX_CHARS + 1),
        durationSeconds: 1200,
        linkCount: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.aiInterviewCampaign.create).not.toHaveBeenCalled();
  });

  describe('AI-B1 failed assessments are never scored or ranked', () => {
    const row = (assessment: any) =>
      (AiInterviewCampaignsService.prototype as any).resultRow.call(
        {},
        {
          id: 'inv-1',
          linkNumber: 1,
          claimedAt: null,
          applicationId: null,
          status: 'CLAIMED',
          expiresAt: new Date(Date.now() + 1000),
          candidateProfile: { user: { firstName: 'A', lastName: 'B', email: 'a@b.test' } },
          application: null,
          aiInterviewSession: { mode: 'RECRUITER_L1', status: 'COMPLETED', completedAt: new Date(), assessment },
        },
      );

    it('reports a FAILED assessment with null score and no report (null score)', () => {
      const r = row({ mode: 'RECRUITER_L1', status: 'FAILED', overallScore: null });
      expect(r).toMatchObject({ overallScore: null, assessmentStatus: 'FAILED', hasReport: false });
    });

    it('treats legacy FAILED rows persisted with overallScore 0 as unscored (status-based)', () => {
      const r = row({ mode: 'RECRUITER_L1', status: 'FAILED', overallScore: 0 });
      expect(r).toMatchObject({ overallScore: null, assessmentStatus: 'FAILED', hasReport: false });
    });

    it('keeps a genuine COMPLETED score of 0 and normal scores', () => {
      expect(row({ mode: 'RECRUITER_L1', status: 'COMPLETED', overallScore: 0 }).overallScore).toBe(0);
      expect(row({ mode: 'RECRUITER_L1', status: 'COMPLETED', overallScore: 72.5 }).overallScore).toBe(72.5);
    });
  });

});
