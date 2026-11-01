import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const getCompanies = vi.fn();
vi.mock('@/features/landing/services/landingApi', () => ({ getCompanies: (...a: unknown[]) => getCompanies(...a) }));

import { CompaniesPage } from './CompaniesPage';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CompaniesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CompaniesPage data states', () => {
  beforeAll(() => {
    window.scrollTo = vi.fn();
  });
  afterEach(() => {
    cleanup();
    getCompanies.mockReset();
  });

  it('shows an error with retry instead of mock companies, and recovers', async () => {
    getCompanies.mockRejectedValueOnce(new Error('down'));
    renderPage();
    expect(await screen.findByText('Failed to load companies', {}, { timeout: 4000 })).toBeTruthy();
    getCompanies.mockResolvedValueOnce([
      { id: 'c1', name: 'Real Co', monogram: 'RC', industry: 'Tech', city: 'Pune', openRolesCount: 2, cultureTags: [], hiringNow: true, blurb: 'b' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.getAllByText('Real Co').length).toBeGreaterThan(0));
  });

  it('shows an honest empty state when no companies exist', async () => {
    getCompanies.mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText('No companies are hiring right now')).toBeTruthy();
  });
});
