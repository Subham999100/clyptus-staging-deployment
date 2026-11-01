// ============================================================
// Clyptus Job Portal - Cloudflare R2 Storage Adapter Tests
// ============================================================

import { BadRequestException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { loadR2Config } from '../../config/r2.config';
import { R2StorageService } from './r2-storage.service';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

jest.mock('@aws-sdk/client-s3');
jest.mock('@aws-sdk/s3-request-presigner');

describe('Cloudflare R2 Configuration and Storage Adapter', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('R2 Configuration Validation (loadR2Config)', () => {
    it('should return isConfigured: false when no R2 environment variables are set', () => {
      delete process.env.R2_ACCOUNT_ID;
      delete process.env.R2_ACCESS_KEY_ID;
      delete process.env.R2_SECRET_ACCESS_KEY;
      delete process.env.R2_ENDPOINT;
      delete process.env.STORAGE_PROVIDER;
      delete process.env.ENABLE_R2_VIDEO_STORAGE;

      const config = loadR2Config(process.env);
      expect(config.isConfigured).toBe(false);
      expect(config.bucketName).toBe('clyptus-candidate-media');
      expect(config.playbackUrlTtlSeconds).toBe(900);
    });

    it('should fail clearly during startup if R2 is enabled but R2_ACCESS_KEY_ID is missing', () => {
      process.env.R2_ACCOUNT_ID = 'test_acc_123';
      delete process.env.R2_ACCESS_KEY_ID;
      process.env.R2_SECRET_ACCESS_KEY = 'test_sec_456';

      expect(() => loadR2Config(process.env)).toThrow(
        /Cloudflare R2 is enabled, but R2_ACCESS_KEY_ID is missing/,
      );
    });

    it('should fail clearly during startup if R2 is enabled but R2_SECRET_ACCESS_KEY is missing', () => {
      process.env.R2_ACCOUNT_ID = 'test_acc_123';
      process.env.R2_ACCESS_KEY_ID = 'test_key_123';
      delete process.env.R2_SECRET_ACCESS_KEY;

      expect(() => loadR2Config(process.env)).toThrow(
        /Cloudflare R2 is enabled, but R2_SECRET_ACCESS_KEY is missing/,
      );
    });

    it('should fail clearly during startup if neither account ID nor endpoint is configured', () => {
      delete process.env.R2_ACCOUNT_ID;
      delete process.env.R2_ENDPOINT;
      process.env.R2_ACCESS_KEY_ID = 'test_key_123';
      process.env.R2_SECRET_ACCESS_KEY = 'test_sec_456';

      expect(() => loadR2Config(process.env)).toThrow(
        /neither R2_ACCOUNT_ID nor R2_ENDPOINT is configured/,
      );
    });

    it('should fail clearly during startup if R2_ENDPOINT appends the bucket name', () => {
      process.env.R2_ACCESS_KEY_ID = 'test_key_123';
      process.env.R2_SECRET_ACCESS_KEY = 'test_sec_456';
      process.env.R2_BUCKET_NAME = 'clyptus-candidate-media';
      process.env.R2_ENDPOINT = 'https://acc123.r2.cloudflarestorage.com/clyptus-candidate-media';

      expect(() => loadR2Config(process.env)).toThrow(
        /must not contain bucket name/,
      );
    });

    it('should fail clearly during startup if R2_PLAYBACK_URL_TTL_SECONDS is negative or exceeds maximum', () => {
      process.env.R2_ACCOUNT_ID = 'acc123';
      process.env.R2_ACCESS_KEY_ID = 'key123';
      process.env.R2_SECRET_ACCESS_KEY = 'sec123';
      process.env.R2_PLAYBACK_URL_TTL_SECONDS = '0';

      expect(() => loadR2Config(process.env)).toThrow(/Invalid R2_PLAYBACK_URL_TTL_SECONDS/);

      process.env.R2_PLAYBACK_URL_TTL_SECONDS = '9999999';
      expect(() => loadR2Config(process.env)).toThrow(/Invalid R2_PLAYBACK_URL_TTL_SECONDS/);
    });

    it('should derive endpoint safely from account ID when explicit endpoint is omitted', () => {
      process.env.R2_ACCOUNT_ID = '7ebdf0cc212b366dc51c19c856d25a34';
      process.env.R2_ACCESS_KEY_ID = 'key123';
      process.env.R2_SECRET_ACCESS_KEY = 'sec123';
      delete process.env.R2_ENDPOINT;

      const config = loadR2Config(process.env);
      expect(config.isConfigured).toBe(true);
      expect(config.endpoint).toBe('https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com');
      expect(config.bucketName).toBe('clyptus-candidate-media');
      expect(config.playbackUrlTtlSeconds).toBe(900);
    });
  });

  describe('R2StorageService Adapter Operations', () => {
    let service: R2StorageService;
    let mockSend: jest.Mock;

    beforeEach(() => {
      process.env.R2_ACCOUNT_ID = '7ebdf0cc212b366dc51c19c856d25a34';
      process.env.R2_ACCESS_KEY_ID = 'test_access_key';
      process.env.R2_SECRET_ACCESS_KEY = 'test_secret_key';
      process.env.R2_BUCKET_NAME = 'clyptus-candidate-media';
      process.env.R2_PLAYBACK_URL_TTL_SECONDS = '900';

      mockSend = jest.fn().mockResolvedValue({});
      (S3Client as unknown as jest.Mock).mockImplementation(() => ({
        send: mockSend,
      }));
      (getSignedUrl as jest.Mock).mockResolvedValue('https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/candidates/p1/video.mp4?X-Amz-Signature=test');

      service = new R2StorageService();
    });

    it('should report isConfigured: true when initialized with valid credentials', () => {
      expect(service.isConfigured()).toBe(true);
      expect(service.bucketName).toBe('clyptus-candidate-media');
      expect(service.ttlSeconds).toBe(900);
    });

    it('should generate unique, non-guessable video and thumbnail object keys', () => {
      const videoKey1 = service.generateVideoKey('cand-prof-123');
      const videoKey2 = service.generateVideoKey('cand-prof-123');
      const thumbKey = service.generateThumbnailKey('cand-prof-123');

      expect(videoKey1).toMatch(/^candidates\/cand-prof-123\/video-[0-9a-f-]+\.mp4$/);
      expect(videoKey2).toMatch(/^candidates\/cand-prof-123\/video-[0-9a-f-]+\.mp4$/);
      expect(videoKey1).not.toBe(videoKey2);
      expect(thumbKey).toMatch(/^candidates\/cand-prof-123\/thumb-[0-9a-f-]+\.jpg$/);
    });

    it('should reject invalid keys with path traversal attempts', () => {
      expect(() => service.validateObjectKey('../secret.txt')).toThrow(BadRequestException);
      expect(() => service.validateObjectKey('/root/secret.txt')).toThrow(BadRequestException);
      expect(() => service.validateObjectKey('')).toThrow(BadRequestException);
    });

    it('should upload video to private R2 bucket with correct bucket, key, and content type', async () => {
      const buffer = Buffer.from('mock video data');
      const res = await service.uploadVideo({
        key: 'candidates/p1/video-test.mp4',
        buffer,
        contentType: 'video/mp4',
        metadata: { candidateProfileId: 'p1' },
      });

      expect(res.key).toBe('candidates/p1/video-test.mp4');
      expect(res.bucket).toBe('clyptus-candidate-media');
      expect(mockSend).toHaveBeenCalledWith(expect.any(PutObjectCommand));
    });

    it('should upload thumbnail to private R2 bucket with image/jpeg content type', async () => {
      const buffer = Buffer.from('mock jpeg data');
      const res = await service.uploadThumbnail({
        key: 'candidates/p1/thumb-test.jpg',
        buffer,
        contentType: 'image/jpeg',
      });

      expect(res.key).toBe('candidates/p1/thumb-test.jpg');
      expect(mockSend).toHaveBeenCalledWith(expect.any(PutObjectCommand));
    });

    it('should propagate R2 upload failures as InternalServerErrorException without silent local fallback', async () => {
      mockSend.mockRejectedValueOnce(new Error('R2 Network Timeout'));

      await expect(
        service.uploadVideo({
          key: 'candidates/p1/video-test.mp4',
          buffer: Buffer.from('test'),
          contentType: 'video/mp4',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('should generate short-lived presigned GET URLs with configured TTL', async () => {
      const url = await service.getPresignedPlaybackUrl('candidates/p1/video-test.mp4');

      expect(url).toContain('https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com');
      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(GetObjectCommand),
        { expiresIn: 900 },
      );
    });

    it('should generate short-lived presigned PUT upload URL with configured TTL and content type', async () => {
      const url = await service.getPresignedUploadUrl('candidates/p1/video-test.mp4', 'video/mp4', 600);

      expect(url).toContain('https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com');
      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(PutObjectCommand),
        { expiresIn: 600 },
      );
    });

    it('should inspect object existence and metadata using HeadObjectCommand', async () => {
      mockSend.mockResolvedValueOnce({
        ContentLength: 12345,
        ContentType: 'video/mp4',
        ETag: '"etag-123"',
      });

      const res = await service.headObject('candidates/p1/video-test.mp4');
      expect(res.contentLength).toBe(12345);
      expect(res.contentType).toBe('video/mp4');
      expect(mockSend).toHaveBeenCalledWith(expect.any(HeadObjectCommand));
    });

    it('should throw NotFoundException if headObject receives 404 or NotFound', async () => {
      const notFoundErr: any = new Error('NotFound');
      notFoundErr.name = 'NotFound';
      mockSend.mockRejectedValueOnce(notFoundErr);

      await expect(service.headObject('candidates/p1/video-missing.mp4')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should delete object from private R2 bucket', async () => {
      const deleted = await service.deleteObject('candidates/p1/video-test.mp4');
      expect(deleted).toBe(true);
      expect(mockSend).toHaveBeenCalledWith(expect.any(DeleteObjectCommand));
    });

    it('should return minimum required R2 CORS rules restricted to frontend origins', () => {
      const rules = service.getR2CorsConfiguration(['http://localhost:5173', 'http://localhost:5174']);
      expect(rules).toHaveLength(1);
      expect(rules[0].allowedOrigins).toEqual(['http://localhost:5173', 'http://localhost:5174']);
      expect(rules[0].allowedMethods).toEqual(['GET', 'HEAD', 'PUT']);
      expect(rules[0].allowedHeaders).toContain('Range');
      expect(rules[0].exposeHeaders).toContain('Content-Range');
    });
  });
});
