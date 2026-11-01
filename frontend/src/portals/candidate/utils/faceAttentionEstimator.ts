// ============================================================
// Clyptus Job Portal - Candidate Portal
// Face & Screen Attention Estimator (Milestone 4A.5)
// Pure heuristic calculation from MediaPipe 3D face landmarks
// All computations occur in-memory locally in the user's browser.
// Biometric data, coordinates, and frames are NEVER persisted or transmitted.
// ============================================================

export interface FaceLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export type AttentionDirection = 'CENTER' | 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' | 'UNKNOWN';

export interface AttentionEstimateResult {
  hasFace: boolean;
  isLookingTowardScreen: boolean | null;
  direction: AttentionDirection;
  yawRatio: number | null;
  pitchRatio: number | null;
}

/**
 * MediaPipe Face Mesh canonical landmark indices:
 * 1: Nose tip
 * 33: Left eye outer corner
 * 133: Left eye inner corner
 * 263: Right eye outer corner
 * 362: Right eye inner corner
 * 10: Forehead / top of face
 * 152: Chin
 * 468: Left iris center (when iris tracking is enabled)
 * 473: Right iris center (when iris tracking is enabled)
 */
export const LANDMARK_INDEX = {
  NOSE_TIP: 1,
  LEFT_EYE_OUTER: 33,
  LEFT_EYE_INNER: 133,
  RIGHT_EYE_OUTER: 263,
  RIGHT_EYE_INNER: 362,
  FOREHEAD: 10,
  CHIN: 152,
  LEFT_IRIS: 468,
  RIGHT_IRIS: 473,
} as const;

/**
 * Evaluates head orientation and gaze direction from 3D normalized face landmarks.
 *
 * Capabilities:
 * - Uses head pose geometry (horizontal yaw displacement and vertical pitch displacement).
 * - Incorporates iris positioning if 478-landmark iris points are available.
 * - Distinguishes confident screen orientation from looking away and indeterminate positions.
 *
 * Limitations:
 * - This is an approximate visual heuristic, NOT a proctoring or anti-cheat measure.
 * - Candidates with eyeglasses, natural asymmetric head postures, or multi-screen setups
 *   may legitimately exhibit deviated head angles while engaged.
 * - Under no circumstances should this heuristic be used for candidate scoring or rejection.
 */
export function estimateAttentionFromLandmarks(
  landmarks: FaceLandmarkPoint[] | null | undefined,
): AttentionEstimateResult {
  if (!landmarks || landmarks.length < 33) {
    return {
      hasFace: false,
      isLookingTowardScreen: null,
      direction: 'UNKNOWN',
      yawRatio: null,
      pitchRatio: null,
    };
  }

  const leftEye = landmarks[LANDMARK_INDEX.LEFT_EYE_OUTER];
  const rightEye = landmarks[LANDMARK_INDEX.RIGHT_EYE_OUTER];
  const noseTip = landmarks[LANDMARK_INDEX.NOSE_TIP];
  const chin = landmarks[LANDMARK_INDEX.CHIN];
  const forehead = landmarks[LANDMARK_INDEX.FOREHEAD];

  if (!leftEye || !rightEye || !noseTip || !chin || !forehead) {
    return {
      hasFace: true,
      isLookingTowardScreen: null,
      direction: 'UNKNOWN',
      yawRatio: null,
      pitchRatio: null,
    };
  }

  // 1. Horizontal Head Yaw Calculation
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeDistance = Math.abs(rightEye.x - leftEye.x);

  // Reject degenerate / extreme edge-of-frame faces where distance is too small to estimate
  if (eyeDistance < 0.04) {
    return {
      hasFace: true,
      isLookingTowardScreen: null,
      direction: 'UNKNOWN',
      yawRatio: null,
      pitchRatio: null,
    };
  }

  // Yaw ratio: offset of nose relative to eye midpoint normalized by half eye distance
  // When looking straight, ratio is close to 0 (-0.25 to +0.25).
  // When turned left/right, ratio exceeds +/- 0.45.
  const horizontalOffset = noseTip.x - eyeMidX;
  const yawRatio = horizontalOffset / (eyeDistance / 2);

  // 2. Vertical Head Pitch Calculation
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const faceHeight = Math.abs(chin.y - forehead.y);

  if (faceHeight < 0.06) {
    return {
      hasFace: true,
      isLookingTowardScreen: null,
      direction: 'UNKNOWN',
      yawRatio,
      pitchRatio: null,
    };
  }

  // Pitch ratio: nose tip distance from eye level relative to face height
  // Typically centered faces fall between 0.22 and 0.44.
  const verticalOffset = noseTip.y - eyeMidY;
  const pitchRatio = verticalOffset / faceHeight;

  // 3. Iris / Gaze Evaluation (if 478-landmark iris model is available)
  let isIrisDiverted = false;
  if (
    landmarks.length > LANDMARK_INDEX.RIGHT_IRIS &&
    landmarks[LANDMARK_INDEX.LEFT_IRIS] &&
    landmarks[LANDMARK_INDEX.RIGHT_IRIS]
  ) {
    const leftInner = landmarks[LANDMARK_INDEX.LEFT_EYE_INNER];
    const leftOuter = landmarks[LANDMARK_INDEX.LEFT_EYE_OUTER];
    const leftIris = landmarks[LANDMARK_INDEX.LEFT_IRIS];

    if (leftInner && leftOuter && leftIris) {
      const eyeSpan = Math.abs(leftInner.x - leftOuter.x);
      if (eyeSpan > 0.015) {
        const irisPos = (leftIris.x - Math.min(leftInner.x, leftOuter.x)) / eyeSpan;
        if (irisPos < 0.22 || irisPos > 0.78) {
          isIrisDiverted = true;
        }
      }
    }
  }

  // Thresholds for confident detection
  const YAW_CENTER_BOUND = 0.35;
  const YAW_AWAY_BOUND = 0.52;
  const PITCH_MIN_BOUND = 0.18;
  const PITCH_MAX_BOUND = 0.48;

  // Direction classification
  let direction: AttentionDirection = 'CENTER';

  if (yawRatio < -YAW_AWAY_BOUND) {
    direction = 'LEFT';
  } else if (yawRatio > YAW_AWAY_BOUND) {
    direction = 'RIGHT';
  } else if (pitchRatio < PITCH_MIN_BOUND - 0.05) {
    direction = 'UP';
  } else if (pitchRatio > PITCH_MAX_BOUND + 0.08) {
    direction = 'DOWN';
  } else if (
    Math.abs(yawRatio) <= YAW_CENTER_BOUND &&
    pitchRatio >= PITCH_MIN_BOUND &&
    pitchRatio <= PITCH_MAX_BOUND &&
    !isIrisDiverted
  ) {
    direction = 'CENTER';
  } else {
    direction = 'UNKNOWN';
  }

  // Looking toward screen decision: only when confident evidence exists
  let isLookingTowardScreen: boolean | null = null;

  if (direction === 'CENTER') {
    isLookingTowardScreen = true;
  } else if (direction !== 'UNKNOWN' || isIrisDiverted) {
    isLookingTowardScreen = false;
  } else {
    // Indeterminate / boundary zone: do not guess
    isLookingTowardScreen = null;
  }

  return {
    hasFace: true,
    isLookingTowardScreen,
    direction,
    yawRatio,
    pitchRatio,
  };
}
