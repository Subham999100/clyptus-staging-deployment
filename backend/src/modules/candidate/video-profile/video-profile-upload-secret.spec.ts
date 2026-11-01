import { VideoProfileService } from './video-profile.service';

describe('VideoProfileService upload signing secret', () => {
  const originalEnv = process.env;
  const make = (cfg?: Record<string, string>) =>
    new VideoProfileService({} as any, {} as any, {} as any, cfg ? ({ get: (k: string) => cfg[k] } as any) : undefined);

  beforeEach(() => {
    process.env = { ...originalEnv };
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it('throws clearly outside tests when UPLOAD_SIGNING_SECRET is absent (no JWT/hardcoded fallback)', () => {
    process.env.NODE_ENV = 'development';
    process.env.JWT_SECRET = 'j'.repeat(40);
    delete process.env.UPLOAD_SIGNING_SECRET;
    expect(() => make().generateUploadAuthorization('cand', 'key')).toThrow('UPLOAD_SIGNING_SECRET is not configured');
  });

  it('signs and verifies with a configured UPLOAD_SIGNING_SECRET and rejects a different secret', () => {
    process.env.NODE_ENV = 'production';
    const a = make({ UPLOAD_SIGNING_SECRET: 's'.repeat(40) });
    const id = a.generateUploadAuthorization('cand', 'key');
    expect(() => a.verifyUploadAuthorization('cand', 'key', id)).not.toThrow();
    const b = make({ UPLOAD_SIGNING_SECRET: 't'.repeat(40) });
    expect(() => b.verifyUploadAuthorization('cand', 'key', id)).toThrow();
  });
});
