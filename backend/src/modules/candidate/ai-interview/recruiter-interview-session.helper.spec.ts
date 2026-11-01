import { AiInterviewInvitationStatus, AiInterviewMode } from '@prisma/client';
import { findCampaignInterviewSession } from './recruiter-interview-session.helper';

const acceptedInvitation = {
  organisationId: 'org-1',
  campaignId: 'campaign-1',
  applicationId: null,
  jobId: null,
  candidateProfileId: 'candidate-1',
  aiInterviewSession: {
    id: 'session-1',
    mode: AiInterviewMode.RECRUITER_L1,
    applicationId: null,
    jobId: null,
    candidateProfileId: 'candidate-1',
  },
};

function mockDb(invitation: typeof acceptedInvitation | null) {
  const findFirst = jest.fn().mockResolvedValue(invitation);
  return { db: { aiInterviewInvitation: { findFirst } } as any, findFirst };
}

describe('findCampaignInterviewSession', () => {
  it('resolves a standalone accepted session with no job or application', async () => {
    const { db } = mockDb(acceptedInvitation);

    await expect(findCampaignInterviewSession(db, 'org-1', 'campaign-1', 'inv-1')).resolves.toMatchObject({
      id: 'session-1',
      applicationId: null,
    });
  });

  it('scopes lookup to the organisation, campaign, invitation, and accepted status', async () => {
    const { db, findFirst } = mockDb(acceptedInvitation);
    await findCampaignInterviewSession(db, 'org-1', 'campaign-1', 'inv-1');

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: 'inv-1',
        organisationId: 'org-1',
        campaignId: 'campaign-1',
        status: AiInterviewInvitationStatus.ACCEPTED,
        aiInterviewSessionId: { not: null },
      },
      include: { aiInterviewSession: true },
    });
  });

  it('rejects a session bound to a different candidate', async () => {
    const { db } = mockDb({
      ...acceptedInvitation,
      aiInterviewSession: { ...acceptedInvitation.aiInterviewSession, candidateProfileId: 'candidate-2' },
    });

    await expect(findCampaignInterviewSession(db, 'org-1', 'campaign-1', 'inv-1')).resolves.toBeNull();
  });

  it('rejects job-linked sessions whose application differs from the invitation', async () => {
    const { db } = mockDb({
      ...acceptedInvitation,
      applicationId: 'app-1',
      jobId: 'job-1',
      aiInterviewSession: { ...acceptedInvitation.aiInterviewSession, applicationId: 'app-2', jobId: 'job-1' },
    });

    await expect(findCampaignInterviewSession(db, 'org-1', 'campaign-1', 'inv-1')).resolves.toBeNull();
  });

  it('rejects standalone invitations unexpectedly bound to a job', async () => {
    const { db } = mockDb({ ...acceptedInvitation, jobId: 'job-1' });

    await expect(findCampaignInterviewSession(db, 'org-1', 'campaign-1', 'inv-1')).resolves.toBeNull();
  });
});
