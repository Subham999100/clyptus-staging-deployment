// ============================================================
// Clyptus Job Portal - Candidate Portal
// Hook: useFaceAttentionDetector (Milestone 4A.5)
// Privacy-First In-Browser Screen-Attention & Head-Pose Estimator
// Strictly processes video frames locally in the browser.
// ZERO video frames, face landmarks, or biometric data are transmitted or persisted.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import {
  estimateAttentionFromLandmarks,
  FaceLandmarkPoint,
} from '../utils/faceAttentionEstimator';

export type AttentionStatus =
  | 'INITIALIZING'
  | 'TOWARD_SCREEN'
  | 'LOOKING_AWAY'
  | 'FACE_NOT_DETECTED'
  | 'UNAVAILABLE';

export interface AttentionDetectionState {
  status: AttentionStatus;
  displayText: string;
  hasFace: boolean;
  isLookingTowardScreen: boolean | null;
  error?: string | null;
}

export const ATTENTION_DISPLAY_TEXT: Record<AttentionStatus, string> = {
  INITIALIZING: 'Initializing detection',
  TOWARD_SCREEN: 'Looking toward screen',
  LOOKING_AWAY: 'Looking away',
  FACE_NOT_DETECTED: 'Face not detected',
  UNAVAILABLE: 'Detection unavailable',
};

interface UseFaceAttentionDetectorOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isCameraActive: boolean;
  fps?: number; // Target frame processing rate (default: 6 FPS / ~160ms interval)
}

export function useFaceAttentionDetector({
  videoRef,
  isCameraActive,
  fps = 6,
}: UseFaceAttentionDetectorOptions): AttentionDetectionState {
  const [detectionState, setDetectionState] = useState<AttentionDetectionState>({
    status: isCameraActive ? 'INITIALIZING' : 'UNAVAILABLE',
    displayText: isCameraActive
      ? ATTENTION_DISPLAY_TEXT.INITIALIZING
      : ATTENTION_DISPLAY_TEXT.UNAVAILABLE,
    hasFace: false,
    isLookingTowardScreen: null,
    error: null,
  });

  const landmarkerRef = useRef<any>(null);
  const isInitializingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProcessedTimeRef = useRef<number>(0);
  const recentPredictionsRef = useRef<Array<boolean | null>>([]);

  // Frame processing interval in milliseconds (e.g. 1000ms / 6fps = ~166ms)
  const intervalMs = Math.max(100, Math.min(300, Math.round(1000 / fps)));

  useEffect(() => {
    isMountedRef.current = true;

    // If camera is not active, reset to UNAVAILABLE
    if (!isCameraActive) {
      if (loopTimerRef.current) {
        clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      setDetectionState({
        status: 'UNAVAILABLE',
        displayText: ATTENTION_DISPLAY_TEXT.UNAVAILABLE,
        hasFace: false,
        isLookingTowardScreen: null,
      });
      return;
    }

    // Initialize MediaPipe FaceLandmarker
    const initLandmarker = async () => {
      if (landmarkerRef.current || isInitializingRef.current) return;
      isInitializingRef.current = true;

      try {
        // Safe check for environment support (SSR / jsdom guards)
        if (
          typeof window === 'undefined' ||
          typeof navigator === 'undefined' ||
          typeof WebAssembly === 'undefined'
        ) {
          throw new Error('WebAssembly or browser environment is not available');
        }

        // Dynamically import MediaPipe Tasks Vision
        const visionModule = await import('@mediapipe/tasks-vision').catch((err) => {
          throw new Error(`MediaPipe import failed: ${err?.message}`);
        });

        const { FilesetResolver, FaceLandmarker } = visionModule;

        if (!FilesetResolver || !FaceLandmarker) {
          throw new Error('MediaPipe FaceLandmarker exports are unavailable');
        }

        // Load WASM binaries from reliable CDN with fallback timeout
        const wasmPromise = FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm',
        );

        // Add 8s timeout to avoid indefinite hanging on slow/offline connections
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('MediaPipe model load timeout')), 8000),
        );

        const fileset = (await Promise.race([wasmPromise, timeoutPromise])) as any;

        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'GPU',
          },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: false,
          runningMode: 'VIDEO',
          numFaces: 1,
        });

        if (!isMountedRef.current) {
          landmarker.close?.();
          return;
        }

        landmarkerRef.current = landmarker;
        isInitializingRef.current = false;
      } catch (err: any) {
        isInitializingRef.current = false;
        if (isMountedRef.current) {
          setDetectionState({
            status: 'UNAVAILABLE',
            displayText: ATTENTION_DISPLAY_TEXT.UNAVAILABLE,
            hasFace: false,
            isLookingTowardScreen: null,
            error: err?.message || 'Face detection initialization failed',
          });
        }
      }
    };

    void initLandmarker();

    // Frame processing loop
    const processFrame = () => {
      if (!isMountedRef.current) return;

      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (!video || !landmarker || video.paused || video.ended || video.readyState < 2) {
        loopTimerRef.current = setTimeout(processFrame, intervalMs);
        return;
      }

      try {
        const now = performance.now();
        // MediaPipe requires strictly increasing timestamps
        if (now <= lastProcessedTimeRef.current) {
          loopTimerRef.current = setTimeout(processFrame, intervalMs);
          return;
        }
        lastProcessedTimeRef.current = now;

        const result = landmarker.detectForVideo(video, now);

        if (!result || !result.faceLandmarks || result.faceLandmarks.length === 0) {
          recentPredictionsRef.current = [];
          setDetectionState({
            status: 'FACE_NOT_DETECTED',
            displayText: ATTENTION_DISPLAY_TEXT.FACE_NOT_DETECTED,
            hasFace: false,
            isLookingTowardScreen: null,
          });
        } else {
          const rawLandmarks = result.faceLandmarks[0] as FaceLandmarkPoint[];
          const estimate = estimateAttentionFromLandmarks(rawLandmarks);

          // Temporal smoothing ring buffer (last 3 predictions)
          const buffer = recentPredictionsRef.current;
          buffer.push(estimate.isLookingTowardScreen);
          if (buffer.length > 3) buffer.shift();

          // Count confident observations in smoothing window
          const towardCount = buffer.filter((v) => v === true).length;
          const awayCount = buffer.filter((v) => v === false).length;

          let finalStatus: AttentionStatus;
          let finalIsLooking: boolean | null;

          if (towardCount >= 2) {
            finalStatus = 'TOWARD_SCREEN';
            finalIsLooking = true;
          } else if (awayCount >= 2) {
            finalStatus = 'LOOKING_AWAY';
            finalIsLooking = false;
          } else if (estimate.isLookingTowardScreen === true) {
            finalStatus = 'TOWARD_SCREEN';
            finalIsLooking = true;
          } else if (estimate.isLookingTowardScreen === false) {
            finalStatus = 'LOOKING_AWAY';
            finalIsLooking = false;
          } else {
            // Indeterminate orientation: hold last confident or report looking away if boundary
            finalStatus = awayCount > towardCount ? 'LOOKING_AWAY' : 'TOWARD_SCREEN';
            finalIsLooking = awayCount > towardCount ? false : true;
          }

          setDetectionState({
            status: finalStatus,
            displayText: ATTENTION_DISPLAY_TEXT[finalStatus],
            hasFace: true,
            isLookingTowardScreen: finalIsLooking,
          });
        }
      } catch {
        // On isolated frame error, do not crash the component; continue loop
      }

      loopTimerRef.current = setTimeout(processFrame, intervalMs);
    };

    loopTimerRef.current = setTimeout(processFrame, intervalMs);

    return () => {
      isMountedRef.current = false;
      if (loopTimerRef.current) {
        clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close?.();
        } catch {
          // ignore
        }
        landmarkerRef.current = null;
      }
    };
  }, [isCameraActive, videoRef, intervalMs]);

  return detectionState;
}
