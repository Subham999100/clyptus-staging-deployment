// ============================================================
// Clyptus Job Portal - Candidate Portal
// Hook: useVoiceRecorder
// Candidate Voice Recording hook with MediaRecorder API,
// on-demand microphone permission, audio format negotiation,
// live recording timer, in-memory audio blob, size validation (15MB),
// and strict resource cleanup (tracks & object URLs).
// Zero-persistence: never writes audio to local/sessionStorage.
// ============================================================

import { useState, useRef, useCallback, useEffect } from 'react';

export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB server limit

export type RecorderState =
  | 'idle'
  | 'requesting_permission'
  | 'recording'
  | 'recorded'
  | 'error';

export type RecorderErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_DEVICE'
  | 'UNSUPPORTED_BROWSER'
  | 'AUDIO_TOO_LARGE'
  | 'RECORDING_FAILED';

export interface RecorderError {
  code: RecorderErrorCode;
  message: string;
}

export interface UseVoiceRecorderReturn {
  state: RecorderState;
  audioBlob: Blob | null;
  audioUrl: string | null;
  recordingDuration: number;
  error: RecorderError | null;
  isPermissionGranted: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  resetRecording: () => void;
  clearError: () => void;
}

/**
 * Determine supported audio MIME type supported by browser MediaRecorder
 */
export function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return 'audio/webm';
  }

  const preferredTypes = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/wav',
  ];

  for (const type of preferredTypes) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }

  return '';
}

export function useVoiceRecorder(): UseVoiceRecorderReturn {
  const [state, setState] = useState<RecorderState>('idle');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recordingDuration, setRecordingDuration] = useState<number>(0);
  const [error, setError] = useState<RecorderError | null>(null);
  const [isPermissionGranted, setIsPermissionGranted] = useState<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Keep ref in sync for cleanup
  useEffect(() => {
    audioUrlRef.current = audioUrl;
  }, [audioUrl]);

  /**
   * Stop all active media tracks and release microphone
   */
  const stopMediaTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  /**
   * Clear active recording timer
   */
  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  /**
   * Revoke existing preview URL to prevent memory leaks
   */
  const revokeCurrentAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
      audioUrlRef.current = null;
      setAudioUrl(null);
    }
  }, []);

  /**
   * Start a new recording session
   */
  const startRecording = useCallback(async () => {
    setError(null);
    revokeCurrentAudioUrl();
    setAudioBlob(null);
    setRecordingDuration(0);
    audioChunksRef.current = [];

    // Check browser MediaRecorder and mediaDevices support
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      const err: RecorderError = {
        code: 'UNSUPPORTED_BROWSER',
        message: 'Your browser does not support audio recording. Please use modern Chrome, Firefox, Safari, or Edge.',
      };
      setError(err);
      setState('error');
      return;
    }

    const mimeType = getSupportedAudioMimeType();
    setState('requesting_permission');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      setIsPermissionGranted(true);
    } catch (err: any) {
      stopMediaTracks();
      const isDenied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.message?.toLowerCase().includes('denied');

      const isNotFound =
        err?.name === 'NotFoundError' ||
        err?.name === 'DevicesNotFoundError';

      const recorderError: RecorderError = isDenied
        ? {
            code: 'PERMISSION_DENIED',
            message: 'Microphone permission was denied. Please allow microphone access in your browser settings to continue.',
          }
        : isNotFound
        ? {
            code: 'NO_DEVICE',
            message: 'No microphone was detected. Please connect a working audio input device.',
          }
        : {
            code: 'RECORDING_FAILED',
            message: err?.message || 'Could not access microphone.',
          };

      setError(recorderError);
      setState('error');
      return;
    }

    try {
      const options: MediaRecorderOptions = mimeType ? { mimeType } : {};
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        stopTimer();
        stopMediaTracks();
        setError({
          code: 'RECORDING_FAILED',
          message: 'Audio recording encountered an unexpected error.',
        });
        setState('error');
      };

      recorder.onstop = () => {
        stopTimer();
        stopMediaTracks();

        const selectedType = mimeType || recorder.mimeType || 'audio/webm';
        const finalBlob = new Blob(audioChunksRef.current, { type: selectedType });

        if (finalBlob.size > MAX_AUDIO_SIZE_BYTES) {
          setError({
            code: 'AUDIO_TOO_LARGE',
            message: `Recording exceeds maximum allowed limit of ${Math.round(MAX_AUDIO_SIZE_BYTES / (1024 * 1024))} MB. Please record a shorter response.`,
          });
          setState('error');
          return;
        }

        const url = URL.createObjectURL(finalBlob);
        setAudioBlob(finalBlob);
        setAudioUrl(url);
        setState('recorded');
      };

      recorder.start(500); // 500ms timeslices for reliable chunking
      setState('recording');

      // Start elapsed duration timer
      const startTime = Date.now();
      timerIntervalRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        setRecordingDuration(elapsed);
      }, 1000);
    } catch (err: any) {
      stopMediaTracks();
      stopTimer();
      setError({
        code: 'RECORDING_FAILED',
        message: err?.message || 'Failed to initialize audio recorder.',
      });
      setState('error');
    }
  }, [stopMediaTracks, stopTimer, revokeCurrentAudioUrl]);

  /**
   * Stop active recording and trigger onstop
   */
  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Fallback cleanup
        stopMediaTracks();
        stopTimer();
      }
    } else {
      stopMediaTracks();
      stopTimer();
    }
  }, [stopMediaTracks, stopTimer]);

  /**
   * Reset recording state, revoke audio blob and release all tracks
   */
  const resetRecording = useCallback(() => {
    stopTimer();
    stopRecording();
    stopMediaTracks();
    revokeCurrentAudioUrl();
    setAudioBlob(null);
    setRecordingDuration(0);
    setError(null);
    setState('idle');
    audioChunksRef.current = [];
  }, [stopTimer, stopRecording, stopMediaTracks, revokeCurrentAudioUrl]);

  const clearError = useCallback(() => {
    setError(null);
    if (state === 'error') {
      setState(audioBlob ? 'recorded' : 'idle');
    }
  }, [state, audioBlob]);

  // Clean up all resources when component unmounts
  useEffect(() => {
    return () => {
      stopTimer();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      stopMediaTracks();
      if (audioUrlRef.current) {
        try {
          URL.revokeObjectURL(audioUrlRef.current);
        } catch {
          // Ignore
        }
      }
    };
  }, [stopMediaTracks, stopTimer]);

  return {
    state,
    audioBlob,
    audioUrl,
    recordingDuration,
    error,
    isPermissionGranted,
    startRecording,
    stopRecording,
    resetRecording,
    clearError,
  };
}
