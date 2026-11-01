// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: faceAttentionEstimator (Milestone 4A.5)
// ============================================================

import { describe, it, expect } from 'vitest';
import {
  estimateAttentionFromLandmarks,
  FaceLandmarkPoint,
  LANDMARK_INDEX,
} from './faceAttentionEstimator';

function createMockLandmarks(overrides: Partial<Record<number, FaceLandmarkPoint>> = {}): FaceLandmarkPoint[] {
  // Base centered face landmarks (478 points)
  const landmarks: FaceLandmarkPoint[] = Array.from({ length: 478 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));

  // Canonical base centered positions:
  // Left eye outer: x: 0.35, y: 0.40
  landmarks[LANDMARK_INDEX.LEFT_EYE_OUTER] = { x: 0.35, y: 0.40, z: 0 };
  // Left eye inner: x: 0.42, y: 0.40
  landmarks[LANDMARK_INDEX.LEFT_EYE_INNER] = { x: 0.42, y: 0.40, z: 0 };
  // Right eye inner: x: 0.58, y: 0.40
  landmarks[LANDMARK_INDEX.RIGHT_EYE_INNER] = { x: 0.58, y: 0.40, z: 0 };
  // Right eye outer: x: 0.65, y: 0.40
  landmarks[LANDMARK_INDEX.RIGHT_EYE_OUTER] = { x: 0.65, y: 0.40, z: 0 };
  // Nose tip: exactly centered horizontally x: 0.50, y: 0.50
  landmarks[LANDMARK_INDEX.NOSE_TIP] = { x: 0.50, y: 0.50, z: 0 };
  // Forehead: x: 0.50, y: 0.20
  landmarks[LANDMARK_INDEX.FOREHEAD] = { x: 0.50, y: 0.20, z: 0 };
  // Chin: x: 0.50, y: 0.80
  landmarks[LANDMARK_INDEX.CHIN] = { x: 0.50, y: 0.80, z: 0 };

  // Iris centers (centered in eye)
  landmarks[LANDMARK_INDEX.LEFT_IRIS] = { x: 0.385, y: 0.40, z: 0 };
  landmarks[LANDMARK_INDEX.RIGHT_IRIS] = { x: 0.615, y: 0.40, z: 0 };

  // Apply overrides
  for (const [idxStr, pt] of Object.entries(overrides)) {
    const idx = Number(idxStr);
    landmarks[idx] = pt!;
  }

  return landmarks;
}

describe('faceAttentionEstimator', () => {
  describe('Input validation & missing data', () => {
    it('should return hasFace: false for null or undefined landmarks', () => {
      const resNull = estimateAttentionFromLandmarks(null);
      expect(resNull.hasFace).toBe(false);
      expect(resNull.isLookingTowardScreen).toBeNull();
      expect(resNull.direction).toBe('UNKNOWN');

      const resUndef = estimateAttentionFromLandmarks(undefined);
      expect(resUndef.hasFace).toBe(false);
      expect(resUndef.isLookingTowardScreen).toBeNull();
    });

    it('should return hasFace: false for empty or insufficient landmarks (< 33 points)', () => {
      const resEmpty = estimateAttentionFromLandmarks([]);
      expect(resEmpty.hasFace).toBe(false);
      expect(resEmpty.isLookingTowardScreen).toBeNull();

      const resFew = estimateAttentionFromLandmarks(Array(10).fill({ x: 0.5, y: 0.5 }));
      expect(resFew.hasFace).toBe(false);
    });

    it('should return direction: UNKNOWN if face is too small or eye distance < 0.04', () => {
      const tinyFace = createMockLandmarks({
        [LANDMARK_INDEX.LEFT_EYE_OUTER]: { x: 0.50, y: 0.40 },
        [LANDMARK_INDEX.RIGHT_EYE_OUTER]: { x: 0.51, y: 0.40 }, // eye distance = 0.01 (< 0.04)
      });
      const res = estimateAttentionFromLandmarks(tinyFace);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBeNull();
      expect(res.direction).toBe('UNKNOWN');
    });
  });

  describe('Head Orientation & Screen Attention Determination', () => {
    it('should determine isLookingTowardScreen: true when face is facing the screen', () => {
      // eyeMidX = (0.35 + 0.65) / 2 = 0.50, noseTip.x = 0.50 -> yawRatio = 0
      // eyeMidY = 0.40, faceHeight = 0.60, noseTip.y = 0.50 -> pitchRatio = 0.10 / 0.60 = ~0.166...
      // Let's ensure pitchRatio falls in [0.20, 0.46]: noseTip.y = 0.58 -> verticalOffset = 0.18 / 0.60 = 0.30
      const centered = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.50, y: 0.58 },
      });

      const res = estimateAttentionFromLandmarks(centered);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(true);
      expect(res.direction).toBe('CENTER');
    });

    it('should detect looking away when head is turned significantly to the left', () => {
      // Shift nose tip far to the left: x: 0.38 (eyeMidX = 0.50, eyeDist = 0.30, halfDist = 0.15)
      // yawRatio = (0.38 - 0.50) / 0.15 = -0.80 (< -0.52)
      const turnedLeft = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.38, y: 0.58 },
      });

      const res = estimateAttentionFromLandmarks(turnedLeft);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(false);
      expect(res.direction).toBe('LEFT');
    });

    it('should detect looking away when head is turned significantly to the right', () => {
      // Shift nose tip far to the right: x: 0.62
      // yawRatio = (0.62 - 0.50) / 0.15 = +0.80 (> +0.52)
      const turnedRight = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.62, y: 0.58 },
      });

      const res = estimateAttentionFromLandmarks(turnedRight);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(false);
      expect(res.direction).toBe('RIGHT');
    });

    it('should detect looking away when head is tilted up', () => {
      // Nose tip elevated: noseTip.y = 0.44 -> verticalOffset = 0.04 / 0.60 = 0.067 (< 0.13)
      const tiltedUp = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.50, y: 0.44 },
      });

      const res = estimateAttentionFromLandmarks(tiltedUp);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(false);
      expect(res.direction).toBe('UP');
    });

    it('should detect looking away when head is tilted down', () => {
      // Nose tip depressed: noseTip.y = 0.75 -> verticalOffset = 0.35 / 0.60 = 0.583 (> 0.56)
      const tiltedDown = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.50, y: 0.75 },
      });

      const res = estimateAttentionFromLandmarks(tiltedDown);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(false);
      expect(res.direction).toBe('DOWN');
    });

    it('should report indeterminate (isLookingTowardScreen: null) in boundary zone without guessing', () => {
      // Boundary yaw: offset = 0.065 -> yawRatio = 0.065 / 0.15 = 0.433 (between 0.35 and 0.52)
      const boundary = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.565, y: 0.58 },
      });

      const res = estimateAttentionFromLandmarks(boundary);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBeNull();
      expect(res.direction).toBe('UNKNOWN');
    });

    it('should detect diverted eyes when irises are shifted extreme sideways even if head is forward', () => {
      // Head centered, but left iris shifted far to the left
      const divertedEyes = createMockLandmarks({
        [LANDMARK_INDEX.NOSE_TIP]: { x: 0.50, y: 0.58 },
        // Left eye inner: 0.42, outer: 0.35. Span = 0.07. Left iris at 0.352 (ratio = 0.02 / 0.07 = 0.28)
        [LANDMARK_INDEX.LEFT_IRIS]: { x: 0.352, y: 0.40 },
      });

      const res = estimateAttentionFromLandmarks(divertedEyes);
      expect(res.hasFace).toBe(true);
      expect(res.isLookingTowardScreen).toBe(false);
    });
  });
});
