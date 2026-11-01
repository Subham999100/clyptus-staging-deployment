// ============================================================
// Clyptus Job Portal - Cloudflare R2 Candidate Video Configuration
// Strictly validated backend configuration for private media bucket.
// ============================================================

export interface R2Config {
  isConfigured: boolean;
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucketName: string;
  endpoint?: string;
  playbackUrlTtlSeconds: number;
}

export const DEFAULT_R2_BUCKET = 'clyptus-candidate-media';
export const DEFAULT_R2_PLAYBACK_TTL_SECONDS = 900; // 15 minutes
export const MAX_R2_PLAYBACK_TTL_SECONDS = 86400; // 24 hours maximum
export const MIN_R2_PLAYBACK_TTL_SECONDS = 1;

/**
 * Checks whether Cloudflare R2 has been explicitly enabled or configured in environment.
 */
export function isR2Configured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.R2_ACCOUNT_ID ||
      env.R2_ACCESS_KEY_ID ||
      env.R2_SECRET_ACCESS_KEY ||
      env.R2_ENDPOINT ||
      (env.STORAGE_PROVIDER && env.STORAGE_PROVIDER.toLowerCase() === 'r2') ||
      (env.ENABLE_R2_VIDEO_STORAGE && env.ENABLE_R2_VIDEO_STORAGE.toLowerCase() === 'true'),
  );
}

/**
 * Validates and loads Cloudflare R2 configuration.
 * If R2 is enabled/configured, credentials and endpoint configuration MUST be valid.
 * Fails clearly during startup with a descriptive error instead of silently falling back to local storage.
 */
export function loadR2Config(env: NodeJS.ProcessEnv = process.env): R2Config {
  const configured = isR2Configured(env);

  const bucketName = (env.R2_BUCKET_NAME || DEFAULT_R2_BUCKET).trim();
  const rawTtl = env.R2_PLAYBACK_URL_TTL_SECONDS;
  let playbackUrlTtlSeconds = DEFAULT_R2_PLAYBACK_TTL_SECONDS;

  if (rawTtl !== undefined && rawTtl !== '') {
    const parsed = parseInt(rawTtl, 10);
    if (
      isNaN(parsed) ||
      parsed < MIN_R2_PLAYBACK_TTL_SECONDS ||
      parsed > MAX_R2_PLAYBACK_TTL_SECONDS
    ) {
      throw new Error(
        `FATAL: Invalid R2_PLAYBACK_URL_TTL_SECONDS "${rawTtl}". Must be an integer between ${MIN_R2_PLAYBACK_TTL_SECONDS} and ${MAX_R2_PLAYBACK_TTL_SECONDS} seconds.`,
      );
    }
    playbackUrlTtlSeconds = parsed;
  }

  if (!configured) {
    return {
      isConfigured: false,
      bucketName,
      playbackUrlTtlSeconds,
    };
  }

  // R2 is enabled: validate required credentials
  const accountId = (env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();
  let endpoint = (env.R2_ENDPOINT || '').trim();

  if (!accessKeyId) {
    throw new Error(
      'FATAL: Cloudflare R2 is enabled, but R2_ACCESS_KEY_ID is missing or empty.',
    );
  }

  if (!secretAccessKey) {
    throw new Error(
      'FATAL: Cloudflare R2 is enabled, but R2_SECRET_ACCESS_KEY is missing or empty.',
    );
  }

  if (!accountId && !endpoint) {
    throw new Error(
      'FATAL: Cloudflare R2 is enabled, but neither R2_ACCOUNT_ID nor R2_ENDPOINT is configured.',
    );
  }

  if (!endpoint && accountId) {
    endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  }

  // Validate endpoint structure
  try {
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error('Endpoint must use http or https protocol');
    }
    // S3-compatible R2 endpoint must NOT have bucket name appended to the endpoint host or path
    if (url.pathname !== '/' && url.pathname.includes(bucketName)) {
      throw new Error(
        `FATAL: R2_ENDPOINT "${endpoint}" must not contain bucket name "${bucketName}". Pass the account-level endpoint.`,
      );
    }
  } catch (err: any) {
    throw new Error(
      `FATAL: Invalid Cloudflare R2 endpoint "${endpoint}": ${err.message}`,
    );
  }

  return {
    isConfigured: true,
    accountId: accountId || undefined,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpoint,
    playbackUrlTtlSeconds,
  };
}
