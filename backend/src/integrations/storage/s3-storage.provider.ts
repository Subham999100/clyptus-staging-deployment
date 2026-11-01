// ============================================================
// S3 / Cloudflare R2 compatible private object storage provider (STO-01)
// Implements IStorageProvider with @aws-sdk/client-s3. Objects are always private
// (no ACLs, no public URLs); access is via the backend or short-lived signed URLs.
// ============================================================

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  BadRequestException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  GetObjectResult,
  IStorageProvider,
  MAX_SIGNED_URL_TTL_SECONDS,
  PutObjectOptions,
} from './storage.interface';

export interface S3StorageProviderConfig {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

const KEY_PATTERN = /^[a-zA-Z0-9_\-./]+$/;

export class S3StorageProvider implements IStorageProvider {
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly client: S3Client;
  readonly bucket: string;

  /** `client` is injectable for tests. */
  constructor(config: S3StorageProviderConfig, client?: S3Client) {
    this.bucket = config.bucket;
    this.client =
      client ??
      new S3Client({
        region: config.region,
        endpoint: config.endpoint || undefined,
        forcePathStyle: config.forcePathStyle,
        credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      });
  }

  private validateKey(key: string): void {
    if (!key || typeof key !== 'string' || key.length > 1024) {
      throw new BadRequestException('Storage key is required');
    }
    if (key.includes('..') || key.startsWith('/') || key.startsWith('\\') || !KEY_PATTERN.test(key)) {
      throw new BadRequestException('Invalid storage key');
    }
  }

  private isNotFound(err: any): boolean {
    return err?.name === 'NoSuchKey' || err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404;
  }

  private controlled(op: string, key: string, err: any): never {
    // Log the provider error name/status only; never credentials or signed URLs.
    this.logger.error(`Storage ${op} failed for key [${key}]: ${err?.name || 'Error'} (${err?.$metadata?.httpStatusCode ?? 'n/a'})`);
    throw new InternalServerErrorException(`Storage ${op} failed`);
  }

  async putObject(options: PutObjectOptions): Promise<void> {
    this.validateKey(options.key);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: options.key,
          Body: options.buffer,
          ContentType: options.contentType,
          ContentLength: options.buffer.length,
          Metadata: options.metadata,
        }),
      );
    } catch (err: any) {
      this.controlled('put', options.key, err);
    }
  }

  async getObject(key: string): Promise<GetObjectResult> {
    this.validateKey(key);
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const body: any = res.Body;
      if (!body) throw Object.assign(new Error('Empty body'), { name: 'EmptyBody' });
      let buffer: Buffer;
      if (typeof body.transformToByteArray === 'function') {
        buffer = Buffer.from(await body.transformToByteArray());
      } else {
        const chunks: Buffer[] = [];
        for await (const chunk of body) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        buffer = Buffer.concat(chunks);
      }
      return {
        buffer,
        contentType: res.ContentType || 'application/octet-stream',
        contentLength: buffer.length,
      };
    } catch (err: any) {
      if (this.isNotFound(err)) throw new NotFoundException(`Object not found in storage: ${key}`);
      this.controlled('get', key, err);
    }
  }

  async deleteObject(key: string): Promise<boolean> {
    this.validateKey(key);
    try {
      const existed = await this.objectExists(key);
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      return existed;
    } catch (err: any) {
      if (err instanceof InternalServerErrorException) throw err;
      if (this.isNotFound(err)) return false;
      this.controlled('delete', key, err);
    }
  }

  async objectExists(key: string): Promise<boolean> {
    this.validateKey(key);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (err: any) {
      if (this.isNotFound(err)) return false;
      this.controlled('head', key, err);
    }
  }

  async getSignedDownloadUrl(key: string, ttlSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS): Promise<string> {
    this.validateKey(key);
    const ttl = Math.min(Math.max(Math.floor(Number(ttlSeconds) || DEFAULT_SIGNED_URL_TTL_SECONDS), 1), MAX_SIGNED_URL_TTL_SECONDS);
    try {
      return await getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: ttl });
    } catch (err: any) {
      this.controlled('sign', key, err);
    }
  }
}
