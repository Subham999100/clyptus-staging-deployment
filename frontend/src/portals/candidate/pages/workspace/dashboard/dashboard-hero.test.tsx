// ============================================================
// Candidate Dashboard hero: greeting by time of day, job search, and
// per-user recent searches.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, renderHook } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DashboardHero } from './DashboardHero';
import { getGreeting, greetingName } from './greeting';
import { MAX_RECENT_SEARCHES, jobsSearchHref, recentSearchesKey, useRecentSearches } from './useRecentSearches';

let mockUser: { id: string; firstName: string } | null = { id: 'u1', firstName: 'Hema Sriram' };

vi.mock('../../../lib/session', () => ({
  useCandidateAuth: () => ({ user: mockUser }),
}));

beforeEach(() => {
  localStorage.clear();
  mockUser = { id: 'u1', firstName: 'Hema Sriram' };
});
afterEach(cleanup);

const LocationProbe: React.FC = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
};

const renderHero = () =>
  render(
    <MemoryRouter initialEntries={['/candidate/dashboard']}>
      <DashboardHero />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );

describe('greeting', () => {
  it('changes with the local time of day', () => {
    expect(getGreeting(new Date(2026, 9, 29, 5, 0))).toBe('Good morning');
    expect(getGreeting(new Date(2026, 9, 29, 11, 59))).toBe('Good morning');
    expect(getGreeting(new Date(2026, 9, 29, 12, 0))).toBe('Good afternoon');
    expect(getGreeting(new Date(2026, 9, 29, 16, 59))).toBe('Good afternoon');
    expect(getGreeting(new Date(2026, 9, 29, 17, 0))).toBe('Good evening');
    expect(getGreeting(new Date(2026, 9, 29, 2, 0))).toBe('Good evening');
  });

  it('uses the first word of the first name', () => {
    expect(greetingName('Hema Sriram')).toBe('Hema');
    expect(greetingName('  Aditi ')).toBe('Aditi');
    expect(greetingName(undefined)).toBe('');
  });
});

describe('useRecentSearches', () => {
  it('adds newest first, de-duplicates case-insensitively, caps the list and persists per user', () => {
    const { result } = renderHook(() => useRecentSearches('u1'));
    act(() => result.current.add({ keyword: 'React', location: '' }));
    act(() => result.current.add({ keyword: 'Node', location: 'Pune' }));
    act(() => result.current.add({ keyword: ' react ', location: '' }));
    expect(result.current.searches).toEqual([
      { keyword: 'react', location: '' },
      { keyword: 'Node', location: 'Pune' },
    ]);

    for (let i = 0; i < 10; i++) act(() => result.current.add({ keyword: `Role ${i}`, location: '' }));
    expect(result.current.searches).toHaveLength(MAX_RECENT_SEARCHES);
    expect(JSON.parse(localStorage.getItem(recentSearchesKey('u1'))!)).toEqual(result.current.searches);
    expect(localStorage.getItem(recentSearchesKey('u2'))).toBeNull();
  });

  it('ignores empty searches and survives corrupted storage', () => {
    localStorage.setItem(recentSearchesKey('u1'), '{not json');
    const { result } = renderHook(() => useRecentSearches('u1'));
    expect(result.current.searches).toEqual([]);
    act(() => result.current.add({ keyword: '  ', location: '' }));
    expect(result.current.searches).toEqual([]);
  });

  it('builds Find Jobs URLs with only the filled params', () => {
    expect(jobsSearchHref({ keyword: 'React', location: 'Bengaluru' })).toBe('/jobs?search=React&location=Bengaluru');
    expect(jobsSearchHref({ keyword: '', location: 'Hyderabad' })).toBe('/jobs?location=Hyderabad');
    expect(jobsSearchHref({ keyword: ' ', location: '' })).toBe('/jobs');
  });
});

describe('DashboardHero', () => {
  it('greets the signed-in user by first name, highlighted', () => {
    renderHero();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/^Good (morning|afternoon|evening), Hema! 👋$/);
    expect(screen.getByText('Hema!').className).toContain('text-action');
  });

  it('greets without a name when none is known', () => {
    mockUser = null;
    renderHero();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Good (morning|afternoon|evening)! 👋$/);
  });

  it('searches Find Jobs with keyword and location and remembers the search', () => {
    renderHero();
    expect(screen.queryByText('Recent searches:')).toBeNull();
    fireEvent.change(screen.getByLabelText('Job title, skills or keywords'), { target: { value: 'Software Engineer' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Bengaluru' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search Jobs' }));

    expect(screen.getByTestId('location').textContent).toBe('/jobs?search=Software+Engineer&location=Bengaluru');
    expect(JSON.parse(localStorage.getItem(recentSearchesKey('u1'))!)).toEqual([
      { keyword: 'Software Engineer', location: 'Bengaluru' },
    ]);
  });

  it('re-runs a recent search from its chip and removes it with ×', () => {
    localStorage.setItem(
      recentSearchesKey('u1'),
      JSON.stringify([
        { keyword: 'Frontend Developer', location: '' },
        { keyword: 'Remote Jobs', location: '' },
      ]),
    );
    renderHero();
    expect(screen.getByText('Recent searches:')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove recent search: Remote Jobs' }));
    expect(screen.queryByRole('button', { name: 'Search again: Remote Jobs' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Search again: Frontend Developer' }));
    expect(screen.getByTestId('location').textContent).toBe('/jobs?search=Frontend+Developer');
  });

  it('shows a placeholder until the hero illustration file is added', () => {
    const { container } = renderHero();
    expect(container.querySelector('[data-placeholder="hero-illustration.png"]')).toBeTruthy();
    expect(screen.getByText('“A new opportunity is just one step away.”')).toBeTruthy();
  });
});
