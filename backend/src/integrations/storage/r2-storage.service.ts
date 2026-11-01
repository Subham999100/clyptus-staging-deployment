// ============================================================
// Clyptus Job Portal - Cloudflare R2 Storage Adapter
// Dedicated private media adapter for Candidate Self-Introduction Videos & Thumbnails
// Using official AWS SDK S3 client (@aws-sdk/client-s3 & @aws-sdk/s3-request-presigner)
// ============================================================

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as crypto from 'crypto';
import { loadR2Config, R2Config } from '../../config/r2.config';

export interface R2UploadOptions {
  key: string;
  buffer: Buffer;
  contentType?: string;
  metadata?: Record<string, string>;
}

export interface R2CorsRule {
  allowedOrigins: string[];
  allowedMethods: string[];
  allowedHeaders: string[];
  exposeHeaders: string[];
  maxAgeSeconds: number;
}

@Injectable()
export class R2StorageService {
  private readonly logger = new Logger(R2StorageService.name);
  private readonly config: R2Config;
  private readonly s3Client?: S3Client;

  constructor() {
    this.config = loadR2Config(process.env);

    if (this.config.isConfigured) {
      this.logger.log(
        `Cloudflare R2 Adapter initialized for bucket [${this.config.bucketName}] via endpoint [${this.config.endpoint}] (Default TTL: ${this.config.playbackUrlTtlSeconds}s)`,
      );

      this.s3Client = new S3Client({
        region: 'auto',
        endpoint: this.config.endpoint,
        credentials: {
          accessKeyId: this.config.accessKeyId!,
          secretAccessKey: this.config.secretAccessKey!,
        },
      });
    } else {
      this.logger.log(
        'Cloudflare R2 is not configured. VideoProfileService operating in local vault compatibility mode.',
      );
    }
  }

  /**
   * Returns whether R2 storage is actively configured and available.
   */
  isConfigured(): boolean {
    return this.config.isConfigured && !!this.s3Client;
  }

  get bucketName(): string {
    return this.config.bucketName;
  }

  get ttlSeconds(): number {
    return this.config.playbackUrlTtlSeconds;
  }

  get endpoint(): string | undefined {
    return this.config.endpoint;
  }

  /**
   * Generates a unique, non-guessable object key for a candidate video.
   * Format: candidates/{candidateProfileId}/video-{uuid}{ext}
   */
  generateVideoKey(candidateProfileId: string, ext: string = '.mp4'): string {
    if (!candidateProfileId) {
      throw new BadRequestException('Candidate profile identifier is required for video key generation');
    }
    const safeId = candidateProfileId.replace(/[^a-zA-Z0-9_-]/g, '');
    const uuid = crypto.randomUUID();
    const cleanExt = ext ? (ext.startsWith('.') ? ext : `.${ext}`) : '.mp4';
    return `candidates/${safeId}/video-${uuid}${cleanExt}`;
  }

  /**
   * Generates a unique, non-guessable object key for a candidate video thumbnail.
   * Format: candidates/{candidateProfileId}/thumb-{uuid}.jpg
   */
  generateThumbnailKey(candidateProfileId: string): string {
    if (!candidateProfileId) {
      throw new BadRequestException('Candidate profile identifier is required for thumbnail key generation');
    }
    const safeId = candidateProfileId.replace(/[^a-zA-Z0-9_-]/g, '');
    const uuid = crypto.randomUUID();
    return `candidates/${safeId}/thumb-${uuid}.jpg`;
  }

  /**
   * Validates an object key to prevent traversal attacks or arbitrary bucket access.
   */
  validateObjectKey(key: string): void {
    if (!key || typeof key !== 'string') {
      throw new BadRequestException('Storage key is required');
    }
    if (key.includes('..') || key.startsWith('/') || key.startsWith('\\')) {
      throw new BadRequestException('Invalid storage key: path traversal detected');
    }
    if (!/^[a-zA-Z0-9_\-./]+$/.test(key)) {
      throw new BadRequestException('Invalid storage key characters');
    }
  }

  /**
   * Generates a short-lived presigned PUT URL for direct browser-to-R2 upload.
   * Narrowly scoped to the specific key, content type, and expiration window.
   */
  async getPresignedUploadUrl(
    key: string,
    contentType: string,
    ttlSeconds = 900,
    contentLength?: number,
  ): Promise<string> {
    this.assertConfigured();
    this.validateObjectKey(key);

    const expiresIn = ttlSeconds > 0 ? ttlSeconds : 900;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
      ...(contentLength && contentLength > 0 ? { ContentLength: contentLength } : {}),
    });

    try {
      const url = await getSignedUrl(this.s3Client!, command, { expiresIn });
      return url;
    } catch (err: any) {
      this.logger.error(`Failed to generate presigned upload URL for key [${key}]: ${err.message}`);
      throw new InternalServerErrorException(`Failed to generate presigned upload URL: ${err.message}`);
    }
  }

  /**
   * Inspects object metadata directly in R2 without downloading the full body.
   * Used to verify upload existence, content length, and MIME type.
   */
  async headObject(key: string): Promise<{
    contentLength: number;
    contentType?: string;
    eTag?: string;
    metadata?: Record<string, string>;
  }> {
    this.assertConfigured();
    this.validateObjectKey(key);

    const command = new HeadObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    try {
      const res = await this.s3Client!.send(command);
      return {
        contentLength: res.ContentLength ?? 0,
        contentType: res.ContentType,
        eTag: res.ETag,
        metadata: res.Metadata,
      };
    } catch (err: any) {
      if (
        err.name === 'NotFound' ||
        err.name === 'NoSuchKey' ||
        err.$metadata?.httpStatusCode === 404
      ) {
        throw new NotFoundException(`Object [${key}] was not found in Cloudflare R2 storage`);
      }
      this.logger.error(`Failed to query head for R2 object [${key}]: ${err.message}`);
      throw new InternalServerErrorException(`Cloudflare R2 metadata lookup failed: ${err.message}`);
    }
  }

  /**
   * Uploads candidate video to the private R2 bucket.
   */
  async uploadVideo(options: R2UploadOptions): Promise<{ key: string; bucket: string }> {
    return this.putObject(options, options.contentType || 'video/mp4');
  }

  /**
   * Uploads generated thumbnail to the private R2 bucket.
   */
  async uploadThumbnail(options: R2UploadOptions): Promise<{ key: string; bucket: string }> {
    return this.putObject(options, 'image/jpeg');
  }

  /**
   * Puts an object into the private R2 bucket.
   */
  async putObject(
    options: R2UploadOptions,
    defaultContentType = 'application/octet-stream',
  ): Promise<{ key: string; bucket: string }> {
    this.assertConfigured();
    this.validateObjectKey(options.key);

    const contentType = options.contentType || defaultContentType;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: options.key,
      Body: options.buffer,
      ContentType: contentType,
      Metadata: options.metadata,
    });

    try {
      await this.s3Client!.send(command);
      this.logger.debug(
        `Uploaded object to R2: bucket=[${this.bucketName}] key=[${options.key}] size=[${options.buffer.length} bytes]`,
      );
      return {
        key: options.key,
        bucket: this.bucketName,
      };
    } catch (err: any) {
      this.logger.error(`Failed to upload object to R2 bucket [${this.bucketName}] key [${options.key}]: ${err.message}`);
      throw new InternalServerErrorException(`Cloudflare R2 upload failed: ${err.message}`);
    }
  }

  /**
   * Generates a short-lived presigned GET URL for authorized video playback or thumbnail viewing.
   * Supports browser HTTP Range seeking requests natively.
   */
  async getPresignedPlaybackUrl(key: string, ttlSeconds?: number): Promise<string> {
    this.assertConfigured();
    this.validateObjectKey(key);

    const expiresIn = ttlSeconds && ttlSeconds > 0 ? ttlSeconds : this.ttlSeconds;

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    try {
      const url = await getSignedUrl(this.s3Client!, command, { expiresIn });
      return url;
    } catch (err: any) {
      this.logger.error(`Failed to generate presigned URL for key [${key}]: ${err.message}`);
      throw new InternalServerErrorException(`Failed to generate presigned playback URL: ${err.message}`);
    }
  }

  /**
   * Deletes an object from the private R2 bucket.
   */
  async deleteObject(key: string): Promise<boolean> {
    if (!key) return false;
    this.assertConfigured();
    this.validateObjectKey(key);

    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    try {
      await this.s3Client!.send(command);
      this.logger.debug(`Deleted object from R2: bucket=[${this.bucketName}] key=[${key}]`);
      return true;
    } catch (err: any) {
      this.logger.warn(`Failed to delete object from R2 bucket [${this.bucketName}] key [${key}]: ${err.message}`);
      return false;
    }
  }

  /**
   * Reads an inclusive byte range of an object (used for file-signature checks without a full download).
   */
  async getObjectRange(key: string, start: number, end: number): Promise<Buffer> {
    this.assertConfigured();
    this.validateObjectKey(key);

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Range: `bytes=${start}-${end}`,
    });

    try {
      const response = await this.s3Client!.send(command);
      if (!response.Body) {
        throw new Error(`Empty body returned for R2 object [${key}]`);
      }
      return Buffer.from(await response.Body.transformToByteArray());
    } catch (err: any) {
      this.logger.error(`Failed to range-read R2 object [${key}]: ${err.message}`);
      throw new InternalServerErrorException(`Cloudflare R2 range read failed: ${err.message}`);
    }
  }

  /**
   * Downloads an object from the private R2 bucket as a Buffer.
   */
  async downloadObject(key: string): Promise<Buffer> {
    if (!key) {
      throw new BadRequestException('Object key is required to download from R2');
    }
    this.assertConfigured();
    this.validateObjectKey(key);

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    try {
      const response = await this.s3Client!.send(command);
      if (!response.Body) {
        throw new Error(`Empty body returned for R2 object [${key}]`);
      }
      const byteArray = await response.Body.transformToByteArray();
      return Buffer.from(byteArray);
    } catch (err: any) {
      this.logger.error(`Failed to download object from R2 bucket [${this.bucketName}] key [${key}]: ${err.message}`);
      throw new InternalServerErrorException(`Cloudflare R2 download failed: ${err.message}`);
    }
  }

  /**
   * Returns the minimum recommended CORS policy for the Cloudflare R2 bucket.
   * Allows only the configured frontend origins, direct PUT uploads, and media streaming headers.
   */
  getR2CorsConfiguration(allowedOrigins: string[] = ['http://localhost:5173', 'http://localhost:5174']): R2CorsRule[] {
    return [
      {
        allowedOrigins,
        allowedMethods: ['GET', 'HEAD', 'PUT'],
        allowedHeaders: ['Range', 'Accept', 'Origin', 'User-Agent', 'Content-Type', 'Content-Length'],
        exposeHeaders: ['Content-Range', 'Content-Length', 'Accept-Ranges', 'ETag'],
        maxAgeSeconds: 3600,
      },
    ];
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new InternalServerErrorException(
        'Cloudflare R2 is not configured. Verify R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_ACCOUNT_ID/R2_ENDPOINT.',
      );
    }
  }
}
