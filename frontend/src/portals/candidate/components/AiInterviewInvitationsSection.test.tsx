import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiInterviewInvitationsSection, invitationState } from './AiInterviewInvitationsSection';
import { candidateApi } from '../lib/api';
import { CandidateAiInterviewInvitation } from '../lib/types';

vi.mock('../lib/api', () => ({
  candidateApi: {
    listAiInterviewInvitations: vi.fn(),
    acceptAiInterviewInvitation: vi.fn(),
    declineAiInterviewInvitation: vi.fn(),
  },
}));

const future = () => new Date(Date.now() + 86_400_000).toISOString();
const past = () => new Date(Date.now() - 86_400_000).toISOString();

function invitation(overrides: Partial<CandidateAiInterviewInvitation> = {}): CandidateAiInterviewInvitation {
  return {
    id: 'inv-1',
    status: 'PENDING',
    jobTitle: 'Backend Engineer',
    organisationName: 'Acme',
    selectedDurationSeconds: 1200,
    expiresAt: future(),
    createdAt: new Date().toISOString(),
    respondedAt: null,
    aiInterviewSessionId: null,
    interviewStatus: null,
    ...overrides,
  };
}

function renderSection() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/candidate/dashboard']}>
        <Routes>
          <Route path="/candidate/dashboard" element={<AiInterviewInvitationsSection />} />
          <Route path="/candidate/interview/:sessionId" element={<p>Interview runner</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('invitationState', () => {
  it('maps every invitation and interview status to the right label and action', () => {
    expect(invitationState(invitation())).toMatchObject({ label: 'Awaiting your response', actionable: true });
    expect(invitationState(invitation({ expiresAt: past() }))).toMatchObject({ label: 'Expired', actionable: false });
    expect(invitationState(invitation({ status: 'EXPIRED' }))).toMatchObject({ label: 'Expired', actionable: false });
    expect(invitationState(invitation({ status: 'DECLINED' }))).toMatchObject({ label: 'Declined', actionable: false });
    expect(invitationState(invitation({ status: 'CANCELLED' }))).toMatchObject({ label: 'Withdrawn by recruiter' });
    expect(
      invitationState(invitation({ status: 'ACCEPTED', aiInterviewSessionId: 's1', interviewStatus: 'IN_PROGRESS' })),
    ).toMatchObject({ label: 'Accepted', link: { to: '/candidate/interview/s1', label: 'Continue interview' } });
    expect(
      invitationState(invitation({ status: 'ACCEPTED', aiInterviewSessionId: 's1', interviewStatus: 'COMPLETED' })),
    ).toMatchObject({ label: 'Completed', link: { to: '/candidate/interview/s1', label: 'View status' } });
    expect(
      invitationState(invitation({ status: 'ACCEPTED', aiInterviewSessionId: 's1', interviewStatus: 'ABANDONED' })),
    ).toMatchObject({ label: 'Interview ended' });
  });
});

describe('AiInterviewInvitationsSection', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('renders nothing when the candidate has no invitations', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([]);
    const { container } = renderSection();
    await waitFor(() => expect(candidateApi.listAiInterviewInvitations).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('accepts a pending invitation and opens the interview runner', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([invitation()]);
    vi.mocked(candidateApi.acceptAiInterviewInvitation).mockResolvedValue({
      ...invitation({ status: 'ACCEPTED' }),
      aiInterviewSessionId: 'session-9',
    } as any);
    renderSection();

    fireEvent.click(await screen.findByRole('button', { name: /Accept and start/i }));

    expect(await screen.findByText('Interview runner')).toBeTruthy();
    expect(candidateApi.acceptAiInterviewInvitation).toHaveBeenCalledWith('inv-1');
  });

  it('declines only after confirmation', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([invitation()]);
    vi.mocked(candidateApi.declineAiInterviewInvitation).mockResolvedValue(invitation({ status: 'DECLINED' }));
    renderSection();

    fireEvent.click(await screen.findByRole('button', { name: /^Decline$/i }));
    expect(candidateApi.declineAiInterviewInvitation).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /Decline interview/i }));

    await waitFor(() => expect(candidateApi.declineAiInterviewInvitation).toHaveBeenCalledWith('inv-1'));
  });

  it('shows a server error on the invitation row', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([invitation()]);
    vi.mocked(candidateApi.acceptAiInterviewInvitation).mockRejectedValue(new Error('This interview campaign is closed'));
    renderSection();

    fireEvent.click(await screen.findByRole('button', { name: /Accept and start/i }));

    expect((await screen.findByRole('alert')).textContent).toContain('This interview campaign is closed');
  });

  it('shows accepted, completed and withdrawn invitations without actions', async () => {
    vi.mocked(candidateApi.listAiInterviewInvitations).mockResolvedValue([
      invitation({ id: 'a', jobTitle: 'Role A', status: 'ACCEPTED', aiInterviewSessionId: 's-a', interviewStatus: 'READY' }),
      invitation({ id: 'b', jobTitle: 'Role B', status: 'ACCEPTED', aiInterviewSessionId: 's-b', interviewStatus: 'COMPLETED' }),
      invitation({ id: 'c', jobTitle: 'Role C', status: 'CANCELLED' }),
    ]);
    renderSection();

    expect(await screen.findByText('Role A')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Continue interview/i }).getAttribute('href')).toBe('/candidate/interview/s-a');
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getByText('Withdrawn by recruiter')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Accept and start/i })).toBeNull();
  });
});
