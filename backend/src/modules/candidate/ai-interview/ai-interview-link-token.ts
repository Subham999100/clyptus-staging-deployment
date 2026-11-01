// ============================================================
// Clyptus Job Portal - AI Interview Campaign Links
// Token helpers: generation, lookup hashing, and encrypted storage for recruiter re-display.
// ============================================================

import { createHash, randomBytes } from 'crypto';
import { decryptInterviewTranscript, encryptInterviewTranscript } from './ai-interview-transcript-crypto';

const TOKEN_BYTES = 32;
/** base64url of 32 bytes: 43 URL-safe characters, 256 bits of entropy. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CIPHERTEXT_VERSION = 'v1';

export function generateInterviewLinkToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

export function isWellFormedInterviewLinkToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_PATTERN.test(token);
}

/** Lookup key stored in the database; the raw token is never stored in plaintext. */
export function hashInterviewLinkToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Encrypts the token (AES-256-GCM, existing AI interview encryption key) so a recruiter can copy an
 * unclaimed link again. Format: v1.<iv>.<authTag>.<ciphertext>, each base64url.
 */
export function encryptInterviewLinkToken(token: string): string {
  const { ciphertext, iv, authTag } = encryptInterviewTranscript(token);
  return [CIPHERTEXT_VERSION, iv, authTag, ciphertext].map((part) =>
    typeof part === 'string' ? part : part.toString('base64url'),
  ).join('.');
}

/** Returns null (never throws) when the value is missing, malformed, or cannot be authenticated. */
export function decryptInterviewLinkToken(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const [version, iv, authTag, ciphertext] = stored.split('.');
  if (version !== CIPHERTEXT_VERSION || !iv || !authTag || !ciphertext) return null;
  try {
    const token = decryptInterviewTranscript(
      Buffer.from(ciphertext, 'base64url'),
      Buffer.from(iv, 'base64url'),
      Buffer.from(authTag, 'base64url'),
    );
    return isWellFormedInterviewLinkToken(token) ? token : null;
  } catch {
    return null;
  }
}
