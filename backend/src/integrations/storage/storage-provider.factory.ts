// ============================================================
// Explicit storage provider selection (STO-01)
//   STORAGE_PROVIDER = local | r2 | s3
//   * unset: local, but only when NODE_ENV is not production/staging
//   * production/staging + local: refused unless ALLOW_LOCAL_STORAGE=true
//   * r2 / s3 with missing config: throws with variable NAMES only (never values)
// ============================================================

import { IStorageProvider } from './storage.interface';
import { LocalStorageProvider } from './local-storage.provider';
import { S3StorageProvider } from './s3-storage.provider';

export type StorageProviderType = 'local' | 'r2' | 's3';

export interface StorageSelection {
  type: StorageProviderType;
  provider: IStorageProvider;
  bucket?: string;
}

type Env = Record<string, string | undefined>;

function isStrictEnv(env: Env): boolean {
  const n = (env.NODE_ENV || '').toLowerCase();
  return n === 'production' || n === 'staging';
}

function requireVars(env: Env, names: string[], label: string): void {
  const missing = names.filter((n) => !(env[n] || '').trim());
  if (missing.length) {
    throw new Error(`FATAL: STORAGE_PROVIDER=${label} requires missing environment variable(s): ${missing.join(', ')}`);
  }
}

export function resolveStorageProviderType(env: Env): StorageProviderType {
  const raw = (env.STORAGE_PROVIDER || '').trim().toLowerCase();
  if (!raw) {
    if (isStrictEnv(env) && (env.ALLOW_LOCAL_STORAGE || '').toLowerCase() !== 'true') {
      throw new Error(
        'FATAL: STORAGE_PROVIDER must be set to r2 or s3 in production/staging (or set ALLOW_LOCAL_STORAGE=true to explicitly accept ephemeral local disk).',
      );
    }
    return 'local';
  }
  if (raw !== 'local' && raw !== 'r2' && raw !== 's3') {
    throw new Error(`FATAL: Unsupported STORAGE_PROVIDER "${raw.slice(0, 20)}". Use local, r2 or s3.`);
  }
  if (raw === 'local' && isStrictEnv(env) && (env.ALLOW_LOCAL_STORAGE || '').toLowerCase() !== 'true') {
    throw new Error(
      'FATAL: STORAGE_PROVIDER=local is refused in production/staging (files would be lost on rebuild and invisible to other instances). Set ALLOW_LOCAL_STORAGE=true to override.',
    );
  }
  return raw;
}

export function createStorageProvider(env: Env = process.env): StorageSelection {
  const type = resolveStorageProviderType(env);

  if (type === 'local') {
    return { type, provider: new LocalStorageProvider(env.STORAGE_LOCAL_DIR || undefined) };
  }

  if (type === 'r2') {
    requireVars(env, ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'], 'r2');
    if (!(env.R2_ENDPOINT || '').trim() && !(env.R2_ACCOUNT_ID || '').trim()) {
      throw new Error('FATAL: STORAGE_PROVIDER=r2 requires R2_ENDPOINT or R2_ACCOUNT_ID');
    }
    const endpoint = (env.R2_ENDPOINT || '').trim() || `https://${env.R2_ACCOUNT_ID!.trim()}.r2.cloudflarestorage.com`;
    const bucket = env.R2_BUCKET_NAME!.trim();
    return {
      type,
      bucket,
      provider: new S3StorageProvider({
        bucket,
        region: 'auto',
        endpoint,
        accessKeyId: env.R2_ACCESS_KEY_ID!.trim(),
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!.trim(),
      }),
    };
  }

  // s3 (AWS or any S3-compatible endpoint such as MinIO)
  requireVars(env, ['STORAGE_BUCKET', 'STORAGE_REGION', 'STORAGE_ACCESS_KEY', 'STORAGE_SECRET_KEY'], 's3');
  const endpoint = (env.STORAGE_ENDPOINT || '').trim() || undefined;
  const bucket = env.STORAGE_BUCKET!.trim();
  return {
    type,
    bucket,
    provider: new S3StorageProvider({
      bucket,
      region: env.STORAGE_REGION!.trim(),
      endpoint,
      forcePathStyle: !!endpoint,
      accessKeyId: env.STORAGE_ACCESS_KEY!.trim(),
      secretAccessKey: env.STORAGE_SECRET_KEY!.trim(),
    }),
  };
}
