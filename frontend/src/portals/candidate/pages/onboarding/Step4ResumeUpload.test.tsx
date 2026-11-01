import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Step4ResumeUpload } from './Step4ResumeUpload';
import * as candidateApiModule from '../../lib/api';

vi.mock('../../lib/api', () => ({
  candidateApi: {
    upload: vi.fn(),
    post: vi.fn(),
  },
}));

describe('Step4ResumeUpload (Candidate Onboarding)', () => {
  const defaultProps = {
    onSave: vi.fn().mockResolvedValue(undefined),
    onBack: vi.fn(),
    isLoading: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders two-column framed layout matching reference design', () => {
    render(<Step4ResumeUpload {...defaultProps} />);

    // Left Column Info
    expect(screen.getByText('STEP 4 OF 5')).toBeTruthy();
    expect(screen.getByText('Upload')).toBeTruthy();
    expect(screen.getByText('Resume')).toBeTruthy();
    expect(
      screen.getByText(/Upload your resume in PDF or DOCX format \(Max 8 MB\)/i),
    ).toBeTruthy();

    // Dropzone Elements
    expect(screen.getByText(/Drag and drop your resume here, or/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /browse files/i })).toBeTruthy();
    expect(screen.getByText(/Supported formats: PDF, DOC, DOCX \(Up to 8 MB\)/i)).toBeTruthy();

    // Security & Population Badges
    expect(screen.getByText(/Private & Encrypted/i)).toBeTruthy();
    expect(screen.getByText(/Auto Profile Population/i)).toBeTruthy();

    // Bottom Actions
    expect(screen.getByRole('button', { name: /Back/i })).toBeTruthy();
    const saveBtn = screen.getByRole('button', { name: /Save & Continue/i }) as HTMLButtonElement;
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.disabled).toBe(true);
  });

  it('calls onBack when clicking Back button', () => {
    const onBack = vi.fn();
    render(<Step4ResumeUpload {...defaultProps} onBack={onBack} />);

    const backBtn = screen.getByRole('button', { name: /Back/i });
    fireEvent.click(backBtn);

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders uploaded resume state with Replace button and enabled Save & Continue', () => {
    render(
      <Step4ResumeUpload
        {...defaultProps}
        initialResumeMeta={{
          hasResume: true,
          fileName: 'Charan_Resume_2026.pdf',
          fileSize: 153600,
          uploadedAt: '2026-10-29T12:00:00Z',
        }}
      />,
    );

    expect(screen.getByText('Charan_Resume_2026.pdf')).toBeTruthy();
    expect(screen.getByText(/150.0 KB · Encrypted & Stored Securely/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Replace Resume/i })).toBeTruthy();

    const saveBtn = screen.getByRole('button', { name: /Save & Continue/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
  });

  it('calls onSave when clicking Save & Continue with uploaded resume', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Step4ResumeUpload
        {...defaultProps}
        onSave={onSave}
        initialResumeMeta={{
          hasResume: true,
          fileName: 'Charan_Resume_2026.pdf',
          fileSize: 153600,
          uploadedAt: '2026-10-29T12:00:00Z',
        }}
      />,
    );

    const saveBtn = screen.getByRole('button', { name: /Save & Continue/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('rejects files larger than 8MB with validation error', async () => {
    render(<Step4ResumeUpload {...defaultProps} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // Create 9 MB dummy file
    const oversizedBlob = new Blob([new Uint8Array(9 * 1024 * 1024)], { type: 'application/pdf' });
    const oversizedFile = new File([oversizedBlob], 'huge_resume.pdf', { type: 'application/pdf' });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    await waitFor(() => {
      expect(screen.getByText(/File size exceeds the 8 MB maximum limit/i)).toBeTruthy();
    });
  });

  it('rejects files with unsupported extensions', async () => {
    render(<Step4ResumeUpload {...defaultProps} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const invalidFile = new File(['hello'], 'resume.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Unsupported file format/i)).toBeTruthy();
    });
  });
});
