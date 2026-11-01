import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export interface EncryptedInterviewTranscript {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
}

export function validateInterviewTranscriptEncryptionKey(): Buffer {
  const configured = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY?.trim();
  if (!configured) {
    throw new Error('AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY is not configured');
  }

  const key = Buffer.from(configured, 'base64');
  if (key.length !== 32 || key.toString('base64') !== configured) {
    throw new Error('AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  return key;
}

export function encryptInterviewTranscript(value: string): EncryptedInterviewTranscript {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', validateInterviewTranscriptEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag() };
}

export function decryptInterviewTranscript(
  ciphertext: Buffer,
  iv: Buffer,
  authTag: Buffer,
): string {
  const decipher = createDecipheriv('aes-256-gcm', validateInterviewTranscriptEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
