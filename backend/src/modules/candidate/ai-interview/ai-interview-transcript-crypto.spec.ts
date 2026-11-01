import {
  decryptInterviewTranscript,
  encryptInterviewTranscript,
} from './ai-interview-transcript-crypto';

describe('AI interview transcript encryption', () => {
  const previousKey = process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  });

  afterAll(() => {
    if (previousKey === undefined) delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    else process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = previousKey;
  });

  it('encrypts transcripts at rest and decrypts them for final assessment', () => {
    const transcript = 'I led the migration and reduced deployment time.';
    const encrypted = encryptInterviewTranscript(transcript);

    expect(encrypted.ciphertext.toString('utf8')).not.toBe(transcript);
    expect(
      decryptInterviewTranscript(encrypted.ciphertext, encrypted.iv, encrypted.authTag),
    ).toBe(transcript);
  });

  it('rejects a key with the wrong size', () => {
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(16, 7).toString('base64');
    expect(() => encryptInterviewTranscript('private')).toThrow(/32-byte key/);
  });

  it('rejects missing and malformed key configuration', () => {
    delete process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY;
    expect(() => encryptInterviewTranscript('private')).toThrow(/not configured/);
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = `${Buffer.alloc(32, 7).toString('base64')}!`;
    expect(() => encryptInterviewTranscript('private')).toThrow(/32-byte key/);
  });

  it('rejects tampered ciphertext and a different configured key', () => {
    const encrypted = encryptInterviewTranscript('private answer');
    const tampered = Buffer.from(encrypted.ciphertext);
    tampered[0] ^= 1;
    expect(() => decryptInterviewTranscript(tampered, encrypted.iv, encrypted.authTag)).toThrow();
    process.env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString('base64');
    expect(() => decryptInterviewTranscript(encrypted.ciphertext, encrypted.iv, encrypted.authTag)).toThrow();
  });
});
