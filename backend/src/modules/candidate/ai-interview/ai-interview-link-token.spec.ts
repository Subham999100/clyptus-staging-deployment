import { generateInterviewLinkToken, hashInterviewLinkToken, isWellFormedInterviewLinkToken } from './ai-interview-link-token';

describe('AI interview link tokens', () => {
  it('generates distinct URL-safe 256-bit tokens', () => {
    const first = generateInterviewLinkToken();
    const second = generateInterviewLinkToken();

    expect(isWellFormedInterviewLinkToken(first)).toBe(true);
    expect(isWellFormedInterviewLinkToken(second)).toBe(true);
    expect(first).not.toBe(second);
    expect(hashInterviewLinkToken(first)).not.toBe(first);
  });

  it('rejects malformed tokens', () => {
    expect(isWellFormedInterviewLinkToken('')).toBe(false);
    expect(isWellFormedInterviewLinkToken('a'.repeat(42))).toBe(false);
    expect(isWellFormedInterviewLinkToken('a'.repeat(42) + '!')).toBe(false);
  });
});
