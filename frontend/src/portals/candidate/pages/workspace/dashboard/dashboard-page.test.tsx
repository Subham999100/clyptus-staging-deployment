// ============================================================
// Candidate Dashboard page: parallel loading, one failing API only
// affects its own sections, shared caches stay in sync, page structure.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from './DashboardPage';
import { dashboardRetry } from './dashboardApi';
import * as apiModule from '../../../lib/api';
import { CandidateApplication, CandidateJob, CompletionSectionScore } from '../../../lib/types';

const entry = (score: number, max: number): CompletionSectionScore => ({ score, max, complete: score >= max, pending: score >= max ? [] : ['Add it'], hint: '' });

vi.mock('../../../lib/session', () => ({
  useCandidateAuth: () => ({ user: { id: 'u1', firstName: 'Hema' } }),
  useCandidateProfile: () => ({
    data: { id: 'p1', completionScore: 0, completionBreakdown: { skills: entry(10, 10), about: entry(0, 5) } },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../../lib/api', () => ({
  candidateApi: {
    get: vi.fn(),
    getSavedJobs: vi.fn(),
    toggleSaveJob: vi.fn(),
    getWithdrawnApplicationIds: vi.fn(() => [] as string[]),
    listAiInterviewInvitations: vi.fn(() => Promise.resolve([])),
    getCandidateAiInterviewReports: vi.fn(() => Promise.resolve([])),
  },
}));
vi.mock('@/portals/org/ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const api = apiModule.candidateApi as unknown as Record<
  'get' | 'getSavedJobs' | 'toggleSaveJob' | 'listAiInterviewInvitations' | 'getCandidateAiInterviewReports',
  ReturnType<typeof vi.fn>
>;

const jobs = [
  { id: 'j1', title: 'Software Engineer', companyName: 'Google', companyLogo: '', location: 'Bengaluru', workMode: 'Hybrid', salary: '', skills: [] },
  { id: 'j2', title: 'Frontend Developer', companyName: 'Microsoft', companyLogo: '', location: 'Hyderabad', workMode: 'Remote', salary: '', skills: [] },
] as unknown as CandidateJob[];

const applications = [
  { id: 'a1', jobId: 'jx', jobTitle: 'Senior React Developer', companyName: 'Acme', companyLogo: '', location: '', status: 'APPLIED', appliedAt: '2026-10-29T00:00:00Z', resume: null },
] as CandidateApplication[];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage', () => {
  it('starts all requests together and fetches applications once for every section that shows them', async () => {
    const pending: Array<() => void> = [];
    api.get.mockImplementation(
      (url: string) =>
        new Promise((resolve) => pending.push(() => resolve(url === '/candidate/jobs' ? { items: jobs } : applications))),
    );
    api.getSavedJobs.mockResolvedValue([]);
    renderPage();

    // Both requests are in flight before either answers
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(api.get.mock.calls.map((c) => c[0]).sort()).toEqual(['/candidate/applications', '/candidate/jobs']);
    pending.forEach((resolve) => resolve());

    expect(await screen.findByRole('link', { name: /1\s*Applications/ })).toBeTruthy();
    expect(await screen.findByRole('rowheader', { name: 'Senior React Developer' })).toBeTruthy();
    expect(api.get.mock.calls.filter((c) => c[0] === '/candidate/applications')).toHaveLength(1);
  });

  it('keeps the rest of the page working when one API fails', async () => {
    api.get.mockImplementation((url: string) =>
      url === '/candidate/jobs'
        ? Promise.resolve({ items: jobs })
        : Promise.reject(Object.assign(new Error('Server error'), { status: 500 })),
    );
    api.getSavedJobs.mockResolvedValue([]);
    renderPage();

    // Recommended jobs, profile progress, interviews and tips still render
    expect(await screen.findAllByRole('article', { name: /Software Engineer|Frontend Developer/ })).toHaveLength(2);
    expect(screen.getByRole('progressbar', { name: /^Profile \d+% complete$/ })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Upcoming Interviews' })).toBeTruthy();

    // Only the application-backed parts show errors (after the retries)
    const activity = screen.getByRole('region', { name: 'Recent Application Activity' });
    expect((await within(activity).findByRole('alert', {}, { timeout: 6000 })).textContent).toContain("We couldn't load your applications.");
    const stats = screen.getByRole('region', { name: 'Your activity' });
    expect(within(stats).getByRole('alert').textContent).toContain('Applications');
    expect(within(stats).getByRole('link', { name: /Saved Jobs/ })).toBeTruthy();
  }, 10_000);

  it('updates the Saved Jobs count when a recommended job is bookmarked', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve(url === '/candidate/jobs' ? { items: jobs } : applications));
    api.getSavedJobs.mockResolvedValue([]);
    api.toggleSaveJob.mockResolvedValue({ saved: true, jobs: [{ id: 's1', jobId: 'j1' }] });
    renderPage();

    expect(await screen.findByRole('link', { name: /0\s*Saved Jobs/ })).toBeTruthy();
    api.getSavedJobs.mockResolvedValue([{ id: 's1', jobId: 'j1' }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Save Software Engineer at Google' }));
    expect(await screen.findByRole('link', { name: /1\s*Saved Jobs/ })).toBeTruthy();
  });

  it('has one h1, labelled sections and no duplicate ids', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve(url === '/candidate/jobs' ? { items: jobs } : applications));
    api.getSavedJobs.mockResolvedValue([]);
    const { container } = renderPage();
    await screen.findByRole('rowheader', { name: 'Senior React Developer' });
    await screen.findByRole('heading', { name: 'Career Tips for You' });

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const ids = Array.from(container.querySelectorAll('[id]'), (el) => el.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    // Every aria-labelledby points at an element that exists
    container.querySelectorAll('[aria-labelledby]').forEach((el) => {
      el.getAttribute('aria-labelledby')!.split(' ').forEach((id) => expect(document.getElementById(id)).not.toBeNull());
    });
  });

  it('shows AI Interview invitations and reports on the redesigned dashboard', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve(url === '/candidate/jobs' ? { items: jobs } : applications));
    api.getSavedJobs.mockResolvedValue([]);
    api.listAiInterviewInvitations.mockResolvedValue([
      {
        id: 'invite-1',
        status: 'PENDING',
        jobTitle: 'Backend Engineer',
        organisationName: 'Acme',
        selectedDurationSeconds: 1200,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        createdAt: new Date().toISOString(),
        respondedAt: null,
        aiInterviewSessionId: null,
      },
    ]);
    api.getCandidateAiInterviewReports.mockResolvedValue([
      {
        sessionId: 'practice-1',
        mode: 'RESUME_ONLY',
        status: 'COMPLETED',
        headlineSummary: 'Practice feedback',
      },
    ]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'AI Interview Invitations' })).toBeTruthy();
    expect(screen.getByText('Backend Engineer')).toBeTruthy();
    expect(screen.getByRole('button', { name: /accept and start/i })).toBeTruthy();
    expect(await screen.findByText('AI Interview Reports')).toBeTruthy();
    expect(screen.getByText('Practice feedback')).toBeTruthy();
    expect(screen.getByRole('link', { name: /view report/i }).getAttribute('href')).toBe(
      '/candidate/interview/practice-1',
    );
  });
});

describe('dashboardRetry', () => {
  it('never retries auth failures and retries other errors twice', () => {
    expect(dashboardRetry(0, { status: 401 })).toBe(false);
    expect(dashboardRetry(0, { status: 403 })).toBe(false);
    expect(dashboardRetry(0, { status: 500 })).toBe(true);
    expect(dashboardRetry(1, new Error('network'))).toBe(true);
    expect(dashboardRetry(2, { status: 500 })).toBe(false);
  });
});
