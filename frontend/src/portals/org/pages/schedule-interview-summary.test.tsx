// ============================================================
// Organisation portal — Schedule interview picker & drawer regressions
// Missing metadata is omitted (never invented) and the picker never guesses.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ScheduleInterviewSheet } from './interviews';
import { ScheduleInterviewPage } from '../recruiter/ApplicationActionPage';
import { api } from '../lib/api';

const perms = vi.hoisted(() => ({ granted: new Set<string>() }));

vi.mock('../lib/api', () => ({
  api: { page: vi.fn(), get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  errorMessage: (e: any) => e?.message || 'Error occurred',
}));

vi.mock('../lib/session', () => ({
  usePermissions: () => ({
    can: (...keys: string[]) => keys.some((k) => perms.granted.has(k)),
    me: {
      user: { id: 'u-1', firstName: 'Priya', lastName: 'Sharma', role: 'RECRUITER' },
      organisation: { id: 'org-1', name: 'Acme Corp' },
    },
  }),
}));

vi.mock('../ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const FABRICATED = ['ABC Technologies', 'Mumbai', '5 yrs', 'Full-time', 'SK'];
const ALL_PERMS = ['applications.read.all', 'interviews.schedule'];

function expectNoFabricatedValues() {
  for (const text of FABRICATED) expect(screen.queryByText(text)).toBeNull();
}

// Application detail as the API returns it: no currentCompany or employmentType.
const detail = (over: Record<string, unknown> = {}) => ({
  id: 'app-1',
  stage: 'SHORTLISTED',
  candidate: {
    id: 'cand-1',
    name: 'Ravi Teja Kumar',
    headline: null,
    location: null,
    experienceYears: null,
    ...over,
  },
  job: { id: 'job-1', title: 'Backend Engineer', status: 'OPEN' },
});

function mockGet(app: unknown) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/org/members/options') return [{ id: 'u-1', name: 'Priya Sharma' }];
    if (url.startsWith('/org/applications/')) return app;
    throw new Error(`unexpected GET ${url}`);
  });
}

const row = (id: string, name: string, title: string, headline: string | null = null) => ({
  id,
  stage: 'SHORTLISTED',
  candidate: { id: `c-${id}`, name, headline },
  job: { id: `j-${id}`, title },
});

describe('Schedule interview summary & picker regressions', () => {
  let queryClient: QueryClient;

  const renderWith = (ui: React.ReactElement, path = '/org/interviews/new') =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </QueryClientProvider>,
    );

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.clearAllMocks();
    perms.granted = new Set(ALL_PERMS);
  });

  afterEach(() => {
    cleanup();
  });

  describe('ScheduleInterviewSheet', () => {
    it('applications entry: uses fetched data, omits missing metadata, derives initials from the name', async () => {
      mockGet(detail());
      renderWith(
        <ScheduleInterviewSheet applicationId="app-1" candidateName="Ravi Teja Kumar" onClose={() => {}} />,
      );

      expect(await screen.findByText('Backend Engineer')).toBeDefined();
      expect(screen.getByText('RT')).toBeDefined();
      expect(screen.queryByTestId('candidate-summary-meta')).toBeNull();
      expect(screen.queryByText('Applicant')).toBeNull();
      expectNoFabricatedValues();
    });

    it('enriches a passed summary with authorised detail and separates only present items', async () => {
      mockGet(detail({ headline: 'Platform engineer', experienceYears: 3 }));
      renderWith(
        <ScheduleInterviewSheet
          applicationId="app-1"
          candidateSummary={{ name: 'Ravi Teja Kumar', jobTitle: 'Backend Engineer' }}
          onClose={() => {}}
        />,
      );

      const meta = await screen.findByTestId('candidate-summary-meta');
      await waitFor(() => expect(within(meta).getByText('3 yrs')).toBeDefined());
      expect(within(meta).getByText('Platform engineer')).toBeDefined();
      // Two items → exactly one separator, even though location is missing between them.
      expect(within(meta).getAllByText('|')).toHaveLength(1);
      expect(vi.mocked(api.get)).toHaveBeenCalledWith('/org/applications/app-1');
      expectNoFabricatedValues();
    });

    it('reschedule without application access: shows interview data and skips the detail request', async () => {
      perms.granted = new Set(['interviews.schedule', 'interviews.read']);
      mockGet(detail());
      renderWith(
        <ScheduleInterviewSheet
          interview={{
            id: 'int-1',
            title: 'Technical interview',
            scheduledAt: '2026-11-02T09:00:00.000Z',
            durationMinutes: 45,
            mode: 'VIDEO',
            location: null,
            notes: null,
            interviewers: [{ id: 'u-1' }],
          }}
          applicationId="app-1"
          candidateSummary={{ name: 'Neha Kapoor', jobTitle: 'Senior React Developer' }}
          onClose={() => {}}
        />,
      );

      expect(screen.getByText('Reschedule interview')).toBeDefined();
      expect(screen.getByText('Neha Kapoor')).toBeDefined();
      expect(screen.getByText('Senior React Developer')).toBeDefined();
      expect(screen.getByText('NK')).toBeDefined();
      expect(screen.queryByTestId('candidate-summary-meta')).toBeNull();
      await waitFor(() => expect(vi.mocked(api.get)).toHaveBeenCalledWith('/org/members/options'));
      expect(vi.mocked(api.get)).not.toHaveBeenCalledWith('/org/applications/app-1');
      expectNoFabricatedValues();
    });
  });

  describe('ScheduleInterviewPage picker', () => {
    const headerButton = () =>
      screen
        .getAllByRole('button', { name: /Select application/ })
        .find((b) => b.classList.contains('r-aa-continue')) as HTMLButtonElement;

    it('rows with only list data show no invented metadata', async () => {
      vi.mocked(api.page).mockResolvedValue({
        data: [row('app-1', 'Ravi Teja Kumar', 'Backend Engineer'), row('app-2', 'Neha Kapoor', 'QA Lead')],
        meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
      });
      mockGet(detail());
      renderWith(<ScheduleInterviewPage />);

      expect(await screen.findByText('Ravi Teja Kumar')).toBeDefined();
      expect(screen.getByText('RT')).toBeDefined();
      expect(screen.getByText('NK')).toBeDefined();
      expectNoFabricatedValues();
    });

    it('with multiple results the header action waits for an explicit selection', async () => {
      vi.mocked(api.page).mockResolvedValue({
        data: [row('app-1', 'Ravi Teja Kumar', 'Backend Engineer'), row('app-2', 'Neha Kapoor', 'QA Lead')],
        meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
      });
      mockGet(detail({ name: 'Neha Kapoor' }));
      renderWith(<ScheduleInterviewPage />);

      await screen.findByText('Neha Kapoor');
      expect(headerButton().disabled).toBe(true);
      fireEvent.click(headerButton());
      expect(screen.queryByText(/Schedule interview ·/)).toBeNull();

      fireEvent.click(screen.getByText('Neha Kapoor'));
      expect(headerButton().disabled).toBe(false);
      fireEvent.click(headerButton());
      expect(await screen.findByText('Schedule interview · Neha Kapoor')).toBeDefined();
      expect(screen.queryByText('Schedule interview · Ravi Teja Kumar')).toBeNull();
    });

    it('auto-selects a single eligible result', async () => {
      vi.mocked(api.page).mockResolvedValue({
        data: [row('app-1', 'Ravi Teja Kumar', 'Backend Engineer')],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      });
      mockGet(detail());
      renderWith(<ScheduleInterviewPage />);

      await screen.findByText('Ravi Teja Kumar');
      await waitFor(() => expect(headerButton().disabled).toBe(false));
      fireEvent.click(headerButton());
      expect(await screen.findByText('Schedule interview · Ravi Teja Kumar')).toBeDefined();
    });

    it('drops a selection that a new search hides', async () => {
      vi.mocked(api.page).mockImplementation(async (_url: string, params?: any) =>
        params?.search
          ? {
              data: [row('app-3', 'Arjun Rao', 'SRE'), row('app-4', 'Meera Iyer', 'SRE')],
              meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
            }
          : {
              data: [row('app-1', 'Ravi Teja Kumar', 'Backend Engineer'), row('app-2', 'Neha Kapoor', 'QA Lead')],
              meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
            },
      );
      mockGet(detail());
      renderWith(<ScheduleInterviewPage />);

      fireEvent.click(await screen.findByText('Neha Kapoor'));
      expect(headerButton().disabled).toBe(false);

      fireEvent.change(screen.getByPlaceholderText('Search candidate or job'), { target: { value: 'sre' } });
      await screen.findByText('Arjun Rao');
      await waitFor(() => expect(headerButton().disabled).toBe(true));
    });

    it('direct link opens the linked application, not an auto-selected sole result', async () => {
      vi.mocked(api.page).mockResolvedValue({
        data: [row('app-1', 'Ravi Teja Kumar', 'Backend Engineer')],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      });
      mockGet(detail({ id: 'cand-9', name: 'Neha Kapoor' }));
      renderWith(<ScheduleInterviewPage />, '/org/interviews/new?applicationId=app-9');

      expect(await screen.findByText('Schedule interview · Neha Kapoor')).toBeDefined();
      expect(vi.mocked(api.get)).toHaveBeenCalledWith('/org/applications/app-9');
      expectNoFabricatedValues();
    });
  });
});
