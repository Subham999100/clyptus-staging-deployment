// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: CandidateAiInterviewController
// ============================================================

import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AiInterviewSessionStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RateLimiterGuard } from '../../../common/guards/rate-limiter.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { CandidateAiInterviewController } from './candidate-ai-interview.controller';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import { CandidateAiInterviewAssessmentService } from './candidate-ai-interview-assessment.service';
import { CandidateAiInterviewSubmissionService } from './candidate-ai-interview-submission.service';
import { CompleteReason } from './candidate-ai-interview.constants';

describe('CandidateAiInterviewController', () => {
  let controller: CandidateAiInterviewController;
  let service: any;
  let assessmentService: any;
  let submissionService: any;

  const mockActor: AuthenticatedUser = {
    userId: 'usr_candidate_1',
    sessionId: 'sess_1',
    email: 'candidate@clyptus.test',
    firstName: 'Jane',
    lastName: 'Dev',
    role: UserRole.CANDIDATE,
    permissions: [],
  };

  beforeEach(async () => {
    service = {
      createSession: jest.fn(),
      startSession: jest.fn(),
      getSessionStatus: jest.fn(),
      completeSession: jest.fn(),
    };
    assessmentService = {
      assessCandidateSession: jest.fn(),
      getCandidateAssessment: jest.fn(),
    };
    submissionService = { acceptAnswer: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CandidateAiInterviewController],
      providers: [
        { provide: CandidateAiInterviewService, useValue: service },
        { provide: CandidateAiInterviewAssessmentService, useValue: assessmentService },
        { provide: CandidateAiInterviewSubmissionService, useValue: submissionService },
      ],
    })
      .overrideGuard(RateLimiterGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CandidateAiInterviewController>(CandidateAiInterviewController);
  });

  it('POST / should delegate to service.createSession', async () => {
    const dto = { durationSeconds: 1200, jobId: 'job_1' };
    const expected = {
      id: 'ais_1',
      status: AiInterviewSessionStatus.READY,
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job_1',
      applicationId: null,
      createdAt: new Date(),
    };
    service.createSession.mockResolvedValue(expected);

    const result = await controller.createSession(mockActor, dto);

    expect(result).toBe(expected);
    expect(service.createSession).toHaveBeenCalledWith(mockActor, dto);
  });

  it('POST /:sessionId/start should delegate to service.startSession', async () => {
    const expected = {
      id: 'ais_1',
      status: AiInterviewSessionStatus.IN_PROGRESS,
      selectedDurationSeconds: 1200,
      startedAt: new Date(),
      deadlineAt: new Date(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: null,
      applicationId: null,
      createdAt: new Date(),
    };
    service.startSession.mockResolvedValue(expected);

    const result = await controller.startSession(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(service.startSession).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('GET /:sessionId should delegate to service.getSessionStatus', async () => {
    const expected = {
      id: 'ais_1',
      status: AiInterviewSessionStatus.IN_PROGRESS,
      selectedDurationSeconds: 1200,
      startedAt: new Date(),
      deadlineAt: new Date(),
      completedAt: null,
      remainingSeconds: 850,
      jobId: null,
      applicationId: null,
      createdAt: new Date(),
    };
    service.getSessionStatus.mockResolvedValue(expected);

    const result = await controller.getSessionStatus(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(service.getSessionStatus).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('POST /:sessionId/complete should delegate to service.completeSession', async () => {
    const dto = { reason: CompleteReason.VOLUNTARY };
    const expected = {
      id: 'ais_1',
      status: AiInterviewSessionStatus.COMPLETION_PENDING,
      selectedDurationSeconds: 1200,
      startedAt: new Date(),
      deadlineAt: new Date(),
      completedAt: new Date(),
      remainingSeconds: 0,
      jobId: null,
      applicationId: null,
      createdAt: new Date(),
    };
    service.completeSession.mockResolvedValue(expected);

    const result = await controller.completeSession(mockActor, 'ais_1', dto);

    expect(result).toBe(expected);
    expect(service.completeSession).toHaveBeenCalledWith(mockActor, 'ais_1', dto);
  });

  it('POST /:sessionId/prepare-questions should delegate to service.prepareQuestions', async () => {
    const expected = {
      sessionId: 'ais_1',
      status: AiInterviewSessionStatus.READY,
      questionsPreparedAt: new Date(),
      questionPlan: {
        sessionId: 'ais_1',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 6,
        questions: [],
      },
    };
    service.prepareQuestions = jest.fn().mockResolvedValue(expected);

    const result = await controller.prepareQuestions(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(service.prepareQuestions).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('GET /:sessionId/questions should delegate to service.getQuestions', async () => {
    const expected = {
      sessionId: 'ais_1',
      status: AiInterviewSessionStatus.READY,
      questionsPreparedAt: new Date(),
      questionPlan: {
        sessionId: 'ais_1',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 6,
        questions: [],
      },
    };
    service.getQuestions = jest.fn().mockResolvedValue(expected);

    const result = await controller.getQuestions(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(service.getQuestions).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('GET /:sessionId/current-question should delegate to service.getCurrentQuestion', async () => {
    const expected = {
      sessionId: 'ais_1',
      status: AiInterviewSessionStatus.IN_PROGRESS,
      remainingSeconds: 850,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain dependency injection',
        competency: 'NestJS',
        groundingContext: 'Job context',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 6,
        totalQuestionsAsked: 1,
        maxQuestionCap: 8,
        canRetry: true,
      },
      isFinished: false,
    };
    service.getCurrentQuestion = jest.fn().mockResolvedValue(expected);

    const result = await controller.getCurrentQuestion(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(service.getCurrentQuestion).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('POST /:sessionId/submit-answer should durably accept audio without waiting for transcription', async () => {
    const dto = {
      questionId: 'q_1',
      submissionToken: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    };
    const mockFile = {
      buffer: Buffer.from('test audio stream'),
      size: 1024,
      mimetype: 'audio/webm',
    };
    const expected = { id: 'submission_1', sessionId: 'ais_1', status: 'RECEIVED' };
    submissionService.acceptAnswer.mockResolvedValue(expected);

    const result = await controller.submitAnswer(mockActor, 'ais_1', dto, mockFile);

    expect(result).toBe(expected);
    expect(submissionService.acceptAnswer).toHaveBeenCalledWith(mockActor, 'ais_1', dto, mockFile);
  });

  it('POST /:sessionId/assessment should delegate to assessmentService.assessCandidateSession', async () => {
    const dto = { answers: [{ questionId: 'q_1', answerText: 'I used NestJS' }] };
    const expected = {
      id: 'asmt_1',
      sessionId: 'ais_1',
      overallScore: 88,
      summary: 'Solid performance',
    };
    assessmentService.assessCandidateSession.mockResolvedValue(expected);

    const result = await controller.assessSession(mockActor, 'ais_1', dto);

    expect(result).toBe(expected);
    expect(assessmentService.assessCandidateSession).toHaveBeenCalledWith(mockActor, 'ais_1', dto);
  });

  it('GET /:sessionId/assessment should delegate to assessmentService.getCandidateAssessment', async () => {
    const expected = {
      id: 'asmt_1',
      sessionId: 'ais_1',
      overallScore: 88,
      summary: 'Solid performance',
    };
    assessmentService.getCandidateAssessment.mockResolvedValue(expected);

    const result = await controller.getAssessment(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(assessmentService.getCandidateAssessment).toHaveBeenCalledWith(mockActor, 'ais_1');
  });

  it('GET /:sessionId/improvement-report should delegate to assessmentService.getCandidateImprovementReport', async () => {
    const expected = {
      sessionId: 'ais_1',
      mode: 'RECRUITER_L1',
      status: 'COMPLETED',
      headlineSummary: 'Good technical grasp',
      skillsToImprove: ['Kafka partition recovery'],
      learningRecommendations: ['Review distributed messaging'],
      nextSteps: ['Build mock queue demo'],
      questionFeedback: [],
    };
    assessmentService.getCandidateImprovementReport = jest.fn().mockResolvedValue(expected);

    const result = await controller.getImprovementReport(mockActor, 'ais_1');

    expect(result).toBe(expected);
    expect(assessmentService.getCandidateImprovementReport).toHaveBeenCalledWith(mockActor, 'ais_1');
  });
});

