import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateAiInterviewPage } from './create';
import { api } from '../../lib/api';

vi.mock('../../lib/api', () => ({ api: { createAiInterviewCampaign: vi.fn() }, errorMessage: (error: Error, fallback?: string) => error?.message || fallback }));

function renderCreate() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/org/ai-interviews/new']}>
    <Routes>
      <Route path="/org/ai-interviews/new" element={<CreateAiInterviewPage />} />
      <Route path="/org/ai-interviews/campaigns/:campaignId" element={<p>Campaign detail page</p>} />
    </Routes>
  </MemoryRouter></QueryClientProvider>);
}

const jd = () => screen.getByLabelText('Job description') as HTMLTextAreaElement;
const counter = () => screen.getByTestId('jd-counter').textContent;

describe('Create AI interview campaign', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('shows a live character counter', () => {
    renderCreate();
    expect(counter()).toBe('0 / 20,000');
    fireEvent.change(jd(), { target: { value: 'a'.repeat(1234) } });
    expect(counter()).toBe('1,234 / 20,000');
  });

  it('blocks a job description over 20,000 characters with a clear error and never truncates it', () => {
    renderCreate();
    const longJd = 'x'.repeat(20_001);
    fireEvent.change(screen.getByPlaceholderText(/Senior Backend Engineer/), { target: { value: 'Backend Engineer' } });
    fireEvent.change(jd(), { target: { value: longJd } });

    expect(counter()).toBe('20,001 / 20,000');
    expect(screen.getByRole('alert').textContent).toMatch(/too long: 20,001 characters \(maximum 20,000\)/);
    expect(jd().value.length).toBe(20_001);
    expect(jd().value).toBe(longJd);

    const review = screen.getByRole('button', { name: 'Review' }) as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    fireEvent.submit(review.closest('form'));
    expect(screen.queryByText('Review before generating')).toBeNull();
    expect(api.createAiInterviewCampaign).not.toHaveBeenCalled();
  });

  it('generates N links and renders the full candidate URLs', async () => {
    const links = [1, 2, 3].map((n) => ({ invitationId: `inv-${n}`, linkNumber: n, token: `tok-${n}`, expiresAt: '2026-11-11T00:00:00.000Z', status: 'UNCLAIMED' }));
    vi.mocked(api.createAiInterviewCampaign).mockResolvedValue({ campaign: { id: 'camp-1', title: 'Backend Engineer' } as any, links: links as any });
    renderCreate();

    const description = 'We need a backend engineer with strong Node.js, PostgreSQL and distributed systems experience.';
    fireEvent.change(screen.getByPlaceholderText(/Senior Backend Engineer/), { target: { value: 'Backend Engineer' } });
    fireEvent.change(jd(), { target: { value: description } });
    fireEvent.change(screen.getByLabelText(/^Number of links/), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    expect(screen.getByText('Review before generating')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Generate 3 interview links' }));

    await waitFor(() => expect(screen.getAllByTestId('generated-link')).toHaveLength(3));
    expect(api.createAiInterviewCampaign).toHaveBeenCalledWith({
      title: 'Backend Engineer',
      jobDescription: description,
      durationSeconds: 1200,
      linkCount: 3,
      linkExpiresInDays: 14,
    });
    expect(screen.getAllByTestId('generated-link').map((el) => el.textContent)).toEqual([
      `${window.location.origin}/interview-invite/tok-1`,
      `${window.location.origin}/interview-invite/tok-2`,
      `${window.location.origin}/interview-invite/tok-3`,
    ]);
    expect(screen.getByRole('button', { name: 'Copy all' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Open campaign' }));
    expect(await screen.findByText('Campaign detail page')).toBeTruthy();
  });

  it('shows the server error message when generation fails', async () => {
    vi.mocked(api.createAiInterviewCampaign).mockRejectedValue({ message: 'Job description must be at most 20000 characters (received 20004).' });
    renderCreate();
    fireEvent.change(screen.getByPlaceholderText(/Senior Backend Engineer/), { target: { value: 'Backend Engineer' } });
    fireEvent.change(jd(), { target: { value: 'y'.repeat(200) } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 interview link' }));
    expect(await screen.findByText('Job description must be at most 20000 characters (received 20004).')).toBeTruthy();
  });
});
