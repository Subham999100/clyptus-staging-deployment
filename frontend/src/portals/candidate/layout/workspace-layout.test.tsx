// ============================================================
// Candidate workspace layout: navbar (active link, search, account menu,
// hamburger), notification badge and footer.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkspaceNavbar } from './WorkspaceNavbar';
import { WorkspaceFooter } from './WorkspaceFooter';
import { toast } from '@/portals/org/ui/toast';

const logout = vi.fn();

vi.mock('../lib/session', () => ({
  useCandidateAuth: () => ({
    user: { id: 'u1', email: 'hema@example.com', firstName: 'Hema Sriram', lastName: 'Ganti', role: 'CANDIDATE', isEmailVerified: true },
    logout,
  }),
  useCandidateProfile: () => ({ data: { photoUrl: null } }),
}));

vi.mock('../lib/api', () => ({
  candidateApi: {
    getNotifications: vi.fn().mockResolvedValue([
      { id: 'n1', type: 'APPLICATION_STATUS', title: 'Shortlisted', message: 'Google shortlisted you', read: false, createdAt: new Date().toISOString() },
      { id: 'n2', type: 'GENERAL', title: 'Welcome', message: 'Hi', read: false, createdAt: new Date().toISOString() },
    ]),
  },
}));

vi.mock('@/portals/org/ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const LocationProbe: React.FC = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
};

function renderAt(path: string, ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        {ui}
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WorkspaceNavbar', () => {
  it('marks the current page and links AI Interviews to the interview experience', () => {
    renderAt('/candidate/dashboard', <WorkspaceNavbar />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const dashboard = screen.getByRole('link', { name: 'Dashboard' });
    expect(nav.contains(dashboard)).toBe(true);
    expect(dashboard.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Applications' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('link', { name: 'AI Interviews' }).getAttribute('href')).toBe('/candidate/interview');
  });

  it('searches Find Jobs with the typed query', () => {
    renderAt('/candidate/dashboard', <WorkspaceNavbar />);
    const input = screen.getByRole('searchbox', { name: 'Search jobs' });
    fireEvent.change(input, { target: { value: 'React developer' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByTestId('location').textContent).toBe('/jobs?search=React%20developer');
  });

  it('shows the unread count on the bell', async () => {
    renderAt('/candidate/dashboard', <WorkspaceNavbar />);
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it('opens the account menu from the keyboard, without Settings, and logs out', async () => {
    renderAt('/candidate/dashboard', <WorkspaceNavbar />);
    const trigger = screen.getByRole('button', { name: 'Account menu for Hema Sriram Ganti' });
    expect(screen.getAllByText('Job Seeker').length).toBeGreaterThan(0);

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const menu = screen.getByRole('menu', { name: 'Account' });
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['My Profile', 'Saved Jobs', 'Resume', 'Notifications', 'Log out']);
    await waitFor(() => expect(document.activeElement).toBe(items[0]));

    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[4]);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('opens and closes the mobile menu with the hamburger button', () => {
    renderAt('/candidate/applications', <WorkspaceNavbar />);
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const mobileNav = screen.getByRole('navigation', { name: 'Main menu' });
    expect(mobileNav.querySelector('[aria-current="page"]')?.textContent).toBe('Applications');
    // Focus moves into the menu, starting at its search field
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.getAttribute('type')).toBe('search');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open menu' })).toBe(document.activeElement);
  });
});

describe('WorkspaceFooter', () => {
  it('links real pages and shows "coming soon" for the rest', () => {
    renderAt('/candidate/dashboard', <WorkspaceFooter />);
    expect(screen.getByRole('link', { name: 'Saved Jobs' }).getAttribute('href')).toBe('/candidate/saved-jobs');
    expect(screen.getByRole('link', { name: /linkedin/i }).getAttribute('target')).toBe('_blank');

    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    expect(toast.info).toHaveBeenCalledWith('Privacy Policy is coming soon.');
    expect(screen.getByText(/© \d{4} Clyptus\. All rights reserved\./)).toBeTruthy();
  });

  it('has a keyboard-accessible language selector', () => {
    renderAt('/candidate/dashboard', <WorkspaceFooter />);
    const trigger = screen.getByRole('button', { name: 'Language: English' });
    fireEvent.click(trigger);
    const option = screen.getByRole('menuitemradio', { name: 'English' });
    expect(option.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Language' }), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
