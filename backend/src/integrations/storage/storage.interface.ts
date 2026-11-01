// ============================================================
// Secure Storage Interface for Clyptus Platform
// Supports AWS S3, Cloudflare R2, and local filesystem abstraction
// ============================================================

export interface StorageObjectMetadata {
  contentType: string;
  contentLength: number;
  metadata?: Record<string, string>;
}

export interface PutObjectOptions {
  key: string;
  buffer: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface GetObjectResult {
  buffer: Buffer;
  contentType: string;
  contentLength: number;
}

export interface IStorageProvider {
  putObject(options: PutObjectOptions): Promise<void>;
  getObject(key: string): Promise<GetObjectResult>;
  deleteObject(key: string): Promise<boolean>;
  objectExists(key: string): Promise<boolean>;
  /**
   * Optional: short-lived signed GET URL for a private object. Providers that cannot sign
   * (local disk) omit it; ttlSeconds is clamped to [1, MAX_SIGNED_URL_TTL_SECONDS].
   */
  getSignedDownloadUrl?(key: string, ttlSeconds?: number): Promise<string>;
}

export const DEFAULT_SIGNED_URL_TTL_SECONDS = 300;
export const MAX_SIGNED_URL_TTL_SECONDS = 3600;
