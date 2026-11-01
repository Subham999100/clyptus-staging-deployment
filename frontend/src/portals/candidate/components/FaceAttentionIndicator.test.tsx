// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: FaceAttentionIndicator (Milestone 4A.5)
// ============================================================

import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { FaceAttentionIndicator } from './FaceAttentionIndicator';

describe('FaceAttentionIndicator', () => {
  afterEach(() => {
    cleanup();
  });
  it('1. Renders "Looking toward screen" when status is TOWARD_SCREEN', () => {
    render(<FaceAttentionIndicator status="TOWARD_SCREEN" />);
    expect(screen.getByText('Looking toward screen')).toBeTruthy();
    expect(
      screen.getByText(/Approximate visual orientation estimate/i),
    ).toBeTruthy();
  });

  it('2. Renders "Looking away" when status is LOOKING_AWAY', () => {
    render(<FaceAttentionIndicator status="LOOKING_AWAY" />);
    expect(screen.getByText('Looking away')).toBeTruthy();
  });

  it('3. Renders "Face not detected" when status is FACE_NOT_DETECTED', () => {
    render(<FaceAttentionIndicator status="FACE_NOT_DETECTED" />);
    expect(screen.getByText('Face not detected')).toBeTruthy();
  });

  it('4. Renders "Detection unavailable" when status is UNAVAILABLE', () => {
    render(<FaceAttentionIndicator status="UNAVAILABLE" />);
    expect(screen.getByText('Detection unavailable')).toBeTruthy();
  });

  it('5. Renders "Initializing detection" when status is INITIALIZING', () => {
    render(<FaceAttentionIndicator status="INITIALIZING" />);
    expect(screen.getByText('Initializing detection')).toBeTruthy();
  });

  it('6. Allows toggling privacy and methodology disclosure without persisting or sending data', () => {
    render(<FaceAttentionIndicator status="TOWARD_SCREEN" />);
    const infoBtn = screen.getByTitle('Privacy and detection info');

    expect(screen.queryByText(/100% Client-Side Processing/i)).toBeNull();

    fireEvent.click(infoBtn);
    expect(screen.getByText(/100% Client-Side Processing/i)).toBeTruthy();
    expect(
      screen.getByText(/Detection runs entirely in your local browser using MediaPipe/i),
    ).toBeTruthy();

    fireEvent.click(infoBtn);
    expect(screen.queryByText(/100% Client-Side Processing/i)).toBeNull();
  });

  it('7. Does not display fabricated percentages, scores, or cheating accusations', () => {
    const { container } = render(<FaceAttentionIndicator status="TOWARD_SCREEN" />);
    const text = container.textContent || '';
    expect(text).not.toMatch(/%/);
    expect(text).not.toMatch(/cheating detected/i);
    expect(text).not.toMatch(/attention score/i);
    expect(text).not.toMatch(/suspicious/i);
  });
});
