// ============================================================
// Clyptus Job Portal - Startup Environment Validation
// Hand-written (no extra deps). Never includes env VALUES in messages.
// ============================================================

export interface EnvValidationResult {
  errors: string[];
  warnings: string[];
}

export function isStrictEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
}

const PLACEHOLDER_RE = /replace-in-production|placeholder|changeme|change-me|your[-_]?secret|example/i;

const has = (env: NodeJS.ProcessEnv, key: string): boolean => Boolean(env[key] && env[key].trim());

/** Parses TRUST_PROXY: a non-negative integer hop count, or 'false'. Throws on anything else. */
export function parseTrustProxy(raw: string | undefined, strict: boolean): number | false {
  const value = raw?.trim();
  if (!value) {
    if (strict) throw new Error('TRUST_PROXY must be set explicitly (number of proxy hops, or "false")');
    return false;
  }
  if (value.toLowerCase() === 'false') return false;
  if (/^\d+$/.test(value)) {
    const hops = parseInt(value, 10);
    return hops === 0 ? false : hops;
  }
  throw new Error('TRUST_PROXY must be a non-negative integer (number of proxy hops) or "false"');
}

export function isValidTranscriptKey(value: string): boolean {
  const key = Buffer.from(value, 'base64');
  return key.length === 32 && key.toString('base64') === value;
}

export function validateEnv(env: NodeJS.ProcessEnv = process.env): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const strict = isStrictEnv(env);
  const problems = strict ? errors : warnings;

  const required = (key: string, why?: string) => {
    if (!has(env, key)) problems.push(`${key} is required${why ? ` (${why})` : ''}`);
  };

  // --- Core (always required in production/staging) ---
  required('DATABASE_URL');
  if (!has(env, 'JWT_SECRET')) {
    problems.push('JWT_SECRET is required');
  } else if (env.JWT_SECRET.length < 32 || PLACEHOLDER_RE.test(env.JWT_SECRET)) {
    problems.push('JWT_SECRET must be at least 32 characters and not a placeholder');
  }
  if (!has(env, 'UPLOAD_SIGNING_SECRET')) {
    problems.push('UPLOAD_SIGNING_SECRET is required (dedicated secret, must differ from JWT_SECRET)');
  } else {
    if (env.UPLOAD_SIGNING_SECRET.length < 32 || PLACEHOLDER_RE.test(env.UPLOAD_SIGNING_SECRET)) {
      problems.push('UPLOAD_SIGNING_SECRET must be at least 32 characters and not a placeholder');
    }
    if (env.UPLOAD_SIGNING_SECRET === env.JWT_SECRET) {
      problems.push('UPLOAD_SIGNING_SECRET must differ from JWT_SECRET');
    }
  }
  if (strict) {
    required('CORS_ORIGIN');
    if (!has(env, 'TRUST_PROXY')) {
      errors.push('TRUST_PROXY is required (number of proxy hops, or "false")');
    } else {
      try {
        parseTrustProxy(env.TRUST_PROXY, true);
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
  }
  if (!has(env, 'AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY')) {
    problems.push('AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY is required (base64-encoded 32-byte key)');
  } else if (!isValidTranscriptKey(env.AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY.trim())) {
    problems.push('AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }

  // --- Conditional groups (enforced only in production/staging) ---
  if (strict) {
    const provider = (env.STORAGE_PROVIDER || '').trim().toLowerCase();
    if (provider === 'r2' || provider === 's3') {
      for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_ENDPOINT']) {
        required(k, `STORAGE_PROVIDER=${provider}`);
      }
    }
    const emailOn = (env.EMAIL_ENABLED || '').trim().toLowerCase() === 'true' || has(env, 'SMTP_HOST');
    if (emailOn) {
      for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM']) {
        required(k, 'email is enabled');
      }
    }
    if (has(env, 'RAZORPAY_KEY_ID')) required('RAZORPAY_WEBHOOK_SECRET', 'RAZORPAY_KEY_ID is set');
    if (!has(env, 'GEMINI_API_KEY')) warnings.push('GEMINI_API_KEY is not set; AI features will be unavailable');
  }

  // --- Optional numeric sanity ---
  for (const k of ['DB_POOL_SIZE', 'DB_POOL_TIMEOUT']) {
    if (has(env, k) && !/^[1-9]\d*$/.test(env[k].trim())) problems.push(`${k} must be a positive integer`);
  }

  return { errors, warnings };
}

/** Throws a single aggregated error naming variables (never values) when invalid in production/staging. */
export function assertValidEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const { errors, warnings } = validateEnv(env);
  if (errors.length > 0) {
    throw new Error(
      `FATAL: invalid environment configuration:\n - ${errors.join('\n - ')}`,
    );
  }
  return warnings;
}
