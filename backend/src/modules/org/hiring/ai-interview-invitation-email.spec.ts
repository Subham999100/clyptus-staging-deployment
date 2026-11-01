import { AiInterviewInvitationStatus, ApplicationStage, JobStatus, UserRole } from '@prisma/client';
import { OrgContext } from '../common/org-context';
import { ApplicationsService } from './applications.service';

describe('AI interview invitation email (INT-01)', () => {
  const ctx: OrgContext = {
    userId: 'u1',
    organisationId: 'org1',
    organisationName: 'Acme <b>Corp</b>',
    role: UserRole.RECRUITER,
    permissions: ['interviews.schedule', 'applications.read.all', 'jobs.read.all'],
    email: 'r@acme.test',
    firstName: 'Sara',
    lastName: 'C',
  } as any;

  function setup(emailResult: any | Error) {
    const invitation = {
      id: 'inv1',
      jobId: 'job1',
      applicationId: 'app1',
      candidateEmail: 'alex@example.com',
      status: AiInterviewInvitationStatus.PENDING,
      selectedDurationSeconds: 1200,
      expiresAt: new Date(Date.now() + 7 * 86400000),
      createdAt: new Date(),
    };
    const prisma: any = {
      application: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app1',
          organisationId: 'org1',
          jobId: 'job1',
          stage: ApplicationStage.SHORTLISTED,
          candidate: { firstName: '<script>x</script>', email: 'Alex@Example.com', userId: null },
          job: {
            id: 'job1', organisationId: 'org1', title: 'Engineer', description: 'd', status: JobStatus.PUBLISHED,
            requiredSkills: [], preferredSkills: [], organisation: { id: 'org1', name: 'Acme' },
          },
        }),
      },
      user: { findUnique: jest.fn() },
      organisation: { findUnique: jest.fn().mockResolvedValue({ name: 'Acme <b>Corp</b>' }) },
      aiInterviewInvitation: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(invitation),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const events: any = { audit: jest.fn().mockResolvedValue(true), notify: jest.fn(), notifyCandidateForApplication: jest.fn().mockResolvedValue(true) };
    const email: any = {
      send: emailResult instanceof Error ? jest.fn().mockRejectedValue(emailResult) : jest.fn().mockResolvedValue(emailResult),
    };
    return { service: new ApplicationsService(prisma, events, undefined, undefined, email), email };
  }

  it('sends an escaped, tokenless invitation email with an idempotency key and reports delivery truthfully', async () => {
    const { service, email } = setup({ delivered: true, status: 'SENT' });
    const res: any = await service.createAiInterviewInvitation(ctx, 'app1', {});
    const arg = email.send.mock.calls[0][0];
    expect(arg.idempotencyKey).toBe('ai-interview-invitation:inv1');
    expect(arg.html).not.toContain('<script>');
    expect(arg.html).not.toContain('<b>Corp');
    expect(arg.html).toContain('&lt;script&gt;');
    expect(arg.html).not.toMatch(/token=/);
    expect(res.emailDelivery).toMatchObject({ delivered: true, status: 'SENT' });
  });

  it('surfaces NOT_CONFIGURED so the recruiter UI can show the email was not sent', async () => {
    const { service } = setup({ delivered: false, status: 'NOT_CONFIGURED', reason: 'EMAIL_NOT_CONFIGURED' });
    const res: any = await service.createAiInterviewInvitation(ctx, 'app1', {});
    expect(res.id).toBe('inv1');
    expect(res.emailDelivery).toMatchObject({ delivered: false, status: 'NOT_CONFIGURED', reason: 'EMAIL_NOT_CONFIGURED' });
  });

  it('never fails invitation creation when the email service throws', async () => {
    const { service } = setup(new Error('boom'));
    const res: any = await service.createAiInterviewInvitation(ctx, 'app1', {});
    expect(res.id).toBe('inv1');
    expect(res.emailDelivery.delivered).toBe(false);
  });
});
