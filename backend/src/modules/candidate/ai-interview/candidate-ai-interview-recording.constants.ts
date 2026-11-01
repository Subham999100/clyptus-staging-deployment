// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording Constants
// Milestones 3A, 3B, 3C Configuration & Enums
// ============================================================

export const DEFAULT_RECORDING_RETENTION_DAYS = 90;
export const DEFAULT_MAX_RECORDING_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB
export const DEFAULT_RECORDING_UPLOAD_TTL_SECONDS = 900; // 15 minutes
export const DEFAULT_RECORDING_PLAYBACK_TTL_SECONDS = 3600; // 1 hour
export const CURRENT_RECORDING_CONSENT_VERSION = 'v1.0';

export const DEFAULT_CLEANUP_BATCH_SIZE = 50;
export const DEFAULT_ABANDONED_GRACE_PERIOD_MINUTES = 120; // 2 hours grace period before cleaning abandoned uploads
export const DEFAULT_COMPLETION_GRACE_PERIOD_SECONDS = 7200; // 2 hours grace window for post-upload completion
export const CLEANUP_ADVISORY_LOCK_ID = 88237194; // Stable 32-bit integer for PostgreSQL advisory lock coordination (legacy)
export const CLEANUP_LEASE_KEY = 'ai_interview_recording_maintenance';
export const DEFAULT_CLEANUP_LEASE_DURATION_SECONDS = 900; // 15 minutes bounded lease duration

export const ALLOWED_RECORDING_MIME_TYPES = [
  'video/webm',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/mp4',
  'video/mp4;codecs=avc1,mp4a',
  'video/ogg',
] as const;

export type AllowedRecordingMimeType = (typeof ALLOWED_RECORDING_MIME_TYPES)[number];

/** Exact allow-list of base media types (parameters such as ;codecs=... are stripped before lookup). */
export const ALLOWED_RECORDING_BASE_MIME_TYPES: ReadonlySet<string> = new Set([
  'video/webm',
  'video/mp4',
  'video/ogg',
]);

export const MIN_RECORDING_SIZE_BYTES = 1024; // anything smaller cannot be a real recording

const MIME_PARAMS_PATTERN = /^(;\s*[a-z0-9_-]+=("[a-z0-9.,_ -]*"|[a-z0-9.,_-]+))*$/;

/**
 * Normalises a declared recording MIME type. Returns the lower-cased base type and the
 * sanitised full value (safe to sign as a Content-Type header), or null when the base type
 * is not in the exact allow-list or the parameters are malformed.
 */
export function normalizeRecordingMimeType(raw: string | undefined | null): { base: string; full: string } | null {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return null;
  const semi = value.indexOf(';');
  const base = (semi === -1 ? value : value.slice(0, semi)).trim();
  const params = semi === -1 ? '' : value.slice(semi).replace(/\s+/g, ' ').trim();
  if (!ALLOWED_RECORDING_BASE_MIME_TYPES.has(base)) return null;
  if (params && !MIME_PARAMS_PATTERN.test(params)) return null;
  return { base, full: `${base}${params}` };
}

/** Container signature check on the first bytes of an uploaded object. */
export function matchesRecordingSignature(baseMime: string, head: Buffer): boolean {
  if (baseMime === 'video/webm') {
    return head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  }
  if (baseMime === 'video/mp4') {
    return head.length >= 8 && head.subarray(4, 8).toString('latin1') === 'ftyp';
  }
  if (baseMime === 'video/ogg') {
    return head.length >= 4 && head.subarray(0, 4).toString('latin1') === 'OggS';
  }
  return false;
}
