// ============================================================
// Organisation portal — Interviews UI Integration Tests
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { InterviewsPage, ScheduleInterviewSheet } from './interviews';
import { ScheduleInterviewPage } from '../recruiter/ApplicationActionPage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: {
    page: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
  errorMessage: (e: any) => e?.message || 'Error occurred',
}));

vi.mock('../lib/session', () => ({
  usePermissions: () => ({
    can: () => true,
    me: {
      user: { id: 'u-1', firstName: 'Priya', lastName: 'Sharma', role: 'RECRUITER' },
      organisation: { id: 'org-1', name: 'Acme Corp' },
    },
  }),
}));

vi.mock('../ui/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Interviews Redesign UI Tests', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    vi.clearAllMocks();
  });

  it('renders InterviewsPage with heading, local timezone notice, tabs and rows', async () => {
    vi.mocked(api.page).mockResolvedValueOnce({
      data: [
        {
          id: 'int-1',
          title: 'Technical interview',
          scheduledAt: '2026-10-31T08:01:00.000Z',
          durationMinutes: 60,
          mode: 'VIDEO',
          status: 'SCHEDULED',
          candidate: 'Neha Kapoor',
          job: { id: 'j-1', title: 'Senior React Developer' },
          applicationId: 'app-1',
          interviewers: [{ id: 'u-1', name: 'Priya Sharma' }, { id: 'u-2', name: 'Aman Admin' }],
          feedbackCount: 0,
          myFeedbackDue: false,
        },
      ],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/org/interviews']}>
          <InterviewsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Interviews' })).toBeDefined();
    expect(screen.getByText('Times are shown in your local timezone.')).toBeDefined();

    // Check all 4 tabs exist
    expect(screen.getByText('Upcoming')).toBeDefined();
    expect(screen.getByText('Awaiting my feedback')).toBeDefined();
    expect(screen.getByText('Past')).toBeDefined();
    expect(screen.getByText('All')).toBeDefined();

    // Check interview table content
    await waitFor(() => {
      expect(screen.getAllByText('Neha Kapoor').length).toBeGreaterThan(0);
      expect(screen.getByText('Technical interview')).toBeDefined();
      expect(screen.getByText('Priya Sharma, Aman Admin')).toBeDefined();
      expect(screen.getAllByText('Scheduled').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/60 min · Video/).length).toBeGreaterThan(0);
    });
  });

  it('renders ScheduleInterviewSheet with candidate summary card and panel search without losing selections', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      { id: 'u-1', name: 'Priya Sharma' },
      { id: 'u-2', name: 'Aman Admin' },
      { id: 'u-3', name: 'Arjun Mehta' },
    ]);

    const onClose = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ScheduleInterviewSheet
            applicationId="app-1"
            candidateName="Sara Khan"
            candidateSummary={{
              name: 'Sara Khan',
              jobTitle: 'Senior React Developer',
              company: 'ABC Technologies',
              location: 'Mumbai',
              experience: '5 yrs',
              employmentType: 'Full-time',
            }}
            onClose={onClose}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Candidate summary in drawer
    expect(screen.getByRole('heading', { level: 3, name: 'Sara Khan' })).toBeDefined();
    expect(screen.getByText('ABC Technologies')).toBeDefined();
    expect(screen.getByText('Mumbai')).toBeDefined();
    expect(screen.getByText('5 yrs')).toBeDefined();
    expect(screen.getByText('Full-time')).toBeDefined();

    // Panel search
    await waitFor(() => {
      expect(screen.getByText('Priya Sharma')).toBeDefined();
      expect(screen.getByText('Aman Admin')).toBeDefined();
      expect(screen.getByText('Arjun Mehta')).toBeDefined();
    });

    // Select Aman Admin
    const amanCheckbox = screen.getByLabelText('Aman Admin') as HTMLInputElement;
    fireEvent.click(amanCheckbox);
    expect(amanCheckbox.checked).toBe(true);

    // Search for "Arjun"
    const searchInput = screen.getByPlaceholderText('Search and add interviewers');
    fireEvent.change(searchInput, { target: { value: 'Arjun' } });

    // Aman Admin is hidden from display due to filter, but Arjun is visible
    expect(screen.queryByText('Aman Admin')).toBeNull();
    expect(screen.getByText('Arjun Mehta')).toBeDefined();

    // Clear search filter
    fireEvent.change(searchInput, { target: { value: '' } });

    // Aman Admin should still be checked!
    const amanAfter = screen.getByLabelText('Aman Admin') as HTMLInputElement;
    expect(amanAfter.checked).toBe(true);
  });

  it('renders ScheduleInterviewPage application picker and selects candidate', async () => {
    vi.mocked(api.page).mockResolvedValueOnce({
      data: [
        {
          id: 'app-1',
          candidate: {
            id: 'cand-1',
            name: 'Sara Khan',
            currentCompany: 'ABC Technologies',
            location: 'Mumbai',
            experienceYears: 5,
          },
          job: {
            id: 'job-1',
            title: 'Senior React Developer',
            employmentType: 'Full-time',
          },
          stage: 'SHORTLISTED',
        },
      ],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/org/interviews/new']}>
          <ScheduleInterviewPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('INTERVIEWS')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Schedule interview' })).toBeDefined();
    expect(screen.getByText('Choose an eligible application to continue.')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Sara Khan')).toBeDefined();
      expect(screen.getByText('ABC Technologies')).toBeDefined();
      expect(screen.getByText('Mumbai')).toBeDefined();
      expect(screen.getByText('5 yrs')).toBeDefined();
      expect(screen.getByText('Full-time')).toBeDefined();
    });
  });
});
