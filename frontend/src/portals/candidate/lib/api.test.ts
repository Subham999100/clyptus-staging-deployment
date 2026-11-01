import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { candidateApi, candidateAxios } from './api';

vi.mock('axios', () => {
  const mockAxiosInstance = {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  };
  return {
    default: {
      ...mockAxiosInstance,
      create: vi.fn(() => mockAxiosInstance),
      put: vi.fn(),
    },
  };
});

describe('candidateApi.uploadVideoProfile (Direct R2 Upload & Strict Fallback Boundary)', () => {
  const mockFile = new File(['fake-video-content'], 'intro.webm', { type: 'video/webm' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('successfully completes direct R2 upload flow through Step 1, Step 2, and Step 3', async () => {
    // Step 1: initiateDirectUpload
    vi.mocked(candidateAxios.post).mockImplementation((url: string) => {
      if (url === '/candidate/video-profile/upload-url') {
        return Promise.resolve({
          data: {
            uploadUrl: 'https://r2.storage.com/presigned-put',
            storageKey: 'candidates/p1/video-123.webm',
            uploadId: 'up_test_nonce_123_sig',
            expiresInSeconds: 900,
            maxSizeBytes: 104857600,
            contentType: 'video/webm',
          },
        }) as any;
      }
      if (url === '/candidate/video-profile/complete-upload') {
        return Promise.resolve({
          data: {
            id: 'vp-1',
            hasVideo: true,
            storageKey: 'candidates/p1/video-123.webm',
          },
        }) as any;
      }
      return Promise.reject(new Error(`Unexpected POST to ${url}`));
    });

    // Step 2: axios.put directly to R2
    vi.mocked(axios.put).mockResolvedValue({ status: 200 } as any);

    const result = await candidateApi.uploadVideoProfile(mockFile, true, 45);

    expect(candidateAxios.post).toHaveBeenCalledWith(
      '/candidate/video-profile/upload-url',
      expect.objectContaining({
        contentType: 'video/webm',
        consent: true,
        durationSeconds: 45,
      }),
    );

    expect(axios.put).toHaveBeenCalledWith(
      'https://r2.storage.com/presigned-put',
      mockFile,
      expect.objectContaining({
        headers: { 'Content-Type': 'video/webm' },
      }),
    );

    expect(candidateAxios.post).toHaveBeenCalledWith(
      '/candidate/video-profile/complete-upload',
      expect.objectContaining({
        uploadId: 'up_test_nonce_123_sig',
        storageKey: 'candidates/p1/video-123.webm',
        consent: true,
      }),
    );

    expect(result).toEqual(expect.objectContaining({ id: 'vp-1', hasVideo: true }));
  });

  it('falls back to multipart upload ONLY when presigned endpoint returns confirmed 404', async () => {
    const error404: any = new Error('Not Found');
    error404.response = { status: 404 };

    vi.mocked(candidateAxios.post).mockImplementation((url: string) => {
      if (url === '/candidate/video-profile/upload-url') {
        return Promise.reject(error404);
      }
      if (url === '/candidate/video-profile') {
        return Promise.resolve({
          id: 'vp-legacy',
          hasVideo: true,
        }) as any;
      }
      return Promise.reject(new Error(`Unexpected POST to ${url}`));
    });

    const result = await candidateApi.uploadVideoProfile(mockFile, true, 60);

    // Multipart endpoint called with FormData
    expect(candidateAxios.post).toHaveBeenCalledWith(
      '/candidate/video-profile',
      expect.any(FormData),
      expect.any(Object),
    );
    expect(axios.put).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ id: 'vp-legacy', hasVideo: true }));
  });

  it('does NOT fall back to multipart when presigned endpoint returns 400 Bad Request (e.g. missing consent)', async () => {
    const error400: any = new Error('Bad Request: Consent is required');
    error400.response = { status: 400, data: { message: 'Consent is required' } };

    vi.mocked(candidateAxios.post).mockRejectedValue(error400);

    await expect(candidateApi.uploadVideoProfile(mockFile, false)).rejects.toEqual(error400);

    // Multipart endpoint MUST NOT be called
    expect(candidateAxios.post).not.toHaveBeenCalledWith(
      '/candidate/video-profile',
      expect.any(FormData),
      expect.any(Object),
    );
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('does NOT fall back to multipart when presigned endpoint returns 500 Internal Server Error', async () => {
    const error500: any = new Error('Internal Server Error');
    error500.response = { status: 500 };

    vi.mocked(candidateAxios.post).mockRejectedValue(error500);

    await expect(candidateApi.uploadVideoProfile(mockFile, true)).rejects.toEqual(error500);

    expect(candidateAxios.post).not.toHaveBeenCalledWith(
      '/candidate/video-profile',
      expect.any(FormData),
      expect.any(Object),
    );
  });

  it('does NOT fall back to multipart when direct R2 PUT fails (even with 404 status)', async () => {
    vi.mocked(candidateAxios.post).mockImplementation((url: string) => {
      if (url === '/candidate/video-profile/upload-url') {
        return Promise.resolve({
          data: {
            uploadUrl: 'https://r2.storage.com/presigned-put',
            storageKey: 'candidates/p1/video-123.webm',
            uploadId: 'up_test_nonce_123_sig',
          },
        }) as any;
      }
      return Promise.reject(new Error(`Unexpected POST to ${url}`));
    });

    const putError404: any = new Error('R2 PUT failed with 404');
    putError404.response = { status: 404 };
    vi.mocked(axios.put).mockRejectedValue(putError404);

    await expect(candidateApi.uploadVideoProfile(mockFile, true)).rejects.toEqual(putError404);

    // Multipart endpoint MUST NEVER be called once Step 2 has begun
    expect(candidateAxios.post).not.toHaveBeenCalledWith(
      '/candidate/video-profile',
      expect.any(FormData),
      expect.any(Object),
    );
  });

  it('does NOT fall back to multipart when complete-upload confirmation fails (even with 404 status)', async () => {
    const completeError404: any = new Error('Complete-upload confirmation returned 404: object not found');
    completeError404.response = { status: 404 };

    vi.mocked(candidateAxios.post).mockImplementation((url: string) => {
      if (url === '/candidate/video-profile/upload-url') {
        return Promise.resolve({
          data: {
            uploadUrl: 'https://r2.storage.com/presigned-put',
            storageKey: 'candidates/p1/video-123.webm',
            uploadId: 'up_test_nonce_123_sig',
          },
        }) as any;
      }
      if (url === '/candidate/video-profile/complete-upload') {
        return Promise.reject(completeError404);
      }
      return Promise.reject(new Error(`Unexpected POST to ${url}`));
    });

    vi.mocked(axios.put).mockResolvedValue({ status: 200 } as any);

    await expect(candidateApi.uploadVideoProfile(mockFile, true)).rejects.toEqual(completeError404);

    // Multipart endpoint MUST NEVER be called once confirmation has begun
    expect(candidateAxios.post).not.toHaveBeenCalledWith(
      '/candidate/video-profile',
      expect.any(FormData),
      expect.any(Object),
    );
  });
});
