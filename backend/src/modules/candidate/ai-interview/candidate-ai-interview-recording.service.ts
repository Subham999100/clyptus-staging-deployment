// ============================================================
// Clyptus Job Portal - Candidate AI Interview Recording Service
// Milestones 3A, 3B, 3C Foundation
// Authoritative server-managed recording lifecycle and private Cloudflare R2 storage
// ============================================================

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AiInterviewRecording,
  AiInterviewRecordingStatus,
  AiInterviewSessionStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import * as crypto from 'crypto';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { R2StorageService } from '../../../integrations/storage/r2-storage.service';
import { AuditService } from '../../audit/audit.service';
import { OrgContext } from '../../org/common/org-context';
import { applicationScope } from '../../org/common/org-helpers';
import { findRecruiterInterviewSession } from './recruiter-interview-session.helper';
import {
  ALLOWED_RECORDING_BASE_MIME_TYPES,
  CURRENT_RECORDING_CONSENT_VERSION,
  DEFAULT_ABANDONED_GRACE_PERIOD_MINUTES,
  DEFAULT_CLEANUP_BATCH_SIZE,
  DEFAULT_COMPLETION_GRACE_PERIOD_SECONDS,
  DEFAULT_MAX_RECORDING_SIZE_BYTES,
  DEFAULT_RECORDING_PLAYBACK_TTL_SECONDS,
  DEFAULT_RECORDING_RETENTION_DAYS,
  DEFAULT_RECORDING_UPLOAD_TTL_SECONDS,
  MIN_RECORDING_SIZE_BYTES,
  matchesRecordingSignature,
  normalizeRecordingMimeType,
} from './candidate-ai-interview-recording.constants';
import {
  AbortAiInterviewRecordingDto,
  AiInterviewRecordingResponseDto,
  CompleteAiInterviewRecordingDto,
  InitializeAiInterviewRecordingDto,
  SignAiInterviewRecordingUploadDto,
} from './dto/ai-interview-recording.dto';

@Injectable()
export class CandidateAiInterviewRecordingService {
  private readonly logger = new Logger(CandidateAiInterviewRecordingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly r2Storage: R2StorageService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Resolves and verifies candidate profile from authenticated user record.
   */
  private async resolveCandidateProfile(
    actor: AuthenticatedUser,
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ) {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const user = await db.user.findUnique({
      where: { id: actor.userId },
      include: { candidateProfile: true },
    });

    if (!user || user.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Candidate account record not found');
    }

    if (!user.candidateProfile) {
      throw new NotFoundException('Candidate profile not found. Please complete profile setup first.');
    }

    return user.candidateProfile;
  }

  /**
   * Generates a segregated, opaque Cloudflare R2 object key for AI interview recording.
   * Format: interviews/{sessionId}/recording-{uuid}{ext}
   * Completely separate from candidate self-introduction videos.
   */
  generateRecordingKey(sessionId: string, ext = '.webm'): string {
    if (!sessionId) {
      throw new BadRequestException('Interview session ID is required for recording key generation');
    }
    const safeSessionId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
    const uuid = crypto.randomUUID();
    const cleanExt = ext ? (ext.startsWith('.') ? ext : `.${ext}`) : '.webm';
    return `interviews/${safeSessionId}/recording-${uuid}${cleanExt}`;
  }

  /**
   * Reads configured retention days, max size, and TTLs from environment.
   */
  private getConfiguration() {
    const rawRetention =
      this.configService?.get<number>('AI_INTERVIEW_RECORDING_RETENTION_DAYS') ||
      process.env.AI_INTERVIEW_RECORDING_RETENTION_DAYS;
    const retentionDays = rawRetention
      ? Number(rawRetention)
      : DEFAULT_RECORDING_RETENTION_DAYS;

    const rawMaxSize =
      this.configService?.get<number>('AI_INTERVIEW_RECORDING_MAX_SIZE_BYTES') ||
      process.env.AI_INTERVIEW_RECORDING_MAX_SIZE_BYTES;
    const maxSizeBytes = rawMaxSize
      ? Number(rawMaxSize)
      : DEFAULT_MAX_RECORDING_SIZE_BYTES;

    const rawUploadTtl =
      this.configService?.get<number>('AI_INTERVIEW_RECORDING_UPLOAD_TTL_SECONDS') ||
      process.env.AI_INTERVIEW_RECORDING_UPLOAD_TTL_SECONDS;
    const uploadTtlSeconds = rawUploadTtl
      ? Number(rawUploadTtl)
      : DEFAULT_RECORDING_UPLOAD_TTL_SECONDS;

    const rawPlaybackTtl =
      this.configService?.get<number>('AI_INTERVIEW_RECORDING_PLAYBACK_TTL_SECONDS') ||
      process.env.AI_INTERVIEW_RECORDING_PLAYBACK_TTL_SECONDS;
    const playbackTtlSeconds = rawPlaybackTtl
      ? Number(rawPlaybackTtl)
      : DEFAULT_RECORDING_PLAYBACK_TTL_SECONDS;

    return { retentionDays, maxSizeBytes, uploadTtlSeconds, playbackTtlSeconds };
  }

  // ============================================================
  // Milestone 3A & 3B: Initialize Recording & Signed Upload Authorization
  // ============================================================

  /**
   * Initializes or retries a recording upload for an eligible session.
   * Requires explicit consent and validates session ownership & state.
   */
  async initializeRecording(
    actor: AuthenticatedUser,
    sessionId: string,
    dto: InitializeAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);
    const { maxSizeBytes, uploadTtlSeconds } = this.getConfiguration();

    // 1. Explicit Consent Enforcement (Milestone 3C Requirement A)
    if (dto.consentGiven !== true) {
      throw new BadRequestException(
        'Explicit recording consent is required before recording or upload can be initialized.',
      );
    }

    // 2. Resolve and validate interview session ownership
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // 3. Validate session eligibility: recording is permitted for READY or IN_PROGRESS sessions
    const eligibleStatuses: AiInterviewSessionStatus[] = [
      AiInterviewSessionStatus.READY,
      AiInterviewSessionStatus.IN_PROGRESS,
    ];
    if (!eligibleStatuses.includes(session.status)) {
      throw new ConflictException(
        `Session is in ${session.status} status and is not eligible for new recording initialization.`,
      );
    }

    // 4. Validate MIME type: exact match of the normalised base type against the allow-list
    const normalizedMime = this.requireAllowedMime(dto.mimeType || 'video/webm');
    const rawMime = normalizedMime.full;
    const cleanMime = normalizedMime.base;

    // 5. If the size is already known it must be inside [min, max]. When the browser streams a
    // MediaRecorder capture the size is only known after recording stops, so the upload URL is
    // issued later by signRecordingUpload() once the exact blob size is known.
    if (dto.expectedSizeBytes !== undefined && dto.expectedSizeBytes !== null) {
      this.assertSizeInRange(dto.expectedSizeBytes, maxSizeBytes);
    }

    // 6. Check existing recording record
    const existing = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (existing && existing.status === AiInterviewRecordingStatus.COMPLETED) {
      throw new ConflictException(
        'This interview session already has an uploaded and verified recording.',
      );
    }

    // 7. Verify R2 Storage Provider is configured
    if (!this.r2Storage.isConfigured()) {
      throw new InternalServerErrorException(
        'Cloudflare R2 media storage is not configured or unavailable. Video recording uploads require R2.',
      );
    }

    // 8. Generate unique R2 object key
    const storageKey = this.generateRecordingKey(session.id, this.extensionFor(cleanMime));

    // 9. Generate short-lived presigned PUT upload URL (only when the exact size is known)
    const sizeKnown = dto.expectedSizeBytes !== undefined && dto.expectedSizeBytes !== null;
    const uploadUrl = sizeKnown
      ? await this.r2Storage.getPresignedUploadUrl(storageKey, rawMime, uploadTtlSeconds, dto.expectedSizeBytes)
      : null;

    const now = new Date();
    const uploadUrlExpiresAt = sizeKnown ? new Date(now.getTime() + uploadTtlSeconds * 1000) : null;
    const consentVersion = dto.consentVersion?.trim() || CURRENT_RECORDING_CONSENT_VERSION;

    // 10. Persist recording metadata in PostgreSQL (authoritative lifecycle tracking)
    const recording = await this.prisma.aiInterviewRecording.upsert({
      where: { aiInterviewSessionId: session.id },
      create: {
        aiInterviewSessionId: session.id,
        candidateProfileId: profile.id,
        storageKey,
        mimeType: rawMime,
        expectedSizeBytes: sizeKnown ? dto.expectedSizeBytes : null,
        status: AiInterviewRecordingStatus.INITIALIZED,
        r2Bucket: this.r2Storage.bucketName,
        uploadUrlExpiresAt,
        consentGiven: true,
        consentVersion,
        consentGivenAt: now,
        failureReason: null,
      },
      update: {
        storageKey,
        mimeType: rawMime,
        expectedSizeBytes: sizeKnown ? dto.expectedSizeBytes : null,
        status: AiInterviewRecordingStatus.INITIALIZED,
        r2Bucket: this.r2Storage.bucketName,
        uploadUrlExpiresAt,
        consentGiven: true,
        consentVersion,
        consentGivenAt: now,
        failureReason: null,
      },
    });

    // 11. Record Consent Audit Entry (Milestone 3C Requirement A)
    await this.auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'AI_INTERVIEW_RECORDING_CONSENT_GRANTED',
      entityType: 'AI_INTERVIEW_SESSION',
      entityId: session.id,
      metadata: {
        recordingId: recording.id,
        candidateProfileId: profile.id,
        consentVersion,
        consentResult: 'GRANTED',
        mimeType: rawMime,
        storageKey,
      },
    });

    this.logger.log(
      `Initialized AI interview recording [${recording.id}] for session [${session.id}] key [${storageKey}]`,
    );

    return this.formatRecordingResponse(recording, {
      uploadUrl,
      uploadUrlExpiresAt,
    });
  }

  /**
   * Issues the presigned PUT once the exact recorded size is known. The size is mandatory and
   * must be inside [MIN, max]; it is signed into the URL as Content-Length together with the
   * Content-Type, so R2 rejects an upload whose body length or content type differs.
   */
  async signRecordingUpload(
    actor: AuthenticatedUser,
    sessionId: string,
    dto: SignAiInterviewRecordingUploadDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);
    const { maxSizeBytes, uploadTtlSeconds } = this.getConfiguration();

    const session = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });
    if (!recording) {
      throw new NotFoundException('No recording has been initialized for this interview session.');
    }
    if (
      recording.status !== AiInterviewRecordingStatus.INITIALIZED &&
      recording.status !== AiInterviewRecordingStatus.UPLOADING
    ) {
      throw new ConflictException(`Recording is in ${recording.status} status and cannot accept an upload.`);
    }
    if (!recording.consentGiven) {
      throw new BadRequestException('Explicit recording consent is required before upload.');
    }

    const mime = this.requireAllowedMime(dto.mimeType || recording.mimeType || 'video/webm');
    this.assertSizeInRange(dto.expectedSizeBytes, maxSizeBytes);

    if (!this.r2Storage.isConfigured()) {
      throw new InternalServerErrorException(
        'Cloudflare R2 media storage is not configured or unavailable. Video recording uploads require R2.',
      );
    }

    const extension = this.extensionFor(mime.base);
    const storageKey =
      recording.storageKey && recording.storageKey.endsWith(extension)
        ? recording.storageKey
        : this.generateRecordingKey(session.id, extension);

    const uploadUrl = await this.r2Storage.getPresignedUploadUrl(
      storageKey,
      mime.full,
      uploadTtlSeconds,
      dto.expectedSizeBytes,
    );
    const uploadUrlExpiresAt = new Date(Date.now() + uploadTtlSeconds * 1000);

    const updated = await this.prisma.aiInterviewRecording.update({
      where: { id: recording.id },
      data: {
        storageKey,
        mimeType: mime.full,
        expectedSizeBytes: dto.expectedSizeBytes,
        uploadUrlExpiresAt,
        status: AiInterviewRecordingStatus.INITIALIZED,
        failureReason: null,
      },
    });

    return this.formatRecordingResponse(updated, { uploadUrl, uploadUrlExpiresAt });
  }

  private requireAllowedMime(raw: string): { base: string; full: string } {
    const normalized = normalizeRecordingMimeType(raw);
    if (!normalized) {
      throw new BadRequestException(
        `Unsupported media type [${String(raw).slice(0, 80)}]. Supported types: ${Array.from(ALLOWED_RECORDING_BASE_MIME_TYPES).join(', ')}`,
      );
    }
    return normalized;
  }

  private assertSizeInRange(size: number, maxSizeBytes: number): void {
    if (!Number.isInteger(size) || size < MIN_RECORDING_SIZE_BYTES) {
      throw new BadRequestException(
        `Expected payload size must be an integer of at least ${MIN_RECORDING_SIZE_BYTES} bytes.`,
      );
    }
    if (size > maxSizeBytes) {
      throw new BadRequestException(
        `Expected payload size [${size} bytes] exceeds maximum allowed limit of ${maxSizeBytes} bytes (${Math.round(maxSizeBytes / (1024 * 1024))} MB).`,
      );
    }
  }

  private extensionFor(baseMime: string): string {
    return baseMime === 'video/mp4' ? '.mp4' : baseMime === 'video/ogg' ? '.ogg' : '.webm';
  }

  /** Deletes the stored object and marks the recording FAILED (used for rejected uploads). */
  private async rejectUpload(recording: AiInterviewRecording, reason: string, userMessage: string): Promise<never> {
    if (recording.storageKey?.startsWith('interviews/')) {
      await this.r2Storage.deleteObject(recording.storageKey).catch(() => {});
    }
    await this.prisma.aiInterviewRecording.updateMany({
      where: {
        id: recording.id,
        status: { in: [AiInterviewRecordingStatus.INITIALIZED, AiInterviewRecordingStatus.UPLOADING] },
      },
      data: { status: AiInterviewRecordingStatus.FAILED, failureReason: reason },
    });
    throw new BadRequestException(userMessage);
  }

  // ============================================================
  // Milestone 3B: Finalize and Confirm Upload
  // ============================================================

  /**
   * Confirms a completed direct browser-to-R2 upload.
   * Verifies object presence and size in R2 before marking available.
   */
  async completeRecording(
    actor: AuthenticatedUser,
    sessionId: string,
    dto?: CompleteAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);
    const { retentionDays, maxSizeBytes } = this.getConfiguration();

    // 1. Load session and verify candidate ownership
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    // 2. Load recording record
    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!recording) {
      throw new NotFoundException('No recording upload record found for this interview session.');
    }

    // 3. Idempotent return if already completed
    if (recording.status === AiInterviewRecordingStatus.COMPLETED) {
      return this.formatRecordingResponse(recording);
    }

    // 4. Validate recording status allows completion
    if (recording.status !== AiInterviewRecordingStatus.INITIALIZED && recording.status !== AiInterviewRecordingStatus.UPLOADING) {
      throw new ConflictException(
        `Recording cannot be completed in current status: ${recording.status}`,
      );
    }

    if (!recording.storageKey) {
      throw new BadRequestException('Recording has no storage key assigned.');
    }

    // 4b. Enforce upload window policy: allow reasonable grace period for completion
    const now = new Date();
    if (recording.uploadUrlExpiresAt) {
      const staleCutoff = new Date(
        recording.uploadUrlExpiresAt.getTime() + DEFAULT_COMPLETION_GRACE_PERIOD_SECONDS * 1000,
      );
      if (now > staleCutoff) {
        throw new ConflictException(
          'Upload session has expired. The presigned upload window and grace period have lapsed. Please initialize a new recording.',
        );
      }
    }

    // 5. Inspect object directly in Cloudflare R2 via HeadObject
    let head: { contentLength: number; contentType?: string } | null = null;
    try {
      head = await this.r2Storage.headObject(recording.storageKey);
    } catch (headErr: any) {
      this.logger.warn(
        `Recording completion rejected: Object [${recording.storageKey}] not found in R2: ${headErr?.message}`,
      );
      await this.prisma.aiInterviewRecording.updateMany({
        where: {
          id: recording.id,
          status: { in: [AiInterviewRecordingStatus.INITIALIZED, AiInterviewRecordingStatus.UPLOADING] },
        },
        data: {
          status: AiInterviewRecordingStatus.FAILED,
          failureReason: `Object not found in R2 storage: ${headErr?.message}`,
        },
      });
      throw new BadRequestException('Recording object was not found in Cloudflare R2 storage. Upload may have failed or timed out.');
    }

    if (!head || head.contentLength === undefined || head.contentLength === null) {
      await this.prisma.aiInterviewRecording.updateMany({
        where: {
          id: recording.id,
          status: { in: [AiInterviewRecordingStatus.INITIALIZED, AiInterviewRecordingStatus.UPLOADING] },
        },
        data: {
          status: AiInterviewRecordingStatus.FAILED,
          failureReason: 'Object not found in R2 storage.',
        },
      });
      throw new BadRequestException('Recording object was not found in Cloudflare R2 storage. Upload may have failed or timed out.');
    }

    // 6. Validate confirmed object length
    if (head.contentLength <= 0) {
      await this.r2Storage.deleteObject(recording.storageKey).catch(() => {});
      await this.prisma.aiInterviewRecording.updateMany({
        where: {
          id: recording.id,
          status: { in: [AiInterviewRecordingStatus.INITIALIZED, AiInterviewRecordingStatus.UPLOADING] },
        },
        data: {
          status: AiInterviewRecordingStatus.FAILED,
          failureReason: 'Uploaded recording object is 0 bytes (empty file).',
        },
      });
      throw new BadRequestException('Uploaded recording file is empty (0 bytes).');
    }

    // 7. Validate maximum size limit
    if (head.contentLength > maxSizeBytes) {
      await this.r2Storage.deleteObject(recording.storageKey).catch(() => {});
      await this.prisma.aiInterviewRecording.updateMany({
        where: {
          id: recording.id,
          status: { in: [AiInterviewRecordingStatus.INITIALIZED, AiInterviewRecordingStatus.UPLOADING] },
        },
        data: {
          status: AiInterviewRecordingStatus.FAILED,
          failureReason: `Recording size (${head.contentLength} bytes) exceeds maximum limit (${maxSizeBytes} bytes).`,
        },
      });
      throw new BadRequestException(
        `Uploaded recording exceeds maximum allowed size of ${Math.round(maxSizeBytes / (1024 * 1024))} MB.`,
      );
    }

    // 7b. Declared size (signed into the presigned URL) must match the stored object
    if (recording.expectedSizeBytes && head.contentLength !== recording.expectedSizeBytes) {
      await this.rejectUpload(
        recording,
        `Uploaded size (${head.contentLength}) does not match declared size (${recording.expectedSizeBytes}).`,
        'Uploaded recording size does not match the declared size.',
      );
    }

    // 7c. Stored content type must be on the exact allow-list
    const storedMime = normalizeRecordingMimeType(head.contentType);
    if (!storedMime) {
      return this.rejectUpload(
        recording,
        `Stored object content type [${String(head.contentType ?? 'none').slice(0, 80)}] is not allowed.`,
        'Uploaded recording has an unsupported media type.',
      );
    }

    // 7d. Container signature (first bytes) must match the declared type. A storage read failure is
    // an infrastructure error: the recording stays retryable instead of being rejected.
    const signatureBytes = await this.r2Storage.getObjectRange(recording.storageKey, 0, 15);
    if (!matchesRecordingSignature(storedMime.base, signatureBytes)) {
      await this.rejectUpload(
        recording,
        `File signature does not match declared media type ${storedMime.base}.`,
        'Uploaded recording content does not match its declared media type.',
      );
    }

    const expiresAt = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);

    // 8. Atomically mark recording COMPLETED using CAS conditional transition
    const updateResult = await this.prisma.aiInterviewRecording.updateMany({
      where: {
        id: recording.id,
        status: {
          in: [
            AiInterviewRecordingStatus.INITIALIZED,
            AiInterviewRecordingStatus.UPLOADING,
          ],
        },
      },
      data: {
        status: AiInterviewRecordingStatus.COMPLETED,
        sizeBytes: head.contentLength,
        mimeType: head.contentType || recording.mimeType,
        durationSeconds: dto?.durationSeconds ?? recording.durationSeconds,
        completedAt: now,
        expiresAt,
        failureReason: null,
      },
    });

    if (updateResult.count === 0) {
      // Concurrency race: check what current status is
      const current = await this.prisma.aiInterviewRecording.findUnique({
        where: { id: recording.id },
      });
      if (current?.status === AiInterviewRecordingStatus.COMPLETED) {
        return this.formatRecordingResponse(current);
      }
      throw new ConflictException(
        `Recording could not be completed; status was concurrently changed to ${current?.status ?? 'unknown'}.`,
      );
    }

    const updated = await this.prisma.aiInterviewRecording.findUniqueOrThrow({
      where: { id: recording.id },
    });

    // 9. Audit completion
    await this.auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'AI_INTERVIEW_RECORDING_COMPLETED',
      entityType: 'AI_INTERVIEW_RECORDING',
      entityId: updated.id,
      metadata: {
        sessionId: session.id,
        sizeBytes: head.contentLength,
        durationSeconds: updated.durationSeconds,
        storageKey: updated.storageKey,
        expiresAt,
      },
    });

    this.logger.log(
      `Confirmed AI interview recording [${updated.id}] for session [${session.id}] (${head.contentLength} bytes, duration: ${updated.durationSeconds ?? 'N/A'}s)`,
    );

    return this.formatRecordingResponse(updated);
  }

  // ============================================================
  // Milestone 3C: Authorized Candidate Playback
  // ============================================================

  /**
   * Retrieves candidate recording status and short-lived signed playback URL.
   * Access restricted strictly to session owner and completed, non-expired recordings.
   */
  async getRecording(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);
    const { playbackTtlSeconds } = this.getConfiguration();

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!recording) {
      throw new NotFoundException('No recording found for this interview session.');
    }

    // Check retention expiry
    const now = new Date();
    if (recording.expiresAt && recording.expiresAt <= now) {
      if (recording.status !== AiInterviewRecordingStatus.EXPIRED) {
        await this.prisma.aiInterviewRecording.update({
          where: { id: recording.id },
          data: { status: AiInterviewRecordingStatus.EXPIRED },
        });
      }
      throw new ConflictException('This interview recording has expired per the data retention policy.');
    }

    // Only COMPLETED recordings can be played back
    let playbackUrl: string | null = null;
    if (recording.status === AiInterviewRecordingStatus.COMPLETED && recording.storageKey) {
      playbackUrl = await this.r2Storage.getPresignedPlaybackUrl(
        recording.storageKey,
        playbackTtlSeconds,
      );
    }

    return this.formatRecordingResponse(recording, {
      playbackUrl,
      playbackUrlExpiresInSeconds: playbackUrl ? playbackTtlSeconds : null,
    });
  }

  // ============================================================
  // Milestone 3B: Abort Upload
  // ============================================================

  /**
   * Safely aborts an incomplete or failed upload, cleaning up orphaned R2 objects.
   */
  async abortRecording(
    actor: AuthenticatedUser,
    sessionId: string,
    dto?: AbortAiInterviewRecordingDto,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!recording) {
      throw new NotFoundException('No recording found for this interview session.');
    }

    if (recording.status === AiInterviewRecordingStatus.COMPLETED) {
      throw new ConflictException('A completed recording cannot be aborted.');
    }

    // Idempotent return if already failed/aborted
    if (recording.status === AiInterviewRecordingStatus.FAILED) {
      return this.formatRecordingResponse(recording);
    }

    // Atomically transition status to FAILED via CAS
    const abortResult = await this.prisma.aiInterviewRecording.updateMany({
      where: {
        id: recording.id,
        status: {
          in: [
            AiInterviewRecordingStatus.INITIALIZED,
            AiInterviewRecordingStatus.UPLOADING,
          ],
        },
      },
      data: {
        status: AiInterviewRecordingStatus.FAILED,
        failureReason: dto?.reason?.trim() || 'Upload aborted by candidate',
      },
    });

    if (abortResult.count === 0) {
      const current = await this.prisma.aiInterviewRecording.findUnique({
        where: { id: recording.id },
      });
      if (current?.status === AiInterviewRecordingStatus.COMPLETED) {
        throw new ConflictException('A completed recording cannot be aborted.');
      }
      if (current?.status === AiInterviewRecordingStatus.FAILED) {
        return this.formatRecordingResponse(current);
      }
      throw new ConflictException(
        `Recording cannot be aborted in current status: ${current?.status ?? 'unknown'}`,
      );
    }

    // Clean up partial R2 object only after abort won the atomic transition
    if (recording.storageKey && recording.storageKey.startsWith('interviews/')) {
      await this.r2Storage.deleteObject(recording.storageKey).catch((delErr) => {
        this.logger.warn(`Failed to delete partial R2 object [${recording.storageKey}] during abort: ${delErr?.message}`);
      });
    }

    const updated = await this.prisma.aiInterviewRecording.findUniqueOrThrow({
      where: { id: recording.id },
    });

    return this.formatRecordingResponse(updated);
  }

  // ============================================================
  // Milestone 3C: Authorized Recruiter Playback
  // ============================================================

  /**
   * Scoped recruiter playback endpoint.
   * Verifies recruiter belongs to the organization that owns the ATS application/job.
   */
  async getRecruiterRecording(
    ctx: OrgContext,
    applicationId: string,
    sessionId?: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    const { playbackTtlSeconds } = this.getConfiguration();

    // 1. Verify application exists, belongs to recruiter's organization and falls within recruiter scope
    const app = await this.prisma.application.findFirst({
      where: {
        AND: [
          { id: applicationId },
          applicationScope(ctx),
        ],
      },
      include: { job: true },
    });

    if (!app || app.organisationId !== ctx.organisationId) {
      throw new NotFoundException('Application not found');
    }

    // 2. Resolve the invitation-linked RECRUITER_L1 session only. Practice (RESUME_ONLY)
    // recordings are never reachable through recruiter lookups.
    const resolved = await findRecruiterInterviewSession(this.prisma, ctx.organisationId, app.id);
    const session = resolved && (!sessionId || resolved.id === sessionId) ? resolved : null;

    if (!session) {
      throw new NotFoundException('No AI interview session found for this application.');
    }

    // 3. Resolve recording
    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!recording || recording.status !== AiInterviewRecordingStatus.COMPLETED) {
      throw new NotFoundException('No completed recording available for this interview.');
    }

    // 4. Check retention policy expiration
    const now = new Date();
    if (recording.expiresAt && recording.expiresAt <= now) {
      await this.prisma.aiInterviewRecording.update({
        where: { id: recording.id },
        data: { status: AiInterviewRecordingStatus.EXPIRED },
      });
      throw new ConflictException('This interview recording has expired per the retention policy.');
    }

    if (!recording.storageKey) {
      throw new NotFoundException('Recording storage object is missing.');
    }

    // 5. Generate short-lived signed playback URL
    const playbackUrl = await this.r2Storage.getPresignedPlaybackUrl(
      recording.storageKey,
      playbackTtlSeconds,
    );

    // 6. Audit recruiter playback access
    await this.auditService.record({
      actorId: ctx.userId,
      actorRole: ctx.role,
      action: 'AI_INTERVIEW_RECORDING_ACCESSED',
      entityType: 'AI_INTERVIEW_RECORDING',
      entityId: recording.id,
      organisationId: ctx.organisationId,
      metadata: {
        applicationId: app.id,
        jobId: app.jobId,
        sessionId: session.id,
        storageKey: recording.storageKey,
      },
    });

    this.logger.log(
      `Recruiter [${ctx.userId}] accessed recording [${recording.id}] for application [${app.id}]`,
    );

    return this.formatRecordingResponse(recording, {
      playbackUrl,
      playbackUrlExpiresInSeconds: playbackTtlSeconds,
    });
  }

  // ============================================================
  // Milestone 3C: Retention, Deletion & Cleanup
  // ============================================================

  /**
   * Explicit deletion of a candidate recording.
   * Deletes private R2 object and updates PostgreSQL metadata to DELETED.
   * Does NOT touch VideoProfile (self-introduction videos).
   */
  async deleteRecording(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AiInterviewRecordingResponseDto> {
    const profile = await this.resolveCandidateProfile(actor);

    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.candidateProfileId !== profile.id) {
      throw new NotFoundException('Interview session not found');
    }

    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: session.id },
    });

    if (!recording) {
      throw new NotFoundException('No recording found for this interview session.');
    }

    // Idempotent deletion: if already marked DELETED, return immediately
    if (recording.status === AiInterviewRecordingStatus.DELETED) {
      return this.formatRecordingResponse(recording);
    }

    // Delete object from Cloudflare R2
    if (recording.storageKey) {
      if (!recording.storageKey.startsWith('interviews/')) {
        throw new BadRequestException('Invalid storage key outside interviews namespace.');
      }
      const deleted = await this.r2Storage.deleteObject(recording.storageKey);
      if (!deleted) {
        try {
          await this.r2Storage.headObject(recording.storageKey);
          throw new InternalServerErrorException(
            `Failed to delete recording object [${recording.storageKey}] from Cloudflare R2 storage.`,
          );
        } catch (headErr: any) {
          if (
            headErr instanceof NotFoundException ||
            headErr.name === 'NotFound' ||
            headErr.name === 'NoSuchKey'
          ) {
            // Object is already absent in R2, safe to proceed
          } else {
            throw new InternalServerErrorException(
              `Failed to delete recording from storage: ${headErr?.message}`,
            );
          }
        }
      }
    }

    const updated = await this.prisma.aiInterviewRecording.update({
      where: { id: recording.id },
      data: {
        status: AiInterviewRecordingStatus.DELETED,
        deletedAt: new Date(),
        failureReason: null,
      },
    });

    await this.auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'AI_INTERVIEW_RECORDING_DELETED',
      entityType: 'AI_INTERVIEW_RECORDING',
      entityId: updated.id,
      metadata: {
        sessionId: session.id,
        storageKey: recording.storageKey,
      },
    });

    return this.formatRecordingResponse(updated);
  }

  /**
   * Authoritative application-level safe deletion workflow for a session recording.
   * Can be called before an AI interview session or candidate profile is deleted
   * to guarantee the R2 object is removed and recording marked DELETED before
   * database records are removed.
   */
  async purgeRecordingForSession(sessionId: string): Promise<{ deleted: boolean; storageKey?: string }> {
    const recording = await this.prisma.aiInterviewRecording.findUnique({
      where: { aiInterviewSessionId: sessionId },
    });

    if (!recording) {
      return { deleted: false };
    }

    if (recording.storageKey && recording.status !== AiInterviewRecordingStatus.DELETED) {
      if (recording.storageKey.startsWith('interviews/')) {
        const deleted = await this.r2Storage.deleteObject(recording.storageKey);
        if (!deleted) {
          try {
            await this.r2Storage.headObject(recording.storageKey);
            throw new InternalServerErrorException(
              `Failed to delete recording object [${recording.storageKey}] from Cloudflare R2 before session deletion.`,
            );
          } catch (headErr: any) {
            if (
              !(
                headErr instanceof NotFoundException ||
                headErr.name === 'NotFound' ||
                headErr.name === 'NoSuchKey'
              )
            ) {
              throw new InternalServerErrorException(
                `Failed to delete recording from storage: ${headErr?.message}`,
              );
            }
          }
        }
      }
    }

    await this.prisma.aiInterviewRecording.update({
      where: { id: recording.id },
      data: {
        status: AiInterviewRecordingStatus.DELETED,
        deletedAt: new Date(),
        failureReason: null,
      },
    });

    return { deleted: true, storageKey: recording.storageKey ?? undefined };
  }

  /**
   * Maintenance / Cleanup Service for expired recordings.
   * Finds completed recordings past their expiresAt, deletes private R2 objects,
   * and marks records as EXPIRED in bounded batches.
   *
   * Safety guarantees:
   * 1. Bounded batches (default 50) to prevent memory spikes.
   * 2. R2 deletion must succeed or object confirmed absent before marking EXPIRED in DB.
   * 3. Failed deletions remain in COMPLETED state and are retried on subsequent sweeps.
   * 4. Namespace validation ensures only `interviews/` keys are deleted.
   */
  async cleanupExpiredRecordings(options?: {
    batchSize?: number;
  }): Promise<{ cleanedCount: number; failedCount: number }> {
    const now = new Date();
    const batchSize = Math.max(
      1,
      Math.min(options?.batchSize ?? DEFAULT_CLEANUP_BATCH_SIZE, 500),
    );
    let cleanedCount = 0;
    let failedCount = 0;
    const failedIds = new Set<string>();

    while (true) {
      const batch = await this.prisma.aiInterviewRecording.findMany({
        where: {
          status: AiInterviewRecordingStatus.COMPLETED,
          expiresAt: { lte: now },
          ...(failedIds.size > 0 ? { id: { notIn: Array.from(failedIds) } } : {}),
        },
        take: batchSize,
        orderBy: { expiresAt: 'asc' },
      });

      if (batch.length === 0) break;

      for (const rec of batch) {
        if (!rec.storageKey) {
          await this.prisma.aiInterviewRecording.update({
            where: { id: rec.id },
            data: { status: AiInterviewRecordingStatus.EXPIRED, deletedAt: now },
          });
          cleanedCount++;
          continue;
        }

        // Defensive namespace validation: strictly isolated from candidate video profiles
        if (!rec.storageKey.startsWith('interviews/')) {
          this.logger.error(
            `Refusing to delete storage object outside interviews/ namespace: key [${rec.storageKey}] for recording [${rec.id}]`,
          );
          failedIds.add(rec.id);
          failedCount++;
          continue;
        }

        try {
          const deleted = await this.r2Storage.deleteObject(rec.storageKey);
          if (!deleted) {
            // Verify if object is already absent
            try {
              await this.r2Storage.headObject(rec.storageKey);
              throw new Error('R2 deleteObject returned false and object remains present');
            } catch (headErr: any) {
              if (
                headErr instanceof NotFoundException ||
                headErr.name === 'NotFound' ||
                headErr.name === 'NoSuchKey'
              ) {
                // Object is already absent, safe to proceed
              } else {
                throw headErr;
              }
            }
          }

          // Safely mark EXPIRED only after R2 confirms object is absent
          await this.prisma.aiInterviewRecording.update({
            where: { id: rec.id },
            data: {
              status: AiInterviewRecordingStatus.EXPIRED,
              deletedAt: now,
              failureReason: null,
            },
          });
          cleanedCount++;
        } catch (delErr: any) {
          this.logger.warn(
            `Retention cleanup failed to delete R2 object [${rec.storageKey}] for recording [${rec.id}]: ${delErr?.message}`,
          );
          failedIds.add(rec.id);
          failedCount++;

          // Keep in COMPLETED state so it is retried next time, but save operational diagnostic
          await this.prisma.aiInterviewRecording.update({
            where: { id: rec.id },
            data: {
              failureReason: `R2 deletion error at ${now.toISOString()}: ${delErr?.message}`,
            },
          }).catch(() => {});
        }
      }

      if (batch.length < batchSize) break;
    }

    this.logger.log(
      `Retention cleanup: purged ${cleanedCount} expired interview recordings (failed/retained: ${failedCount}).`,
    );
    return { cleanedCount, failedCount };
  }

  /**
   * Sweeps stale incomplete uploads in INITIALIZED or UPLOADING states past
   * uploadUrlExpiresAt + grace period.
   *
   * Safety guarantees:
   * 1. Only touches INITIALIZED or UPLOADING states (never touches COMPLETED).
   * 2. Respects uploadUrlExpiresAt + grace period (default 2 hours) to avoid killing active uploads.
   * 3. Deletes partial R2 object if exists, handling absent objects idempotently.
   * 4. Updates database status to FAILED.
   * 5. Processed in bounded batches with retryable error handling.
   */
  async cleanupAbandonedUploads(options?: {
    batchSize?: number;
    gracePeriodMinutes?: number;
  }): Promise<{ cleanedCount: number; failedCount: number }> {
    const now = new Date();
    const graceMinutes =
      options?.gracePeriodMinutes ?? DEFAULT_ABANDONED_GRACE_PERIOD_MINUTES;
    const cutoffDate = new Date(now.getTime() - graceMinutes * 60 * 1000);
    const batchSize = Math.max(
      1,
      Math.min(options?.batchSize ?? DEFAULT_CLEANUP_BATCH_SIZE, 500),
    );

    let cleanedCount = 0;
    let failedCount = 0;
    const failedIds = new Set<string>();

    while (true) {
      const batch = await this.prisma.aiInterviewRecording.findMany({
        where: {
          status: {
            in: [
              AiInterviewRecordingStatus.INITIALIZED,
              AiInterviewRecordingStatus.UPLOADING,
            ],
          },
          uploadUrlExpiresAt: { lte: cutoffDate },
          ...(failedIds.size > 0 ? { id: { notIn: Array.from(failedIds) } } : {}),
        },
        take: batchSize,
        orderBy: { uploadUrlExpiresAt: 'asc' },
      });

      if (batch.length === 0) break;

      for (const rec of batch) {
        try {
          if (rec.storageKey) {
            if (rec.storageKey.startsWith('interviews/')) {
              await this.r2Storage.deleteObject(rec.storageKey).catch((delErr) => {
                this.logger.warn(
                  `Abandoned upload: failed to delete partial R2 object [${rec.storageKey}]: ${delErr?.message}`,
                );
              });
            }
          }

          await this.prisma.aiInterviewRecording.update({
            where: { id: rec.id },
            data: {
              status: AiInterviewRecordingStatus.FAILED,
              deletedAt: now,
              failureReason: `Upload abandoned; presigned URL expired at ${rec.uploadUrlExpiresAt?.toISOString() ?? 'unknown'} and cleaned up.`,
            },
          });
          cleanedCount++;
        } catch (err: any) {
          this.logger.warn(
            `Failed to process abandoned recording [${rec.id}]: ${err?.message}`,
          );
          failedIds.add(rec.id);
          failedCount++;
        }
      }

      if (batch.length < batchSize) break;
    }

    this.logger.log(
      `Abandoned upload cleanup: purged ${cleanedCount} stale incomplete recordings (failed: ${failedCount}).`,
    );
    return { cleanedCount, failedCount };
  }

  /**
   * Sanitizes recording record into API response DTO.
   */
  private formatRecordingResponse(
    recording: AiInterviewRecording,
    extra?: {
      uploadUrl?: string | null;
      uploadUrlExpiresAt?: Date | null;
      playbackUrl?: string | null;
      playbackUrlExpiresInSeconds?: number | null;
    },
  ): AiInterviewRecordingResponseDto {
    return {
      id: recording.id,
      sessionId: recording.aiInterviewSessionId,
      status: recording.status,
      storageKey: recording.storageKey,
      mimeType: recording.mimeType,
      sizeBytes: recording.sizeBytes,
      durationSeconds: recording.durationSeconds,
      uploadUrl: extra?.uploadUrl ?? null,
      uploadUrlExpiresAt: extra?.uploadUrlExpiresAt ?? recording.uploadUrlExpiresAt,
      playbackUrl: extra?.playbackUrl ?? null,
      playbackUrlExpiresInSeconds: extra?.playbackUrlExpiresInSeconds ?? null,
      completedAt: recording.completedAt,
      expiresAt: recording.expiresAt,
      deletedAt: recording.deletedAt,
      consentGiven: recording.consentGiven,
      consentVersion: recording.consentVersion,
      consentGivenAt: recording.consentGivenAt,
      failureReason: recording.failureReason,
      createdAt: recording.createdAt,
      updatedAt: recording.updatedAt,
    };
  }
}
