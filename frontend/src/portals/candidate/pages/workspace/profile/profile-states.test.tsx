// ============================================================
// Candidate Profile loading / error states: InlineError, blocked
// companies when the organisations list fails, interview reports error.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InlineError } from '../../../components/CardStates';
import { Modal } from '../../../components/Modal';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { SectionTabs } from './SectionTabs';
import { PrivacySection } from './sections/PrivacySection';
import { AIInterviewSection } from './sections/AIInterviewSection';
import { profileApi } from '../../../lib/profileApi';
import { CandidateFullProfile } from '../../../lib/types';

vi.mock('../../../lib/profileApi', () => ({
  profileApi: {
    getOrganisations: vi.fn(),
    getVideoInterviewReports: vi.fn(),
  },
}));

vi.mock('../../../lib/api', () => ({
  candidateApi: { updateProfile: vi.fn() },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

vi.mock('@/portals/org/ui/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const baseProfile = {
  firstName: 'Asha',
  lastName: 'Rao',
  blockedOrganisations: ['org-1', 'org-2'],
} as unknown as CandidateFullProfile;

describe('InlineError', () => {
  it('announces the error and retries', () => {
    const onRetry = vi.fn();
    render(<InlineError message="Couldn't load." onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toContain("Couldn't load.");
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('disables Retry while retrying', () => {
    render(<InlineError message="x" onRetry={vi.fn()} isRetrying />);
    expect((screen.getByRole('button', { name: /retry/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('PrivacySection states', () => {
  it('shows an error instead of "Unknown company" and recovers on retry', async () => {
    vi.mocked(profileApi.getOrganisations)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce([
        { id: 'org-1', name: 'Acme' },
        { id: 'org-2', name: 'Globex' },
      ] as any);

    renderWithClient(<PrivacySection profile={baseProfile} />);

    expect(await screen.findByText(/blocking 2 companies, but we couldn't load their names/i)).toBeTruthy();
    expect(screen.queryByText('Unknown company')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Acme')).toBeTruthy();
    expect(screen.getByText('Globex')).toBeTruthy();
  });
});

describe('Dialog accessibility', () => {
  it('Modal focuses the first field and links its subtitle', async () => {
    render(
      <Modal isOpen onClose={vi.fn()} title="Edit about" subtitle="Tell recruiters about yourself." onSubmit={vi.fn()}>
        <label htmlFor="about-field">About</label>
        <textarea id="about-field" />
      </Modal>,
    );
    await waitFor(() => expect(document.activeElement?.id).toBe('about-field'));
    const dialog = screen.getByRole('dialog', { name: 'Edit about' });
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Tell recruiters about yourself.',
    );
  });

  it('Escape on the discard prompt keeps the form open', async () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen isDirty onClose={onClose} title="Edit about" onSubmit={vi.fn()}>
        <input aria-label="Field" />
      </Modal>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(await screen.findByRole('dialog', { name: /discard unsaved changes/i })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /discard unsaved changes/i })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit about' })).toBeTruthy();
  });

  it('ConfirmDialog starts on Cancel so Enter never deletes by accident', async () => {
    render(
      <ConfirmDialog isOpen title="Delete project?" message="This cannot be undone." onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    await waitFor(() => expect((document.activeElement as HTMLElement)?.textContent).toBe('Cancel'));
  });
});

describe('SectionTabs sticky offset', () => {
  it('sticks below the measured header height', () => {
    render(<SectionTabs activeKey="about" onSelect={vi.fn()} stickyTop={106} />);
    expect(screen.getByRole('navigation', { name: 'Profile sections' }).style.top).toBe('106px');
  });
});

describe('AIInterviewSection reports', () => {
  it('shows an error with retry when reports fail to load', async () => {
    vi.mocked(profileApi.getVideoInterviewReports).mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([]);

    renderWithClient(<AIInterviewSection profile={baseProfile} disabled={false} />);
    fireEvent.click(screen.getByRole('button', { name: /view reports/i }));

    expect(await screen.findByText(/couldn't load your interview reports/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.getByText(/no reports yet/i)).toBeTruthy());
  });
});
