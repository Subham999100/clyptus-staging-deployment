// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit & Integration Test: Step5VideoInterview
// Tests:
// 1. Entry point for 5-minute candidate self-introduction video
// 2. Clear instructions (introduction, experience, projects, skills, upskilling)
// 3. Reusable Record and Upload modals
// 4. Storage failure handling (R2 bucket failure / network error)
// 5. Successful persistence & onboarding finalization
// 6. Live AI interview preserved as COMING SOON
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Step5VideoInterview } from './Step5VideoInterview';
import * as candidateApiModule from '../../lib/api';
import { toast } from '@/portals/org/ui/toast';

// Mock candidateApi
vi.mock('../../lib/api', () => ({
  candidateApi: {
    getVideoProfile: vi.fn(),
    uploadVideoProfile: vi.fn(),
    deleteVideoProfile: vi.fn(),
    getVideoPlaybackUrl: vi.fn(),
    getVideoProcessingStatus: vi.fn(),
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
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('Step5VideoInterview (Candidate Onboarding)', () => {
  beforeEach(() => {
    if (!window.URL.createObjectURL) {
      window.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    } else {
      vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    }
    if (!window.URL.revokeObjectURL) {
      window.URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => {});
    }
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'video') {
        Object.defineProperty(el, 'duration', {
          value: 90,
          writable: true,
          configurable: true,
        });
        let internalHandler: any = null;
        Object.defineProperty(el, 'onloadedmetadata', {
          set(fn) {
            internalHandler = fn;
            setTimeout(() => {
              if (typeof internalHandler === 'function') {
                internalHandler(new Event('loadedmetadata'));
              }
            }, 10);
          },
          get() {
            return internalHandler;
          },
          configurable: true,
        });
      }
      return el;
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders active entry points for recording and uploading an optional 5-minute self-introduction video', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    const onSkip = vi.fn();
    const onBack = vi.fn();

    renderWithClient(
      <Step5VideoInterview
        onSkip={onSkip}
        onBack={onBack}
        isLoading={false}
      />,
    );

    // Verify header and main title
    expect(screen.getByText(/5-Minute Candidate Self-Introduction Video/i)).toBeTruthy();

    // Verify working action buttons are present and enabled
    const recordBtn = screen.getByRole('button', { name: /record video \(up to 5 min\)/i });
    const uploadBtn = screen.getByRole('button', { name: /upload video file/i });
    const skipBtn = screen.getByRole('button', { name: /skip for now/i });

    expect(recordBtn).toBeTruthy();
    expect(uploadBtn).toBeTruthy();
    expect(skipBtn).toBeTruthy();
    expect((recordBtn as HTMLButtonElement).disabled).toBe(false);
    expect((uploadBtn as HTMLButtonElement).disabled).toBe(false);
  });

  it('prompts candidate with instructions covering introduction, experience, projects, skills, and upskilling', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    renderWithClient(
      <Step5VideoInterview
        onSkip={vi.fn()}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    // Verify structured guidelines
    expect(screen.getByText(/what to cover in your 5-minute introduction/i)).toBeTruthy();
    expect(screen.getByText(/introduction & background/i)).toBeTruthy();
    expect(screen.getByText(/work experience & key projects/i)).toBeTruthy();
    expect(screen.getByText(/core technical skills/i)).toBeTruthy();
    expect(screen.getByText(/current upskilling & goals/i)).toBeTruthy();
  });

  it('keeps the separate real-time AI interview marked as COMING SOON with disabled action', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    renderWithClient(
      <Step5VideoInterview
        onSkip={vi.fn()}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    // AI interview section should be marked coming soon
    expect(screen.getByText(/interactive ai video interview/i)).toBeTruthy();
    const comingSoonBtn = screen.getByRole('button', { name: /start interview — coming soon/i }) as HTMLButtonElement;
    expect(comingSoonBtn).toBeTruthy();
    expect(comingSoonBtn.disabled).toBe(true);
  });

  it('clicking "Record Video" opens the VideoRecordModal', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    renderWithClient(
      <Step5VideoInterview
        onSkip={vi.fn()}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    const recordBtn = screen.getByRole('button', { name: /record video \(up to 5 min\)/i });
    fireEvent.click(recordBtn);

    // Modal should open and display recording controls
    expect(screen.getByText(/record ai video profile/i)).toBeTruthy();
  });

  it('clicking "Upload Video File" opens the VideoUploadModal', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    renderWithClient(
      <Step5VideoInterview
        onSkip={vi.fn()}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    const uploadBtn = screen.getByRole('button', { name: /upload video file/i });
    fireEvent.click(uploadBtn);

    // Upload modal should be rendered
    expect(screen.getByText(/upload video profile/i)).toBeTruthy();
    expect(screen.getByText(/must be 30 seconds to 5 minutes long/i)).toBeTruthy();
  });

  it('handles Cloudflare R2 storage failure by notifying candidate without breaking onboarding flow', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: false,
      videoMode: 'NONE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: true,
    });

    // Simulate R2 storage failure (503 Service Unavailable or R2 upload error)
    vi.mocked(candidateApiModule.candidateApi.uploadVideoProfile).mockRejectedValueOnce(
      new Error('Cloudflare R2 candidate media storage is not configured or unavailable'),
    );

    renderWithClient(
      <Step5VideoInterview
        onSkip={vi.fn()}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    // Open upload modal
    fireEvent.click(screen.getByRole('button', { name: /upload video file/i }));



    // Drop valid video file
    const file = new File(['valid_video_bits'], 'intro.mp4', { type: 'video/mp4' });
    const dropzone = screen.getByText(/click to browse or drag & drop video/i);
    fireEvent.drop(dropzone, { dataTransfer: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('intro.mp4')).toBeTruthy();
      expect(screen.getByText('1:30')).toBeTruthy();
    });

    // Check recruiter visibility consent
    const consentCheckbox = screen.getByRole('checkbox');
    fireEvent.click(consentCheckbox);

    // Click confirm upload inside modal
    const dialog = screen.getByRole('dialog', { name: /upload video profile/i });
    const submitBtn = within(dialog).getByRole('button', { name: /^upload video$/i });
    fireEvent.click(submitBtn);

    // Verify error toast was fired with storage failure message
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining('Cloudflare R2 candidate media storage is not configured or unavailable'),
      );
    });

    // Verify modal caught error and displays inline retry error message
    await waitFor(() => {
      expect(
        screen.getByText(/cloudflare r2 candidate media storage is not configured or unavailable/i),
      ).toBeTruthy();
    });
  });

  it('renders verified R2 media success card and allows finishing onboarding when video is present', async () => {
    vi.mocked(candidateApiModule.candidateApi.getVideoProfile).mockResolvedValue({
      hasVideo: true,
      videoMode: 'PROFILE',
      videoInterviewStatus: 'NOT_STARTED',
      canRecordProfile: true,
      canStartInterview: false,
      durationSeconds: 125,
      storageProvider: 'r2',
    });

    const onComplete = vi.fn();
    const onSkip = vi.fn();

    renderWithClient(
      <Step5VideoInterview
        onComplete={onComplete}
        onSkip={onSkip}
        onBack={vi.fn()}
        isLoading={false}
      />,
    );

    // Verify success card is displayed
    await waitFor(() => {
      expect(screen.getByText(/self-introduction video attached/i)).toBeTruthy();
      expect(screen.getByText(/cloudflare r2 media active/i)).toBeTruthy();
      expect(screen.getByText(/duration: 2:05/i)).toBeTruthy();
    });

    // Verify finish onboarding button is active and clicking it invokes completion
    const finishBtn = screen.getByRole('button', { name: /continue & finish onboarding/i });
    expect(finishBtn).toBeTruthy();

    fireEvent.click(finishBtn);
    expect(onComplete).toHaveBeenCalled();
  });
});
