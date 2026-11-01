// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit & Integration Test Suite: AiInterviewPage
// Verifies:
// 1. Initial loading & session pre-interview display
// 2. Question preparation & starting session
// 3. Microphone permission denial handling
// 4. Voice recording start and stop
// 5. Audio submission request formatting (FormData with questionId, UUID submissionToken, and audio)
// 6. Duplicate-click prevention during in-flight submission
// 7. Stable submission token across recoverable network retries
// 8. Inaudible-answer retry handling (retryAllowed: true)
// 9. Adaptive follow-up question badge and prompt rendering
// 10. Deadline expiry and terminal session handling
// 11. Interview completion screen
// 12. Media track and timer cleanup on unmount
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AiInterviewPage } from './AiInterviewPage';
import { candidateApi } from '../../lib/api';
import {
  AiInterviewSession,
  CurrentQuestionResponse,
  SubmitAnswerResponse,
} from '../../lib/types';

// Mock candidateApi
vi.mock('../../lib/api', () => ({
  candidateApi: {
    getAiInterviewSession: vi.fn(),
    createAiInterviewSession: vi.fn(),
    prepareAiInterviewQuestions: vi.fn(),
    startAiInterviewSession: vi.fn(),
    getAiInterviewCurrentQuestion: vi.fn(),
    submitAiInterviewAnswer: vi.fn(),
    completeAiInterviewSession: vi.fn(),
    getAiInterviewRecording: vi.fn(),
    getAiInterviewImprovementReport: vi.fn(),
    getAiInterviewQuestions: vi.fn(),
    getAiInterviewAnswerSubmissions: vi.fn(),
    retryAiInterviewAnswerSubmission: vi.fn(),
  },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

// Mock toast
vi.mock('@/portals/org/ui/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock MediaStream and MediaRecorder
class MockMediaStreamTrack {
  stop = vi.fn();
}

class MockMediaStream {
  tracks: MockMediaStreamTrack[];
  constructor() {
    this.tracks = [new MockMediaStreamTrack()];
  }
  getTracks() {
    return this.tracks;
  }
}

class MockMediaRecorder {
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  stream: MockMediaStream;
  ondataavailable: ((event: any) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  static isTypeSupported = vi.fn().mockReturnValue(true);

  constructor(stream: MockMediaStream, options?: any) {
    this.stream = stream;
  }

  start(timeslice?: number) {
    this.state = 'recording';
    if (this.ondataavailable) {
      this.ondataavailable({
        data: new Blob(['mock audio chunks'], { type: 'audio/webm' }),
      });
    }
  }

  stop() {
    this.state = 'inactive';
    if (this.onstop) {
      this.onstop();
    }
  }
}

describe('AiInterviewPage (Candidate AI Voice Interview)', () => {
  let originalMediaDevices: any;
  let originalMediaRecorder: any;

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValue(null as any);
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValue(null as any);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValue(null as any);
    vi.mocked(candidateApi.getAiInterviewAnswerSubmissions).mockResolvedValue([]);
    vi.mocked(candidateApi.retryAiInterviewAnswerSubmission).mockResolvedValue({} as any);

    originalMediaDevices = navigator.mediaDevices;
    originalMediaRecorder = (window as any).MediaRecorder;

    (window as any).MediaRecorder = MockMediaRecorder;
    (globalThis as any).MediaRecorder = MockMediaRecorder;

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream()),
      },
      configurable: true,
      writable: true,
    });

    if (!window.URL.createObjectURL) {
      window.URL.createObjectURL = vi.fn(() => 'blob:mock-audio-preview');
    } else {
      vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:mock-audio-preview');
    }

    if (!window.URL.revokeObjectURL) {
      window.URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
      writable: true,
    });
    (window as any).MediaRecorder = originalMediaRecorder;
    (globalThis as any).MediaRecorder = originalMediaRecorder;
  });

  const renderInterviewPage = (initialRoute = '/candidate/interview/sess-123') => {
    return render(
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/candidate/interview/:sessionId" element={<AiInterviewPage />} />
          <Route path="/candidate/interview" element={<AiInterviewPage />} />
          <Route path="/candidate/dashboard" element={<div>Candidate Dashboard</div>} />
          <Route path="/candidate/applications" element={<div>Applications List</div>} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it('1. Renders pre-interview briefing when session is in READY status', async () => {
    const readySession: AiInterviewSession = {
      id: 'sess-123',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: new Date().toISOString(),
      questionCount: 5,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySession);

    renderInterviewPage();

    expect(await screen.findByText('Ready to Begin Your Interview')).toBeTruthy();
    expect(screen.getByText(/20\s+Minutes/i)).toBeTruthy();
    expect(screen.getByText(/5\s+Questions/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /start interview now/i })).toBeTruthy();
  });

  it('2. Starts session and transitions into active question turn', async () => {
    const readySession: AiInterviewSession = {
      id: 'sess-123',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: new Date().toISOString(),
      questionCount: 5,
    };

    const inProgressSession: AiInterviewSession = {
      ...readySession,
      status: 'IN_PROGRESS',
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Describe how React handles state batching and concurrent rendering.',
        competency: 'Frontend Architecture',
        groundingContext: 'Target: Senior React Engineer',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySession);
    vi.mocked(candidateApi.startAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage();

    const consentCheckbox = await screen.findByRole('checkbox');
    fireEvent.click(consentCheckbox);

    const startBtn = await screen.findByRole('button', { name: /start interview now/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(candidateApi.startAiInterviewSession).toHaveBeenCalledWith('sess-123');
      expect(screen.getByText('Describe how React handles state batching and concurrent rendering.')).toBeTruthy();
      expect(screen.getByText('Question #1')).toBeTruthy();
      expect(screen.getByText('Technical Core')).toBeTruthy();
      expect(screen.getByText('Focus: Frontend Architecture')).toBeTruthy();
    });
  });

  it('3. Handles microphone permission denial gracefully with clear guidance', async () => {
    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'What are database indexing best practices?',
        competency: 'Data Storage',
        groundingContext: 'Backend focus',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    // Mock getUserMedia permission denial
    const permissionError = new Error('Permission denied');
    permissionError.name = 'NotAllowedError';
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(permissionError);

    renderInterviewPage();

    const recordBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(recordBtn);

    await waitFor(() => {
      expect(screen.getByText(/Microphone Issue:/i)).toBeTruthy();
      expect(screen.getByText(/Microphone permission was denied/i)).toBeTruthy();
    });
  });

  it('4. Records audio, previews playback, and submits answer with stable UUID v4 token', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain the event loop in Node.js.',
        competency: 'Node.js Internals',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    const submitRes: SubmitAnswerResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS' as any,
      remainingSeconds: 1100,
      nextQuestion: {
        id: 'q_2',
        order: 2,
        category: 'PROBLEM_SOLVING',
        prompt: 'Describe a challenging concurrency bug you solved.',
        competency: 'System Reliability',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      isFinished: false,
      message: 'Answer processed successfully',
    } as any;

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce(submitRes);

    renderInterviewPage();

    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });

    // 1. Start Recording
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    expect(stopRecBtn).toBeTruthy();

    // 2. Stop Recording
    fireEvent.click(stopRecBtn);

    const submitBtn = await screen.findByRole('button', { name: /submit & continue/i });
    expect(submitBtn).toBeTruthy();
    expect(screen.getByRole('button', { name: /re-record answer/i })).toBeTruthy();

    // 3. Submit
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(1);
      const callArgs = vi.mocked(candidateApi.submitAiInterviewAnswer).mock.calls[0];
      expect(callArgs[0]).toBe('sess-123');
      expect(callArgs[1].questionId).toBe('q_1');
      // Verify submissionToken is a valid UUID v4 (format: 8-4-4-4-12 hex)
      expect(callArgs[1].submissionToken).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      expect(callArgs[1].audio).toBeInstanceOf(Blob);

      // Verifies progression advanced to next question
      expect(screen.getByText('Describe a challenging concurrency bug you solved.')).toBeTruthy();
    });
  });

  it('5. Prevents duplicate clicks during in-flight submission', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Sample question',
        competency: 'Test',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    let resolveSubmission: (val: SubmitAnswerResponse) => void;
    const pendingPromise = new Promise<SubmitAnswerResponse>((resolve) => {
      resolveSubmission = resolve;
    });

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockReturnValueOnce(pendingPromise);

    renderInterviewPage();

    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    fireEvent.click(stopRecBtn);

    const submitBtn = await screen.findByRole('button', { name: /submit & continue/i });

    // Click submit
    fireEvent.click(submitBtn);

    // Verify button is disabled and shows loading text
    expect(screen.getByText(/Submitting Answer.../i)).toBeTruthy();
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    // Rapid second click should not trigger additional api calls
    fireEvent.click(submitBtn);
    expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(1);

    // Resolve in-flight call
    await act(async () => {
      resolveSubmission!({
        sessionId: 'sess-123',
        status: 'IN_PROGRESS' as any,
        remainingSeconds: 1100,
        nextQuestion: null,
        isFinished: true,
        message: 'Completed',
      } as any);
    });

    await waitFor(() => {
      expect(screen.getByText('Interview Successfully Completed!')).toBeTruthy();
    });
  });

  it('6. Preserves the exact same submissionToken across recoverable network retries', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Retry test prompt',
        competency: 'Test',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    // First attempt fails with network error
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockRejectedValueOnce(new Error('Network disconnected'));

    // Second retry attempt succeeds
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce({
      sessionId: 'sess-123',
      status: 'IN_PROGRESS' as any,
      remainingSeconds: 1050,
      nextQuestion: null,
      isFinished: true,
      message: 'All questions done',
    } as any);

    renderInterviewPage();

    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    fireEvent.click(stopRecBtn);

    const submitBtn = await screen.findByRole('button', { name: /submit & continue/i });

    // 1st submission attempt
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Submission Error:/i)).toBeTruthy();
      expect(screen.getByText(/Network disconnected/i)).toBeTruthy();
    });

    const firstToken = vi.mocked(candidateApi.submitAiInterviewAnswer).mock.calls[0][1].submissionToken;

    // Retry submission without re-recording
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(2);
      const secondToken = vi.mocked(candidateApi.submitAiInterviewAnswer).mock.calls[1][1].submissionToken;
      // CRITICAL: submissionToken MUST remain strictly identical across retries
      expect(secondToken).toBe(firstToken);
      expect(screen.getByText('Interview Successfully Completed!')).toBeTruthy();
    });
  });

  it('7. Marks a later inaudible transcript as recoverable and lets the candidate re-record that question', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Tell me about microservices communication.',
        competency: 'System Architecture',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    const acceptedRes: SubmitAnswerResponse = {
      id: 'sub-q1',
      sessionId: 'sess-123',
      questionId: 'q_1',
      submissionToken: 'token-q1',
      status: 'RECEIVED',
      acceptedAt: new Date().toISOString(),
      nextQuestion: { ...currentQRes.question!, id: 'q_2', order: 2, prompt: 'Next prepared question' },
      isInterviewSubmitted: false,
      message: 'Answer safely accepted',
    } as any;

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValueOnce({
      questionPlan: { questions: [
        { ...currentQRes.question!, isFollowUp: false },
        { ...currentQRes.question!, id: 'q_2', order: 2, prompt: 'Next prepared question', isFollowUp: false },
      ] },
    } as any);
    vi.mocked(candidateApi.getAiInterviewAnswerSubmissions).mockResolvedValue([{
      id: 'sub-q1', sessionId: 'sess-123', questionId: 'q_1', submissionToken: 'token-q1',
      status: 'FAILED', safeErrorCode: 'INAUDIBLE', acceptedAt: new Date().toISOString(), completedAt: new Date().toISOString(),
    }]);
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce(acceptedRes);

    renderInterviewPage();

    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    fireEvent.click(stopRecBtn);

    const submitBtn = await screen.findByRole('button', { name: /submit & continue/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText('Next prepared question')).toBeTruthy();
    const rerecord = await screen.findByRole('button', { name: /re-record answer/i }, { timeout: 5000 });
    fireEvent.click(rerecord);
    await waitFor(() => expect(screen.getByText('Tell me about microservices communication.')).toBeTruthy());
    expect(screen.getByRole('button', { name: /start recording answer/i })).toBeTruthy();
  });

  it('8. Does not show an adaptive follow-up banner', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const followUpQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1000,
      question: {
        id: 'q_1_f1',
        order: 2,
        category: 'TECHNICAL_CORE',
        prompt: 'You mentioned using Redis for cache invalidation. How did you handle race conditions during high concurrency?',
        competency: 'Distributed Caching',
        groundingContext: 'Follow-up probing q_1',
        isFollowUp: true,
        parentQuestionId: 'q_1',
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 2,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(followUpQRes);

    renderInterviewPage();

    expect(await screen.findByText(/You mentioned using Redis for cache invalidation/i)).toBeTruthy();
    expect(screen.queryByText('Adaptive Follow-Up')).toBeNull();
    expect(screen.getByText('You mentioned using Redis for cache invalidation. How did you handle race conditions during high concurrency?')).toBeTruthy();
  });

  it('9. Cleans up MediaStream tracks and timer when unmounted', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Test prompt',
        competency: 'Test',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    const mockStream = new MockMediaStream();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValueOnce(mockStream as any);

    const { unmount } = renderInterviewPage();

    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    expect(stopRecBtn).toBeTruthy();

    // Unmount while recording
    unmount();

    // Verify media track was stopped cleanly to release microphone
    expect(mockStream.tracks[0].stop).toHaveBeenCalled();
  });

  it('10. Displays deadline expired banner when session deadline expires', async () => {
    const expiredSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date(Date.now() - 1300000).toISOString(),
      deadlineAt: new Date(Date.now() - 100000).toISOString(),
      completedAt: null,
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-123',
      status: 'IN_PROGRESS',
      remainingSeconds: 0,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Final question',
        competency: 'Test',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: false,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(expiredSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage();

    expect(await screen.findByText('Interview Deadline Expired')).toBeTruthy();
    expect(screen.getByText(/The authoritative time limit for this interview session has concluded/i)).toBeTruthy();
  });

  it('11. Displays error state with retry connection button when session fails to load', async () => {
    vi.mocked(candidateApi.getAiInterviewSession).mockRejectedValueOnce(
      new Error('Failed to connect to Clyptus interview service'),
    );

    renderInterviewPage();

    expect(await screen.findByText('Interview Session Unavailable')).toBeTruthy();
    expect(screen.getByText('Failed to connect to Clyptus interview service')).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry connection/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /back to dashboard/i })).toBeTruthy();
  });

  it('12. Enforces explicit video recording consent checkbox before starting session', async () => {
    const readySession: AiInterviewSession = {
      id: 'sess-123',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: new Date().toISOString(),
      questionCount: 5,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySession);

    renderInterviewPage();

    expect(await screen.findByText(/Recording Consent & Privacy Disclosure/i)).toBeTruthy();
    const consentCheckbox = screen.getByRole('checkbox') as HTMLInputElement;
    // Affirmative consent: initially unchecked
    expect(consentCheckbox.checked).toBe(false);

    const startBtn = screen.getByRole('button', { name: /start interview now/i }) as HTMLButtonElement;
    // Disabled until explicit opt-in
    expect(startBtn.disabled).toBe(true);

    // Candidate explicitly checks consent to opt in
    fireEvent.click(consentCheckbox);
    expect(consentCheckbox.checked).toBe(true);
    expect(startBtn.disabled).toBe(false);

    // When candidate unchecks consent, start button is disabled again
    fireEvent.click(consentCheckbox);
    expect(consentCheckbox.checked).toBe(false);
    expect(startBtn.disabled).toBe(true);
  });

  it('13. Renders authorized video playback player on completed session screen', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    (candidateApi.getAiInterviewRecording as any) = vi.fn().mockResolvedValueOnce({
      id: 'rec_123',
      aiInterviewSessionId: 'sess-123',
      status: 'COMPLETED',
      mimeType: 'video/webm',
      confirmedSizeBytes: 5242880,
      durationSeconds: 300,
      expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      playbackUrl: 'https://r2.clyptus.test/presigned-playback-url',
      playbackUrlExpiresInSeconds: 3600,
      consentGiven: true,
      consentVersion: 'v1.0',
      consentGivenAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    renderInterviewPage();

    expect(await screen.findByText('Interview Successfully Completed!')).toBeTruthy();
    expect(await screen.findByText(/Interview Video Recording/i)).toBeTruthy();
    expect(screen.getByText(/Authorized playback via short-lived signed access/i)).toBeTruthy();
  });

  it('14. Renders full Candidate Improvement Report with strengths, growth areas, recommendations, and question coaching', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({
      id: 'rec_123',
      aiInterviewSessionId: 'sess-123',
      status: 'COMPLETED',
      mimeType: 'video/webm',
      confirmedSizeBytes: 5242880,
      durationSeconds: 300,
      expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      playbackUrl: 'https://r2.clyptus.test/presigned-playback-url',
      playbackUrlExpiresInSeconds: 3600,
      consentGiven: true,
      consentVersion: 'v1.0',
      consentGivenAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-123',
      mode: 'RESUME_ONLY',
      status: 'COMPLETED',
      headlineSummary: 'Strong problem-solving fundamentals. Focus next on distributed transaction patterns.',
      strengths: [
        'Solid architectural knowledge of PostgreSQL indexing and partitioning',
        'Clear explanation of Redis caching and invalidation strategies',
      ],
      skillsToImprove: [
        'Distributed consensus and two-phase commit mechanisms',
        'Idempotent event processing in Kafka consumers',
      ],
      learningRecommendations: [
        'Review Designing Data-Intensive Applications chapter on replication',
        'Practice building transactional outbox implementations',
      ],
      nextSteps: [
        'Prepare a working example of saga pattern orchestrations',
        'Deepen benchmarking metrics for asynchronous message handlers',
      ],
      questionFeedback: [
        {
          questionId: 'q_1',
          competency: 'Database Architecture',
          constructiveFeedback: 'Demonstrated deep knowledge of B-Tree indexing. Practice explaining partial indexing.',
        },
      ],
      evaluatedAt: '2026-10-27T10:00:00.000Z',
    });

    renderInterviewPage();

    // 1. Report header and mode badge
    expect(await screen.findByText('Candidate Improvement Report')).toBeTruthy();
    expect(screen.getByText('Resume-Grounded Session')).toBeTruthy();
    expect(screen.getByText('Evaluated')).toBeTruthy();

    // 2. Headline executive summary
    expect(
      screen.getByText(
        '"Strong problem-solving fundamentals. Focus next on distributed transaction patterns."',
      ),
    ).toBeTruthy();

    // 3. Verified strengths
    expect(screen.getByText('Verified Strengths')).toBeTruthy();
    expect(
      screen.getByText('Solid architectural knowledge of PostgreSQL indexing and partitioning'),
    ).toBeTruthy();
    expect(
      screen.getByText('Clear explanation of Redis caching and invalidation strategies'),
    ).toBeTruthy();

    // 4. Skills to improve
    expect(screen.getByText('Skills to Strengthen')).toBeTruthy();
    expect(
      screen.getByText('Distributed consensus and two-phase commit mechanisms'),
    ).toBeTruthy();
    expect(
      screen.getByText('Idempotent event processing in Kafka consumers'),
    ).toBeTruthy();

    // 5. Learning recommendations
    expect(screen.getByText('Learning Recommendations')).toBeTruthy();
    expect(
      screen.getByText('Review Designing Data-Intensive Applications chapter on replication'),
    ).toBeTruthy();

    // 6. Next steps
    expect(screen.getByText('Recommended Next Steps')).toBeTruthy();
    expect(
      screen.getByText('Prepare a working example of saga pattern orchestrations'),
    ).toBeTruthy();

    // 7. Per-question coaching
    expect(screen.getByText('Question-by-Question Coaching')).toBeTruthy();
    expect(screen.getByText('Competency: Database Architecture')).toBeTruthy();
    expect(
      screen.getByText(
        'Demonstrated deep knowledge of B-Tree indexing. Practice explaining partial indexing.',
      ),
    ).toBeTruthy();

    // 8. Strict Privacy: Recruiter numerical scores, dimensions, or internal notes must NOT leak
    expect(screen.queryByText(/overall score/i)).toBeNull();
    expect(screen.queryByText(/technical accuracy/i)).toBeNull();
    expect(screen.queryByText(/hiring recommendation/i)).toBeNull();
  });

  it('15. Handles typed PENDING state gracefully and permits manual report status refresh', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);

    // Initial fetch returns typed PENDING (evaluation not yet completed)
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-123',
      mode: 'RESUME_ONLY',
      status: 'PENDING',
      headlineSummary: null,
      strengths: [],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: null,
    });

    renderInterviewPage();

    expect(await screen.findByText('Improvement Report in Progress')).toBeTruthy();
    expect(screen.getByText('Evaluation Pending')).toBeTruthy();
    const refreshBtn = screen.getByRole('button', { name: /check report status/i });
    expect(refreshBtn).toBeTruthy();

    // User clicks manual refresh once evaluation finishes
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-123',
      mode: 'RECRUITER_L1',
      status: 'COMPLETED',
      headlineSummary: 'Comprehensive role competency demonstrated.',
      strengths: ['Effective communication of edge case tradeoffs'],
      skillsToImprove: ['System architecture diagramming'],
      learningRecommendations: ['Review microservice resilience patterns'],
      nextSteps: ['Complete cloud architecture sandbox'],
      questionFeedback: [],
      evaluatedAt: new Date().toISOString(),
    });

    fireEvent.click(refreshBtn);

    expect(await screen.findByText('Candidate Improvement Report')).toBeTruthy();
    expect(screen.getByText('Job-Benchmark Session')).toBeTruthy();
    expect(screen.getByText('"Comprehensive role competency demonstrated."')).toBeTruthy();
    expect(screen.getByText('Effective communication of edge case tradeoffs')).toBeTruthy();
  });

  it('16. Handles 401/403 unauthorized state correctly without continuous polling', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);

    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockRejectedValueOnce({
      status: 403,
      message: 'Forbidden: You do not own this session',
    });

    renderInterviewPage();

    expect(await screen.findByText('Access Restricted')).toBeTruthy();
    expect(
      screen.getByText(/You are not authorized to view the improvement report/i),
    ).toBeTruthy();
    // Verify no refresh loop was initiated
    expect(candidateApi.getAiInterviewImprovementReport).toHaveBeenCalledTimes(1);
  });

  it('17. Handles transient server errors with retry action', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);

    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockRejectedValueOnce({
      status: 500,
      message: 'Database connection failed',
    });

    renderInterviewPage();

    expect(await screen.findByText('Unable to Load Improvement Report')).toBeTruthy();
    expect(screen.getByText('Database connection failed')).toBeTruthy();
    const retryBtn = screen.getByRole('button', { name: /retry loading/i });
    expect(retryBtn).toBeTruthy();

    // Clicking retry attempts to fetch again
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-123',
      mode: 'RESUME_ONLY',
      status: 'COMPLETED',
      headlineSummary: 'Resolved after retry',
      strengths: ['Persistence'],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: new Date().toISOString(),
    });

    fireEvent.click(retryBtn);

    expect(await screen.findByText('Candidate Improvement Report')).toBeTruthy();
    expect(screen.getByText('"Resolved after retry"')).toBeTruthy();
  });

  it('18. Handles evaluation FAILED state with descriptive message', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-123',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);

    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-123',
      mode: 'RESUME_ONLY',
      status: 'FAILED',
      headlineSummary: '',
      strengths: [],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: new Date().toISOString(),
    });

    renderInterviewPage();

    expect(await screen.findByText('Evaluation Incomplete')).toBeTruthy();
    expect(screen.getByText(/Assessment could not be completed for this session/i)).toBeTruthy();
  });

  it('19. Handles 404 session not found without treating as pending or continuous polling', async () => {
    const completedSession: AiInterviewSession = {
      id: 'sess-nonexistent',
      status: 'COMPLETED',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(completedSession);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);

    // Initial fetch returns 404 (session not found or unowned)
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockRejectedValueOnce({
      status: 404,
      message: 'Interview session not found',
    });

    renderInterviewPage();

    expect(await screen.findByText('Unable to Load Improvement Report')).toBeTruthy();
    expect(screen.getByText('Interview session not found.')).toBeTruthy();
    // Verify 404 is not treated as pending
    expect(screen.queryByText('Evaluation Pending')).toBeNull();
    expect(candidateApi.getAiInterviewImprovementReport).toHaveBeenCalledTimes(1);
  });

  it('20. Displays clearly visible End Interview button and opens confirmation dialog upon click', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-end-1',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-end-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain the principles of clean code.',
        competency: 'Architecture',
        groundingContext: 'Core skills',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 4,
        totalQuestionsAsked: 1,
        maxQuestionCap: 6,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage('/candidate/interview/sess-end-1');

    // Button is clearly visible in the header
    const endBtn = await screen.findByRole('button', { name: /end interview/i });
    expect(endBtn).toBeTruthy();

    // Click to open confirmation dialog
    fireEvent.click(endBtn);

    // Confirmation dialog displays title and message
    expect(await screen.findByText('Are you sure you want to end this interview?')).toBeTruthy();
    expect(
      screen.getByText(
        /Ending early marks this interview incomplete. It will not receive an assessment/i,
      ),
    ).toBeTruthy();

    // Cancel button closes the dialog without ending session
    const cancelBtn = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.queryByText('Are you sure you want to end this interview?')).toBeNull();
    });
    expect(candidateApi.completeAiInterviewSession).not.toHaveBeenCalled();
  });

  it('21. Confirms ending interview anytime before five minutes, shows loading state, prevents duplicate submissions, and transitions to completion screen', async () => {
    const baseTime = new Date();
    // Only 30 seconds into interview (before five minutes)
    const startedAt = new Date(baseTime.getTime() - 30 * 1000).toISOString();
    const inProgressSession: AiInterviewSession = {
      id: 'sess-end-2',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt,
      deadlineAt: new Date(baseTime.getTime() + 1170 * 1000).toISOString(),
      completedAt: null,
      remainingSeconds: 1170,
      jobId: 'job-1',
      applicationId: null,
      createdAt: startedAt,
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-end-2',
      status: 'IN_PROGRESS',
      remainingSeconds: 1170,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain the principles of clean code.',
        competency: 'Architecture',
        groundingContext: 'Core skills',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 4,
        totalQuestionsAsked: 1,
        maxQuestionCap: 6,
        canRetry: true,
      },
      isFinished: false,
    };

    const completedSession: AiInterviewSession = {
      ...inProgressSession,
      status: 'COMPLETION_PENDING',
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-end-2',
      mode: 'RESUME_ONLY',
      status: 'PENDING',
      headlineSummary: null,
      strengths: [],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: null,
    });

    let resolveComplete: (val: any) => void;
    const completePromise = new Promise((resolve) => {
      resolveComplete = resolve;
    });
    vi.mocked(candidateApi.completeAiInterviewSession).mockReturnValue(completePromise as any);

    renderInterviewPage('/candidate/interview/sess-end-2');

    const endBtn = await screen.findByRole('button', { name: /end interview/i });
    fireEvent.click(endBtn);

    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: /end interview/i });
    fireEvent.click(confirmBtn);

    // Verify loading state is shown and button is disabled during in-flight completion
    expect(await within(dialog).findByText('Ending Interview...')).toBeTruthy();
    expect(confirmBtn.hasAttribute('disabled')).toBe(true);

    // Click again to verify duplicate clicks are prevented
    fireEvent.click(confirmBtn);
    expect(candidateApi.completeAiInterviewSession).toHaveBeenCalledTimes(1);
    expect(candidateApi.completeAiInterviewSession).toHaveBeenCalledWith('sess-end-2', {
      reason: 'VOLUNTARY',
    });

    // Resolve the completion request
    await act(async () => {
      resolveComplete!(completedSession);
    });

    // Transitions to completion / report-pending screen
    expect(await screen.findByText('Session Completed')).toBeTruthy();
    expect(await screen.findByText('Evaluation Pending')).toBeTruthy();
  });

  it('22. Handles completion request failure gracefully, displays recoverable error, and allows retry', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-end-3',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-end-3',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain database indexing.',
        competency: 'Data Storage',
        groundingContext: 'Core skills',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 4,
        totalQuestionsAsked: 1,
        maxQuestionCap: 6,
        canRetry: true,
      },
      isFinished: false,
    };

    const completedSession: AiInterviewSession = {
      ...inProgressSession,
      status: 'COMPLETION_PENDING',
      completedAt: new Date().toISOString(),
      remainingSeconds: 0,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewRecording).mockResolvedValueOnce({} as any);
    vi.mocked(candidateApi.getAiInterviewImprovementReport).mockResolvedValueOnce({
      sessionId: 'sess-end-3',
      mode: 'RESUME_ONLY',
      status: 'PENDING',
      headlineSummary: null,
      strengths: [],
      skillsToImprove: [],
      learningRecommendations: [],
      nextSteps: [],
      questionFeedback: [],
      evaluatedAt: null,
    });

    // First attempt fails with transient gateway error
    vi.mocked(candidateApi.completeAiInterviewSession).mockRejectedValueOnce(
      new Error('Network gateway timeout. Please try again.'),
    );

    renderInterviewPage('/candidate/interview/sess-end-3');

    const endBtn = await screen.findByRole('button', { name: /end interview/i });
    fireEvent.click(endBtn);

    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: /end interview/i });
    fireEvent.click(confirmBtn);

    // Shows recoverable error in dialog
    expect(await within(dialog).findByText('Unable to complete interview')).toBeTruthy();
    expect(within(dialog).getByText('Network gateway timeout. Please try again.')).toBeTruthy();

    // Button changes to retry action
    const retryBtn = within(dialog).getByRole('button', { name: /retry ending interview/i });
    expect(retryBtn).toBeTruthy();

    // Second attempt succeeds
    vi.mocked(candidateApi.completeAiInterviewSession).mockResolvedValueOnce(completedSession);
    fireEvent.click(retryBtn);

    expect(await screen.findByText('Session Completed')).toBeTruthy();
    expect(candidateApi.completeAiInterviewSession).toHaveBeenCalledTimes(2);
  });

  it('23. Renders two-column responsive layout with candidate webcam on the left and question interface on the right', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-layout-1',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-layout-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain the principles of clean architecture in microservices.',
        competency: 'System Design',
        groundingContext: 'Core backend requirement',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    const { container } = renderInterviewPage('/candidate/interview/sess-layout-1');

    // Verify two-column grid layout exists
    await waitFor(() => {
      const activeTurn = container.querySelector('#ai-interview-active-turn');
      expect(activeTurn).toBeTruthy();
      expect(activeTurn?.classList.contains('lg:grid-cols-12')).toBe(true);
    });

    // Verify left column for candidate webcam feed
    const webcamCol = container.querySelector('#candidate-webcam-column');
    expect(webcamCol).toBeTruthy();
    expect(webcamCol?.querySelector('#candidate-webcam-preview')).toBeTruthy();
    expect(within(webcamCol as HTMLElement).getByText('Candidate Feed')).toBeTruthy();

    // Verify right column for question and AI listening interface
    const questionCol = container.querySelector('#ai-interview-question-column');
    expect(questionCol).toBeTruthy();
    expect(within(questionCol as HTMLElement).getByText('Explain the principles of clean architecture in microservices.')).toBeTruthy();
    expect(within(questionCol as HTMLElement).getByText('AI Interviewer')).toBeTruthy();
  });

  it('24. AI interviewer listening indicator reflects idle, active listening, and captured states', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-ai-state-1',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-ai-state-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'EXPERIENCE_DEEP_DIVE',
        prompt: 'Tell me about a high-concurrency project you scaled.',
        competency: 'Scalability',
        groundingContext: 'Prior payment project',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    const { container } = renderInterviewPage('/candidate/interview/sess-ai-state-1');

    // 1. Initial State: Ready for Answer
    const listeningCard = await screen.findByText('Ready for Answer');
    expect(listeningCard).toBeTruthy();
    expect(screen.getByText('Review the question, then click Start Speaking when ready.')).toBeTruthy();

    // 2. Start Recording: Transitions to Active Listening
    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    expect(await screen.findByText('Active Listening')).toBeTruthy();
    expect(screen.getByText('Listening to your spoken answer in real time...')).toBeTruthy();
    expect(container.querySelector('[aria-label="Audio wave animation"]')).toBeTruthy();

    // 3. Stop Recording: Transitions to Answer Captured
    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    fireEvent.click(stopRecBtn);

    expect(await screen.findByText('Answer Captured')).toBeTruthy();
    expect(screen.getByText('Answer recorded. You may review the playback or submit to proceed.')).toBeTruthy();
  });

  it('25. Displays prominent question metadata, competency focus, and grounding context', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-q-meta-1',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-q-meta-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_2',
        order: 2,
        category: 'PROBLEM_SOLVING',
        prompt: 'How would you diagnose a sudden memory leak in a Node.js process?',
        competency: 'Memory Profiling & Debugging',
        groundingContext: 'Production incident scenario',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 1,
        totalRootQuestions: 5,
        totalQuestionsAsked: 2,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage('/candidate/interview/sess-q-meta-1');

    expect(await screen.findByText('Question #2')).toBeTruthy();
    expect(screen.getByText('Problem Solving')).toBeTruthy();
    expect(screen.getByText('Focus: Memory Profiling & Debugging')).toBeTruthy();
    expect(screen.getByText('Context: Production incident scenario')).toBeTruthy();
    expect(screen.getByText('How would you diagnose a sudden memory leak in a Node.js process?')).toBeTruthy();
  });

  it('26. Connects live camera feed when available and renders Live Camera Active badge', async () => {
    const readySession: AiInterviewSession = {
      id: 'sess-cam-1',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: new Date().toISOString(),
      questionCount: 5,
    };

    const inProgressSession: AiInterviewSession = {
      ...readySession,
      status: 'IN_PROGRESS',
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-cam-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Describe event-driven communication between services.',
        competency: 'System Architecture',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 5,
        totalQuestionsAsked: 1,
        maxQuestionCap: 7,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySession);
    vi.mocked(candidateApi.startAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage('/candidate/interview/sess-cam-1');

    const consentCheckbox = await screen.findByRole('checkbox');
    fireEvent.click(consentCheckbox);

    const startBtn = await screen.findByRole('button', { name: /start interview now/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByText('Live Camera Active')).toBeTruthy();
    });
  });

  it('27. Gracefully renders camera offline notice and retry option when camera is not yet active', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-cam-fallback',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-cam-fallback',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Explain what idempotent APIs are.',
        competency: 'API Design',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 4,
        totalQuestionsAsked: 1,
        maxQuestionCap: 6,
        canRetry: true,
      },
      isFinished: false,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);

    renderInterviewPage('/candidate/interview/sess-cam-fallback');

    expect(await screen.findByText('Camera Feed Offline')).toBeTruthy();
    expect(screen.getByText(/Audio answers continue uninterrupted/i)).toBeTruthy();
  });

  it('28. Displays timeout error gracefully on briefing card with Retry Questions button when question preparation times out', async () => {
    const readySessionUnprepared: AiInterviewSession = {
      id: 'sess-timeout-1',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: null,
      questionCount: undefined,
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySessionUnprepared);
    vi.mocked(candidateApi.prepareAiInterviewQuestions).mockRejectedValueOnce(
      new Error('timeout of 15000ms exceeded'),
    );

    renderInterviewPage('/candidate/interview/sess-timeout-1');

    expect(await screen.findByText('timeout of 15000ms exceeded')).toBeTruthy();
    const retryBtn = screen.getByRole('button', { name: /retry questions/i });
    expect(retryBtn).toBeTruthy();
  });

  it('29. Successfully recovers from question preparation timeout via Retry Questions button', async () => {
    const readySessionUnprepared: AiInterviewSession = {
      id: 'sess-retry-1',
      status: 'READY',
      selectedDurationSeconds: 1200,
      startedAt: null,
      deadlineAt: null,
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
      questionsPreparedAt: null,
      questionCount: undefined,
    };

    const readySessionPrepared: AiInterviewSession = {
      ...readySessionUnprepared,
      questionsPreparedAt: new Date().toISOString(),
      questionCount: 5,
    };

    // Initial load: session fetch succeeds, preparation times out
    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySessionUnprepared);
    vi.mocked(candidateApi.prepareAiInterviewQuestions).mockRejectedValueOnce(
      new Error('timeout of 15000ms exceeded'),
    );

    // On user clicking "Retry Questions": preparation succeeds, refreshed session returns prepared questions
    vi.mocked(candidateApi.prepareAiInterviewQuestions).mockResolvedValueOnce({
      sessionId: 'sess-retry-1',
      status: 'READY',
      questionsPreparedAt: new Date().toISOString(),
      questionPlan: {
        sessionId: 'sess-retry-1',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 5,
        questions: [],
      },
    });
    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(readySessionPrepared);

    renderInterviewPage('/candidate/interview/sess-retry-1');

    expect(await screen.findByText('timeout of 15000ms exceeded')).toBeTruthy();

    const retryBtn = screen.getByRole('button', { name: /retry questions/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(candidateApi.prepareAiInterviewQuestions).toHaveBeenCalledTimes(2);
      expect(screen.queryByText('timeout of 15000ms exceeded')).toBeNull();
      expect(screen.getByText('5 Questions')).toBeTruthy();
    });
  });

  it('30. Advances only after backend confirms durable acceptance and selects the next question', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-nb-1',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-nb-1',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'First Question: Explain event loops.',
        competency: 'Architecture',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 2,
        totalQuestionsAsked: 1,
        maxQuestionCap: 5,
        canRetry: true,
      },
      isFinished: false,
    };

    const questionsPlanRes = {
      sessionId: 'sess-nb-1',
      status: 'IN_PROGRESS' as any,
      questionsPreparedAt: new Date().toISOString(),
      questionPlan: {
        sessionId: 'sess-nb-1',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 2,
        questions: [
          {
            id: 'q_1',
            order: 1,
            category: 'TECHNICAL_CORE' as any,
            prompt: 'First Question: Explain event loops.',
            competency: 'Architecture',
            groundingContext: '',
          },
          {
            id: 'q_2',
            order: 2,
            category: 'PROBLEM_SOLVING' as any,
            prompt: 'Second Question: Concurrency issues.',
            competency: 'System Reliability',
            groundingContext: '',
          },
        ],
      },
    };

    let resolveBackgroundSubmit: (res: SubmitAnswerResponse) => void;
    const backgroundPromise = new Promise<SubmitAnswerResponse>((resolve) => {
      resolveBackgroundSubmit = resolve;
    });

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValueOnce(questionsPlanRes);
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockReturnValueOnce(backgroundPromise);

    renderInterviewPage('/candidate/interview/sess-nb-1');

    // Wait for first question to load
    expect(await screen.findByText('First Question: Explain event loops.')).toBeTruthy();

    // Candidate records answer for Q1
    const startRecBtn = await screen.findByRole('button', { name: /start recording answer/i });
    fireEvent.click(startRecBtn);

    const stopRecBtn = await screen.findByRole('button', { name: /stop recording/i });
    fireEvent.click(stopRecBtn);

    const submitBtn = await screen.findByRole('button', { name: /submit & continue/i });

    // Submit Q1 answer
    fireEvent.click(submitBtn);

    expect(screen.getByText('First Question: Explain event loops.')).toBeTruthy();
    expect(screen.queryByText('Second Question: Concurrency issues.')).toBeNull();
    expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveBackgroundSubmit!({
        id: 'sub-q1',
        sessionId: 'sess-nb-1',
        questionId: 'q_1',
        submissionToken: 'token-q1',
        status: 'RECEIVED',
        acceptedAt: new Date().toISOString(),
        nextQuestion: {
          id: 'q_2', order: 2, category: 'PROBLEM_SOLVING', prompt: 'Second Question: Concurrency issues.',
          competency: 'System Reliability', groundingContext: '', isFollowUp: false, parentQuestionId: null,
        },
        isInterviewSubmitted: false,
        message: 'Answer safely accepted',
      } as any);
    });
    await waitFor(() => {
      expect(screen.getByText('Second Question: Concurrency issues.')).toBeTruthy();
    });
  });

  it('31. Advances after durable acceptance while transcription remains pending', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-nb-2',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-nb-2',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'First Question Prompt',
        competency: 'Tech',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 2,
        totalQuestionsAsked: 1,
        maxQuestionCap: 5,
        canRetry: true,
      },
      isFinished: false,
    };

    const questionsPlanRes = {
      sessionId: 'sess-nb-2',
      status: 'IN_PROGRESS' as any,
      questionsPreparedAt: new Date().toISOString(),
      questionPlan: {
        sessionId: 'sess-nb-2',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 2,
        questions: [
          {
            id: 'q_1',
            order: 1,
            category: 'TECHNICAL_CORE' as any,
            prompt: 'First Question Prompt',
            competency: 'Tech',
            groundingContext: '',
          },
          {
            id: 'q_2',
            order: 2,
            category: 'TECHNICAL_CORE' as any,
            prompt: 'Second Question Prompt',
            competency: 'Tech',
            groundingContext: '',
          },
        ],
      },
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValueOnce(questionsPlanRes);
    // Q1 is durably accepted while transcription remains pending.
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce({
      id: 'sub-q1',
      sessionId: 'sess-nb-2',
      questionId: 'q_1',
      submissionToken: 'token-q1',
      status: 'RECEIVED',
      acceptedAt: new Date().toISOString(),
      nextQuestion: {
        id: 'q_2', order: 2, category: 'TECHNICAL_CORE', prompt: 'Second Question Prompt',
        competency: 'Tech', groundingContext: '', isFollowUp: false, parentQuestionId: null,
      },
      isInterviewSubmitted: false,
      message: 'Answer safely accepted',
    } as any);
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce({
      id: 'sub-q2',
      sessionId: 'sess-nb-2',
      questionId: 'q_2',
      submissionToken: 'token-q2',
      status: 'RECEIVED',
      acceptedAt: new Date().toISOString(),
      nextQuestion: null,
      isInterviewSubmitted: true,
      message: 'Final answer safely accepted',
    } as any);

    renderInterviewPage('/candidate/interview/sess-nb-2');

    // Wait for Q1
    expect(await screen.findByText('First Question Prompt')).toBeTruthy();

    // 1. Record & submit Q1
    fireEvent.click(await screen.findByRole('button', { name: /start recording answer/i }));
    fireEvent.click(await screen.findByRole('button', { name: /stop recording/i }));
    fireEvent.click(await screen.findByRole('button', { name: /submit & continue/i }));

    // The next fixed question appears after durable acceptance, while Q1 is still pending.
    await waitFor(() => {
      expect(screen.getByText('Second Question Prompt')).toBeTruthy();
      expect(screen.getByText(/Answer processing… \(Question 1\)/i)).toBeTruthy();
    });

    // Candidate records Q2 while Q1 has no completed transcript.
    fireEvent.click(await screen.findByRole('button', { name: /start recording answer/i }));
    fireEvent.click(await screen.findByRole('button', { name: /stop recording/i }));
    const submitBtnQ2 = await screen.findByRole('button', { name: /submit & continue/i });
    fireEvent.click(submitBtnQ2);

    // The final durable acceptance moves the interview into report processing.
    await waitFor(() => {
      expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Interview Successfully Completed!')).toBeTruthy();
    });

  });

  it('restores the backend-selected question and durable pending answer after browser refresh', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'resume-after-refresh', status: 'IN_PROGRESS', selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null, remainingSeconds: 1200, jobId: null, applicationId: null,
      createdAt: new Date().toISOString(),
    };
    const nextQuestion = {
      id: 'q_2', order: 2, category: 'TECHNICAL_CORE' as const, prompt: 'Fixed second question',
      competency: 'Reliability', groundingContext: '', isFollowUp: false, parentQuestionId: null,
    };
    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValue(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValue({
      sessionId: inProgressSession.id, status: 'IN_PROGRESS', remainingSeconds: 1200,
      question: nextQuestion, progress: { currentQuestionIndex: 1, totalRootQuestions: 2, totalQuestionsAsked: 2, maxQuestionCap: 2, canRetry: true },
      isFinished: false,
    } as CurrentQuestionResponse);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValue({
      sessionId: inProgressSession.id, status: 'IN_PROGRESS', questionsPreparedAt: new Date().toISOString(),
      questionPlan: { sessionId: inProgressSession.id, preparedAt: new Date().toISOString(), durationSeconds: 1200, targetQuestionCount: 2,
        questions: [
          { id: 'q_1', order: 1, category: 'TECHNICAL_CORE', prompt: 'Fixed first question', competency: 'Reliability', groundingContext: '' },
          nextQuestion,
        ] },
    } as any);
    vi.mocked(candidateApi.getAiInterviewAnswerSubmissions).mockResolvedValue([{
      id: 'stored-q1', sessionId: inProgressSession.id, questionId: 'q_1', submissionToken: 'saved-token',
      status: 'RECEIVED', safeErrorCode: null, acceptedAt: new Date().toISOString(), completedAt: null,
    }]);

    const firstMount = renderInterviewPage('/candidate/interview/resume-after-refresh');
    expect(await screen.findByText('Fixed second question')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Answer processing.*Question 1/i)).toBeTruthy());
    firstMount.unmount();

    renderInterviewPage('/candidate/interview/resume-after-refresh');
    expect(await screen.findByText('Fixed second question')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Answer processing.*Question 1/i)).toBeTruthy());
    expect(candidateApi.getAiInterviewCurrentQuestion).toHaveBeenCalledTimes(2);
    expect(candidateApi.submitAiInterviewAnswer).not.toHaveBeenCalled();
  });

  it('32. A lost acceptance response can be retried with the same token before advancing', async () => {
    const inProgressSession: AiInterviewSession = {
      id: 'sess-nb-3',
      status: 'IN_PROGRESS',
      selectedDurationSeconds: 1200,
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 1200000).toISOString(),
      completedAt: null,
      remainingSeconds: 1200,
      jobId: 'job-1',
      applicationId: null,
      createdAt: new Date().toISOString(),
    };

    const currentQRes: CurrentQuestionResponse = {
      sessionId: 'sess-nb-3',
      status: 'IN_PROGRESS',
      remainingSeconds: 1200,
      question: {
        id: 'q_1',
        order: 1,
        category: 'TECHNICAL_CORE',
        prompt: 'Retry Q1 Prompt',
        competency: 'Tech',
        groundingContext: '',
        isFollowUp: false,
        parentQuestionId: null,
      },
      progress: {
        currentQuestionIndex: 0,
        totalRootQuestions: 2,
        totalQuestionsAsked: 1,
        maxQuestionCap: 5,
        canRetry: true,
      },
      isFinished: false,
    };

    const questionsPlanRes = {
      sessionId: 'sess-nb-3',
      status: 'IN_PROGRESS' as any,
      questionsPreparedAt: new Date().toISOString(),
      questionPlan: {
        sessionId: 'sess-nb-3',
        preparedAt: new Date().toISOString(),
        durationSeconds: 1200,
        targetQuestionCount: 2,
        questions: [
          {
            id: 'q_1',
            order: 1,
            category: 'TECHNICAL_CORE' as any,
            prompt: 'Retry Q1 Prompt',
            competency: 'Tech',
            groundingContext: '',
          },
          {
            id: 'q_2',
            order: 2,
            category: 'TECHNICAL_CORE' as any,
            prompt: 'Next Question Prompt',
            competency: 'Tech',
            groundingContext: '',
          },
        ],
      },
    };

    vi.mocked(candidateApi.getAiInterviewSession).mockResolvedValueOnce(inProgressSession);
    vi.mocked(candidateApi.getAiInterviewCurrentQuestion).mockResolvedValueOnce(currentQRes);
    vi.mocked(candidateApi.getAiInterviewQuestions).mockResolvedValueOnce(questionsPlanRes);

    // Initial background submission fails with network error
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockRejectedValueOnce(
      new Error('Temporary network disconnection'),
    );

    // Second retry attempt succeeds
    vi.mocked(candidateApi.submitAiInterviewAnswer).mockResolvedValueOnce({
      id: 'sub-q1',
      sessionId: 'sess-nb-3',
      questionId: 'q_1',
      submissionToken: 'accepted-token',
      status: 'RECEIVED',
      acceptedAt: new Date().toISOString(),
      nextQuestion: { id: 'q_2', order: 2, category: 'TECHNICAL_CORE', prompt: 'Next Question Prompt', competency: 'Tech', groundingContext: '', isFollowUp: false, parentQuestionId: null },
      isInterviewSubmitted: false,
      message: 'Answer safely accepted',
    } as any);

    renderInterviewPage('/candidate/interview/sess-nb-3');

    expect(await screen.findByText('Retry Q1 Prompt')).toBeTruthy();

    // Record & submit Q1
    fireEvent.click(await screen.findByRole('button', { name: /start recording answer/i }));
    fireEvent.click(await screen.findByRole('button', { name: /stop recording/i }));
    fireEvent.click(await screen.findByRole('button', { name: /submit & continue/i }));

    // It must remain on Q1 while the server has not durably accepted the answer.
    await waitFor(() => {
      expect(screen.getByText('Retry Q1 Prompt')).toBeTruthy();
      expect(screen.getByText(/Temporary network disconnection/i)).toBeTruthy();
    });

    const firstToken = vi.mocked(candidateApi.submitAiInterviewAnswer).mock.calls[0][1].submissionToken;
    fireEvent.click(await screen.findByRole('button', { name: /submit & continue/i }));

    await waitFor(() => {
      expect(candidateApi.submitAiInterviewAnswer).toHaveBeenCalledTimes(2);
      const secondToken = vi.mocked(candidateApi.submitAiInterviewAnswer).mock.calls[1][1].submissionToken;
      expect(secondToken).toBe(firstToken);
      expect(screen.getByText('Next Question Prompt')).toBeTruthy();
    });
  });
});



