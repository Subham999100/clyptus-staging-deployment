// ============================================================
// Candidate Dashboard left column: recommended jobs (bookmark, apply),
// recent application activity and upcoming interviews, plus helpers.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RecommendedJobs } from './RecommendedJobs';
import { RecentApplications } from './RecentApplications';
import { UpcomingInterviews } from './UpcomingInterviews';
import { buildInterviewIcs, compactSalary, isJoinable } from './dashboardFormat';
import { DashboardInterview } from './dashboardApi';
import * as apiModule from '../../../lib/api';
import { toast } from '@/portals/org/ui/toast';
import { CandidateApplication, CandidateJob } from '../../../lib/types';

vi.mock('../../../lib/api', () => ({
  candidateApi: {
    get: vi.fn(),
    getSavedJobs: vi.fn(),
    toggleSaveJob: vi.fn(),
    getWithdrawnApplicationIds: vi.fn(() => [] as string[]),
  },
}));
vi.mock('@/portals/org/ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('../../../components/QuickApplyModal', () => ({
  QuickApplyModal: ({ job }: { job: CandidateJob }) => <div role="dialog" aria-label={`Apply to ${job.title}`} />,
}));

const api = apiModule.candidateApi as unknown as Record<'get' | 'getSavedJobs' | 'toggleSaveJob' | 'getWithdrawnApplicationIds', ReturnType<typeof vi.fn>>;

const job = (id: string, title: string, companyName: string): CandidateJob =>
  ({ id, title, companyName, companyLogo: '', location: 'Bengaluru, India', workMode: 'Hybrid', salary: '₹2.0 LPA - ₹5.0 LPA', skills: ['React', 'Node.js', 'AWS', 'SQL', 'CSS', 'Go'] }) as CandidateJob;

const application = (id: string, jobId: string, jobTitle: string, status: CandidateApplication['status'], appliedAt: string) =>
  ({ id, jobId, jobTitle, companyName: 'Acme', companyLogo: '', location: 'Pune', status, appliedAt, resume: null }) as CandidateApplication;

function routeGet(jobs: CandidateJob[], applications: CandidateApplication[]) {
  api.get.mockImplementation((url: string) => {
    if (url === '/candidate/jobs') return Promise.resolve({ items: jobs, page: 1, limit: 3, total: jobs.length, totalPages: 1 });
    if (url === '/candidate/applications') return Promise.resolve(applications);
    return Promise.reject(new Error(`Unexpected ${url}`));
  });
}

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('helpers', () => {
  it('compacts backend salary ranges to "2 - 5 LPA"', () => {
    expect(compactSalary('₹2.0 LPA - ₹5.0 LPA')).toBe('2 - 5 LPA');
    expect(compactSalary('₹3.5 LPA - ₹6.0 LPA')).toBe('3.5 - 6 LPA');
    expect(compactSalary('₹12.0 LPA+')).toBe('12 LPA+');
    expect(compactSalary('Up to ₹8.0 LPA')).toBe('Up to 8 LPA');
    expect(compactSalary('Competitive')).toBe('Competitive');
    expect(compactSalary('')).toBe('');
  });

  const interview = (over: Partial<DashboardInterview>): DashboardInterview => ({
    id: 'i1', applicationId: null, jobTitle: 'SDE II', companyName: 'Amazon', companyLogo: null, type: 'TECHNICAL',
    startsAt: '2026-11-05T14:00:00.000Z', endsAt: '2026-11-05T15:00:00.000Z', joinUrl: 'https://meet.example.com/x', ...over,
  });

  it('offers Start Interview for AI interviews and live rounds inside the join window', () => {
    expect(isJoinable(interview({ type: 'AI_VIDEO', joinUrl: null }), new Date('2026-01-01'))).toBe(true);
    expect(isJoinable(interview({}), new Date('2026-11-05T13:44:00Z'))).toBe(false);
    expect(isJoinable(interview({}), new Date('2026-11-05T13:46:00Z'))).toBe(true);
    expect(isJoinable(interview({}), new Date('2026-11-05T15:01:00Z'))).toBe(false);
    expect(isJoinable(interview({ joinUrl: null }), new Date('2026-11-05T14:10:00Z'))).toBe(false);
  });

  it('builds an iCalendar event with escaped text and UTC times', () => {
    const ics = buildInterviewIcs(interview({ companyName: 'Acme, Inc.' }), new Date('2026-10-29T10:00:00Z'));
    expect(ics.split('\r\n')).toEqual(
      expect.arrayContaining([
        'BEGIN:VCALENDAR',
        'DTSTART:20261105T140000Z',
        'DTEND:20261105T150000Z',
        'SUMMARY:Technical Round: SDE II at Acme\\, Inc.',
        'URL:https://meet.example.com/x',
        'END:VCALENDAR',
      ]),
    );
  });
});

describe('RecommendedJobs', () => {
  const jobs = [job('j1', 'Software Engineer', 'Google'), job('j2', 'Frontend Developer', 'Microsoft'), job('j3', 'SDE II', 'Amazon')];

  it('shows 3 jobs with meta, up to 5 skills, match pills and Apply Now / View Job', async () => {
    routeGet(jobs, []);
    api.getSavedJobs.mockResolvedValue([]);
    renderWithClient(<RecommendedJobs />);
    expect(screen.getByText('Loading recommended jobs…')).toBeTruthy();

    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(3);
    const first = within(cards[0]);
    expect(first.getByRole('link', { name: 'Software Engineer' }).getAttribute('href')).toBe('/jobs/j1');
    expect(first.getByText('2 - 5 LPA')).toBeTruthy();
    expect(first.getAllByRole('listitem').filter((li) => li.closest('[aria-label="Skills"]'))).toHaveLength(5);
    expect(first.getByText(/% Match$/)).toBeTruthy();

    // Dev mock: first two are quick apply, the third links to the job
    expect(within(cards[1]).getByRole('button', { name: 'Apply Now' })).toBeTruthy();
    expect(within(cards[2]).getByRole('link', { name: 'View Job' }).getAttribute('href')).toBe('/jobs/j3');

    fireEvent.click(first.getByRole('button', { name: 'Apply Now' }));
    expect(screen.getByRole('dialog', { name: 'Apply to Software Engineer' })).toBeTruthy();
  });

  it('links to the application instead when the candidate already applied', async () => {
    routeGet(jobs, [application('a9', 'j1', 'Software Engineer', 'SCREENING', '2026-10-25T00:00:00Z')]);
    api.getSavedJobs.mockResolvedValue([]);
    renderWithClient(<RecommendedJobs />);
    const link = await screen.findByRole('link', { name: 'View Application' });
    expect(link.getAttribute('href')).toBe('/candidate/applications/a9');
  });

  it('saves a job optimistically and confirms with a toast', async () => {
    routeGet(jobs, []);
    api.getSavedJobs.mockResolvedValue([]);
    let resolveToggle!: (v: unknown) => void;
    api.toggleSaveJob.mockReturnValue(new Promise((r) => (resolveToggle = r)));
    renderWithClient(<RecommendedJobs />);

    const save = await screen.findByRole('button', { name: 'Save Software Engineer at Google' });
    expect(save.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(save);
    // Pressed (filled) before the save finishes; the name stays the same
    await waitFor(() => expect(save.getAttribute('aria-pressed')).toBe('true'));
    expect(save.querySelector('svg')?.getAttribute('class')).toContain('fill-current');

    api.getSavedJobs.mockResolvedValue([{ id: 's1', jobId: 'j1' }]);
    resolveToggle({ saved: true, jobs: [{ id: 's1', jobId: 'j1' }] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved "Software Engineer" to your saved jobs.'));
  });

  it('reverts the bookmark and shows an error when saving fails', async () => {
    routeGet(jobs, []);
    api.getSavedJobs.mockResolvedValue([]);
    // toggleSaveJob reports storage failures as "not saved"
    api.toggleSaveJob.mockResolvedValue({ saved: false, jobs: [] });
    renderWithClient(<RecommendedJobs />);

    fireEvent.click(await screen.findByRole('button', { name: 'Save SDE II at Amazon' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Couldn\'t update "SDE II". Please try again.'));
    expect(screen.getByRole('button', { name: 'Save SDE II at Amazon' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('shows an error with Retry when jobs fail to load', async () => {
    api.get.mockRejectedValue(new Error('down'));
    api.getSavedJobs.mockResolvedValue([]);
    renderWithClient(<RecommendedJobs />);
    // Shown after the two retries (dashboardRetry)
    expect((await screen.findByRole('alert', {}, { timeout: 6000 })).textContent).toContain("We couldn't load your recommended jobs.");
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  }, 10_000);
});

describe('RecentApplications', () => {
  it('lists the 3 latest applications with status pills and View links', async () => {
    routeGet([], [
      application('a1', 'j1', 'Old Role', 'REJECTED', '2026-09-01T00:00:00Z'),
      application('a2', 'j2', 'Senior React Developer', 'APPLIED', '2026-10-29T00:00:00Z'),
      application('a3', 'j3', 'Software Engineer', 'SCREENING', '2026-10-25T00:00:00Z'),
      application('a4', 'j4', 'Frontend Developer', 'SHORTLISTED', '2026-10-20T00:00:00Z'),
    ]);
    renderWithClient(<RecentApplications />);

    const table = await screen.findByRole('table', { name: 'Your most recent job applications' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Senior React Developer',
      'Software Engineer',
      'Frontend Developer',
    ]);
    expect(within(rows[0]).getByText('Applied').className).toContain('text-info');
    expect(within(rows[1]).getByText('Under Review').className).toContain('text-amber');
    expect(within(rows[2]).getByText('Shortlisted').className).toContain('text-success');
    expect(within(rows[0]).getByText('29 Oct 2026')).toBeTruthy();
    expect(
      within(table).getByRole('link', { name: 'View application for Senior React Developer at Acme' }).getAttribute('href'),
    ).toBe('/candidate/applications/a2');
  });

  it('invites the candidate to start applying when there are none', async () => {
    routeGet([], []);
    renderWithClient(<RecentApplications />);
    expect(await screen.findByText('No applications yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start applying' }).getAttribute('href')).toBe('/jobs');
  });
});

describe('UpcomingInterviews', () => {
  it('shows Start Interview for the AI interview, View Details otherwise, and adds to calendar', async () => {
    const createObjectURL = vi.fn(() => 'blob:ics');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    // jsdom can't follow the blob download link
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderWithClient(<UpcomingInterviews />);

    const rows = await screen.findAllByRole('listitem');
    expect(within(rows[0]).getByText('Frontend Developer')).toBeTruthy();
    expect(within(rows[0]).getByText('AI Video Interview')).toBeTruthy();
    expect(within(rows[0]).getByRole('link', { name: 'Start Interview' }).getAttribute('href')).toBe('/candidate/interview');
    expect(within(rows[1]).getByText('Technical Round')).toBeTruthy();
    expect(within(rows[1]).getByRole('link', { name: 'View Details' })).toBeTruthy();
    expect(within(rows[0]).getByText(/\d{2}:\d{2} (AM|PM) - \d{2}:\d{2} (AM|PM)/)).toBeTruthy();

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'More actions for SDE II at Amazon' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add to calendar' }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Calendar file downloaded.');
    click.mockRestore();
  });
});
