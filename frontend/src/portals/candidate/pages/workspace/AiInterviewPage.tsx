// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: AiInterviewPage
// Candidate AI Voice Interview Experience
// Real backend contract integration with session management,
// question progression, voice recording with MediaRecorder,
// authoritative countdown timer, idempotency retry tokens,
// adaptive follow-up question rendering, and strict zero-persistence privacy.
// ============================================================

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { candidateApi } from '../../lib/api';
import {
  AiInterviewSession,
  CurrentQuestionResponse,
  ActiveQuestionDetails,
  ProgressMetadata,
  QuestionCategory,
  SubmitAnswerResponse,
  AiInterviewRecordingResponse,
  CandidateImprovementReportResponse,
} from '../../lib/types';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { useFaceAttentionDetector } from '../../hooks/useFaceAttentionDetector';
import { FaceAttentionIndicator } from '../../components/FaceAttentionIndicator';
import { generateUuidV4 } from '../../lib/uuid';
import { toast } from '@/portals/org/ui/toast';
import {
  Mic,
  MicOff,
  Square,
  Play,
  RotateCcw,
  Send,
  Clock,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  BrainCircuit,
  Volume2,
  ArrowRight,
  ShieldAlert,
  Loader2,
  ChevronRight,
  HelpCircle,
  Video,
  Lock,
  ShieldCheck,
  RefreshCw,
  TrendingUp,
  BookOpen,
  Target,
  ListChecks,
  Award,
} from 'lucide-react';

const CATEGORY_LABELS: Record<QuestionCategory, { label: string; tone: string }> = {
  TECHNICAL_CORE: { label: 'Technical Core', tone: 'bg-blue-50 text-blue-700 border-blue-200' },
  EXPERIENCE_DEEP_DIVE: { label: 'Experience Deep Dive', tone: 'bg-purple-50 text-purple-700 border-purple-200' },
  PROBLEM_SOLVING: { label: 'Problem Solving', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  ROLE_ALIGNMENT: { label: 'Role Alignment', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export const AiInterviewPage: React.FC = () => {
  const { sessionId: paramSessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();

  // Session state
  const [session, setSession] = useState<AiInterviewSession | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Question & progression state
  const [activeQuestion, setActiveQuestion] = useState<ActiveQuestionDetails | null>(null);
  const [progress, setProgress] = useState<ProgressMetadata | null>(null);
  const [isInterviewFinished, setIsInterviewFinished] = useState<boolean>(false);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);
  const [isPreparingQuestions, setIsPreparingQuestions] = useState<boolean>(false);

  // Authoritative timer state
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Submission & retry tracking state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [inaudibleFeedback, setInaudibleFeedback] = useState<string | null>(null);
  const submissionTokenRef = useRef<string>(generateUuidV4());

  // The backend returns the next question after durable acceptance; prepared plan is display-only.
  const [preparedQuestions, setPreparedQuestions] = useState<ActiveQuestionDetails[]>([]);
  const [processingItems, setProcessingItems] = useState<
    Record<
      string,
      {
        questionId: string;
        order: number;
        status: 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'INAUDIBLE';
        token: string;
        submissionId?: string;
        audio?: Blob;
        error?: string;
        message?: string;
      }
    >
  >({});

  // Voice recorder hook
  const {
    state: recorderState,
    audioBlob,
    audioUrl,
    recordingDuration,
    error: recorderError,
    startRecording,
    stopRecording,
    resetRecording,
  } = useVoiceRecorder();

  // Milestone 3A-3C Recording & Consent State
  const [consentGiven, setConsentGiven] = useState<boolean>(false);
  const [recordingStatus, setRecordingStatus] = useState<string>('IDLE');
  const [completedRecording, setCompletedRecording] = useState<AiInterviewRecordingResponse | null>(null);
  const [isLoadingRecording, setIsLoadingRecording] = useState<boolean>(false);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const recordingUploadUrlRef = useRef<string | null>(null);
  const recordingStartTimeRef = useRef<number | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  // Camera & Media preview state
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Milestone 4A.5: Privacy-First In-Browser Screen-Attention & Head-Pose Estimator
  const attentionState = useFaceAttentionDetector({
    videoRef: videoPreviewRef,
    isCameraActive,
  });

  const setVideoPreviewRef = useCallback((element: HTMLVideoElement | null) => {
    videoPreviewRef.current = element;
    if (element && videoStreamRef.current) {
      try {
        element.srcObject = videoStreamRef.current;
      } catch {
        // Fallback for jsdom/test mocks where srcObject might not be an object property
      }
    }
  }, []);

  const initCameraPreview = useCallback(async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') return;
    try {
      setCameraError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      videoStreamRef.current = stream;
      setIsCameraActive(true);
      if (videoPreviewRef.current) {
        try {
          videoPreviewRef.current.srcObject = stream;
        } catch {
          // ignore
        }
      }
    } catch (camErr: any) {
      setIsCameraActive(false);
      setCameraError(camErr?.message || 'Camera permission was denied or device unavailable.');
    }
  }, []);

  // Milestone 4A: Candidate Improvement Report State
  const [improvementReport, setImprovementReport] = useState<CandidateImprovementReportResponse | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState<boolean>(false);
  const [reportStatus, setReportStatus] = useState<
    'IDLE' | 'LOADING' | 'AVAILABLE' | 'PENDING' | 'FAILED' | 'UNAUTHORIZED' | 'ERROR'
  >('IDLE');
  const [reportErrorMessage, setReportErrorMessage] = useState<string | null>(null);
  const reportRetryCountRef = useRef<number>(0);
  const reportRetryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Voluntary End Interview Confirmation & Submission State
  const [isEndInterviewDialogOpen, setIsEndInterviewDialogOpen] = useState<boolean>(false);
  const [isEndingInterview, setIsEndingInterview] = useState<boolean>(false);
  const [endInterviewError, setEndInterviewError] = useState<string | null>(null);

  /**
   * Format seconds to MM:SS
   */
  const formatTime = (totalSeconds: number): string => {
    if (totalSeconds <= 0) return '00:00';
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  /**
   * Start local authoritative countdown ticker
   */
  const startAuthoritativeTimer = useCallback((initialSeconds: number) => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    setRemainingSeconds(initialSeconds);

    if (initialSeconds <= 0) return;

    timerIntervalRef.current = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (timerIntervalRef.current) {
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  /**
   * Load prepared question plan for immediate non-blocking navigation
   */
  const loadPreparedQuestions = useCallback(async (currentSessionId: string) => {
    try {
      if (typeof candidateApi.getAiInterviewQuestions === 'function') {
        const qRes = await candidateApi.getAiInterviewQuestions(currentSessionId);
        if (qRes?.questionPlan?.questions && Array.isArray(qRes.questionPlan.questions)) {
          setPreparedQuestions(
            qRes.questionPlan.questions.map((q) => ({
              ...q,
              isFollowUp: false,
              parentQuestionId: null,
            })),
          );
        }
      }
    } catch {
      // Questions will be loaded dynamically on turn progression if not yet prepared
    }
  }, []);

  /**
   * Fetch current active question for in-progress session
   */
  const loadCurrentQuestion = useCallback(async (currentSessionId: string) => {
    try {
      const currentQRes = await candidateApi.getAiInterviewCurrentQuestion(currentSessionId);
      setSession((previous) => previous ? { ...previous, status: currentQRes.status, remainingSeconds: currentQRes.remainingSeconds } : previous);
      setActiveQuestion(currentQRes.question);
      setProgress(currentQRes.progress);
      setIsInterviewFinished(currentQRes.isFinished);
      startAuthoritativeTimer(currentQRes.remainingSeconds);

      // Preload full question plan for non-blocking question advancement
      void loadPreparedQuestions(currentSessionId);

      // Generate a fresh stable submission token for the new active question
      submissionTokenRef.current = generateUuidV4();
    } catch (err: any) {
      const msg = err?.message || 'Failed to load active interview question.';
      if (err?.status === 409 && msg.toLowerCase().includes('expired')) {
        setSessionError('The authoritative deadline for this interview session has expired.');
      } else {
        setSessionError(msg);
      }
    }
  }, [startAuthoritativeTimer, loadPreparedQuestions]);

  /**
   * Initialize or retrieve candidate interview session
   */
  const initSession = useCallback(async () => {
    setIsLoadingSession(true);
    setSessionError(null);

    try {
      let currentSession: AiInterviewSession;

      if (paramSessionId) {
        currentSession = await candidateApi.getAiInterviewSession(paramSessionId);
      } else {
        // Create new session or find ready session
        currentSession = await candidateApi.createAiInterviewSession({});
        // Replace URL to include sessionId for clean reload/resumption
        navigate(`/candidate/interview/${currentSession.id}`, { replace: true });
      }

      setSession(currentSession);
      startAuthoritativeTimer(currentSession.remainingSeconds);

      // Handle session statuses
      if (currentSession.status === 'READY') {
        if (!currentSession.questionsPreparedAt) {
          setIsPreparingQuestions(true);
          try {
            const prepRes = await candidateApi.prepareAiInterviewQuestions(currentSession.id);
            if (prepRes?.questionPlan?.questions && Array.isArray(prepRes.questionPlan.questions)) {
              setPreparedQuestions(
                prepRes.questionPlan.questions.map((q) => ({
                  ...q,
                  isFollowUp: false,
                  parentQuestionId: null,
                })),
              );
            }
            const refreshed = await candidateApi.getAiInterviewSession(currentSession.id);
            setSession(refreshed);
          } finally {
            setIsPreparingQuestions(false);
          }
        } else {
          void loadPreparedQuestions(currentSession.id);
        }
      } else if (currentSession.status === 'IN_PROGRESS') {
        await loadCurrentQuestion(currentSession.id);
      } else if (
        currentSession.status === 'COMPLETION_PENDING' ||
        currentSession.status === 'COMPLETED'
      ) {
        setIsInterviewFinished(true);
      }
    } catch (err: any) {
      setSessionError(err?.message || 'Unable to load AI interview session. Please try again.');
    } finally {
      setIsLoadingSession(false);
    }
  }, [paramSessionId, navigate, startAuthoritativeTimer, loadCurrentQuestion, initCameraPreview]);

  useEffect(() => {
    void initSession();

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  }, [initSession]);

  useEffect(() => {
    if (!session?.id) return;
    let stopped = false;
    const syncStatuses = async () => {
      try {
        const statuses = await candidateApi.getAiInterviewAnswerSubmissions(session.id);
        if (stopped) return;
        setProcessingItems((previous) => {
          const next = { ...previous };
          for (const answer of statuses) {
            const existing = next[answer.questionId];
            const question = preparedQuestions.find((item) => item.id === answer.questionId);
            next[answer.questionId] = {
              questionId: answer.questionId,
              order: question?.order || existing?.order || Number(answer.questionId.match(/\d+/)?.[0]) || 0,
                status: answer.status === 'COMPLETED' ? 'COMPLETED' : answer.status === 'FAILED'
                ? ['INAUDIBLE', 'TRANSCRIPT_UNAVAILABLE', 'AUDIO_EXPIRED'].includes(answer.safeErrorCode || '') ? 'INAUDIBLE' : 'FAILED'
                : 'PROCESSING',
              token: answer.submissionToken,
              submissionId: answer.id,
              audio: existing?.audio,
              error: answer.safeErrorCode || undefined,
              message: ['INAUDIBLE', 'TRANSCRIPT_UNAVAILABLE', 'AUDIO_EXPIRED'].includes(answer.safeErrorCode || '') ? 'This answer could not be recovered. Record it again to continue.' : undefined,
            };
          }
          return next;
        });
      } catch {
        // The answer remains durable; the next poll or page load will recover its state.
      }
    };
    void syncStatuses();
    const timer = setInterval(() => void syncStatuses(), 3000);
    return () => { stopped = true; clearInterval(timer); };
  }, [session?.id, preparedQuestions]);

  /**
   * Milestone 3A-3C: Browser Video Recording Foundation
   */
  const getSupportedVideoMimeType = (): string => {
    if (typeof MediaRecorder === 'undefined') return 'video/webm';
    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    for (const type of candidates) {
      if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return 'video/webm';
  };

  const startVideoRecording = async (sessionId: string) => {
    if (!consentGiven) return;
    try {
      const mimeType = getSupportedVideoMimeType();
      if (candidateApi.initializeAiInterviewRecording) {
        const initRes = await candidateApi.initializeAiInterviewRecording(sessionId, {
          consentGiven: true,
          consentVersion: 'v1.0',
          mimeType,
        }).catch(() => null);
        if (initRes?.uploadUrl) {
          recordingUploadUrlRef.current = initRes.uploadUrl; // legacy servers only; superseded by size-bound signing
        }
      }

      if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
        let stream = videoStreamRef.current;
        if (!stream || stream.getTracks().every((t) => t.readyState === 'ended')) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            videoStreamRef.current = stream;
            setIsCameraActive(true);
            setCameraError(null);
          } catch (camErr: any) {
            setIsCameraActive(false);
            setCameraError(camErr?.message || 'Camera permission was denied or device unavailable.');
            stream = null;
          }
        } else {
          setIsCameraActive(true);
        }

        if (stream) {
          if (videoPreviewRef.current) {
            try {
              videoPreviewRef.current.srcObject = stream;
            } catch {
              // ignore
            }
          }
          videoChunksRef.current = [];
          if (typeof MediaRecorder !== 'undefined') {
            const recorder = new MediaRecorder(stream, { mimeType });
            recorder.ondataavailable = (e) => {
              if (e.data && e.data.size > 0) {
                videoChunksRef.current.push(e.data);
              }
            };
            recorder.start(1000);
            videoRecorderRef.current = recorder;
            recordingStartTimeRef.current = Date.now();
            setRecordingStatus('RECORDING');
          }
        }
      }
    } catch {
      // Gracefully continue even if media devices are unavailable or in test mocks
    }
  };

  const stopAndUploadVideoRecording = async (sessionId: string) => {
    const recorder = videoRecorderRef.current;
    const stream = videoStreamRef.current;

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      videoStreamRef.current = null;
    }
    setIsCameraActive(false);

    if (!recorder || recorder.state === 'inactive') {
      return;
    }

    return new Promise<void>((resolve) => {
      recorder.onstop = async () => {
        try {
          const chunks = videoChunksRef.current;
          const durationSeconds = recordingStartTimeRef.current
            ? Math.round((Date.now() - recordingStartTimeRef.current) / 1000)
            : undefined;

          if (chunks.length > 0 && candidateApi.signAiInterviewRecordingUpload) {
            setRecordingStatus('UPLOADING');
            const mimeType = recorder.mimeType || 'video/webm';
            const videoBlob = new Blob(chunks, { type: mimeType });

            // The exact size is only known now; the server signs it (Content-Length) into the URL.
            const signed = await candidateApi
              .signAiInterviewRecordingUpload(sessionId, { expectedSizeBytes: videoBlob.size, mimeType })
              .catch(() => null);
            const uploadRes = signed?.uploadUrl
              ? await fetch(signed.uploadUrl, {
                  method: 'PUT',
                  headers: { 'Content-Type': mimeType },
                  body: videoBlob,
                }).catch(() => null)
              : null;

            if (uploadRes && uploadRes.ok) {
              if (candidateApi.completeAiInterviewRecording) {
                await candidateApi.completeAiInterviewRecording(sessionId, {
                  expectedSizeBytes: videoBlob.size,
                  durationSeconds,
                }).catch(() => null);
              }
              setRecordingStatus('COMPLETED');
            } else {
              setRecordingStatus('FAILED');
            }
          }
        } catch {
          setRecordingStatus('FAILED');
        } finally {
          videoRecorderRef.current = null;
          videoChunksRef.current = [];
          resolve();
        }
      };

      try {
        recorder.stop();
      } catch {
        resolve();
      }
    });
  };

  // Fetch completed recording metadata and short-lived playback URL on completion
  useEffect(() => {
    if (isInterviewFinished && session?.id && typeof candidateApi.getAiInterviewRecording === 'function') {
      setIsLoadingRecording(true);
      Promise.resolve(candidateApi.getAiInterviewRecording(session.id))
        .then((rec) => {
          if (rec && rec.status) setCompletedRecording(rec);
        })
        .catch(() => setCompletedRecording(null))
        .finally(() => setIsLoadingRecording(false));
    }
  }, [isInterviewFinished, session?.id]);

  // Milestone 4A: Fetch candidate improvement report
  const fetchImprovementReport = useCallback(
    async (sessionIdToFetch: string, isAutoRetry: boolean = false) => {
      if (!sessionIdToFetch) return;

      if (reportRetryTimeoutRef.current) {
        clearTimeout(reportRetryTimeoutRef.current);
        reportRetryTimeoutRef.current = null;
      }

      setIsLoadingReport(true);
      if (!isAutoRetry) {
        setReportStatus('LOADING');
        setReportErrorMessage(null);
      }

      try {
        const report = await candidateApi.getAiInterviewImprovementReport(sessionIdToFetch);
        if (report && report.status === 'COMPLETED') {
          setImprovementReport(report);
          setReportStatus('AVAILABLE');
          setReportErrorMessage(null);
          reportRetryCountRef.current = 0;
        } else if (report && report.status === 'FAILED') {
          setImprovementReport(report);
          setReportStatus('FAILED');
          setReportErrorMessage(
            report.headlineSummary || 'Assessment could not be completed for this session.',
          );
        } else if (report && (report.status === 'PENDING' || report.status === 'PROCESSING')) {
          setImprovementReport(report);
          setReportStatus('PENDING');
          if (isAutoRetry) {
            reportRetryCountRef.current += 1;
            reportRetryTimeoutRef.current = setTimeout(() => {
              void fetchImprovementReport(sessionIdToFetch, true);
            }, 5000);
          }
        }
      } catch (err: any) {
        const status = err?.status;
        const message = err?.message || '';

        if (status === 404) {
          // 404 strictly indicates nonexistent or unowned session
          setReportStatus('ERROR');
          setReportErrorMessage('Interview session not found.');
        } else if (status === 401 || status === 403) {
          setReportStatus('UNAUTHORIZED');
          setReportErrorMessage(
            'You are not authorized to view the improvement report for this interview session.',
          );
        } else {
          setReportStatus('ERROR');
          setReportErrorMessage(message || 'Unable to load improvement report. Please try again.');
        }
      } finally {
        setIsLoadingReport(false);
      }
    },
    [],
  );

  // Fetch improvement report upon interview completion
  useEffect(() => {
    if (isInterviewFinished && session?.id) {
      reportRetryCountRef.current = 0;
      void fetchImprovementReport(session.id, true);
    }
  }, [isInterviewFinished, session?.id, fetchImprovementReport]);

  // Clean up media streams, timers, and voice recording on unmount or navigation
  useEffect(() => {
    return () => {
      if (videoStreamRef.current) {
        videoStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
          }
        });
        videoStreamRef.current = null;
      }
      setIsCameraActive(false);
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = null;
      }
      if (reportRetryTimeoutRef.current) {
        clearTimeout(reportRetryTimeoutRef.current);
        reportRetryTimeoutRef.current = null;
      }
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      resetRecording();
    };
  }, [resetRecording]);

  /**
   * Start interview session and begin authoritative server countdown
   */
  const handleStartSession = async () => {
    if (!session || isStartingSession) return;
    setIsStartingSession(true);
    setSessionError(null);

    try {
      const started = await candidateApi.startAiInterviewSession(session.id);
      setSession(started);
      startAuthoritativeTimer(started.remainingSeconds);
      await startVideoRecording(started.id);
      await loadCurrentQuestion(started.id);
    } catch (err: any) {
      setSessionError(err?.message || 'Failed to start interview session.');
    } finally {
      setIsStartingSession(false);
    }
  };

  /**
   * Retry question preparation if initial generation encountered a network timeout or provider glitch
   */
  const handleRetryPrepareQuestions = async () => {
    if (!session || isPreparingQuestions) return;
    setIsPreparingQuestions(true);
    setSessionError(null);
    try {
      const prepRes = await candidateApi.prepareAiInterviewQuestions(session.id);
      if (prepRes?.questionPlan?.questions && Array.isArray(prepRes.questionPlan.questions)) {
        setPreparedQuestions(
          prepRes.questionPlan.questions.map((q) => ({
            ...q,
            isFollowUp: false,
            parentQuestionId: null,
          })),
        );
      }
      const refreshed = await candidateApi.getAiInterviewSession(session.id);
      setSession(refreshed);
    } catch (err: any) {
      setSessionError(err?.message || 'Failed to prepare interview questions. Please try again.');
    } finally {
      setIsPreparingQuestions(false);
    }
  };

  /**
   * Reset answer recording and generate a fresh submission token for the new attempt
   */
  const handleDiscardAndReRecord = () => {
    resetRecording();
    setInaudibleFeedback(null);
    setSubmitError(null);
    // When candidate explicitly decides to re-record, generate fresh idempotency token
    submissionTokenRef.current = generateUuidV4();
  };

  /** Retry a stored transient failure; inaudible answers require a new recording. */
  const handleRetryBackgroundAnswer = useCallback(
    async (questionId: string) => {
      const item = processingItems[questionId];
      if (!item || !session) return;
      if (item.status === 'INAUDIBLE') {
        const question = preparedQuestions.find((prepared) => prepared.id === questionId);
        if (!question) return;
        setActiveQuestion(question);
        setInaudibleFeedback('Please record a new answer for this question.');
        submissionTokenRef.current = generateUuidV4();
        resetRecording();
        return;
      }
      if (item.submissionId) {
        await candidateApi.retryAiInterviewAnswerSubmission(session.id, item.submissionId);
        setProcessingItems((prev) => ({ ...prev, [questionId]: { ...item, status: 'PROCESSING' } }));
        return;
      }
      if (!item.audio) return;
      setIsSubmitting(true);
      try {
        const accepted = await candidateApi.submitAiInterviewAnswer(session.id, {
          questionId, submissionToken: item.token, audio: item.audio,
        });
        setProcessingItems((prev) => ({ ...prev, [questionId]: { ...item, submissionId: accepted.id, status: 'PROCESSING' } }));
      } finally {
        setIsSubmitting(false);
      }
    },
    [processingItems, session, preparedQuestions, resetRecording],
  );

  /**
   * Submit audio answer to server
   */
  const handleSubmitAnswer = async () => {
    if (!session || !activeQuestion || !audioBlob || isSubmitting) return;

    // Check size limit client-side before sending
    if (audioBlob.size > 15 * 1024 * 1024) {
      setSubmitError('Audio file exceeds maximum allowed limit of 15 MB. Please re-record a shorter answer.');
      return;
    }

    setSubmitError(null);
    setInaudibleFeedback(null);

    const currentQId = activeQuestion.id;
    const currentQOrder = activeQuestion.order;
    const currentToken = submissionTokenRef.current;
    const currentAudio = audioBlob;

    setIsSubmitting(true);

    try {
      const res: SubmitAnswerResponse = await candidateApi.submitAiInterviewAnswer(
        session.id,
        {
          questionId: currentQId,
          submissionToken: currentToken,
          audio: currentAudio,
        },
      );

      setProcessingItems((prev) => ({
        ...prev,
        [currentQId]: {
          questionId: currentQId, order: currentQOrder, status: 'PROCESSING',
          token: currentToken, submissionId: res.id, audio: currentAudio,
        },
      }));
      resetRecording();

      if (res.isInterviewSubmitted || !res.nextQuestion) {
        setIsInterviewFinished(true);
        setActiveQuestion(null);
        void stopAndUploadVideoRecording(session.id);
        toast.success('All answers are safely submitted. Your reports are processing.');
      } else {
        setActiveQuestion(res.nextQuestion);
        submissionTokenRef.current = generateUuidV4();
        toast.success('Next prepared question loaded');
      }
    } catch (err: any) {
      const status = err?.status;
      const message = err?.message || 'Failed to submit voice answer.';

      if (status === 409 && message.toLowerCase().includes('expired')) {
        setSessionError('Interview session deadline has expired. No further submissions are accepted.');
        setRemainingSeconds(0);
      } else {
        // Recoverable error: preserve the EXACT SAME submissionTokenRef.current so retry replays idempotently!
        setSubmitError(
          `${message}. You can retry submitting this recording without re-recording.`,
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Handlers for voluntary interview ending with confirmation dialog.
   * Candidates are allowed to end their interview at any time without waiting 5 minutes.
   */
  const handleOpenEndInterviewDialog = () => {
    if (isEndingInterview) return;
    setEndInterviewError(null);
    setIsEndInterviewDialogOpen(true);
  };

  const handleCloseEndInterviewDialog = () => {
    if (isEndingInterview) return; // Prevent closing while network request is in flight
    setIsEndInterviewDialogOpen(false);
    setEndInterviewError(null);
  };

  const handleConfirmEndInterview = async () => {
    if (!session || isEndingInterview) return;
    setIsEndingInterview(true);
    setEndInterviewError(null);

    try {
      const completed = await candidateApi.completeAiInterviewSession(session.id, {
        reason: 'VOLUNTARY',
      });

      // 1. Finalize and upload video recording
      void stopAndUploadVideoRecording(session.id);

      // 2. Stop camera tracks and release video preview
      if (videoStreamRef.current) {
        videoStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
          }
        });
        videoStreamRef.current = null;
      }
      setIsCameraActive(false);
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = null;
      }

      // 3. Stop microphone tracks and reset audio recorder
      resetRecording();

      // 4. Stop countdown timer
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }

      if (completed) {
        setSession(completed);
      }
      setIsInterviewFinished(true);
      setIsEndInterviewDialogOpen(false);
      toast.success('Interview ended successfully.');
    } catch (err: any) {
      const errorMsg =
        err?.message || 'Failed to complete interview session. Please try again.';
      setEndInterviewError(errorMsg);
      toast.error(errorMsg);
    } finally {
      setIsEndingInterview(false);
    }
  };

  const handleVoluntaryComplete = handleOpenEndInterviewDialog;

  // ============================================================
  // RENDER: Loading State
  // ============================================================
  if (isLoadingSession) {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4 sm:px-6">
        <div className="bg-white rounded-2xl border border-[#E8DFD4] p-8 sm:p-12 text-center space-y-4 shadow-xs animate-pulse">
          <div className="w-16 h-16 rounded-2xl bg-[#FFF1E6] flex items-center justify-center text-[#C2410C] mx-auto">
            <BrainCircuit className="w-8 h-8 animate-spin" />
          </div>
          <h2 className="text-xl font-serif font-semibold text-[#1B1A17]">
            {isPreparingQuestions ? 'Preparing Interview Questions...' : 'Connecting to AI Interview Session...'}
          </h2>
          <p className="text-xs text-[#5C564E] max-w-md mx-auto">
            {isPreparingQuestions
              ? 'Analyzing your profile and job competencies to generate grounded, realistic technical and behavioral questions.'
              : 'Securing your session token and loading interview parameters.'}
          </p>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: Error / Unavailable State
  // ============================================================
  if (sessionError && !session) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4">
        <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-serif font-semibold text-[#1B1A17]">Interview Session Unavailable</h2>
          <p className="text-xs text-[#5C564E] leading-relaxed max-w-sm mx-auto">{sessionError}</p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void initSession()}
              className="px-4 py-2.5 bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors"
            >
              Retry Connection
            </button>
            <Link
              to="/candidate/dashboard"
              className="px-4 py-2.5 border border-[#E8DFD4] hover:bg-[#FAF6F1] text-xs font-semibold rounded-xl transition-colors text-[#1B1A17]"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: Incomplete / abandoned interview
  // ============================================================
  if (isInterviewFinished && (session?.status === 'ABANDONED' || session?.status === 'EXPIRED')) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-4 text-center space-y-4">
        <h1 className="text-2xl font-serif font-bold text-[#1B1A17]">Interview not submitted</h1>
        <p className="text-sm text-[#5C564E]">This interview ended before all required answers were accepted, so no assessment or improvement report will be generated.</p>
        <Link to="/candidate/dashboard" className="inline-flex px-4 py-2.5 rounded-xl bg-[#C2410C] text-white text-sm font-semibold">Back to dashboard</Link>
      </div>
    );
  }

  // RENDER: Interview Completed State
  if (isInterviewFinished) {
    return (
      <div className="max-w-4xl mx-auto py-10 px-4 sm:px-6 space-y-6 text-[#1B1A17]">
        {/* Top Completion Summary Card */}
        <div className="bg-white rounded-2xl border border-[#E8DFD4] p-6 sm:p-8 text-center space-y-4 shadow-xs">
          <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border-2 border-emerald-100 shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Session Completed
            </span>
            <h1 className="text-xl sm:text-2xl font-serif font-bold text-[#1B1A17]">
              Interview Successfully Completed!
            </h1>
            <p className="text-xs sm:text-sm text-[#5C564E] max-w-lg mx-auto leading-relaxed">
              Thank you for completing your AI voice interview. Your responses have been processed and archived. Review your personalized performance feedback below.
            </p>
          </div>
        </div>

        {/* Milestone 4A: Candidate Improvement Report Section */}
        <div className="space-y-4">
          {/* 1. Loading State */}
          {isLoadingReport && reportStatus === 'LOADING' && (
            <div className="bg-white rounded-2xl border border-[#E8DFD4] p-8 text-center space-y-3 shadow-xs">
              <Loader2 className="w-6 h-6 animate-spin text-[#C2410C] mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#1B1A17]">Loading Improvement Report...</p>
                <p className="text-xs text-[#5C564E]">Analyzing competencies and assembling your constructive feedback report.</p>
              </div>
            </div>
          )}

          {/* 2. Pending / Processing State (404 not yet available or PENDING status) */}
          {reportStatus === 'PENDING' && (
            <div className="bg-white rounded-2xl border border-amber-200/80 bg-amber-50/20 p-6 sm:p-8 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-serif font-semibold text-[#1B1A17]">
                      Improvement Report in Progress
                    </h2>
                    <p className="text-xs text-[#5C564E]">
                      Your interview responses have been captured. The AI evaluation is processing.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                  Evaluation Pending
                </span>
              </div>
              <p className="text-xs text-[#5C564E] leading-relaxed">
                Personalized coaching feedback, strengths, and recommended development areas are generated once the session evaluation completes.
              </p>
              <div className="pt-1 flex items-center gap-3">
                <button
                  type="button"
                  id="refresh-improvement-report-btn"
                  onClick={() => session?.id && void fetchImprovementReport(session.id, false)}
                  disabled={isLoadingReport}
                  className="px-4 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-semibold shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingReport ? 'animate-spin' : ''}`} />
                  <span>{isLoadingReport ? 'Checking Status...' : 'Check Report Status'}</span>
                </button>
              </div>
            </div>
          )}

          {/* 3. Unauthorized State */}
          {reportStatus === 'UNAUTHORIZED' && (
            <div className="bg-white rounded-2xl border border-red-200 bg-red-50/30 p-6 sm:p-8 space-y-3 shadow-xs">
              <div className="flex items-center gap-2.5 text-red-700">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h2 className="text-sm font-semibold">Access Restricted</h2>
              </div>
              <p className="text-xs text-red-600">
                {reportErrorMessage || 'You are not authorized to view the improvement report for this interview session.'}
              </p>
            </div>
          )}

          {/* 4. Failed / Server Error State */}
          {(reportStatus === 'ERROR' || reportStatus === 'FAILED') && (
            <div className="bg-white rounded-2xl border border-red-200 bg-red-50/30 p-6 sm:p-8 space-y-4 shadow-xs">
              <div className="flex items-center gap-2.5 text-red-700">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h2 className="text-sm font-semibold">
                  {reportStatus === 'FAILED' ? 'Evaluation Incomplete' : 'Unable to Load Improvement Report'}
                </h2>
              </div>
              <p className="text-xs text-red-600">
                {reportErrorMessage || 'An error occurred while fetching your candidate improvement report.'}
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => session?.id && void fetchImprovementReport(session.id, false)}
                  disabled={isLoadingReport}
                  className="px-4 py-2 rounded-xl border border-red-300 hover:bg-white text-xs font-semibold text-red-700 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingReport ? 'animate-spin' : ''}`} />
                  <span>Retry Loading</span>
                </button>
              </div>
            </div>
          )}

          {/* 5. Available & Completed Report */}
          {reportStatus === 'AVAILABLE' && improvementReport && (
            <div id="candidate-improvement-report" className="space-y-6">
              {/* Report Header Card */}
              <div className="bg-white rounded-2xl border border-[#E8DFD4] p-6 sm:p-8 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8DFD4] pb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#C2410C]/20 flex items-center justify-center text-[#C2410C]">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-lg sm:text-xl font-serif font-bold text-[#1B1A17]">
                        Candidate Improvement Report
                      </h2>
                      <p className="text-xs text-[#5C564E]">
                        Constructive, growth-oriented feedback grounded in your verified interview answers
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FAF6F1] text-[#1B1A17] border border-[#E8DFD4]">
                      {improvementReport.mode === 'RESUME_ONLY' ? 'Resume-Grounded Session' : 'Job-Benchmark Session'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Evaluated
                    </span>
                    {improvementReport.evaluatedAt && (
                      <span className="text-[11px] text-[#78716C] ml-1">
                        {new Date(improvementReport.evaluatedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Headline Summary Box */}
                {improvementReport.headlineSummary && (
                  <div className="p-4 sm:p-5 rounded-xl bg-[#FFF1E6]/70 border border-[#FDBA74]/50 space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#C2410C] flex items-center gap-1.5">
                      <Award className="w-4 h-4" /> Executive Feedback
                    </span>
                    <p className="text-sm font-serif text-[#1B1A17] leading-relaxed">
                      "{improvementReport.headlineSummary}"
                    </p>
                  </div>
                )}
              </div>

              {/* Strengths & Skills to Improve (2 Columns) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Strengths Card */}
                <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8DFD4]">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-serif font-bold text-[#1B1A17]">
                        Verified Strengths
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      {improvementReport.strengths?.length || 0} Strengths
                    </span>
                  </div>

                  {improvementReport.strengths && improvementReport.strengths.length > 0 ? (
                    <ul className="space-y-2.5 text-xs text-[#1B1A17]/90">
                      {improvementReport.strengths.map((st, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/40 border border-emerald-100/60">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{st}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#78716C] italic">No specific strengths listed.</p>
                  )}
                </div>

                {/* Skills to Improve Card */}
                <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8DFD4]">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-serif font-bold text-[#1B1A17]">
                        Skills to Strengthen
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                      {improvementReport.skillsToImprove?.length || 0} Focus Areas
                    </span>
                  </div>

                  {improvementReport.skillsToImprove && improvementReport.skillsToImprove.length > 0 ? (
                    <ul className="space-y-2.5 text-xs text-[#1B1A17]/90">
                      {improvementReport.skillsToImprove.map((sk, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/40 border border-amber-200/60">
                          <Target className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{sk}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#78716C] italic">No development areas highlighted.</p>
                  )}
                </div>
              </div>

              {/* Learning Recommendations & Next Steps (2 Columns) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Learning Recommendations Card */}
                <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8DFD4]">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-serif font-bold text-[#1B1A17]">
                        Learning Recommendations
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-purple-800 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                      {improvementReport.learningRecommendations?.length || 0} Actions
                    </span>
                  </div>

                  {improvementReport.learningRecommendations && improvementReport.learningRecommendations.length > 0 ? (
                    <ul className="space-y-2.5 text-xs text-[#1B1A17]/90">
                      {improvementReport.learningRecommendations.map((lr, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-purple-50/30 border border-purple-100">
                          <span className="w-5 h-5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{lr}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#78716C] italic">No specific learning actions listed.</p>
                  )}
                </div>

                {/* Next Steps Card */}
                <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8DFD4]">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                        <ListChecks className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-serif font-bold text-[#1B1A17]">
                        Recommended Next Steps
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                      {improvementReport.nextSteps?.length || 0} Steps
                    </span>
                  </div>

                  {improvementReport.nextSteps && improvementReport.nextSteps.length > 0 ? (
                    <ul className="space-y-2.5 text-xs text-[#1B1A17]/90">
                      {improvementReport.nextSteps.map((ns, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-blue-50/30 border border-blue-100">
                          <ArrowRight className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{ns}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#78716C] italic">No next steps listed.</p>
                  )}
                </div>
              </div>

              {/* Per-Question Constructive Coaching */}
              {improvementReport.questionFeedback && improvementReport.questionFeedback.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8DFD4]">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#FFF1E6] text-[#C2410C] border border-[#C2410C]/20 flex items-center justify-center">
                        <BrainCircuit className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-serif font-bold text-[#1B1A17]">
                        Question-by-Question Coaching
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-[#5C564E] bg-[#FAF6F1] px-2 py-0.5 rounded-full border border-[#E8DFD4]">
                      {improvementReport.questionFeedback.length} Questions
                    </span>
                  </div>

                  <div className="space-y-3">
                    {improvementReport.questionFeedback.map((qf, idx) => (
                      <div key={qf.questionId || idx} className="p-3.5 rounded-xl bg-[#FAF6F1] border border-[#E8DFD4] space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1B1A17]">
                            Question #{idx + 1}
                          </span>
                          {qf.competency && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-[#C2410C] border border-[#C2410C]/20">
                              Competency: {qf.competency}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5C564E] leading-relaxed">
                          {qf.constructiveFeedback}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Milestone 3C: Authorized Candidate Playback */}
        {isLoadingRecording && (
          <div className="p-4 rounded-xl bg-white border border-[#E8DFD4] text-xs text-[#5C564E] flex items-center justify-center gap-2 shadow-xs">
            <Loader2 className="w-4 h-4 animate-spin text-[#C2410C]" />
            <span>Verifying and loading secure interview recording...</span>
          </div>
        )}

        {completedRecording && completedRecording.status === 'COMPLETED' && completedRecording.playbackUrl && (
          <div className="bg-white rounded-2xl border border-[#E8DFD4] p-5 sm:p-6 text-left space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-xs text-[#1B1A17] flex items-center gap-1.5">
                <Video className="w-4 h-4 text-[#C2410C]" /> Interview Video Recording
              </div>
              {completedRecording.expiresAt && (
                <span className="text-[11px] text-[#78716C]">
                  Expires: {new Date(completedRecording.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>
            <video
              controls
              src={completedRecording.playbackUrl}
              className="w-full max-h-72 rounded-lg bg-black shadow-xs"
            />
            <p className="text-[11px] text-[#78716C] flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Authorized playback via short-lived signed access. Private to you and authorized recruiters.</span>
            </p>
          </div>
        )}

        {/* Bottom Navigation */}
        <div className="pt-2 flex items-center justify-center gap-3">
          <Link
            to="/candidate/applications"
            className="px-5 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold shadow-xs transition-colors flex items-center gap-2 cursor-pointer"
          >
            <span>View My Applications</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
          <Link
            to="/candidate/dashboard"
            className="px-5 py-2.5 rounded-xl border border-[#E8DFD4] hover:bg-[#FAF6F1] text-xs font-semibold text-[#1B1A17] transition-colors cursor-pointer"
          >
            Dashboard
          </Link>
        </div>
      </div>
    );
  }


  // ============================================================
  // RENDER: Session In READY State (Pre-interview Briefing)
  // ============================================================
  if (session && session.status === 'READY') {
    const durationMinutes = Math.round(session.selectedDurationSeconds / 60);

    return (
      <div className="max-w-3xl mx-auto py-10 px-4 sm:px-6 space-y-6">
        <div className="bg-white rounded-2xl border border-[#E8DFD4] p-6 sm:p-10 shadow-xs space-y-6">
          <div className="flex items-center gap-3 border-b border-[#E8DFD4] pb-5">
            <div className="w-12 h-12 rounded-xl bg-[#FFF1E6] border border-[#C2410C]/20 flex items-center justify-center text-[#C2410C] shadow-xs">
              <BrainCircuit className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C2410C]">
                Clyptus AI Voice Interview
              </span>
              <h1 className="text-xl sm:text-2xl font-serif font-bold text-[#1B1A17]">
                Ready to Begin Your Interview
              </h1>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#FAF6F1] border border-[#E8DFD4]">
              <div className="flex items-center gap-2 text-[#C2410C] mb-1">
                <Clock className="w-4 h-4" />
                <span className="text-xs font-semibold">Authoritative Timer</span>
              </div>
              <p className="text-lg font-serif font-bold text-[#1B1A17]">{durationMinutes} Minutes</p>
              <p className="text-[11px] text-[#5C564E] mt-0.5">Strict server countdown</p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF6F1] border border-[#E8DFD4]">
              <div className="flex items-center gap-2 text-[#C2410C] mb-1">
                <HelpCircle className="w-4 h-4" />
                <span className="text-xs font-semibold">Structured Questions</span>
              </div>
              <p className="text-lg font-serif font-bold text-[#1B1A17]">
                {session.questionCount ?? 5} Questions
              </p>
              <p className="text-[11px] text-[#5C564E] mt-0.5">Plus adaptive follow-ups</p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF6F1] border border-[#E8DFD4]">
              <div className="flex items-center gap-2 text-[#C2410C] mb-1">
                <Volume2 className="w-4 h-4" />
                <span className="text-xs font-semibold">Voice Answer</span>
              </div>
              <p className="text-lg font-serif font-bold text-[#1B1A17]">Microphone</p>
              <p className="text-[11px] text-[#5C564E] mt-0.5">Ephemeral audio speech-to-text</p>
            </div>
          </div>

          <div className="space-y-3 p-4 rounded-xl bg-amber-50/50 border border-amber-200/60 text-xs text-[#5C564E]">
            <h3 className="font-semibold text-amber-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-700" /> Candidate Guidelines:
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-[#1B1A17]/80">
              <li>Ensure you are in a quiet room with minimal background noise.</li>
              <li>When prompted, grant browser permission to access your microphone.</li>
              <li>You can preview and re-record your answer before submitting it for evaluation.</li>
              <li>Questions are prepared before the interview and asked in the listed order.</li>
              <li>Submitted audio is stored privately until transcription succeeds; failed recordings are kept for up to 7 days for recovery. The encrypted transcript is removed after the final assessment is saved.</li>
            </ul>
          </div>

          {/* Milestone 3C: Explicit Recording Consent & Disclosure */}
          <div className="space-y-3 p-4 rounded-xl bg-orange-50/60 border border-orange-200/80 text-xs text-[#5C564E]">
            <h3 className="font-semibold text-orange-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-orange-700" /> Recording Consent & Privacy Disclosure:
            </h3>
            <p className="text-[11px] text-[#1B1A17]/80 leading-relaxed">
              Answer audio is uploaded to private Cloudflare R2 storage for reliable transcription, then deleted after transcription succeeds; recordings that fail processing are deleted after 7 days. Encrypted transcripts are retained only until the final assessment is saved. For recruiter-invited interviews, the assessment is available to authorized recruiters for this application. If you enable video recording, that recording is stored privately and retained for up to 90 days. Voice audio is sent to the configured speech-to-text processor for transcription.
            </p>
            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                id="recording-consent-checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 rounded border-[#C2410C] text-[#C2410C] focus:ring-[#C2410C]"
              />
              <span className="text-xs font-semibold text-[#1B1A17]">
                I explicitly consent to private answer-audio storage and speech-to-text processing, and to video recording if enabled. I understand my interview answers will be evaluated by Clyptus; recruiter-invited interview reports may be viewed by authorized recruiters for this application.
              </span>
            </label>
          </div>

          {sessionError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="break-words">{sessionError}</span>
              </div>
              <button
                type="button"
                id="retry-prepare-questions-btn"
                onClick={() => void handleRetryPrepareQuestions()}
                disabled={isPreparingQuestions}
                className="px-3 py-1.5 bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white rounded-lg font-medium text-xs shrink-0 cursor-pointer transition-colors flex items-center gap-1.5"
              >
                {isPreparingQuestions ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Preparing...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Questions</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between border-t border-[#E8DFD4]">
            <Link
              to="/candidate/dashboard"
              className="text-xs font-semibold text-[#5C564E] hover:text-[#1B1A17] transition-colors"
            >
              Exit to Dashboard
            </Link>

            <button
              type="button"
              id="start-interview-btn"
              onClick={() => void handleStartSession()}
              disabled={isStartingSession || isPreparingQuestions || !consentGiven}
              className="px-6 py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-semibold shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isStartingSession ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Starting Session...</span>
                </>
              ) : (
                <>
                  <span>Start Interview Now</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: Active Interview Turn (IN_PROGRESS)
  // ============================================================
  const categoryInfo = activeQuestion?.category
    ? CATEGORY_LABELS[activeQuestion.category] || { label: activeQuestion.category, tone: 'bg-gray-50 text-gray-700 border-gray-200' }
    : null;

  const isTimeCritical = remainingSeconds <= 120 && remainingSeconds > 0;
  const isTimeExpired = remainingSeconds === 0 && session?.status === 'IN_PROGRESS';

  return (
    <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 space-y-6 text-[#1B1A17]">
      {/* 1. Header with Authoritative Timer, Progress, and Status */}
      <div className="bg-white rounded-2xl border border-[#E8DFD4] p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#C2410C]/20 flex items-center justify-center text-[#C2410C] shadow-2xs">
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-semibold font-serif text-[#1B1A17]">AI Voice Interview</h1>
            <p className="text-xs text-[#5C564E]">
              {progress ? (
                activeQuestion?.isFollowUp ? (
                  <span>Adaptive Follow-Up &bull; Question {progress.currentQuestionIndex + 1} of {progress.totalRootQuestions}</span>
                ) : (
                  <span>Question {progress.currentQuestionIndex + 1} of {progress.totalRootQuestions}</span>
                )
              ) : (
                'Live Interview Session'
              )}
            </p>
          </div>
        </div>

        {/* Server Authoritative Timer and Recording Display */}
        <div className="flex items-center gap-3 sm:gap-4">
          {recordingStatus === 'RECORDING' && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200 shadow-2xs animate-in fade-in">
              <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
              <span className="flex items-center gap-1">
                <Video className="w-3.5 h-3.5" />
                <span>REC</span>
              </span>
            </div>
          )}

          <div
            id="authoritative-countdown-timer"
            aria-live="polite"
            className={`px-3.5 py-1.5 rounded-xl border flex items-center gap-2 font-mono text-sm font-bold shadow-2xs transition-colors ${
              isTimeExpired
                ? 'bg-red-50 text-red-700 border-red-300'
                : isTimeCritical
                ? 'bg-amber-50 text-amber-700 border-amber-300 animate-pulse'
                : 'bg-[#FAF6F1] text-[#1B1A17] border-[#E8DFD4]'
            }`}
          >
            <Clock className={`w-4 h-4 ${isTimeCritical || isTimeExpired ? 'text-red-600' : 'text-[#C2410C]'}`} />
            <span>{formatTime(remainingSeconds)}</span>
            {isTimeCritical && <span className="text-[10px] uppercase font-sans font-semibold text-amber-800">Ending soon</span>}
            {isTimeExpired && <span className="text-[10px] uppercase font-sans font-semibold text-red-800">Expired</span>}
          </div>

          <button
            type="button"
            id="end-interview-btn"
            onClick={handleOpenEndInterviewDialog}
            disabled={isEndingInterview}
            className="px-3.5 py-1.5 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-100 text-red-700 text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-2xs hover:border-red-300 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <span>End Interview</span>
          </button>
        </div>
      </div>

      {/* Expiry Alert Banner */}
      {isTimeExpired && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2" role="alert">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <span>Interview Deadline Expired</span>
          </div>
          <p>The authoritative time limit for this interview session has concluded. Further answer submissions cannot be accepted.</p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => void handleVoluntaryComplete()}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              Finalize & View Summary
            </button>
          </div>
        </div>
      )}

      {/* 2. Responsive Two-Column Layout */}
      {activeQuestion ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" id="ai-interview-active-turn">
          {/* LEFT COLUMN: Candidate Live Webcam & Media Telemetry */}
          <div className="lg:col-span-5 space-y-4" id="candidate-webcam-column">
            <div className="bg-white rounded-2xl border border-[#E8DFD4] overflow-hidden shadow-xs">
              {/* Webcam Header / Status */}
              <div className="p-3.5 bg-[#FAF6F1] border-b border-[#E8DFD4] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isCameraActive ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400'
                    }`}
                  />
                  <span className="font-semibold text-[#1B1A17]">Candidate Feed</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C564E] bg-white px-2 py-0.5 rounded-md border border-[#E8DFD4]">
                    <Lock className="w-3 h-3 text-emerald-600" />
                    Private Session
                  </span>
                </div>
              </div>

              {/* Video Preview Container */}
              <div className="relative aspect-video bg-[#1B1A17] flex items-center justify-center overflow-hidden">
                <video
                  ref={setVideoPreviewRef}
                  id="candidate-webcam-preview"
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover transition-opacity duration-300 ${
                    isCameraActive ? 'opacity-100' : 'opacity-0'
                  }`}
                />

                {/* Camera Fallback when offline or error */}
                {!isCameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#1B1A17] text-white">
                    <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center text-[#FAF6F1]">
                      <Video className="w-6 h-6 text-[#E8DFD4]" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-white">Camera Feed Offline</p>
                      <p className="text-[11px] text-[#A8A29E] max-w-xs leading-relaxed">
                        {cameraError
                          ? cameraError
                          : 'Live camera preview is requested when the interview begins. Audio answers continue uninterrupted.'}
                      </p>
                    </div>
                    {cameraError && (
                      <button
                        type="button"
                        onClick={() => void initCameraPreview()}
                        className="px-3 py-1 bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] font-medium rounded-lg shadow-xs transition-colors cursor-pointer"
                      >
                        Retry Camera
                      </button>
                    )}
                  </div>
                )}

                {/* In-feed Badges */}
                {isCameraActive && (
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                    <span className="px-2 py-1 rounded-md bg-black/60 backdrop-blur-xs text-[11px] text-white flex items-center gap-1.5 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Live Camera Active
                    </span>

                    {recorderState === 'recording' && (
                      <span className="px-2 py-1 rounded-md bg-red-600/90 backdrop-blur-xs text-[11px] text-white flex items-center gap-1 font-semibold animate-pulse">
                        <Mic className="w-3 h-3" />
                        Mic Live
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Feed Telemetry & Security Footer */}
              <div className="p-3.5 bg-white border-t border-[#E8DFD4] flex items-center justify-between text-[11px] text-[#5C564E]">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Secure Local Video Feed</span>
                </div>
                <span className="text-[#78716C] text-[10px]">Cloudflare R2 Encrypted</span>
              </div>
            </div>

            {/* Milestone 4A.5: Face & Screen Attention Estimation Indicator */}
            {isCameraActive && (
              <FaceAttentionIndicator
                status={attentionState.status}
                displayText={attentionState.displayText}
              />
            )}
          </div>

          {/* RIGHT COLUMN: Question, AI Interviewer Listening Interface & Answer Controls */}
          <div className="lg:col-span-7 space-y-5" id="ai-interview-question-column">
            {/* Active Question Card */}
            <div className="bg-white rounded-2xl border border-[#E8DFD4] p-6 sm:p-7 shadow-xs space-y-5">
              {/* Question Metadata Tags */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF6F1] text-[#5C564E] border border-[#E8DFD4]">
                  Question #{activeQuestion.order}
                </span>

                {categoryInfo && (
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${categoryInfo.tone}`}>
                    {categoryInfo.label}
                  </span>
                )}

                {activeQuestion.competency && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-gray-50 text-gray-600 border border-gray-200">
                    Focus: {activeQuestion.competency}
                  </span>
                )}
              </div>

              {/* Question Prompt */}
              <div className="space-y-2">
                <h2
                  id="active-question-prompt"
                  className="text-lg sm:text-xl font-serif font-semibold text-[#1B1A17] leading-relaxed"
                >
                  {activeQuestion.prompt}
                </h2>
                {activeQuestion.groundingContext && !activeQuestion.isFollowUp && (
                  <p className="text-xs text-[#5C564E] italic">
                    Context: {activeQuestion.groundingContext}
                  </p>
                )}
              </div>

              {/* AI Interviewer Listening Indicator */}
              <div
                id="ai-interviewer-listening-status"
                className={`p-4 rounded-xl border transition-colors ${
                  recorderState === 'recording'
                    ? 'bg-red-50/50 border-red-200/80'
                    : isSubmitting
                    ? 'bg-[#FFF1E6]/50 border-[#FDBA74]/60'
                    : 'bg-[#FAF6F1] border-[#E8DFD4]'
                } flex items-center justify-between gap-4`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors shadow-2xs ${
                      recorderState === 'recording'
                        ? 'bg-red-100 text-red-600'
                        : isSubmitting
                        ? 'bg-[#FFF1E6] text-[#C2410C] border border-[#C2410C]/20'
                        : 'bg-white text-[#C2410C] border border-[#E8DFD4]'
                    }`}
                  >
                    {isSubmitting ? (
                      <BrainCircuit className="w-5 h-5 animate-spin" />
                    ) : recorderState === 'recording' ? (
                      <Volume2 className="w-5 h-5 animate-bounce text-red-600" />
                    ) : (
                      <Sparkles className="w-5 h-5" />
                    )}
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#C2410C]">
                        AI Interviewer
                      </span>
                      {recorderState === 'recording' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 border border-red-200 animate-pulse">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                          Active Listening
                        </span>
                      ) : isSubmitting ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF1E6] text-[#C2410C] border border-[#C2410C]/20">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Evaluating Response
                        </span>
                      ) : recorderState === 'recorded' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Answer Captured
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Ready for Answer
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#5C564E] mt-0.5">
                      {recorderState === 'recording'
                        ? 'Listening to your spoken answer in real time...'
                        : recorderState === 'recorded'
                        ? 'Answer recorded. You may review the playback or submit to proceed.'
                        : isSubmitting
                        ? 'Transcribing and evaluating answer competencies...'
                        : 'Review the question, then click Start Speaking when ready.'}
                    </p>
                  </div>
                </div>

                {/* Animated Audio Wave Bars during recording */}
                {recorderState === 'recording' && (
                  <div className="flex items-end gap-1 h-6 shrink-0" aria-label="Audio wave animation">
                    <span className="w-1 bg-red-500 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-3" />
                    <span className="w-1 bg-red-500 rounded-full animate-[pulse_0.4s_ease-in-out_infinite] h-5" />
                    <span className="w-1 bg-red-500 rounded-full animate-[pulse_0.7s_ease-in-out_infinite] h-4" />
                    <span className="w-1 bg-red-500 rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-6" />
                    <span className="w-1 bg-red-500 rounded-full animate-[pulse_0.8s_ease-in-out_infinite] h-2" />
                  </div>
                )}
              </div>

              {/* Non-blocking Background Answer Processing Status */}
              {Object.values(processingItems).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E8DFD4]" id="background-answer-status-container">
                  {Object.values(processingItems).map((item) => (
                    <div
                      key={item.questionId}
                      id={`processing-status-${item.questionId}`}
                      role="status"
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 transition-all ${
                        item.status === 'PROCESSING'
                          ? 'bg-amber-50/80 border-amber-200/80 text-amber-900'
                          : item.status === 'COMPLETED'
                          ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-900'
                          : 'bg-red-50/80 border-red-200/80 text-red-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.status === 'PROCESSING' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
                        ) : item.status === 'COMPLETED' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        )}
                        <span className="truncate">
                          {item.status === 'PROCESSING' && (
                            <>Answer processing… (Question {item.order})</>
                          )}
                          {item.status === 'COMPLETED' && (
                            <>Answer processed successfully (Question {item.order})</>
                          )}
                          {item.status === 'FAILED' && (
                            <>Question {item.order} submission failed: {item.error || 'Network error'}</>
                          )}
                          {item.status === 'INAUDIBLE' && (
                            <>Question {item.order} needs a new recording: {item.message || 'Please re-record this answer.'}</>
                          )}
                        </span>
                      </div>

                      {(item.status === 'FAILED' || item.status === 'INAUDIBLE') && (
                        <button
                          type="button"
                          onClick={() => void handleRetryBackgroundAnswer(item.questionId)}
                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium text-[11px] shrink-0 transition-colors cursor-pointer"
                        >
                          {item.status === 'INAUDIBLE' ? 'Re-record answer' : 'Retry processing'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 3. Voice Recording Widget */}
              <div className="pt-2 border-t border-[#E8DFD4] space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5C564E] uppercase tracking-wider flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-[#C2410C]" /> Voice Response
                  </span>

                  {/* Status Badge */}
                  {recorderState === 'recording' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-600 border border-red-200 animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-red-600" />
                      Recording: {formatTime(recordingDuration)}
                    </span>
                  )}
                  {recorderState === 'recorded' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Response Ready ({formatTime(recordingDuration)})
                    </span>
                  )}
                  {recorderState === 'requesting_permission' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Waiting for microphone permission...
                    </span>
                  )}
                </div>

                {/* Recorder Errors (Denial, Device missing, etc.) */}
                {recorderError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-semibold">Microphone Issue:</span>
                      <p>{recorderError.message}</p>
                    </div>
                  </div>
                )}

                {/* Inaudible Feedback Warning */}
                {inaudibleFeedback && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5"
                  >
                    <Volume2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div className="space-y-1">
                      <span className="font-semibold">Audio Inaudible:</span>
                      <p>{inaudibleFeedback}</p>
                    </div>
                  </div>
                )}

                {/* Submission Error Banner */}
                {submitError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-semibold">Submission Error:</span>
                      <p>{submitError}</p>
                    </div>
                  </div>
                )}

                {/* Recording Controls */}
                <div className="p-5 rounded-2xl bg-[#FAF6F1] border border-[#E8DFD4] flex flex-col items-center justify-center gap-4 text-center">
                  {recorderState === 'idle' && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        id="start-recording-btn"
                        onClick={() => void startRecording()}
                        disabled={isTimeExpired}
                        className="w-14 h-14 rounded-full bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-40 text-white flex items-center justify-center shadow-md transition-all hover:scale-105 cursor-pointer mx-auto"
                        aria-label="Start recording answer"
                      >
                        <Mic className="w-6 h-6" />
                      </button>
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-[#1B1A17]">Click to Start Speaking</p>
                        <p className="text-[11px] text-[#5C564E]">Microphone access is requested when you begin recording.</p>
                      </div>
                    </div>
                  )}

                  {recorderState === 'recording' && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        id="stop-recording-btn"
                        onClick={() => stopRecording()}
                        className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-md transition-all hover:scale-105 cursor-pointer mx-auto animate-pulse"
                        aria-label="Stop recording"
                      >
                        <Square className="w-6 h-6 fill-current" />
                      </button>
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-red-600">Recording in Progress...</p>
                        <p className="text-[11px] text-[#5C564E]">Click square button when you are done speaking.</p>
                      </div>
                    </div>
                  )}

                  {recorderState === 'recorded' && audioUrl && (
                    <div className="w-full space-y-4">
                      {/* Playback preview */}
                      <div className="max-w-md mx-auto space-y-1.5">
                        <span className="text-[11px] font-semibold text-[#5C564E]">Playback Preview:</span>
                        <audio
                          id="audio-preview-player"
                          controls
                          src={audioUrl}
                          className="w-full h-10 rounded-lg outline-none"
                        />
                      </div>

                      {/* Actions: Re-record vs Submit */}
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <button
                          type="button"
                          id="rerecord-btn"
                          onClick={handleDiscardAndReRecord}
                          disabled={isSubmitting || isTimeExpired}
                          className="px-4 py-2 rounded-xl border border-[#E8DFD4] hover:bg-white text-xs font-semibold text-[#5C564E] hover:text-[#1B1A17] transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Re-record Answer</span>
                        </button>

                        <button
                          type="button"
                          id="submit-answer-btn"
                          onClick={() => void handleSubmitAnswer()}
                          disabled={isSubmitting || isTimeExpired}
                          className="px-6 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-semibold shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Submitting Answer...</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              <span>Submit & Continue</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8DFD4] p-8 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#C2410C] mx-auto" />
          <p className="text-xs text-[#5C564E]">Loading next question...</p>
        </div>
      )}

      {/* End Interview Confirmation Dialog */}
      {isEndInterviewDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-interview-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="bg-white rounded-2xl border border-[#E8DFD4] shadow-xl max-w-md w-full p-6 space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 border border-red-100">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3
                  id="end-interview-dialog-title"
                  className="text-base font-serif font-semibold text-[#1B1A17]"
                >
                  Are you sure you want to end this interview?
                </h3>
                <p className="text-xs text-[#5C564E] leading-relaxed">
                  Ending early marks this interview incomplete. It will not receive an assessment; leaving this page without ending it preserves progress until the deadline.
                </p>
              </div>
            </div>

            {/* Recoverable Error Banner */}
            {endInterviewError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Unable to complete interview</span>
                </div>
                <p className="pl-6 text-[11px] leading-relaxed">{endInterviewError}</p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                id="cancel-end-interview-btn"
                onClick={handleCloseEndInterviewDialog}
                disabled={isEndingInterview}
                className="px-4 py-2 rounded-xl border border-[#E8DFD4] text-xs font-semibold text-[#5C564E] hover:bg-[#FAF6F1] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirm-end-interview-btn"
                onClick={() => void handleConfirmEndInterview()}
                disabled={isEndingInterview}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs transition-colors flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isEndingInterview ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Ending Interview...</span>
                  </>
                ) : endInterviewError ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Ending Interview</span>
                  </>
                ) : (
                  <span>End Interview</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AiInterviewPage;
