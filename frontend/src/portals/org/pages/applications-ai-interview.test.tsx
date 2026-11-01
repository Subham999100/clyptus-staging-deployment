import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationDetailPage } from './applications';
import { api } from '../lib/api';
import { usePermissions } from '../lib/session';

vi.mock('../lib/api', () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() }, errorMessage: (error: Error) => error.message }));
vi.mock('../lib/session', () => ({ usePermissions: vi.fn() }));
vi.mock('./candidates', () => ({ MatchExplanationView: () => null }));
vi.mock('./interviews', () => ({ ScheduleInterviewSheet: () => null }));
vi.mock('./offers', () => ({ CreateOfferSheet: () => null }));

const application = {
  id: 'app-1', stage: 'INTERVIEW', allowedMoves: [], rejectReason: null,
  candidate: { id: 'candidate-1', name: 'Jane Dev', headline: null },
  job: { id: 'job-1', title: 'Backend Engineer' },
  interviews: [], offers: [], history: [], notes: [], match: null, matchScore: null,
};

function renderDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/org/applications/app-1']}>
    <Routes><Route path="/org/applications/:id" element={<ApplicationDetailPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
}

describe('Recruiter application AI Interview analysis', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(async (path: string) => path.endsWith('/ai-interview/assessment')
      ? { status: 'COMPLETED', summary: 'Strong system design answer', overallScore: 88, strengths: ['Architecture'] }
      : application as any);
  });

  it('shows recruiter analysis for an application with read permission', async () => {
    vi.mocked(usePermissions).mockReturnValue({ can: (permission: string) => permission === 'interviews.read' } as any);
    renderDetail();

    expect(await screen.findByText('AI Interview Analysis')).toBeTruthy();
    expect(screen.getByText('Strong system design answer')).toBeTruthy();
    expect(screen.getByText('Overall 88/100')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/org/applications/app-1/ai-interview/assessment');
  });

  it('does not fetch recruiter analysis without read permission', async () => {
    vi.mocked(usePermissions).mockReturnValue({ can: () => false } as any);
    renderDetail();
    expect(await screen.findByText('No AI match run yet.')).toBeTruthy();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/org/applications/app-1'));
    expect(api.get).not.toHaveBeenCalledWith('/org/applications/app-1/ai-interview/assessment');
    expect(screen.queryByText('AI Interview Analysis')).toBeNull();
  });
});
