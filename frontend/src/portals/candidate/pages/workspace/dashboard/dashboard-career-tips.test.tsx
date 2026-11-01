// ============================================================
// Candidate Dashboard: Career Tips (mock data, "coming soon" links,
// hidden when there are no tips, error with Retry).
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CareerTips } from './CareerTips';
import { dashboardApi } from './dashboardApi';
import { toast } from '@/portals/org/ui/toast';

vi.mock('@/portals/org/ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderTips() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CareerTips />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CareerTips', () => {
  it('shows three tips with placeholders and "coming soon" read links', async () => {
    const { container } = renderTips();
    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByRole('heading', { level: 3 }).textContent).toBe('How to Write a Standout Software Engineer Resume');
    expect(container.querySelectorAll('[data-placeholder^="career-tip-"]')).toHaveLength(3);

    fireEvent.click(within(cards[1]).getByRole('button', { name: /^7 min read: Top 10 Data Structures/ }));
    expect(toast.info).toHaveBeenCalledWith('Career tips are coming soon.');

    fireEvent.click(screen.getByRole('button', { name: 'View All Tips' }));
    expect(toast.info).toHaveBeenCalledTimes(2);
  });

  it('opens the article in a new tab once a tip has a URL', async () => {
    vi.spyOn(dashboardApi, 'getCareerTips').mockResolvedValue([
      { id: 't1', title: 'Negotiating Offers', description: 'd', readMinutes: 4, imageFile: 'x.png', url: 'https://blog.example.com/offers' },
    ]);
    renderTips();
    const link = await screen.findByRole('link', { name: '4 min read: Negotiating Offers (opens in a new tab)' });
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('is left out when there are no tips', async () => {
    const spy = vi.spyOn(dashboardApi, 'getCareerTips').mockResolvedValue([]);
    const { container } = renderTips();
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    await vi.waitFor(() => expect(container.innerHTML).toBe(''));
  });

  it('shows an error with Retry', async () => {
    vi.spyOn(dashboardApi, 'getCareerTips').mockRejectedValue(new Error('down'));
    renderTips();
    // Shown after the two retries (dashboardRetry)
    expect((await screen.findByRole('alert', {}, { timeout: 6000 })).textContent).toContain("We couldn't load career tips.");
  }, 10_000);
});
