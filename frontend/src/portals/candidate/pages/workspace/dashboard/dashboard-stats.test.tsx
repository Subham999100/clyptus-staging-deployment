// ============================================================
// Candidate Dashboard stats row: counts from the shared caches, links,
// per-card loading and error/retry.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatsRow, UPCOMING_INTERVIEWS_ID } from './StatsRow';
import { withLocalWithdrawals } from './dashboardApi';
import * as apiModule from '../../../lib/api';
import { CandidateApplication } from '../../../lib/types';

vi.mock('../../../lib/api', () => ({
  candidateApi: {
    get: vi.fn(),
    getSavedJobs: vi.fn(),
    getWithdrawnApplicationIds: vi.fn(() => [] as string[]),
  },
}));

const api = apiModule.candidateApi as unknown as {
  get: ReturnType<typeof vi.fn>;
  getSavedJobs: ReturnType<typeof vi.fn>;
  getWithdrawnApplicationIds: ReturnType<typeof vi.fn>;
};

const app = (id: string, status: CandidateApplication['status'] = 'APPLIED') =>
  ({ id, jobId: `j-${id}`, jobTitle: 'Engineer', companyName: 'Acme', companyLogo: '', location: 'Pune', status, appliedAt: '2026-10-20T00:00:00Z', resume: null }) as CandidateApplication;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderStats() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <StatsRow />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StatsRow', () => {
  it('shows skeletons first, then the counts as whole-card links', async () => {
    api.get.mockResolvedValue([app('1'), app('2'), app('3')]);
    api.getSavedJobs.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);
    renderStats();
    expect(screen.getByText('Loading applications…')).toBeTruthy();

    const applications = await screen.findByRole('link', { name: /3\s*Applications/ });
    expect(applications.getAttribute('href')).toBe('/candidate/applications');
    expect(applications.textContent).toContain('Track your job applications');

    const saved = await screen.findByRole('link', { name: /2\s*Saved Jobs/ });
    expect(saved.getAttribute('href')).toBe('/candidate/saved-jobs');

    // Interviews: dev mock (2 upcoming); scrolls to the section on this page
    const interviews = await screen.findByRole('link', { name: /2\s*Interviews/ });
    expect(interviews.getAttribute('href')).toBe(`#${UPCOMING_INTERVIEWS_ID}`);
    expect(api.get).toHaveBeenCalledWith('/candidate/applications');
  });

  it('shows an error with Retry in just the failing card', async () => {
    // First load fails on every attempt (1 try + 2 retries), then Retry succeeds
    const down = new Error('Network down');
    api.get.mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockResolvedValueOnce([app('1')]);
    api.getSavedJobs.mockResolvedValue([]);
    renderStats();

    const alert = await screen.findByRole('alert', {}, { timeout: 6000 });
    expect(alert.textContent).toContain('Applications');
    expect(await screen.findByRole('link', { name: /0\s*Saved Jobs/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: /1\s*Applications/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  }, 10_000);
});

describe('withLocalWithdrawals', () => {
  it('marks applications withdrawn in this browser, like the Applications page', () => {
    api.getWithdrawnApplicationIds.mockReturnValue(['2']);
    expect(withLocalWithdrawals([app('1'), app('2', 'SCREENING')]).map((a) => a.status)).toEqual(['APPLIED', 'WITHDRAWN']);
  });
});
