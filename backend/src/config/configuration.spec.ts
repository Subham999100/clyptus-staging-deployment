// ============================================================
// Clyptus Job Portal - Configuration Validation Spec
// ============================================================

import configuration from './configuration';

const validProdEnv = (): Record<string, string> => ({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://u:p@db:5432/app',
  JWT_SECRET: 'a_very_secure_and_random_production_jwt_secret_key_12345',
  UPLOAD_SIGNING_SECRET: 'another_distinct_random_upload_signing_secret_abcdef',
  CORS_ORIGIN: 'https://app.example.org',
  TRUST_PROXY: '1',
  AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
});

describe('Configuration Loader', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should throw fatal error in production if JWT_SECRET is missing', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;

    expect(() => configuration()).toThrow('FATAL: JWT_SECRET must be securely configured');
  });

  it('should throw fatal error in production if JWT_SECRET is shorter than 32 chars', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'short_secret';

    expect(() => configuration()).toThrow('FATAL: JWT_SECRET must be securely configured');
  });

  it('should throw fatal error in production if JWT_SECRET contains replace-in-production placeholder', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'my-long-key-replace-in-production-placeholder-12345';

    expect(() => configuration()).toThrow('FATAL: JWT_SECRET must be securely configured');
  });

  it('should succeed in production with valid strong JWT_SECRET', () => {
    process.env = { ...originalEnv, ...validProdEnv() };

    const config = configuration();
    expect(config.jwt.secret).toBe('a_very_secure_and_random_production_jwt_secret_key_12345');
    expect(config.nodeEnv).toBe('production');
  });

  it('should load environment variables in development mode', () => {
    process.env.NODE_ENV = 'development';
    process.env.JWT_SECRET = 'dev_test_secret_key_12345';

    const config = configuration();
    expect(config.jwt.secret).toBe('dev_test_secret_key_12345');
    expect(config.nodeEnv).toBe('development');
  });

  describe('startup env validation (SEC-07)', () => {
    const load = (overrides: Record<string, string | undefined>) => {
      process.env = { ...originalEnv, ...validProdEnv() } as any;
      for (const [k, v] of Object.entries(overrides)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      return configuration();
    };

    it.each([
      'DATABASE_URL',
      'CORS_ORIGIN',
      'TRUST_PROXY',
      'UPLOAD_SIGNING_SECRET',
      'AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY',
    ])('fails in production when %s is missing and names it', (key) => {
      expect(() => load({ [key]: undefined })).toThrow(key);
    });

    it('also enforces the same rules in staging', () => {
      expect(() => load({ NODE_ENV: 'staging', TRUST_PROXY: undefined })).toThrow('TRUST_PROXY');
    });

    it('rejects an invalid transcript key format and invalid TRUST_PROXY', () => {
      expect(() => load({ AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY: 'not-base64-32' })).toThrow(
        'AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY',
      );
      expect(() => load({ TRUST_PROXY: 'true' })).toThrow('TRUST_PROXY');
    });

    it('rejects UPLOAD_SIGNING_SECRET equal to JWT_SECRET or short', () => {
      expect(() => load({ UPLOAD_SIGNING_SECRET: validProdEnv().JWT_SECRET })).toThrow('UPLOAD_SIGNING_SECRET');
      expect(() => load({ UPLOAD_SIGNING_SECRET: 'short' })).toThrow('UPLOAD_SIGNING_SECRET');
    });

    it('requires R2_* vars when STORAGE_PROVIDER is r2 or s3', () => {
      expect(() => load({ STORAGE_PROVIDER: 'r2' })).toThrow('R2_ACCOUNT_ID');
      expect(() => load({ STORAGE_PROVIDER: 's3' })).toThrow('R2_BUCKET_NAME');
    });

    it('requires SMTP_* when email enabled and webhook secret when Razorpay configured', () => {
      expect(() => load({ EMAIL_ENABLED: 'true' })).toThrow('SMTP_PASSWORD');
      expect(() => load({ SMTP_HOST: 'smtp.example.org' })).toThrow('EMAIL_FROM');
      expect(() => load({ RAZORPAY_KEY_ID: 'rzp_live_x' })).toThrow('RAZORPAY_WEBHOOK_SECRET');
    });

    it('never includes secret values in the error message', () => {
      let message = '';
      try {
        load({ UPLOAD_SIGNING_SECRET: 'short-but-secret-value', DATABASE_URL: undefined });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toContain('DATABASE_URL');
      expect(message).not.toContain('short-but-secret-value');
    });

    it('parses TRUST_PROXY hops and defaults to false in development', () => {
      expect(load({ TRUST_PROXY: '2' }).trustProxy).toBe(2);
      expect(load({ TRUST_PROXY: 'false' }).trustProxy).toBe(false);
      process.env = { ...originalEnv, NODE_ENV: 'development' } as any;
      delete process.env.TRUST_PROXY;
      expect(configuration().trustProxy).toBe(false);
    });

    it('only warns (does not throw) in development with nothing configured', () => {
      process.env = { NODE_ENV: 'development' } as any;
      expect(() => configuration()).not.toThrow();
    });
  });
});
