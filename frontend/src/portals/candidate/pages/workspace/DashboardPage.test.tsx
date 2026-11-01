import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { candidateApi } from '../../lib/api';

vi.mock('../../lib/session', () => ({
  useCandidateAuth: () => ({ user: { firstName: 'Jane' } }),
  useCandidateResume: () => ({ data: { hasResume: true, fileName: 'resume.pdf' }, isLoading: false, isError: false, refetch: vi.fn() }),
  useCandidateProfile: () => ({ data: { completionScore: 80, completionBreakdown: {} }, isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock('../../lib/api', () => ({
  candidateApi: { get: vi.fn(), getCandidateAiInterviewReports: vi.fn(), listAiInterviewInvitations: vi.fn() },
}));

describe('Candidate dashboard AI Interview reports', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(candidateApi.get).mockResolvedValue([]);
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([]);
    vi.mocked(candidateApi.getCandidateAiInterviewReports).mockResolvedValue([
      { sessionId: 'practice-1', mode: 'RESUME_ONLY', status: 'COMPLETED', headlineSummary: 'Practice feedback' },
      { sessionId: 'invited-1', mode: 'RECRUITER_L1', status: 'PENDING', headlineSummary: null },
    ] as any);
  });

  it('links both authorized report types and shows delayed report status', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);

    expect(await screen.findByText('Practice feedback')).toBeTruthy();
    expect(screen.getByText('Recruiter-invited interview')).toBeTruthy();
    expect(screen.getByText('Report processing after answer transcription')).toBeTruthy();
    await waitFor(() => expect(candidateApi.getCandidateAiInterviewReports).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('link', { name: /View report/i }).getAttribute('href')).toBe('/candidate/interview/practice-1');
    expect(screen.getByRole('link', { name: /View status/i }).getAttribute('href')).toBe('/candidate/interview/invited-1');
  });

  it('shows recruiter interview invitations fetched from the server without opening a link', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([
      {
        id: 'inv-1',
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
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);

    expect(await screen.findByText('AI Interview Invitations')).toBeTruthy();
    expect(screen.getByText('Backend Engineer')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Accept and start/i })).toBeTruthy();
  });
});
