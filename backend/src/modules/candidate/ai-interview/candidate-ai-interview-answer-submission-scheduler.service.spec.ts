import { ConfigService } from '@nestjs/config';
import { CandidateAiInterviewAnswerSubmissionSchedulerService } from './candidate-ai-interview-answer-submission-scheduler.service';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';

describe('AI interview answer processing bootstrap', () => {
  const originalKey = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;

  afterAll(() => {
    if (originalKey === undefined) delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    else process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = originalKey;
  });

  it('fails startup before claiming answers when encryption is not configured', () => {
    delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    const worker = { processPendingBatch: jest.fn() } as unknown as CandidateAiInterviewSubmissionService;
    const config = { get: jest.fn() } as unknown as ConfigService;
    const scheduler = new CandidateAiInterviewAnswerSubmissionSchedulerService(worker, config);

    expect(() => scheduler.onApplicationBootstrap()).toThrow(/AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY/);
    expect(worker.processPendingBatch).not.toHaveBeenCalled();
  });

  it('can register with a valid key and stops cleanly', async () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 4).toString('base64');
    const worker = { processPendingBatch: jest.fn().mockResolvedValue({ claimed: 0, completed: 0, failed: 0 }) } as unknown as CandidateAiInterviewSubmissionService;
    const config = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    const scheduler = new CandidateAiInterviewAnswerSubmissionSchedulerService(worker, config);

    scheduler.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));
    expect(worker.processPendingBatch).toHaveBeenCalledTimes(1);
    scheduler.onModuleDestroy();
  });
});
