// ============================================================
// Clyptus Job Portal - Candidate Portal
// Module: Candidate AI Video Interview Module
// Provides session management, authoritative timers, and lifecycle guards
// ============================================================

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../../database/prisma.module';
import { OrgModule } from '../../org/org.module';
import { CandidateAiInterviewController } from './candidate-ai-interview.controller';
import {
  CandidateAiInterviewLinkController,
  PublicAiInterviewLinkController,
} from './candidate-ai-interview-link.controller';
import { CandidateAiInterviewLinkService } from './candidate-ai-interview-link.service';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import { CandidateAiInterviewAiService } from './candidate-ai-interview-ai.service';
import { CandidateAiInterviewSpeechService } from './candidate-ai-interview-speech.service';
import { SPEECH_TO_TEXT_PROVIDER } from './speech-to-text-provider.interface';
import { CandidateAiInterviewRecordingService } from './candidate-ai-interview-recording.service';
import { CandidateAiInterviewRecordingSchedulerService } from './candidate-ai-interview-recording-scheduler.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import { CandidateAiInterviewAssessmentSchedulerService } from './candidate-ai-interview-assessment-scheduler.service';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';
import { CandidateAiInterviewAnswerSubmissionSchedulerService } from './candidate-ai-interview-answer-submission-scheduler.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    OrgModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret =
          config.get<string>('jwt.secret') ||
          config.get<string>('JWT_SECRET');

        if (!secret) {
          throw new Error('FATAL: JWT secret is required for CandidateAiInterviewModule');
        }

        return {
          secret,
          signOptions: {
            expiresIn: config.get<string>('jwt.expiresIn') || '1d',
          },
        };
      },
    }),
  ],
  controllers: [CandidateAiInterviewController, CandidateAiInterviewLinkController, PublicAiInterviewLinkController],
  providers: [
    CandidateAiInterviewService,
    CandidateAiInterviewLinkService,
    CandidateAiInterviewAssessmentService,
    CandidateAiInterviewAssessmentSchedulerService,
    CandidateAiInterviewSubmissionService,
    CandidateAiInterviewAnswerSubmissionSchedulerService,
    CandidateAiInterviewRecordingService,
    CandidateAiInterviewRecordingSchedulerService,
    CandidateAiInterviewAiService,
    CandidateAiInterviewSpeechService,
    {
      provide: SPEECH_TO_TEXT_PROVIDER,
      useExisting: CandidateAiInterviewSpeechService,
    },
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [
    CandidateAiInterviewService,
    CandidateAiInterviewAssessmentService,
    CandidateAiInterviewAssessmentSchedulerService,
    CandidateAiInterviewSubmissionService,
    CandidateAiInterviewRecordingService,
    CandidateAiInterviewRecordingSchedulerService,
    CandidateAiInterviewAiService,
    CandidateAiInterviewSpeechService,
    SPEECH_TO_TEXT_PROVIDER,
  ],
})
export class CandidateAiInterviewModule {}
