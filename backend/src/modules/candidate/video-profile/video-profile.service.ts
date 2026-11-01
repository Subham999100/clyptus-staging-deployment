// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Candidate Video Profile Service
// Manages video profile lifecycle, server-side ffprobe/ffmpeg processing,
// mutual exclusivity with AI interview, and secure streaming.
// ============================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { CloudStorageService } from '../../../integrations/storage/storage.service';
import { R2StorageService } from '../../../integrations/storage/r2-storage.service';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { OrgTokenService } from '../../org/common/org-token.service';
import { resolveOrgContext, can } from '../../org/common/org-context';
import { Prisma, UserRole, VideoProfile } from '@prisma/client';
import { Response } from 'express';
import * as path from 'path';
import * as crypto from 'crypto';
import {
  CandidateVideoMode,
  MAX_FILE_BYTES,
  MediaProcessingStatus,
  MIN_DURATION_TOLERANCE_SECONDS,
  MAX_DURATION_TOLERANCE_SECONDS,
  VideoAnalysisStatus,
  VideoInterviewStatus,
  VideoProcessingStatusResponse,
} from './video-profile.constants';
import { UploadVideoProfileDto } from './dto/upload-video-profile.dto';
import {
  InitiateDirectUploadDto,
  ConfirmDirectUploadDto,
} from './dto/direct-video-upload.dto';

export interface InitiateDirectUploadResponse {
  uploadUrl: string;
  storageKey: string;
  uploadId: string;
  expiresInSeconds: number;
  maxSizeBytes: number;
  contentType: string;
}

export interface VideoProfileResponse {
  id?: string;
  hasVideo: boolean;
  unlocked?: boolean;
  unlockCost?: number;
  videoMode: CandidateVideoMode;
  videoInterviewStatus: VideoInterviewStatus;
  canRecordProfile: boolean;
  canStartInterview: boolean;
  durationSeconds?: number;
  sizeBytes?: number;
  mimeType?: string;
  analysisStatus?: VideoAnalysisStatus;
  consentGivenAt?: Date | null;
  hasThumbnail?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  modeConflictNote?: string;
  transcript?: string | null;
  fluencyScore?: number | null;
  communicationScore?: number | null;
  grammarScore?: number | null;
  metrics?: unknown;
  analysisSummary?: unknown;
  playbackUrl?: string | null;
  thumbnailUrl?: string | null;
  storageProvider?: 'r2' | 'local';
  mediaProcessing?: {
    status?: MediaProcessingStatus;
    uploadId?: string;
    jobId?: string;
    error?: string;
    enqueuedAt?: string;
    startedAt?: string;
    completedAt?: string;
  };
}

@Injectable()
export class VideoProfileService {
  private readonly logger = new Logger(VideoProfileService.name);
  private readonly consumedUploadIds = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: CloudStorageService,
    private readonly r2Storage: R2StorageService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly tokens?: OrgTokenService,
  ) {}

  private getUploadSigningSecret(): string {
    const secret =
      this.configService?.get<string>('UPLOAD_SIGNING_SECRET') || process.env.UPLOAD_SIGNING_SECRET;
    if (secret && secret.trim()) return secret;
    // Test runs only: fixed non-secret value so unit tests need no env. Never used outside NODE_ENV=test.
    if (process.env.NODE_ENV === 'test') return 'test-only-upload-signing-secret';
    throw new Error('UPLOAD_SIGNING_SECRET is not configured');
  }

  /**
   * Generates a tamper-proof, candidate-bound, and storage-key-bound upload authorization ID.
   * Encodes a random nonce, expiration timestamp, and HMAC-SHA256 signature.
   */
  generateUploadAuthorization(candidateProfileId: string, storageKey: string, ttlMs = 900 * 1000): string {
    const nonce = crypto.randomBytes(12).toString('hex');
    const expiresAt = Date.now() + ttlMs;
    const payload = `${candidateProfileId}:${storageKey}:${expiresAt}:${nonce}`;
    const secret = this.getUploadSigningSecret();
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);
    return `up_${nonce}_${expiresAt}_${sig}`;
  }

  /**
   * Validates server-generated upload authorization against the authenticated candidate and storageKey.
   * Ensures candidates cannot confirm arbitrary objects or reuse another candidate's upload authorization.
   * Allows idempotent retry if the upload was already committed for this exact candidate and storage key.
   */
  verifyUploadAuthorization(
    candidateProfileId: string,
    storageKey: string,
    uploadId: string,
    options?: { allowConsumedIfCurrentKey?: string | null },
  ): void {
    if (!uploadId || typeof uploadId !== 'string') {
      throw new BadRequestException('storageKey and uploadId are required to complete video upload');
    }

    const match = uploadId.match(/^up_([a-f0-9]+)_([0-9]+)_([a-f0-9]{32})$/);
    if (!match) {
      throw new ForbiddenException('Invalid upload authorization: malformed or untrusted upload ID');
    }

    const [, nonce, expStr, providedSig] = match;
    const expiresAt = parseInt(expStr, 10);
    if (Number.isNaN(expiresAt) || Date.now() > expiresAt) {
      throw new BadRequestException('Upload authorization has expired. Please initiate a new upload.');
    }

    const payload = `${candidateProfileId}:${storageKey}:${expiresAt}:${nonce}`;
    const secret = this.getUploadSigningSecret();
    const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);

    const sigBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      throw new ForbiddenException(
        'Invalid upload authorization: storage key or candidate identity does not match server authorization',
      );
    }

    if (this.consumedUploadIds.has(uploadId)) {
      const isAlreadyCommittedForSameKey = Boolean(
        options?.allowConsumedIfCurrentKey && options.allowConsumedIfCurrentKey === storageKey,
      );
      if (!isAlreadyCommittedForSameKey) {
        throw new BadRequestException('This upload authorization has already been completed');
      }
    }
  }

  /**
   * Marks an upload authorization as consumed to prevent replay attacks.
   */
  markUploadConsumed(uploadId: string): void {
    const match = uploadId.match(/^up_([a-f0-9]+)_([0-9]+)_([a-f0-9]{32})$/);
    const expiresAt = match ? parseInt(match[2], 10) : Date.now() + 900 * 1000;
    this.consumedUploadIds.set(uploadId, expiresAt);

    // Prune expired entries to maintain minimal memory footprint
    const now = Date.now();
    for (const [id, exp] of this.consumedUploadIds.entries()) {
      if (exp < now) {
        this.consumedUploadIds.delete(id);
      }
    }
  }

  /**
   * Retrieves candidate's current video profile and mode state.
   */
  async getVideoProfile(actor: AuthenticatedUser): Promise<VideoProfileResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found');
    }

    const video = profile.videoProfile;
    const mode = (profile.videoMode as CandidateVideoMode) || CandidateVideoMode.NONE;
    const interviewStatus =
      (profile.videoInterviewStatus as VideoInterviewStatus) ||
      VideoInterviewStatus.NOT_STARTED;

    // Mutually exclusive rules
    const interviewActive =
      mode === CandidateVideoMode.INTERVIEW ||
      interviewStatus === VideoInterviewStatus.IN_PROGRESS ||
      interviewStatus === VideoInterviewStatus.COMPLETED;

    const profileActive = mode === CandidateVideoMode.PROFILE || !!video;

    let modeConflictNote: string | undefined;
    if (profileActive) {
      modeConflictNote = 'Delete your video profile to take the video interview instead.';
    } else if (interviewActive) {
      modeConflictNote = 'Reset your video interview to record or upload a video profile instead.';
    }

    const metrics = (video?.metrics as Record<string, any>) || {};
    const mediaProcessing = metrics.mediaProcessing as {
      status?: MediaProcessingStatus;
      uploadId?: string;
      jobId?: string;
      error?: string;
      enqueuedAt?: string;
      startedAt?: string;
      completedAt?: string;
    } | undefined;

    const isStaging = video?.storageKey?.startsWith('staging/');
    const hasPlayableVideo =
      !!video &&
      !isStaging &&
      mediaProcessing?.status !== MediaProcessingStatus.FAILED;

    let playbackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null; storageProvider?: 'r2' | 'local' } = {};
    if (hasPlayableVideo && video) {
      try {
        const generated = await this.generatePlaybackUrls(video, '/api/v1/candidate/video-profile');
        playbackUrls = {
          playbackUrl: generated.playbackUrl,
          thumbnailUrl: generated.thumbnailUrl,
          storageProvider: generated.storageProvider,
        };
      } catch (err: any) {
        this.logger.warn(`Could not generate candidate playback URL: ${err.message}`);
      }
    }

    return {
      id: video?.id,
      hasVideo: hasPlayableVideo,
      videoMode: mode,
      videoInterviewStatus: interviewStatus,
      canRecordProfile: !interviewActive,
      canStartInterview: !profileActive,
      durationSeconds: video?.durationSeconds,
      sizeBytes: video?.sizeBytes,
      mimeType: video?.mimeType,
      analysisStatus: video?.analysisStatus as VideoAnalysisStatus,
      consentGivenAt: video?.consentGivenAt,
      hasThumbnail: !!video?.thumbnailKey,
      createdAt: video?.createdAt,
      updatedAt: video?.updatedAt,
      modeConflictNote,
      mediaProcessing: mediaProcessing || undefined,
      metrics: video?.metrics,
      ...playbackUrls,
    };
  }

  /**
   * Direct Browser-to-R2 Presigned Upload (Phase 1).
   * Generates a short-lived presigned PUT URL and candidate-scoped key.
   * Authorizes candidate, checks mutual exclusivity, validates file size and format constraints.
   */
  async initiateDirectUpload(
    actor: AuthenticatedUser,
    dto: InitiateDirectUploadDto,
  ): Promise<InitiateDirectUploadResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    if (dto.consent !== true && dto.consentGiven !== true) {
      throw new BadRequestException('Consent is required to save and analyze your video profile');
    }

    if (!dto.sizeBytes || dto.sizeBytes <= 0) {
      throw new BadRequestException('A valid, positive file size is required');
    }

    if (dto.sizeBytes > MAX_FILE_BYTES) {
      throw new BadRequestException(
        `Video file size (${(dto.sizeBytes / (1024 * 1024)).toFixed(1)} MB) exceeds maximum 100 MB limit`,
      );
    }

    const rawMime = (dto.contentType || '').toLowerCase();
    const normalizedMime = rawMime.split(';')[0].trim();
    const ext = path.extname(dto.fileName || '').toLowerCase();

    const SUPPORTED_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.mkv']);
    const MIME_MAP: Record<string, { mime: string; ext: string }> = {
      'video/mp4': { mime: 'video/mp4', ext: '.mp4' },
      'video/webm': { mime: 'video/webm', ext: '.webm' },
      'video/quicktime': { mime: 'video/quicktime', ext: '.mov' },
      'video/x-matroska': { mime: 'video/x-matroska', ext: '.mkv' },
      'video/mkv': { mime: 'video/x-matroska', ext: '.mkv' },
    };
    const EXT_MAP: Record<string, { mime: string; ext: string }> = {
      '.mp4': { mime: 'video/mp4', ext: '.mp4' },
      '.webm': { mime: 'video/webm', ext: '.webm' },
      '.mov': { mime: 'video/quicktime', ext: '.mov' },
      '.mkv': { mime: 'video/x-matroska', ext: '.mkv' },
    };

    if (ext && !SUPPORTED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `Unsupported video file extension "${ext}". Accepted formats: MP4 (.mp4), WebM (.webm), MOV (.mov), MKV (.mkv).`,
      );
    }

    let canonicalType = MIME_MAP[normalizedMime];
    if (!canonicalType && ext && EXT_MAP[ext]) {
      if (!normalizedMime || normalizedMime === 'application/octet-stream') {
        canonicalType = EXT_MAP[ext];
      }
    }

    if (!canonicalType) {
      throw new BadRequestException(
        `Unsupported video format "${dto.contentType || ext || 'unknown'}". Accepted formats: MP4, WebM, MOV, MKV.`,
      );
    }

    const videoExt = ext && SUPPORTED_EXTENSIONS.has(ext) ? ext : canonicalType.ext;
    const contentType = canonicalType.mime;

    const clientDuration = dto.durationSeconds ?? dto.clientDurationSeconds;
    if (clientDuration !== undefined && clientDuration !== null) {
      if (typeof clientDuration !== 'number' || !Number.isFinite(clientDuration) || clientDuration <= 0) {
        throw new BadRequestException('A valid, positive video duration in seconds is required');
      }
      if (clientDuration < MIN_DURATION_TOLERANCE_SECONDS) {
        throw new BadRequestException(
          `Video duration (${Math.round(clientDuration)}s) is shorter than minimum required 30 seconds`,
        );
      }
      if (clientDuration > MAX_DURATION_TOLERANCE_SECONDS) {
        throw new BadRequestException(
          `Video duration (${Math.round(clientDuration)}s) exceeds maximum allowed 5 minutes (300 seconds)`,
        );
      }
    }

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found');
    }

    const mode = profile.videoMode as CandidateVideoMode;
    const interviewStatus = profile.videoInterviewStatus as VideoInterviewStatus;
    if (
      mode === CandidateVideoMode.INTERVIEW ||
      interviewStatus === VideoInterviewStatus.IN_PROGRESS ||
      interviewStatus === VideoInterviewStatus.COMPLETED
    ) {
      throw new ConflictException(
        'Cannot upload video profile when AI Video Interview is active or chosen. Delete or reset interview first.',
      );
    }

    if (!this.r2Storage.isConfigured()) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 candidate media storage is not configured or unavailable. Direct video uploads require R2.',
      );
    }

    const storageKey = this.r2Storage.generateVideoKey(profile.id, videoExt);
    const uploadUrl = await this.r2Storage.getPresignedUploadUrl(storageKey, contentType, 900);
    const uploadId = this.generateUploadAuthorization(profile.id, storageKey);

    return {
      uploadUrl,
      storageKey,
      uploadId,
      expiresInSeconds: 900,
      maxSizeBytes: MAX_FILE_BYTES,
      contentType,
    };
  }

  /**
   * Confirms a completed direct browser-to-R2 upload (Phase 1).
   * Verifies candidate ownership of storageKey and inspects R2 object via HeadObject.
   * Atomically upserts VideoProfile in PostgreSQL and cleans up previous video artifacts.
   */
  async confirmDirectUpload(
    actor: AuthenticatedUser,
    dto: ConfirmDirectUploadDto,
  ): Promise<VideoProfileResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    if (!dto?.storageKey || !dto?.uploadId) {
      throw new BadRequestException('storageKey and uploadId are required to complete video upload');
    }

    if (dto.consent !== true && dto.consentGiven !== true) {
      throw new BadRequestException('Consent is required to save and analyze your video profile');
    }

    this.r2Storage.validateObjectKey(dto.storageKey);

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found');
    }

    // Ownership check: Prevent candidate from claiming or verifying another user's storage key
    const safeCandidateId = profile.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const expectedPrefix = `candidates/${safeCandidateId}/`;
    if (!dto.storageKey.startsWith(expectedPrefix)) {
      throw new ForbiddenException('Access denied: You do not own this video object');
    }

    const existingVideo = profile.videoProfile;
    const isAlreadyCommitted = Boolean(existingVideo && existingVideo.storageKey === dto.storageKey);

    // Server-generated upload authorization verification: Ensures candidate cannot confirm arbitrary objects or reuse another's authorization
    this.verifyUploadAuthorization(profile.id, dto.storageKey, dto.uploadId, {
      allowConsumedIfCurrentKey: existingVideo?.storageKey,
    });

    const mode = profile.videoMode as CandidateVideoMode;
    const interviewStatus = profile.videoInterviewStatus as VideoInterviewStatus;

    // Idempotent retry: If confirmation already committed in DB for this exact candidate and key, return existing successful result
    if (isAlreadyCommitted && existingVideo) {
      this.logger.log(
        `Confirmation retry: Upload [${dto.uploadId}] for candidate [${profile.id}] key [${dto.storageKey}] already committed. Returning existing result.`,
      );
      let retryPlaybackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null; storageProvider?: 'r2' | 'local' } = {};
      try {
        const generated = await this.generatePlaybackUrls(existingVideo, '/api/v1/candidate/video-profile');
        retryPlaybackUrls = {
          playbackUrl: generated.playbackUrl,
          thumbnailUrl: null,
          storageProvider: generated.storageProvider,
        };
      } catch (err: any) {
        this.logger.warn(`Could not generate candidate playback URL on retry: ${err.message}`);
      }

      return {
        id: existingVideo.id,
        hasVideo: true,
        videoMode: CandidateVideoMode.PROFILE,
        videoInterviewStatus: interviewStatus,
        canRecordProfile: true,
        canStartInterview: false,
        durationSeconds: existingVideo.durationSeconds,
        sizeBytes: existingVideo.sizeBytes,
        mimeType: existingVideo.mimeType,
        analysisStatus: existingVideo.analysisStatus as VideoAnalysisStatus,
        consentGivenAt: existingVideo.consentGivenAt,
        hasThumbnail: false,
        createdAt: existingVideo.createdAt,
        updatedAt: existingVideo.updatedAt,
        mediaProcessing: {
          status: MediaProcessingStatus.COMPLETED,
          completedAt: existingVideo.updatedAt.toISOString(),
        },
        metrics: existingVideo.metrics,
        ...retryPlaybackUrls,
      };
    }
    if (
      mode === CandidateVideoMode.INTERVIEW ||
      interviewStatus === VideoInterviewStatus.IN_PROGRESS ||
      interviewStatus === VideoInterviewStatus.COMPLETED
    ) {
      throw new ConflictException(
        'Cannot upload video profile when AI Video Interview is active or chosen. Delete or reset interview first.',
      );
    }

    if (!this.r2Storage.isConfigured()) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 candidate media storage is not configured or unavailable.',
      );
    }

    // Verify object existence and metadata in R2
    let head: { contentLength: number; contentType?: string };
    try {
      head = await this.r2Storage.headObject(dto.storageKey);
    } catch (headErr: any) {
      this.logger.warn(
        `Confirmation failed: Object [${dto.storageKey}] not found in R2: ${headErr?.message}`,
      );
      throw new NotFoundException(
        `Uploaded video object was not found in storage. Ensure browser upload completed: ${headErr?.message}`,
      );
    }

    if (!head.contentLength || head.contentLength <= 0) {
      await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
      throw new BadRequestException('Uploaded video object is empty (0 bytes). Upload failed or was aborted.');
    }

    if (head.contentLength > MAX_FILE_BYTES) {
      await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
      throw new BadRequestException(
        `Uploaded video file size (${(head.contentLength / (1024 * 1024)).toFixed(1)} MB) exceeds maximum 100 MB limit`,
      );
    }

    const keyExt = path.extname(dto.storageKey).toLowerCase();
    const SUPPORTED_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.mkv']);
    if (!SUPPORTED_EXTENSIONS.has(keyExt)) {
      await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
      throw new BadRequestException(
        `Invalid storage key extension "${keyExt}". Must be one of .mp4, .webm, .mov, .mkv`,
      );
    }

    const rawHeadMime = (head.contentType || '').toLowerCase().split(';')[0].trim();
    const isValidMime =
      rawHeadMime === 'video/mp4' ||
      rawHeadMime === 'video/webm' ||
      rawHeadMime === 'video/quicktime' ||
      rawHeadMime === 'video/x-matroska' ||
      rawHeadMime === 'video/mkv' ||
      rawHeadMime.startsWith('video/') ||
      rawHeadMime === 'application/octet-stream';

    if (!isValidMime) {
      await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
      throw new BadRequestException(`Invalid content type "${head.contentType}" for video profile.`);
    }

    const clientDuration = dto.durationSeconds ?? dto.clientDurationSeconds;
    if (clientDuration !== undefined && clientDuration !== null) {
      if (typeof clientDuration !== 'number' || !Number.isFinite(clientDuration) || clientDuration <= 0) {
        throw new BadRequestException('A valid, positive video duration in seconds is required');
      }
      if (clientDuration < MIN_DURATION_TOLERANCE_SECONDS) {
        await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
        throw new BadRequestException(
          `Video duration (${Math.round(clientDuration)}s) is shorter than minimum required 30 seconds`,
        );
      }
      if (clientDuration > MAX_DURATION_TOLERANCE_SECONDS) {
        await this.r2Storage.deleteObject(dto.storageKey).catch(() => {});
        throw new BadRequestException(
          `Video duration (${Math.round(clientDuration)}s) exceeds maximum allowed 5 minutes (300 seconds)`,
        );
      }
    }

    const finalDuration =
      typeof clientDuration === 'number' && Number.isFinite(clientDuration) && clientDuration > 0
        ? clientDuration
        : (profile.videoProfile?.durationSeconds || 60);

    const metricsData = {
      ...((profile.videoProfile?.metrics as Record<string, unknown>) || {}),
      currentUploadId: dto.uploadId,
      storageProvider: 'r2',
      r2Bucket: this.r2Storage.bucketName,
      mediaProcessing: {
        status: MediaProcessingStatus.COMPLETED,
        uploadId: dto.uploadId,
        completedAt: new Date().toISOString(),
      },
    };

    let videoProfile: VideoProfile;
    try {
      videoProfile = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.videoProfile.upsert({
          where: { candidateProfileId: profile.id },
          create: {
            candidateProfileId: profile.id,
            storageKey: dto.storageKey,
            thumbnailKey: null,
            durationSeconds: finalDuration,
            sizeBytes: head.contentLength,
            mimeType: head.contentType || 'video/mp4',
            consentGivenAt: new Date(),
            analysisStatus: VideoAnalysisStatus.NOT_STARTED,
            metrics: metricsData,
          },
          update: {
            storageKey: dto.storageKey,
            thumbnailKey: null,
            durationSeconds: finalDuration,
            sizeBytes: head.contentLength,
            mimeType: head.contentType || 'video/mp4',
            consentGivenAt: new Date(),
            analysisStatus: VideoAnalysisStatus.NOT_STARTED,
            metrics: metricsData,
          },
        });

        await tx.candidateProfile.update({
          where: { id: profile.id },
          data: {
            videoMode: CandidateVideoMode.PROFILE,
          },
        });

        return saved;
      });
    } catch (dbErr: any) {
      await this.r2Storage.deleteObject(dto.storageKey).catch((delErr: any) => {
        this.logger.warn(
          `Failed to clean up newly uploaded R2 object [${dto.storageKey}] after database rollback: ${delErr?.message}`,
        );
      });
      throw dbErr;
    }

    // Mark uploadId as consumed to prevent replay attacks
    this.markUploadConsumed(dto.uploadId);

    // Safely delete previous video artifacts only AFTER replacement DB commit succeeds.
    // Run cleanup asynchronously so the confirmation response does not wait for remote R2 deletions.
    if (profile.videoProfile && profile.videoProfile.storageKey !== dto.storageKey) {
      const oldStorageKey = profile.videoProfile.storageKey;
      const previousArtifacts = {
        storageKey: oldStorageKey,
        thumbnailKey: profile.videoProfile.thumbnailKey || null,
        snapshotKeys: profile.videoProfile.snapshotKeys || [],
        reportPdfKey: profile.videoProfile.reportPdfKey || null,
        metrics: profile.videoProfile.metrics,
      };

      this.deleteStorageArtifacts(previousArtifacts).catch((cleanupErr: any) => {
        this.logger.error(
          `Async cleanup failed: Could not delete superseded video artifacts for candidateProfile [${profile.id}] key [${oldStorageKey}]: ${cleanupErr?.message}`,
          cleanupErr?.stack,
        );
      });
    }

    this.logger.log(
      `Direct R2 video upload confirmed successfully for candidate [${profile.id}] key [${dto.storageKey}] (${head.contentLength} bytes)`,
    );

    let playbackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null; storageProvider?: 'r2' | 'local' } = {};
    try {
      const generated = await this.generatePlaybackUrls(videoProfile, '/api/v1/candidate/video-profile');
      playbackUrls = {
        playbackUrl: generated.playbackUrl,
        thumbnailUrl: null,
        storageProvider: generated.storageProvider,
      };
    } catch (err: any) {
      this.logger.warn(`Could not generate candidate playback URL: ${err.message}`);
    }

    return {
      id: videoProfile.id,
      hasVideo: true,
      videoMode: CandidateVideoMode.PROFILE,
      videoInterviewStatus: interviewStatus,
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: videoProfile.durationSeconds,
      sizeBytes: videoProfile.sizeBytes,
      mimeType: videoProfile.mimeType,
      analysisStatus: videoProfile.analysisStatus as VideoAnalysisStatus,
      consentGivenAt: videoProfile.consentGivenAt,
      hasThumbnail: false,
      createdAt: videoProfile.createdAt,
      updatedAt: videoProfile.updatedAt,
      mediaProcessing: {
        status: MediaProcessingStatus.COMPLETED,
        completedAt: new Date().toISOString(),
      },
      metrics: videoProfile.metrics,
      ...playbackUrls,
    };
  }

  /**
   * Direct Cloudflare R2 candidate video upload (Phase 1 Simplification).
   * 1. Validates actor authentication, candidate ownership, payload size (<= 100MB), and MIME type.
   * 2. Validates duration (30s - 300s) and consent.
   * 3. Validates mutual exclusivity (AI video interview not active).
   * 4. Uploads the original file directly to private Cloudflare R2 (no FFmpeg transcoding, no BullMQ queue).
   * 5. Atomically persists VideoProfile metadata to PostgreSQL (storing R2 key, size, duration; thumbnailKey: null).
   * 6. Cleans up newly uploaded R2 object if DB update fails; safely deletes previous video only after replacement succeeds.
   * 7. Returns completed VideoProfileResponse immediately with pre-signed playback URL.
   */
  async uploadVideoProfile(
    actor: AuthenticatedUser,
    file: { originalname?: string; buffer: Buffer; mimetype?: string; size?: number },
    dto: UploadVideoProfileDto,
  ): Promise<VideoProfileResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('A non-empty video file payload is required');
    }

    if (dto.consent !== true && dto.consentGiven !== true) {
      throw new BadRequestException('Consent is required to save and analyze your video profile');
    }

    if (file.buffer.length > MAX_FILE_BYTES) {
      throw new BadRequestException(
        `Video file size (${(file.buffer.length / (1024 * 1024)).toFixed(1)} MB) exceeds maximum 100 MB limit`,
      );
    }

    const rawMime = (file.mimetype || '').toLowerCase();
    const normalizedMime = rawMime.split(';')[0].trim();
    const ext = path.extname(file.originalname || '').toLowerCase();

    // Explicit supported formats configuration (MP4, WebM, QuickTime MOV, Matroska MKV)
    const SUPPORTED_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.mkv']);
    const MIME_MAP: Record<string, { mime: string; ext: string }> = {
      'video/mp4': { mime: 'video/mp4', ext: '.mp4' },
      'video/webm': { mime: 'video/webm', ext: '.webm' },
      'video/quicktime': { mime: 'video/quicktime', ext: '.mov' },
      'video/x-matroska': { mime: 'video/x-matroska', ext: '.mkv' },
      'video/mkv': { mime: 'video/x-matroska', ext: '.mkv' },
    };
    const EXT_MAP: Record<string, { mime: string; ext: string }> = {
      '.mp4': { mime: 'video/mp4', ext: '.mp4' },
      '.webm': { mime: 'video/webm', ext: '.webm' },
      '.mov': { mime: 'video/quicktime', ext: '.mov' },
      '.mkv': { mime: 'video/x-matroska', ext: '.mkv' },
    };

    // If extension is provided and not in supported set, reject immediately
    if (ext && !SUPPORTED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `Unsupported video file extension "${ext}". Accepted formats: MP4 (.mp4), WebM (.webm), MOV (.mov), MKV (.mkv).`,
      );
    }

    // Determine canonical MIME type and extension
    let canonicalType = MIME_MAP[normalizedMime];
    if (!canonicalType && ext && EXT_MAP[ext]) {
      // If MIME is generic or absent (e.g. application/octet-stream) but extension is valid
      if (!normalizedMime || normalizedMime === 'application/octet-stream') {
        canonicalType = EXT_MAP[ext];
      }
    }

    // If neither MIME nor extension resolves to an explicitly supported format, reject
    if (!canonicalType) {
      throw new BadRequestException(
        `Unsupported video format "${file.mimetype || ext || 'unknown'}". Accepted formats: MP4, WebM, MOV, MKV.`,
      );
    }

    const videoExt = ext && SUPPORTED_EXTENSIONS.has(ext) ? ext : canonicalType.ext;
    const contentType = canonicalType.mime;

    // Duration validation (30s to 300s / 5 minutes)
    // NOTE / LIMITATION: In Phase 1 direct upload, duration is client-provided and therefore untrusted.
    // FFmpeg/FFprobe media probing is intentionally bypassed in Phase 1 to avoid worker overhead and container dependencies.
    // Client-reported duration validates form metadata only; it does NOT verify the actual media duration inside the container.
    const clientDuration = dto.durationSeconds ?? dto.clientDurationSeconds;

    if (
      clientDuration === undefined ||
      clientDuration === null ||
      typeof clientDuration !== 'number' ||
      !Number.isFinite(clientDuration) ||
      clientDuration <= 0
    ) {
      throw new BadRequestException(
        'A valid, positive video duration in seconds (between 30 and 300 seconds) is required',
      );
    }

    if (clientDuration < MIN_DURATION_TOLERANCE_SECONDS) {
      throw new BadRequestException(
        `Video duration (${Math.round(clientDuration)}s) is shorter than minimum required 30 seconds`,
      );
    }

    if (clientDuration > MAX_DURATION_TOLERANCE_SECONDS) {
      throw new BadRequestException(
        `Video duration (${Math.round(clientDuration)}s) exceeds maximum allowed 5 minutes (300 seconds)`,
      );
    }

    const finalDuration = clientDuration;

    // Load candidate profile
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found');
    }

    // Server-side mutual exclusivity check
    const mode = profile.videoMode as CandidateVideoMode;
    const interviewStatus = profile.videoInterviewStatus as VideoInterviewStatus;
    if (
      mode === CandidateVideoMode.INTERVIEW ||
      interviewStatus === VideoInterviewStatus.IN_PROGRESS ||
      interviewStatus === VideoInterviewStatus.COMPLETED
    ) {
      throw new ConflictException(
        'Cannot upload video profile when AI Video Interview is active or chosen. Delete or reset interview first.',
      );
    }

    if (!this.r2Storage.isConfigured()) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 candidate media storage is not configured or unavailable. New video uploads require R2.',
      );
    }

    // Generate permanent R2 object key
    const storageKey = this.r2Storage.generateVideoKey(profile.id, videoExt);

    // Upload original file buffer directly to Cloudflare R2 with normalized MIME type
    await this.r2Storage.uploadVideo({
      key: storageKey,
      buffer: file.buffer,
      contentType,
      metadata: {
        candidateProfileId: profile.id,
        userId: actor.userId,
      },
    });

    // Persist VideoProfile record & update candidateProfile.videoMode in PostgreSQL atomically via a transaction
    let videoProfile: VideoProfile;
    try {
      const metricsData = {
        ...((profile.videoProfile?.metrics as Record<string, unknown>) || {}),
        storageProvider: 'r2',
        r2Bucket: this.r2Storage.bucketName,
        mediaProcessing: {
          status: MediaProcessingStatus.COMPLETED,
          completedAt: new Date().toISOString(),
        },
      };

      videoProfile = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.videoProfile.upsert({
          where: { candidateProfileId: profile.id },
          create: {
            candidateProfileId: profile.id,
            storageKey,
            thumbnailKey: null,
            durationSeconds: finalDuration,
            sizeBytes: file.buffer.length,
            mimeType: contentType,
            consentGivenAt: new Date(),
            analysisStatus: VideoAnalysisStatus.NOT_STARTED,
            metrics: metricsData,
          },
          update: {
            storageKey,
            thumbnailKey: null,
            durationSeconds: finalDuration,
            sizeBytes: file.buffer.length,
            mimeType: contentType,
            consentGivenAt: new Date(),
            analysisStatus: VideoAnalysisStatus.NOT_STARTED,
            metrics: metricsData,
          },
        });

        await tx.candidateProfile.update({
          where: { id: profile.id },
          data: {
            videoMode: CandidateVideoMode.PROFILE,
          },
        });

        return saved;
      });
    } catch (dbErr: any) {
      // If either database operation fails, the transaction rolls back completely.
      // At this point, it is guaranteed that the database does NOT reference this new storageKey.
      // Only now may we clean up the newly uploaded R2 object so it does not linger as an orphan.
      // The previous video in R2 or local vault remains untouched because replacement failed.
      await this.r2Storage.deleteObject(storageKey).catch((delErr: any) => {
        this.logger.warn(
          `Failed to clean up newly uploaded R2 object [${storageKey}] after database rollback: ${delErr?.message}`,
        );
      });
      throw dbErr;
    }

    // DB update succeeded: safely delete previous video artifacts only AFTER replacement succeeds
    if (profile.videoProfile) {
      // Defensive safeguard: ensure we NEVER delete the newly saved video key
      const previousArtifacts = {
        storageKey: profile.videoProfile.storageKey !== storageKey ? profile.videoProfile.storageKey : '',
        thumbnailKey: profile.videoProfile.thumbnailKey || null,
        snapshotKeys: profile.videoProfile.snapshotKeys || [],
        reportPdfKey: profile.videoProfile.reportPdfKey || null,
        metrics: profile.videoProfile.metrics,
      };

      try {
        await this.deleteStorageArtifacts(previousArtifacts);
      } catch (cleanupErr: any) {
        // Keep cleanup failures from turning a successful upload into a failed response,
        // but log so orphaned objects can be tracked and investigated.
        this.logger.error(
          `Failed to clean up superseded video artifacts for candidateProfile [${profile.id}] key [${profile.videoProfile.storageKey}]: ${cleanupErr?.message}`,
          cleanupErr?.stack,
        );
      }
    }

    this.logger.log(
      `Direct R2 video upload completed successfully for candidate [${profile.id}] key [${storageKey}] (${file.buffer.length} bytes)`,
    );

    // Generate pre-signed playback URL
    let playbackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null; storageProvider?: 'r2' | 'local' } = {};
    try {
      const generated = await this.generatePlaybackUrls(videoProfile, '/api/v1/candidate/video-profile');
      playbackUrls = {
        playbackUrl: generated.playbackUrl,
        thumbnailUrl: null,
        storageProvider: generated.storageProvider,
      };
    } catch (err: any) {
      this.logger.warn(`Could not generate candidate playback URL: ${err.message}`);
    }

    return {
      id: videoProfile.id,
      hasVideo: true,
      videoMode: CandidateVideoMode.PROFILE,
      videoInterviewStatus: interviewStatus,
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: videoProfile.durationSeconds,
      sizeBytes: videoProfile.sizeBytes,
      mimeType: videoProfile.mimeType,
      analysisStatus: videoProfile.analysisStatus as VideoAnalysisStatus,
      consentGivenAt: videoProfile.consentGivenAt,
      hasThumbnail: false,
      createdAt: videoProfile.createdAt,
      updatedAt: videoProfile.updatedAt,
      mediaProcessing: {
        status: MediaProcessingStatus.COMPLETED,
        completedAt: new Date().toISOString(),
      },
      metrics: videoProfile.metrics,
      ...playbackUrls,
    };
  }



  /**
   * Retrieves sanitized media processing status for candidate self-service.
   * Exposes no R2 credentials, private staging keys, bucket names, or internal paths.
   */
  async getVideoProcessingStatus(
    actor: AuthenticatedUser,
  ): Promise<VideoProcessingStatusResponse> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile || !profile.videoProfile) {
      return {
        hasVideo: false,
        status: MediaProcessingStatus.IDLE,
      };
    }

    const video = profile.videoProfile;
    const metrics = (video.metrics as Record<string, any>) || {};
    const mediaProcessing = metrics.mediaProcessing as {
      status?: MediaProcessingStatus;
      uploadId?: string;
      jobId?: string;
      error?: string;
      completedAt?: string;
      failedAt?: string;
    } | undefined;

    // Legacy or already completed video without mediaProcessing block
    if (!mediaProcessing) {
      const isStaging = video.storageKey.startsWith('staging/');
      if (isStaging) {
        return {
          hasVideo: false,
          status: MediaProcessingStatus.QUEUED,
          updatedAt: video.updatedAt.toISOString(),
        };
      }

      let playbackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null } = {};
      try {
        playbackUrls = await this.generatePlaybackUrls(video, '/api/v1/candidate/video-profile');
      } catch {
        playbackUrls = {};
      }

      return {
        hasVideo: true,
        status: MediaProcessingStatus.COMPLETED,
        durationSeconds: video.durationSeconds,
        sizeBytes: video.sizeBytes,
        playbackUrl: playbackUrls.playbackUrl,
        thumbnailUrl: playbackUrls.thumbnailUrl,
        updatedAt: video.updatedAt.toISOString(),
      };
    }

    if (mediaProcessing.status === MediaProcessingStatus.COMPLETED) {
      let playbackUrls: { playbackUrl?: string | null; thumbnailUrl?: string | null } = {};
      try {
        playbackUrls = await this.generatePlaybackUrls(video, '/api/v1/candidate/video-profile');
      } catch {
        playbackUrls = {};
      }

      return {
        hasVideo: true,
        status: MediaProcessingStatus.COMPLETED,
        uploadId: mediaProcessing.uploadId,
        durationSeconds: video.durationSeconds,
        sizeBytes: video.sizeBytes,
        playbackUrl: playbackUrls.playbackUrl,
        thumbnailUrl: playbackUrls.thumbnailUrl,
        updatedAt: video.updatedAt.toISOString(),
      };
    }

    if (mediaProcessing.status === MediaProcessingStatus.FAILED) {
      return {
        hasVideo: false,
        status: MediaProcessingStatus.FAILED,
        uploadId: mediaProcessing.uploadId,
        error: mediaProcessing.error || 'Video processing failed',
        updatedAt: video.updatedAt.toISOString(),
      };
    }

    // Status is QUEUED or PROCESSING
    return {
      hasVideo: false,
      status: mediaProcessing.status || MediaProcessingStatus.PROCESSING,
      uploadId: mediaProcessing.uploadId,
      updatedAt: video.updatedAt.toISOString(),
    };
  }



  /**
   * Deletes video profile, thumbnail, and all associated artifacts.
   * Resets candidateProfile.videoMode to NONE (idempotent).
   */
  async deleteVideoProfile(actor: AuthenticatedUser): Promise<{ success: boolean; message: string }> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile) {
      throw new NotFoundException('Candidate profile not found');
    }

    if (!profile.videoProfile) {
      // Idempotent: already deleted
      if (profile.videoMode !== CandidateVideoMode.NONE) {
        await this.prisma.candidateProfile.update({
          where: { id: profile.id },
          data: { videoMode: CandidateVideoMode.NONE },
        }).catch((err) => {
          this.logger.warn(`Failed to reset videoMode for candidateProfile ${profile.id}: ${err.message}`);
        });
      }
      return { success: true, message: 'No video profile present' };
    }

    const videoProfileToDelete = profile.videoProfile;

    // Delete database record first to establish canonical state and prevent race conditions.
    // Catch P2025 specifically if concurrent calls or prior requests already removed the record.
    try {
      await this.prisma.videoProfile.delete({
        where: { id: videoProfileToDelete.id },
      });
    } catch (error: any) {
      const isP2025 =
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') ||
        error?.code === 'P2025';
      if (!isP2025) {
        // Do not hide unrelated database failures
        throw error;
      }
      this.logger.warn(
        `VideoProfile ${videoProfileToDelete.id} for candidateProfile ${profile.id} was already deleted or missing (P2025).`,
      );
    }

    // Reset videoMode to NONE
    await this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { videoMode: CandidateVideoMode.NONE },
    }).catch((err) => {
      this.logger.warn(`Failed to reset videoMode for candidateProfile ${profile.id}: ${err.message}`);
    });

    // Delete stored media files (video, thumbnail, snapshots, report PDF) only after database record deletion
    await this.deleteStorageArtifacts(videoProfileToDelete);

    this.logger.log(`Deleted video profile for candidateProfile ${profile.id}`);

    return { success: true, message: 'Video profile removed successfully' };
  }

  /**
   * Updates AI analysis results (transcript, scores, summary).
   * CRITICAL SECURITY & DATA INTEGRITY:
   * Merges metrics while strictly preserving existing storageProvider and r2Bucket metadata.
   */
  async updateVideoAnalysis(
    videoProfileId: string,
    data: {
      analysisStatus?: VideoAnalysisStatus;
      transcript?: string | null;
      fluencyScore?: number | null;
      communicationScore?: number | null;
      grammarScore?: number | null;
      analysisSummary?: Record<string, unknown>;
      metrics?: Record<string, unknown>;
    },
  ): Promise<VideoProfile> {
    const existing = await this.prisma.videoProfile.findUnique({
      where: { id: videoProfileId },
    });
    if (!existing) {
      throw new NotFoundException('Video profile not found');
    }

    const existingMetrics = (existing.metrics as Record<string, unknown>) || {};
    const mergedMetrics = {
      ...existingMetrics,
      ...(data.metrics || {}),
      ...(existingMetrics.storageProvider
        ? { storageProvider: existingMetrics.storageProvider }
        : {}),
      ...(existingMetrics.r2Bucket ? { r2Bucket: existingMetrics.r2Bucket } : {}),
    };

    return this.prisma.videoProfile.update({
      where: { id: videoProfileId },
      data: {
        ...(data.analysisStatus ? { analysisStatus: data.analysisStatus } : {}),
        ...(data.transcript !== undefined ? { transcript: data.transcript } : {}),
        ...(data.fluencyScore !== undefined ? { fluencyScore: data.fluencyScore } : {}),
        ...(data.communicationScore !== undefined ? { communicationScore: data.communicationScore } : {}),
        ...(data.grammarScore !== undefined ? { grammarScore: data.grammarScore } : {}),
        ...(data.analysisSummary ? { analysisSummary: data.analysisSummary as any } : {}),
        metrics: mergedMetrics as any,
        analyzedAt: new Date(),
      },
    });
  }

  /**
   * Candidate self-service: retrieves authorized, short-lived presigned playback URLs.
   */
  async getCandidatePlaybackUrl(actor: AuthenticatedUser): Promise<{
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    if (!actor?.userId || actor.role !== UserRole.CANDIDATE) {
      throw new UnauthorizedException('Valid candidate authentication required');
    }

    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile || !profile.videoProfile) {
      throw new NotFoundException('No video profile found');
    }

    return this.generatePlaybackUrls(profile.videoProfile, '/api/v1/candidate/video-profile');
  }

  /**
   * Streams video with HTTP 206 Range support for seamless seeking and playback.
   * If stored in R2, redirects with HTTP 307 to short-lived presigned URL.
   */
  async streamVideo(
    actor: AuthenticatedUser,
    rangeHeader: string | undefined,
    res: Response,
  ): Promise<void> {
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile?.videoProfile) {
      throw new NotFoundException('Video profile not found');
    }

    const video = profile.videoProfile;
    if (this.isR2Video(video) && this.r2Storage.isConfigured()) {
      const presignedUrl = await this.r2Storage.getPresignedPlaybackUrl(video.storageKey);
      res.redirect(307, presignedUrl);
      return;
    }

    await this.pipeMediaStream(video.storageKey, rangeHeader, res, 'video/mp4');
  }

  /**
   * Serves video thumbnail image.
   * If stored in R2, redirects with HTTP 307 to short-lived presigned URL.
   */
  async streamThumbnail(actor: AuthenticatedUser, res: Response): Promise<void> {
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId: actor.userId },
      include: { videoProfile: true },
    });

    if (!profile?.videoProfile?.thumbnailKey) {
      throw new NotFoundException('Thumbnail not found');
    }

    const video = profile.videoProfile;
    if (this.isR2Video(video) && this.r2Storage.isConfigured()) {
      const presignedUrl = await this.r2Storage.getPresignedPlaybackUrl(video.thumbnailKey);
      res.redirect(307, presignedUrl);
      return;
    }

    const obj = await this.storage.retrievePrivateObject(video.thumbnailKey);
    res.setHeader('Content-Type', obj.contentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(obj.buffer);
  }

  /**
   * Asserts that actor is an authenticated user with recruiter or administrator permissions.
   */
  assertRecruiterViewer(actor: AuthenticatedUser): void {
    if (!actor?.userId) {
      throw new UnauthorizedException('Valid recruiter authentication required');
    }

    const allowedRoles: UserRole[] = [
      UserRole.RECRUITER,
      UserRole.ORGANISATION_ADMIN,
      UserRole.ORGANISATION_SUPER_ADMIN,
      UserRole.PLATFORM_SUPER_ADMIN,
      UserRole.PLATFORM_ADMIN,
    ];

    if (!allowedRoles.includes(actor.role)) {
      throw new ForbiddenException('Access denied: Recruiter or administrator role required');
    }

    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.PLATFORM_ADMIN &&
      !actor.organisationId
    ) {
      throw new ForbiddenException('Access denied: Active organisation membership required');
    }
  }

  /**
   * Resolves a candidate and their video profile for recruiter viewing.
   * Universal recruiter viewing rule:
   * Access is NOT restricted by organisation boundary, application status, or bridge records.
   * Supports candidate lookup by:
   * 1. ATS Candidate ID (candidates table)
   * 2. CandidateProfile ID (candidate_profiles table)
   * 3. Candidate User ID (users table)
   */
  async resolveCandidateForRecruiter(candidateId: string): Promise<{
    candidateId: string;
    candidateName: string;
    profile: {
      videoMode?: string | null;
      videoInterviewStatus?: string | null;
    } | null;
    video: VideoProfile | null;
  }> {
    if (!candidateId) {
      throw new NotFoundException('Candidate identifier is required');
    }

    // 1. Try finding by ATS Candidate id
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        user: {
          include: {
            candidateProfile: {
              include: { videoProfile: true },
            },
          },
        },
      },
    });

    if (candidate) {
      const profile = candidate.user?.candidateProfile || null;
      return {
        candidateId: candidate.id,
        candidateName: `${candidate.firstName} ${candidate.lastName || ''}`.trim(),
        profile,
        video: profile?.videoProfile || null,
      };
    }

    // 2. Try finding by CandidateProfile id or User id (e.g. unbridged Global Talent Pool candidate)
    const profile = await this.prisma.candidateProfile.findFirst({
      where: {
        OR: [{ id: candidateId }, { userId: candidateId }],
      },
      include: {
        user: true,
        videoProfile: true,
      },
    });

    if (profile) {
      return {
        candidateId,
        candidateName: `${profile.user.firstName} ${profile.user.lastName || ''}`.trim(),
        profile,
        video: profile.videoProfile || null,
      };
    }

    // 3. Try finding by User id directly
    const user = await this.prisma.user.findUnique({
      where: { id: candidateId },
      include: {
        candidateProfile: {
          include: { videoProfile: true },
        },
      },
    });

    if (user) {
      const uProfile = user.candidateProfile || null;
      return {
        candidateId,
        candidateName: `${user.firstName} ${user.lastName || ''}`.trim(),
        profile: uProfile,
        video: uProfile?.videoProfile || null,
      };
    }

    throw new NotFoundException('Candidate not found');
  }

  /** Recruiter media preview is free, full playback costs one token once per organisation. */
  private async recruiterVideoScope(actor: AuthenticatedUser, video: VideoProfile) {
    this.assertRecruiterViewer(actor);
    const platformOversight = actor.role === UserRole.PLATFORM_SUPER_ADMIN || actor.role === UserRole.PLATFORM_ADMIN;
    const ctx = platformOversight ? null : await resolveOrgContext(this.prisma, actor);
    if (ctx && !can(ctx, 'candidates.read')) throw new ForbiddenException('Missing permission to view candidate profiles');
    const candidateProfile = await this.prisma.candidateProfile.findUnique({
      where: { id: video.candidateProfileId },
      select: { userId: true, visibleToRecruiters: true, blockedOrganisations: true,
        user: { select: { isActive: true, role: true } } },
    });
    if (!candidateProfile || !video.consentGivenAt || !candidateProfile.user.isActive || candidateProfile.user.role !== UserRole.CANDIDATE)
      throw new ForbiddenException('Candidate has not shared this recording');
    // Platform access is a separate oversight capability and never consumes an
    // organisation entitlement. Consent and an active candidate account still apply.
    if (platformOversight) return null;
    if (!ctx) throw new ForbiddenException('Active organisation membership required');
    if (candidateProfile.blockedOrganisations.includes(ctx.organisationId))
      throw new ForbiddenException('Candidate has blocked this organisation');
    if (!candidateProfile.visibleToRecruiters) {
      const linkedApplication = await this.prisma.application.count({
        where: { organisationId: ctx.organisationId, candidate: { userId: candidateProfile.userId } },
      });
      if (!linkedApplication) throw new ForbiddenException('Candidate has not enabled recruiter viewing');
    }
    return ctx;
  }

  private async recruiterVideoUnlocked(organisationId: string, videoProfileId: string): Promise<boolean> {
    return !!(await this.prisma.recruiterVideoUnlock.findUnique({
      where: { organisationId_videoProfileId: { organisationId, videoProfileId } },
      select: { id: true },
    }));
  }

  private async requireVideoUnlock(actor: AuthenticatedUser, video: VideoProfile): Promise<void> {
    const ctx = await this.recruiterVideoScope(actor, video);
    if (ctx && !(await this.recruiterVideoUnlocked(ctx.organisationId, video.id)))
      throw new ForbiddenException('Unlock this video for 1 token before playback');
  }

  async unlockRecruiterVideo(actor: AuthenticatedUser, candidateId: string) {
    if (actor.role !== UserRole.RECRUITER) throw new ForbiddenException('Only recruiters can purchase video access');
    this.assertRecruiterViewer(actor);
    const resolved = await this.resolveCandidateForRecruiter(candidateId);
    if (!resolved.video) throw new NotFoundException('Video profile is unavailable');
    const ctx = await this.recruiterVideoScope(actor, resolved.video);
    if (!ctx) throw new ForbiddenException('Recruiter organisation required');
    if (!this.tokens) throw new Error('Organisation token service is unavailable');
    const video = resolved.video;
    const key = `video-unlock:${ctx.organisationId}:${video.id}`;
    const transactionResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))::text`;
      const existing = await tx.recruiterVideoUnlock.findUnique({
        where: { organisationId_videoProfileId: { organisationId: ctx.organisationId, videoProfileId: video.id } },
      });
      if (existing) return { result: { unlocked: true, chargedTokens: 0 }, charge: null };
      const charge = await this.tokens!.consume(
        { organisationId: ctx.organisationId, userId: ctx.userId, role: ctx.role },
        { feature: 'RECRUITER_VIDEO_UNLOCK', amount: 1, idempotencyKey: key,
          referenceId: video.id, reason: 'Unlock candidate video profile' }, tx,
      );
      await tx.recruiterVideoUnlock.create({
        data: { organisationId: ctx.organisationId, videoProfileId: video.id,
          unlockedById: ctx.userId, tokensSpent: charge.charged ? 1 : 0 },
      });
      return { result: { unlocked: true, chargedTokens: charge.charged ? 1 : 0 }, charge };
    }, { maxWait: 15000, timeout: 20000 });
    if (transactionResult.charge) void this.tokens.publishCommittedSpend(ctx.organisationId, transactionResult.charge);
    return { ...transactionResult.result, candidateId, videoProfileId: video.id };
  }

  /**
   * Recruiter endpoint: retrieves candidate video profile status and details.
   * Universal recruiter viewing rule:
   * Any authenticated, authorized recruiter can view any candidate's video profile metadata.
   */
  async getRecruiterVideoProfile(
    actor: AuthenticatedUser,
    candidateId: string,
  ): Promise<VideoProfileResponse & { candidateId: string; candidateName: string }> {
    this.assertRecruiterViewer(actor);
    const resolved = await this.resolveCandidateForRecruiter(candidateId);
    const { profile, video, candidateName } = resolved;
    const ctx = video ? await this.recruiterVideoScope(actor, video) : null;
    const unlocked = !!video && (!ctx || await this.recruiterVideoUnlocked(ctx.organisationId, video.id));
    let thumbnailUrl: string | null = null;
    let playbackUrl: string | null = null;
    let storageProvider: 'r2' | 'local' | undefined;
    if (video) {
      try {
        const urls = await this.generatePlaybackUrls(video, `/api/v1/recruiter/candidates/${candidateId}/video-profile`);
        thumbnailUrl = urls.thumbnailUrl;
        if (unlocked) playbackUrl = urls.playbackUrl;
        storageProvider = urls.storageProvider;
      } catch (error: any) {
        this.logger.warn(`Could not generate recruiter preview URL: ${error.message}`);
      }
    }
    return {
      candidateId, candidateName,
      id: video?.id, hasVideo: !!video,
      unlocked, unlockCost: video && !unlocked ? 1 : 0,
      videoMode: (profile?.videoMode as CandidateVideoMode) || CandidateVideoMode.NONE,
      videoInterviewStatus: (profile?.videoInterviewStatus as VideoInterviewStatus) || VideoInterviewStatus.NOT_STARTED,
      canRecordProfile: false, canStartInterview: false,
      durationSeconds: video?.durationSeconds, sizeBytes: video?.sizeBytes, mimeType: video?.mimeType,
      analysisStatus: video?.analysisStatus as VideoAnalysisStatus,
      consentGivenAt: video?.consentGivenAt,
      hasThumbnail: !!video?.thumbnailKey, createdAt: video?.createdAt, updatedAt: video?.updatedAt,
      thumbnailUrl, playbackUrl, storageProvider,
      // Only recruiters are metered; preserve the existing administrator metadata behavior.
      ...(actor.role !== UserRole.RECRUITER ? {
        transcript: video?.transcript,
        fluencyScore: video?.fluencyScore,
        communicationScore: video?.communicationScore,
        grammarScore: video?.grammarScore,
        metrics: video?.metrics,
        analysisSummary: video?.analysisSummary,
      } : {}),
    };
  }

  /**
   * Recruiter endpoint: retrieves authorized, short-lived presigned playback URLs.
   * Universal recruiter viewing rule:
   * Any authenticated, authorized recruiter can obtain playback URLs for any candidate's video.
   * Does NOT consume unlock credits.
   */
  async getRecruiterPlaybackUrl(
    actor: AuthenticatedUser,
    candidateId: string,
  ): Promise<{
    candidateId: string;
    candidateName: string;
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    this.assertRecruiterViewer(actor);
    const resolved = await this.resolveCandidateForRecruiter(candidateId);

    if (!resolved.video) {
      throw new NotFoundException('Video profile not found for this candidate');
    }
    await this.requireVideoUnlock(actor, resolved.video);

    const urls = await this.generatePlaybackUrls(
      resolved.video,
      `/api/v1/recruiter/candidates/${candidateId}/video-profile`,
    );

    return {
      candidateId,
      candidateName: resolved.candidateName,
      ...urls,
    };
  }

  /**
   * Recruiter endpoint: streams candidate video.
   * If stored in R2, redirects with HTTP 307 to short-lived presigned URL.
   */
  async streamRecruiterVideo(
    actor: AuthenticatedUser,
    candidateId: string,
    rangeHeader: string | undefined,
    res: Response,
  ): Promise<void> {
    this.assertRecruiterViewer(actor);
    const resolved = await this.resolveCandidateForRecruiter(candidateId);

    if (!resolved.video) {
      throw new NotFoundException('Video profile not found for this candidate');
    }
    await this.requireVideoUnlock(actor, resolved.video);

    if (this.isR2Video(resolved.video) && this.r2Storage.isConfigured()) {
      const presignedUrl = await this.r2Storage.getPresignedPlaybackUrl(resolved.video.storageKey);
      res.redirect(307, presignedUrl);
      return;
    }

    await this.pipeMediaStream(resolved.video.storageKey, rangeHeader, res, 'video/mp4');
  }

  /**
   * Recruiter endpoint: streams candidate video thumbnail.
   * If stored in R2, redirects with HTTP 307 to short-lived presigned URL.
   */
  async streamRecruiterThumbnail(
    actor: AuthenticatedUser,
    candidateId: string,
    res: Response,
  ): Promise<void> {
    this.assertRecruiterViewer(actor);
    const resolved = await this.resolveCandidateForRecruiter(candidateId);

    if (!resolved.video?.thumbnailKey) {
      throw new NotFoundException('Thumbnail not found for this candidate');
    }
    await this.recruiterVideoScope(actor, resolved.video);

    if (this.isR2Video(resolved.video) && this.r2Storage.isConfigured()) {
      const presignedUrl = await this.r2Storage.getPresignedPlaybackUrl(resolved.video.thumbnailKey);
      res.redirect(307, presignedUrl);
      return;
    }

    const obj = await this.storage.retrievePrivateObject(resolved.video.thumbnailKey);
    res.setHeader('Content-Type', obj.contentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(obj.buffer);
  }

  /**
   * Identifies whether a video profile object resides in Cloudflare R2 or legacy local storage.
   * Checks explicit storageProvider marker in metrics and key prefix format.
   */
  isR2Video(video?: { storageKey?: string; metrics?: unknown } | null): boolean {
    if (!video) return false;
    const metrics = video.metrics as Record<string, unknown> | null;
    if (metrics && metrics.storageProvider === 'r2') return true;
    if (
      video.storageKey &&
      (video.storageKey.startsWith('r2://') || video.storageKey.startsWith('r2:'))
    ) {
      return true;
    }
    return false;
  }

  /**
   * Generates short-lived playback and thumbnail URLs.
   * Returns direct Cloudflare R2 presigned URLs for R2 objects, or streaming endpoints for legacy local objects.
   */
  async generatePlaybackUrls(
    video: { storageKey: string; thumbnailKey?: string | null; metrics?: unknown },
    fallbackPrefix: string,
  ): Promise<{
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    const isR2 = this.isR2Video(video);

    if (isR2 && this.r2Storage.isConfigured()) {
      const rawKey = video.storageKey.replace(/^r2:\/\//, '').replace(/^r2:/, '');
      const playbackUrl = await this.r2Storage.getPresignedPlaybackUrl(rawKey);
      let thumbnailUrl: string | null = null;
      if (video.thumbnailKey) {
        const rawThumb = video.thumbnailKey.replace(/^r2:\/\//, '').replace(/^r2:/, '');
        thumbnailUrl = await this.r2Storage.getPresignedPlaybackUrl(rawThumb);
      }

      return {
        playbackUrl,
        thumbnailUrl,
        expiresInSeconds: this.r2Storage.ttlSeconds,
        storageProvider: 'r2',
      };
    }

    return {
      playbackUrl: `${fallbackPrefix}/stream`,
      thumbnailUrl: video.thumbnailKey ? `${fallbackPrefix}/thumbnail` : null,
      expiresInSeconds: 900,
      storageProvider: 'local',
    };
  }

  /**
   * Helper to pipe media object with HTTP 206 Partial Content range support.
   */
  private async pipeMediaStream(
    storageKey: string,
    rangeHeader: string | undefined,
    res: Response,
    contentType = 'video/mp4',
  ): Promise<void> {
    const obj = await this.storage.retrievePrivateObject(storageKey);
    const totalSize = obj.buffer.length;

    if (!rangeHeader) {
      res.writeHead(200, {
        'Content-Length': totalSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
      });
      res.end(obj.buffer);
      return;
    }

    // Parse bytes=start-end range header
    const parts = rangeHeader.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

    if (isNaN(start) || start >= totalSize || end >= totalSize || start > end) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
      });
      res.end();
      return;
    }

    const chunk = obj.buffer.subarray(start, end + 1);
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunk.length,
      'Content-Type': contentType,
    });
    res.end(chunk);
  }

  /**
   * Cleans up all storage artifacts for a video profile.
   * Correctly dispatches to Cloudflare R2 or local vault based on explicit storage provider.
   */
  private async deleteStorageArtifacts(video: {
    storageKey: string;
    thumbnailKey?: string | null;
    snapshotKeys?: string[];
    reportPdfKey?: string | null;
    metrics?: unknown;
  }): Promise<void> {
    const isR2 = this.isR2Video(video);

    const deleteKey = async (key?: string | null) => {
      if (!key) return;
      const cleanKey = key.replace(/^r2:\/\//, '').replace(/^r2:/, '');
      if (isR2 && this.r2Storage.isConfigured()) {
        await this.r2Storage.deleteObject(cleanKey).catch(() => {});
      } else {
        await this.storage.deletePrivateObject(key).catch(() => {});
      }
    };

    await deleteKey(video.storageKey);
    await deleteKey(video.thumbnailKey);
    await deleteKey(video.reportPdfKey);
    if (Array.isArray(video.snapshotKeys)) {
      for (const snap of video.snapshotKeys) {
        await deleteKey(snap);
      }
    }
  }
}
