// ============================================================
// Candidate Profile header controls: job-seeking status dropdown
// (keyboard + save + rollback) and the compact recruiter visibility switch.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JobStatusDropdown, resolveJobSeekingStatus } from './JobStatusDropdown';
import { VisibilityToggle } from './VisibilityToggle';
import { CandidateFullProfile } from '../../../lib/types';
import { candidateQueryKeys } from '../../../lib/queryKeys';
import * as candidateApiModule from '../../../lib/api';
import { toast } from '@/portals/org/ui/toast';

vi.mock('../../../lib/api', () => ({
  candidateApi: { updateProfile: vi.fn() },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

vi.mock('@/portals/org/ui/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const updateProfile = () => vi.mocked(candidateApiModule.candidateApi.updateProfile);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseProfile = {
  id: 'p1',
  jobSeekingStatus: 'OPEN_TO_OPPORTUNITIES',
  visibleToRecruiters: true,
} as unknown as CandidateFullProfile;

/** Renders from the query cache, like the real page, so optimistic updates show. */
function renderFromCache(Component: React.FC<{ profile: CandidateFullProfile }>, profile = baseProfile) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  queryClient.setQueryData(candidateQueryKeys.profile, profile);
  const Wrapper: React.FC = () => {
    const [current, setCurrent] = React.useState(profile);
    React.useEffect(
      () =>
        queryClient.getQueryCache().subscribe(() => {
          const next = queryClient.getQueryData<CandidateFullProfile>(candidateQueryKeys.profile);
          if (next) setCurrent(next);
        }),
      [],
    );
    return <Component profile={current} />;
  };
  return render(
    <QueryClientProvider client={queryClient}>
      <Wrapper />
    </QueryClientProvider>,
  );
}

describe('resolveJobSeekingStatus', () => {
  it('falls back to the legacy openToWork boolean', () => {
    expect(resolveJobSeekingStatus({ openToWork: true } as CandidateFullProfile)).toBe('OPEN_TO_WORK');
    expect(resolveJobSeekingStatus({ openToWork: false } as CandidateFullProfile)).toBe('NOT_LOOKING');
  });
});

describe('JobStatusDropdown', () => {
  it('opens with the keyboard, moves with arrows and saves the picked status', async () => {
    updateProfile().mockResolvedValue({ ...baseProfile, jobSeekingStatus: 'OPEN_TO_WORK' } as any);
    renderFromCache(JobStatusDropdown);

    const trigger = screen.getByRole('button', { name: /job-seeking status: open to opportunities/i });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });

    const menu = screen.getByRole('menu', { name: 'Job-seeking status' });
    const items = screen.getAllByRole('menuitemradio');
    expect(items).toHaveLength(3);
    expect(items[1].getAttribute('aria-checked')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(items[1]));

    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.click(items[0]);

    await waitFor(() => expect(updateProfile()).toHaveBeenCalledWith({ jobSeekingStatus: 'OPEN_TO_WORK' }));
    // Optimistic: the pill updates before the server answers
    expect(await screen.findByRole('button', { name: /job-seeking status: open to work/i })).toBeTruthy();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });

  it('closes on Escape without saving', () => {
    renderFromCache(JobStatusDropdown);
    const trigger = screen.getByRole('button', { name: /job-seeking status/i });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(updateProfile()).not.toHaveBeenCalled();
  });

  it('reverts and shows an error when saving fails', async () => {
    updateProfile().mockRejectedValue(new Error('Network down'));
    renderFromCache(JobStatusDropdown);
    fireEvent.click(screen.getByRole('button', { name: /job-seeking status/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /not looking/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Network down'));
    expect(screen.getByRole('button', { name: /job-seeking status: open to opportunities/i })).toBeTruthy();
  });
});

describe('VisibilityToggle', () => {
  it('is a labelled switch with its explanation in a tooltip', () => {
    renderFromCache(VisibilityToggle);
    const sw = screen.getByRole('switch', { name: 'Visible to recruiters' });
    expect(sw.getAttribute('aria-checked')).toBe('true');

    const info = screen.getByRole('button', { name: /about recruiter visibility/i });
    const tooltip = document.getElementById(info.getAttribute('aria-describedby')!);
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.textContent).toMatch(/discovered by recruiters on clyptus/i);
    fireEvent.focus(info);
    expect(tooltip?.className).toContain('visible');
  });

  it('saves, disables while saving, and reverts on failure', async () => {
    let reject!: (e: Error) => void;
    updateProfile().mockReturnValue(new Promise((_, r) => (reject = r)) as any);
    renderFromCache(VisibilityToggle);

    const sw = screen.getByRole('switch', { name: 'Visible to recruiters' }) as HTMLButtonElement;
    fireEvent.click(sw);
    await waitFor(() => expect(updateProfile()).toHaveBeenCalledWith({ visibleToRecruiters: false }));
    await waitFor(() => expect(sw.disabled).toBe(true));
    expect(sw.getAttribute('aria-checked')).toBe('false');

    reject(new Error('Save failed'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Save failed'));
    await waitFor(() => expect(sw.getAttribute('aria-checked')).toBe('true'));
    expect(sw.disabled).toBe(false);
  });
});
