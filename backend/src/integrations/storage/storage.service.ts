// ============================================================
// Clyptus Job Portal - Platform Super Admin & Organisation Verification
// Integration: Cloud Storage Service (AWS S3 / Cloudflare R2 / Local Vault)
// ============================================================

import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IStorageProvider, PutObjectOptions, GetObjectResult } from './storage.interface';
import { R2StorageService } from './r2-storage.service';
import { createStorageProvider } from './storage-provider.factory';
import { validateDocumentFile, ValidatedFileResult } from './document-validator.util';

export interface UploadFileOptions {
  fileName: string;
  buffer: Buffer;
  mimeType: string;
  folder?: string;
}

export interface StoreApplicationDocumentOptions {
  applicationId: string;
  documentId: string;
  originalFileName: string;
  buffer: Buffer;
  clientMimeType?: string;
}

export interface StoredDocumentResult {
  storageKey: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

@Injectable()
export class CloudStorageService {
  private readonly logger = new Logger(CloudStorageService.name);
  private readonly provider: IStorageProvider;
  private readonly resumeR2 = new R2StorageService();
  private readonly configuredProviderType: string;
  private readonly bucketName: string;

  constructor(private readonly configService: ConfigService) {
    // ConfigService falls back to process.env, so this sees both injected config and the environment.
    const env = new Proxy({} as Record<string, string | undefined>, {
      get: (_t, key) => (typeof key === 'string' ? this.configService.get<string>(key) : undefined),
    });
    // Throws at startup (variable names only) for refused local storage or incomplete r2/s3 configuration.
    const selection = createStorageProvider(env);
    this.provider = selection.provider;
    this.configuredProviderType = selection.type;
    this.bucketName = selection.bucket || 'local-vault';
    this.logger.log(`Storage Service initialized [Provider: ${selection.type}, Bucket: ${this.bucketName}]`);
  }

  /**
   * Generates a deterministic, opaque server-side storage key for an application document.
   * Path: applications/{applicationId}/{documentId}
   * Never incorporates the applicant's original untrusted filename into the key path.
   */
  generateApplicationDocumentKey(applicationId: string, documentId: string): string {
    if (!applicationId || !documentId) {
      throw new InternalServerErrorException('Application ID and Document ID are required for key generation');
    }
    // Validate UUID format or safe alphanumeric string to prevent traversal
    const safeAppId = applicationId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeDocId = documentId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeAppId || !safeDocId) {
      throw new InternalServerErrorException('Invalid characters in application or document identifier');
    }
    return `applications/${safeAppId}/${safeDocId}`;
  }

  /**
   * Validates and securely stores an OrganisationApplication document.
   * Files are validated for extension, magic bytes, size, and malicious contents
   * before writing to private isolated storage.
   */
  async storeApplicationDocument(options: StoreApplicationDocumentOptions): Promise<StoredDocumentResult> {
    const { applicationId, documentId, originalFileName, buffer, clientMimeType } = options;

    // 1. Rigorous file validation
    const validation: ValidatedFileResult = validateDocumentFile(originalFileName, buffer, clientMimeType);

    // 2. Generate opaque key: applications/{applicationId}/{documentId}
    const storageKey = this.generateApplicationDocumentKey(applicationId, documentId);

    // 3. Put into private storage
    const putOptions: PutObjectOptions = {
      key: storageKey,
      buffer,
      contentType: validation.detectedMimeType,
      metadata: {
        applicationId,
        documentId,
        sanitizedFileName: validation.sanitizedFileName,
        fileSize: String(validation.fileSize),
      },
    };

    await this.provider.putObject(putOptions);

    this.logger.log(`Stored private document for App: ${applicationId}, Doc: ${documentId} at key: ${storageKey}`);

    return {
      storageKey,
      fileName: validation.sanitizedFileName,
      fileSize: validation.fileSize,
      mimeType: validation.detectedMimeType,
    };
  }

  /**
   * Retrieves a private object buffer and content type by its opaque storageKey.
   */
  async retrievePrivateObject(storageKey: string): Promise<GetObjectResult> {
    if (!storageKey) {
      throw new InternalServerErrorException('Storage key is required to retrieve object');
    }
    if (storageKey.startsWith('r2/resumes/')) {
      const metadata = await this.resumeR2.headObject(storageKey);
      const buffer = await this.resumeR2.downloadObject(storageKey);
      return { buffer, contentType: metadata.contentType || 'application/octet-stream', contentLength: buffer.length };
    }
    return this.provider.getObject(storageKey);
  }

  /**
   * Deletes a private object by storageKey.
   */
  async deletePrivateObject(storageKey: string): Promise<boolean> {
    if (!storageKey) return false;
    return storageKey.startsWith('r2/resumes/') ? this.resumeR2.deleteObject(storageKey) : this.provider.deleteObject(storageKey);
  }

  /**
   * Legacy helper retained for backward compatibility with existing tests/integrations.
   */
  async uploadFile(options: UploadFileOptions): Promise<{ url: string; key: string }> {
    const key = `${options.folder || 'platform'}/${Date.now()}-${options.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    if (options.folder?.startsWith('resumes/')) {
      const remoteKey = `r2/${key}`;
      await this.resumeR2.putObject({ key: remoteKey, buffer: options.buffer, contentType: options.mimeType });
      return { url: `private://${remoteKey}`, key: remoteKey };
    }
    await this.provider.putObject({
      key,
      buffer: options.buffer,
      contentType: options.mimeType,
    });
    // In secure private mode, do not expose a public URL
    return { url: `private://${key}`, key };
  }

  /**
   * Legacy helper retained for backward compatibility.
   */
  async deleteFile(key: string): Promise<boolean> {
    return this.deletePrivateObject(key);
  }

  /**
   * Short-lived signed download URL (TTL clamped by the provider), or null when the active
   * provider cannot sign (local disk) - callers must then stream via retrievePrivateObject().
   */
  async getSignedDownloadUrl(storageKey: string, ttlSeconds?: number): Promise<string | null> {
    if (!storageKey) throw new InternalServerErrorException('Storage key is required');
    if (storageKey.startsWith('r2/resumes/') || !this.provider.getSignedDownloadUrl) return null;
    return this.provider.getSignedDownloadUrl(storageKey, ttlSeconds);
  }

  /**
   * Returns current active storage provider description for diagnostics.
   */
  getStorageProviderType(): string {
    return this.configuredProviderType;
  }
}
