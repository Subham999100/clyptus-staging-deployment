import { AiInterviewCampaignStatus, AiInterviewInvitationStatus, UserRole } from '@prisma/client';
import { UnauthorizedException } from '@nestjs/common';
import { CandidateAiInterviewLinkService } from './candidate-ai-interview-link.service';
import { generateInterviewLinkToken, hashInterviewLinkToken } from './ai-interview-link-token';

describe('CandidateAiInterviewLinkService', () => {
  const token = generateInterviewLinkToken();
  const expiresAt = new Date(Date.now() + 60_000);
  const invitation = {
    id: 'inv-1',
    organisationId: 'org-1',
    campaignId: 'campaign-1',
    candidateProfileId: null,
    candidateEmail: null,
    tokenHash: hashInterviewLinkToken(token),
    status: AiInterviewInvitationStatus.PENDING,
    expiresAt,
    selectedDurationSeconds: 1200,
    jobSnapshot: null,
    claimedAt: null,
    createdAt: new Date(),
    respondedAt: null,
    aiInterviewSessionId: null,
    campaign: {
      id: 'campaign-1',
      organisationId: 'org-1',
      title: 'Backend Engineer',
      status: AiInterviewCampaignStatus.ACTIVE,
      jobSnapshot: { organisationName: 'Clyptus' },
    },
  };

  function setup() {
    const current = { ...invitation };
    const updateMany = jest.fn(async ({ data }: any) => {
      if (current.candidateProfileId) return { count: 0 };
      Object.assign(current, data);
      return { count: 1 };
    });
    const findUnique = jest.fn(async ({ where }: any) => {
      if (where.id === 'candidate-1') {
        return {
          id: 'candidate-1',
          role: UserRole.CANDIDATE,
          email: ' candidate@example.com ',
          candidateProfile: { id: 'profile-1' },
        };
      }
      return current;
    });
    const service = new CandidateAiInterviewLinkService(
      { user: { findUnique }, aiInterviewInvitation: { findUnique, updateMany } } as any,
    );
    return { service, current, findUnique, updateMany };
  }

  it('binds a link to the authenticated candidate with an atomic conditional claim', async () => {
    const { service, current, updateMany } = setup();
    const response = await service.claimLink({ userId: 'candidate-1', role: UserRole.CANDIDATE } as any, token);

    expect(updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: 'inv-1',
        tokenHash: invitation.tokenHash,
        status: AiInterviewInvitationStatus.PENDING,
        candidateProfileId: null,
        expiresAt: { gt: expect.any(Date) },
        campaign: { status: AiInterviewCampaignStatus.ACTIVE },
      }),
      data: expect.objectContaining({
        candidateProfileId: 'profile-1',
        candidateEmail: 'candidate@example.com',
        claimedAt: expect.any(Date),
      }),
    });
    expect(current.candidateProfileId).toBe('profile-1');
    expect(response.status).toBe(AiInterviewInvitationStatus.PENDING);
    expect(response.jobTitle).toBe('Backend Engineer');
  });

  it('rejects unauthenticated or non-candidate claimants before looking up the link', async () => {
    const { service, findUnique } = setup();

    await expect(service.claimLink({ userId: 'recruiter-1', role: UserRole.RECRUITER } as any, token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(findUnique).not.toHaveBeenCalled();
  });
});
