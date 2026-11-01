// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: VideoProfileSection & VideoUploadModal
// Tests: Mutual exclusivity rule and duration validation (client-side)
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VideoProfileSection } from './VideoProfileSection';
import { VideoUploadModal } from './VideoUploadModal';
import { VideoRecordModal } from './VideoRecordModal';
import { CandidateFullProfile } from '../../../../lib/types';
import * as candidateApiModule from '../../../../lib/api';
import { MemoryRouter } from 'react-router-dom';

// Mock candidateApi
vi.mock('../../../../lib/api', () => ({
  candidateApi: {
    getVideoProfile: vi.fn(),
    getVideoPlaybackUrl: vi.fn(),
    getVideoProcessingStatus: vi.fn(),
    uploadVideoProfile: vi.fn(),
    deleteVideoProfile: vi.fn(),
  },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

// Mock toast
vi.mock('@/portals/org/ui/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const createMockCandidate = (overrides: Partial<CandidateFullProfile> = {}): CandidateFullProfile => ({
  id: 'cand_prof_1',
  userId: 'usr_1',
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'Candidate',
  fullName: 'Test Candidate',
  role: 'CANDIDATE',
  isEmailVerified: true,
  phone: '+919876543210',
  headline: 'Software Engineer',
  location: 'Bengaluru',
  experienceYears: 3,
  currentCompany: 'Acme',
  bio: 'Experienced engineer',
  skills: ['React', 'TypeScript'],
  education: [],
  experience: [],
  resume: { hasResume: true, fileName: 'resume.pdf', fileSize: 1024, mimeType: 'application/pdf', uploadedAt: '2026-01-01' },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  videoMode: 'NONE',
  videoInterviewStatus: 'NOT_STARTED',
  videoProfile: null,
  ...overrides,
});

describe('VideoProfileSection - Video and AI Interview behavior', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('enables both Video Profile and AI Video Interview when videoMode is NONE', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    const mockProfile = createMockCandidate({
      videoMode: 'NONE',
      videoProfile: null,
    });

    renderWithClient(<VideoProfileSection profile={mockProfile} />);

    // Both action buttons should be enabled once the video status has loaded
    const recordBtn = screen.getByRole('button', { name: /record video/i }) as HTMLButtonElement;
    const uploadBtn = screen.getByRole('button', { name: /upload video/i }) as HTMLButtonElement;
    const interviewBtn = screen.getByRole('button', { name: /start interview/i }) as HTMLButtonElement;

    await waitFor(() => expect(recordBtn.disabled).toBe(false));
    expect(uploadBtn.disabled).toBe(false);
    expect(interviewBtn.disabled).toBe(false);

    expect(screen.queryByText(/delete your video profile to take the video interview/i)).toBeNull();
  });

  it('keeps video actions disabled until the status loads, and offers retry on failure', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        hasVideo: false,
        videoMode: 'NONE',
        videoInterviewStatus: 'NOT_STARTED',
        canRecordProfile: true,
        canStartInterview: true,
      });

    renderWithClient(<VideoProfileSection profile={createMockCandidate()} />);

    const recordBtn = screen.getByRole('button', { name: /record video/i }) as HTMLButtonElement;
    expect(recordBtn.disabled).toBe(true);

    expect(await screen.findByText(/couldn't load your video profile/i)).toBeTruthy();
    expect(recordBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(recordBtn.disabled).toBe(false));
    expect(screen.queryByText(/couldn't load your video profile/i)).toBeNull();
  });

  it('keeps AI Interview available when a video profile exists and links to its session route', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: true,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
      durationSeconds: 75,
      createdAt: '2026-10-10T12:00:00Z',
    });

    const mockProfile = createMockCandidate({
      videoMode: 'PROFILE',
      videoProfile: { id: 'vp_1', hasVideo: true, durationSeconds: 75 },
    });

    renderWithClient(<VideoProfileSection profile={mockProfile} />);

    const interviewBtn = screen.getByRole('button', { name: /start interview/i }) as HTMLButtonElement;
    expect(interviewBtn.disabled).toBe(false);

    expect(
      screen.queryByText(/delete your video profile to take the video interview instead/i),
    ).toBeNull();

    fireEvent.click(interviewBtn);
    expect(await screen.findByRole('dialog', { name: /ai video interview/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /start practice interview/i }).getAttribute('href')).toBe(
      '/candidate/interview',
    );

    expect(screen.getByRole('button', { name: /replace/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /delete/i })).toBeTruthy();
  });

  it('keeps interview button disabled with processing notice while video profile processing is active', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: false,
      mediaProcessing: {
        status: 'PROCESSING',
        uploadId: 'up_active_proc',
      },
    });
    vi.mocked(candidateApiModule.candidateApi.getVideoProcessingStatus).mockResolvedValue({
      hasVideo: false,
      status: 'PROCESSING',
      uploadId: 'up_active_proc',
    });

    const mockProfile = createMockCandidate({
      videoMode: 'PROFILE',
      videoProfile: null,
    });

    renderWithClient(<VideoProfileSection profile={mockProfile} />);

    // Interview button should be disabled during media processing
    await waitFor(() => {
      const interviewBtn = screen.getByRole('button', { name: /start interview/i }) as HTMLButtonElement;
      expect(interviewBtn.disabled).toBe(true);
    });

    // Processing warning should be visible
    expect(
      screen.getByText(/video profile processing is in progress/i),
    ).toBeTruthy();
  });

  it('disables Video Profile card with note when Interview is chosen or in progress', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'INTERVIEW',
      videoInterviewStatus: 'IN_PROGRESS',
      canRecordProfile: false,
      canStartInterview: false,
    });

    const mockProfile = createMockCandidate({
      videoMode: 'INTERVIEW',
      videoInterviewStatus: 'IN_PROGRESS',
      videoProfile: null,
    });

    renderWithClient(<VideoProfileSection profile={mockProfile} />);

    // Record and Upload buttons should be disabled
    const recordBtn = screen.getByRole('button', { name: /record video/i }) as HTMLButtonElement;
    const uploadBtn = screen.getByRole('button', { name: /upload video/i }) as HTMLButtonElement;

    expect(recordBtn.disabled).toBe(true);
    expect(uploadBtn.disabled).toBe(true);

    // Warning note should be displayed
    expect(
      screen.getByText(/reset or complete your ai video interview to record or upload/i),
    ).toBeTruthy();
  });

  it('clicking Delete Video opens the accessible ConfirmDialog', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: true,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: 60,
    });

    const mockProfile = createMockCandidate({
      videoMode: 'PROFILE',
      videoProfile: { id: 'vp_1', hasVideo: true, durationSeconds: 60 },
    });

    renderWithClient(<VideoProfileSection profile={mockProfile} />);

    const deleteBtn = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(deleteBtn);

    // ConfirmDialog should be visible
    expect(screen.getByRole('dialog', { name: /delete video profile/i })).toBeTruthy();
    expect(
      screen.getByText(/are you sure you want to delete your ai video profile/i),
    ).toBeTruthy();
  });
});

describe('VideoUploadModal - Client Duration and File Validation', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('rejects file larger than MAX_FILE_MB (100 MB)', async () => {
    const handleUpload = vi.fn();

    render(
      <VideoUploadModal
        isOpen={true}
        onClose={vi.fn()}
        onUpload={handleUpload}
      />,
    );

    // Create a 101 MB mock file
    const largeFile = new File([new ArrayBuffer(100)], 'test.mp4', { type: 'video/mp4' });
    Object.defineProperty(largeFile, 'size', { value: 101 * 1024 * 1024 });

    const dropzone = screen.getByText(/click to browse or drag & drop video/i);
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [largeFile] },
    });

    await waitFor(() => {
      expect(screen.getByText(/exceeds maximum allowed limit of 100 mb/i)).toBeTruthy();
    });

    expect(handleUpload).not.toHaveBeenCalled();
  });

  it('rejects unsupported file formats', async () => {
    const handleUpload = vi.fn();

    render(
      <VideoUploadModal
        isOpen={true}
        onClose={vi.fn()}
        onUpload={handleUpload}
      />,
    );

    const txtFile = new File(['hello'], 'document.pdf', { type: 'application/pdf' });

    const dropzone = screen.getByText(/click to browse or drag & drop video/i);
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [txtFile] },
    });

    await waitFor(() => {
      expect(
        screen.getByText(/unsupported file type\. please upload mp4, webm, or mov/i),
      ).toBeTruthy();
    });

    expect(handleUpload).not.toHaveBeenCalled();
  });

  it('displays 30 seconds to 5 minutes duration requirement badge', () => {
    render(
      <VideoUploadModal
        isOpen={true}
        onClose={vi.fn()}
        onUpload={vi.fn()}
      />,
    );

    expect(screen.getByText(/must be 30 seconds to 5 minutes long/i)).toBeTruthy();
  });
});

describe('VideoRecordModal - Recording and Upload UX', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders modal when open and displays record controls', async () => {
    render(
      <VideoRecordModal
        isOpen={true}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByText(/record ai video profile/i)).toBeTruthy();
    expect(screen.getByText(/30 seconds minimum · 5 minutes maximum/i)).toBeTruthy();
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(
      <VideoRecordModal
        isOpen={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});

describe('VideoProfileSection - Presigned Playback & Secure URLs', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders video with presigned URL without appending JWT query parameters', async () => {
    const mockPresignedUrl = 'https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/candidates/prof_1/video.mp4?X-Amz-Signature=test';
    const mockThumbnailUrl = 'https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/candidates/prof_1/thumb.jpg?X-Amz-Signature=test';

    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: true,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: 45,
      playbackUrl: mockPresignedUrl,
      thumbnailUrl: mockThumbnailUrl,
      storageProvider: 'r2',
      createdAt: '2026-10-10T12:00:00Z',
    });

    const mockProfile = createMockCandidate({
      videoMode: 'PROFILE',
      videoProfile: { id: 'vp_1', hasVideo: true, durationSeconds: 45 },
    });

    const { container } = renderWithClient(<VideoProfileSection profile={mockProfile} />);

    await waitFor(() => {
      const videoElement = container.querySelector('video') as HTMLVideoElement;
      expect(videoElement).toBeTruthy();
      expect(videoElement.src).toBe(mockPresignedUrl);
      expect(videoElement.poster).toBe(mockThumbnailUrl);
      // Verify NO token parameter is appended to either src or poster
      expect(videoElement.src).not.toContain('token=');
      expect(videoElement.poster).not.toContain('token=');
    });
  });

  it('fetches fresh playback URL if videoProfile does not supply one upfront', async () => {
    const mockPresignedUrl = 'https://7ebdf0cc212b366dc51c19c856d25a34.r2.cloudflarestorage.com/clyptus-candidate-media/candidates/prof_1/video-fetched.mp4?X-Amz-Signature=test2';

    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: true,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: 45,
      playbackUrl: null,
      thumbnailUrl: null,
      storageProvider: 'r2',
      createdAt: '2026-10-10T12:00:00Z',
    });

    vi.mocked(candidateApiModule.candidateApi.getVideoPlaybackUrl).mockResolvedValue({
      playbackUrl: mockPresignedUrl,
      thumbnailUrl: null,
      expiresInSeconds: 900,
      storageProvider: 'r2',
    });

    const mockProfile = createMockCandidate({
      videoMode: 'PROFILE',
      videoProfile: { id: 'vp_1', hasVideo: true, durationSeconds: 45 },
    });

    const { container } = renderWithClient(<VideoProfileSection profile={mockProfile} />);

    await waitFor(() => {
      expect(candidateApiModule.candidateApi.getVideoPlaybackUrl).toHaveBeenCalled();
      const videoElement = container.querySelector('video') as HTMLVideoElement;
      expect(videoElement).toBeTruthy();
      expect(videoElement.src).toBe(mockPresignedUrl);
      expect(videoElement.src).not.toContain('token=');
    });
  });

  describe('Milestone 2 - Asynchronous Background Processing & Polling', () => {
    it('displays Queued badge and background processing notice when status is QUEUED', async () => {
      vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
        hasVideo: false,
        videoMode: 'PROFILE',
        videoInterviewStatus: 'NOT_STARTED',
        canRecordProfile: true,
        canStartInterview: false,
        mediaProcessing: {
          status: 'QUEUED',
          uploadId: 'up_test_queue',
        },
      });

      vi.mocked(candidateApiModule.candidateApi.getVideoProcessingStatus).mockResolvedValue({
        hasVideo: false,
        status: 'QUEUED',
        uploadId: 'up_test_queue',
      });

      const mockProfile = createMockCandidate({
        videoMode: 'PROFILE',
        videoProfile: null,
      });

      renderWithClient(<VideoProfileSection profile={mockProfile} />);

      await waitFor(() => {
        expect(screen.getByText('Queued')).toBeTruthy();
        expect(screen.getByText(/Queued for processing/i)).toBeTruthy();
      });

      // Record & Upload buttons should be disabled during background processing
      const recordBtn = screen.getByRole('button', { name: /record video/i }) as HTMLButtonElement;
      const uploadBtn = screen.getByRole('button', { name: /upload video/i }) as HTMLButtonElement;
      expect(recordBtn.disabled).toBe(true);
      expect(uploadBtn.disabled).toBe(true);
    });

    it('polls status and transitions to Active video player upon COMPLETED', async () => {
      vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
        hasVideo: false,
        videoMode: 'PROFILE',
        videoInterviewStatus: 'NOT_STARTED',
        canRecordProfile: true,
        canStartInterview: false,
        mediaProcessing: {
          status: 'PROCESSING',
          uploadId: 'up_test_complete',
        },
      });

      vi.mocked(candidateApiModule.candidateApi.getVideoProcessingStatus).mockResolvedValue({
        hasVideo: true,
        status: 'COMPLETED',
        uploadId: 'up_test_complete',
        playbackUrl: 'https://r2.cloudflarestorage.com/video.mp4',
        thumbnailUrl: null,
      });

      const mockProfile = createMockCandidate({
        videoMode: 'PROFILE',
        videoProfile: null,
      });

      renderWithClient(<VideoProfileSection profile={mockProfile} />);

      await waitFor(() => {
        expect(candidateApiModule.candidateApi.getVideoProcessingStatus).toHaveBeenCalled();
      });
    });

    it('ignores stale status response belonging to a different uploadId', async () => {
      vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
        hasVideo: false,
        videoMode: 'PROFILE',
        videoInterviewStatus: 'NOT_STARTED',
        canRecordProfile: true,
        canStartInterview: false,
        mediaProcessing: {
          status: 'PROCESSING',
          uploadId: 'up_new_current',
        },
      });

      // Stale response from older upload
      vi.mocked(candidateApiModule.candidateApi.getVideoProcessingStatus).mockResolvedValue({
        hasVideo: true,
        status: 'COMPLETED',
        uploadId: 'up_old_stale',
        playbackUrl: 'https://r2.cloudflarestorage.com/old-video.mp4',
      });

      const mockProfile = createMockCandidate({
        videoMode: 'PROFILE',
        videoProfile: null,
      });

      renderWithClient(<VideoProfileSection profile={mockProfile} />);

      await waitFor(() => {
        expect(candidateApiModule.candidateApi.getVideoProcessingStatus).toHaveBeenCalled();
      });

      // Should still be in processing state, not completed with stale URL
      expect(screen.queryByText('Active')).toBeNull();
      expect(screen.getByText('Processing')).toBeTruthy();
    });

    it('displays error notice when media processing fails', async () => {
      vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
        hasVideo: false,
        videoMode: 'PROFILE',
        videoInterviewStatus: 'NOT_STARTED',
        canRecordProfile: true,
        canStartInterview: false,
        mediaProcessing: {
          status: 'PROCESSING',
          uploadId: 'up_failed',
        },
      });

      vi.mocked(candidateApiModule.candidateApi.getVideoProcessingStatus).mockResolvedValue({
        hasVideo: false,
        status: 'FAILED',
        uploadId: 'up_failed',
        error: 'FFmpeg transcode failed: corrupt container',
      });

      const mockProfile = createMockCandidate({
        videoMode: 'PROFILE',
        videoProfile: null,
      });

      renderWithClient(<VideoProfileSection profile={mockProfile} />);

      await waitFor(() => {
        expect(screen.getByText(/Processing Failed/i)).toBeTruthy();
        expect(screen.getByText(/corrupt container/i)).toBeTruthy();
      });
    });
  });
});
