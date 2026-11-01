import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';
import { validateInterviewTranscriptEncryptionKey } from './ai-interview-transcript-crypto';

const DEFAULT_INTERVAL_MS = 5_000;
const DEFAULT_BATCH_SIZE = 5;

@Injectable()
export class CandidateAiInterviewAnswerSubmissionSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CandidateAiInterviewAnswerSubmissionSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private isShuttingDown = false;

  constructor(
    private readonly submissionService: CandidateAiInterviewSubmissionService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    validateInterviewTranscriptEncryptionKey();
    if (this.config.get<string>('AI_INTERVIEW_ANSWER_PROCESSING_ENABLED') === 'false') {
      this.logger.warn('AI interview answer processing worker is disabled by configuration');
      return;
    }

    const intervalMs = Number(this.config.get('AI_INTERVIEW_ANSWER_PROCESSING_INTERVAL_MS')) || DEFAULT_INTERVAL_MS;
    this.timer = setInterval(() => {
      if (!this.isShuttingDown) void this.runOnce();
    }, intervalMs);
    this.timer.unref?.();
    void this.runOnce();
    this.logger.log(`AI interview answer processing worker registered (interval: ${intervalMs} ms)`);
  }

  onModuleDestroy(): void {
    this.isShuttingDown = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async runOnce(): Promise<{ claimed: number; completed: number; failed: number; skipped?: boolean }> {
    if (this.isRunning || this.isShuttingDown) {
      return { claimed: 0, completed: 0, failed: 0, skipped: true };
    }
    this.isRunning = true;
    try {
      const batchSize = Number(this.config.get('AI_INTERVIEW_ANSWER_PROCESSING_BATCH_SIZE')) || DEFAULT_BATCH_SIZE;
      return await this.submissionService.processPendingBatch(batchSize);
    } catch (err: any) {
      this.logger.error(`AI interview answer processing pass failed: ${err?.message || 'unknown error'}`);
      return { claimed: 0, completed: 0, failed: 1 };
    } finally {
      this.isRunning = false;
    }
  }
}
