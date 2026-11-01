// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: useFaceAttentionDetector (Milestone 4A.5)
// ============================================================

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFaceAttentionDetector } from './useFaceAttentionDetector';
import { LANDMARK_INDEX } from '../utils/faceAttentionEstimator';

// Mock MediaPipe Tasks Vision
const mockClose = vi.fn();
const mockDetectForVideo = vi.fn();
const mockFaceLandmarker = {
  detectForVideo: mockDetectForVideo,
  close: mockClose,
};

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {
    forVisionTasks: vi.fn().mockResolvedValue({}),
  },
  FaceLandmarker: {
    createFromOptions: vi.fn().mockImplementation(() => Promise.resolve(mockFaceLandmarker)),
  },
}));

function createCenteredLandmarks() {
  const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  landmarks[LANDMARK_INDEX.LEFT_EYE_OUTER] = { x: 0.35, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.LEFT_EYE_INNER] = { x: 0.42, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.RIGHT_EYE_INNER] = { x: 0.58, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.RIGHT_EYE_OUTER] = { x: 0.65, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.NOSE_TIP] = { x: 0.50, y: 0.58, z: 0 };
  landmarks[LANDMARK_INDEX.FOREHEAD] = { x: 0.50, y: 0.20, z: 0 };
  landmarks[LANDMARK_INDEX.CHIN] = { x: 0.50, y: 0.80, z: 0 };
  landmarks[LANDMARK_INDEX.LEFT_IRIS] = { x: 0.385, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.RIGHT_IRIS] = { x: 0.615, y: 0.40, z: 0 };
  return landmarks;
}

function createTurnedAwayLandmarks() {
  const landmarks = createCenteredLandmarks();
  // Nose tip shifted far to left
  landmarks[LANDMARK_INDEX.NOSE_TIP] = { x: 0.38, y: 0.58, z: 0 };
  return landmarks;
}

describe('useFaceAttentionDetector', () => {
  let mockVideo: HTMLVideoElement;
  let videoRef: { current: HTMLVideoElement | null };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    mockVideo = document.createElement('video');
    Object.defineProperty(mockVideo, 'readyState', { value: 4, configurable: true });
    Object.defineProperty(mockVideo, 'paused', { value: false, configurable: true });
    Object.defineProperty(mockVideo, 'ended', { value: false, configurable: true });

    videoRef = { current: mockVideo };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. Returns UNAVAILABLE when camera is not active', () => {
    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: false,
      }),
    );

    expect(result.current.status).toBe('UNAVAILABLE');
    expect(result.current.displayText).toBe('Detection unavailable');
    expect(result.current.hasFace).toBe(false);
  });

  it('2. Starts in INITIALIZING when camera is active', () => {
    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
      }),
    );

    expect(result.current.status).toBe('INITIALIZING');
    expect(result.current.displayText).toBe('Initializing detection');
  });

  it('3. Updates to TOWARD_SCREEN when face is detected looking at screen', async () => {
    mockDetectForVideo.mockReturnValue({
      faceLandmarks: [createCenteredLandmarks()],
    });

    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
        fps: 10,
      }),
    );

    // Allow dynamic import & createFromOptions to resolve
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Advance frame loop multiple frames for smoothing window
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.status).toBe('TOWARD_SCREEN');
    expect(result.current.displayText).toBe('Looking toward screen');
    expect(result.current.hasFace).toBe(true);
    expect(result.current.isLookingTowardScreen).toBe(true);
  });

  it('4. Updates to LOOKING_AWAY when face is turned away', async () => {
    mockDetectForVideo.mockReturnValue({
      faceLandmarks: [createTurnedAwayLandmarks()],
    });

    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
        fps: 10,
      }),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.status).toBe('LOOKING_AWAY');
    expect(result.current.displayText).toBe('Looking away');
    expect(result.current.hasFace).toBe(true);
    expect(result.current.isLookingTowardScreen).toBe(false);
  });

  it('5. Updates to FACE_NOT_DETECTED when no face landmarks are found', async () => {
    mockDetectForVideo.mockReturnValue({
      faceLandmarks: [],
    });

    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
        fps: 10,
      }),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.status).toBe('FACE_NOT_DETECTED');
    expect(result.current.displayText).toBe('Face not detected');
    expect(result.current.hasFace).toBe(false);
  });

  it('6. Handles model initialization failure gracefully without crashing', async () => {
    const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
    vi.mocked(FaceLandmarker.createFromOptions).mockRejectedValueOnce(
      new Error('WebGL context lost or Wasm load failure'),
    );

    const { result } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
      }),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('UNAVAILABLE');
    expect(result.current.displayText).toBe('Detection unavailable');
    expect(result.current.error).toContain('WebGL context lost');
  });

  it('7. Cleans up frame loops and closes landmarker on unmount', async () => {
    const { unmount } = renderHook(() =>
      useFaceAttentionDetector({
        videoRef,
        isCameraActive: true,
      }),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    unmount();

    expect(mockClose).toHaveBeenCalled();
  });
});
