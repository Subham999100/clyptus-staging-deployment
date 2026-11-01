// ============================================================
// Clyptus Job Portal - Candidate Portal
// WorkspaceNavbar — top bar for every signed-in candidate page (2026
// design): logo, main links, job search, notifications, account menu.
// Below md it collapses into a hamburger menu.
// Carries .candidate-workspace-theme itself so it looks the same on pages
// that haven't been redesigned yet.
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Bookmark, FileText, LogOut, Menu, Search, X } from 'lucide-react';
import clyptusLogo from '@/assets/clyptuslogo1.png';
import { NotificationPopover } from '../components/NotificationPopover';
import { useCandidateAuth } from '../lib/session';
import { WORKSPACE_THEME_CLASS } from '../lib/useWorkspaceTheme';
import { UserAvatar, UserMenu, useDisplayName } from './UserMenu';

interface NavItem {
  label: string;
  to: string;
  isActive: (pathname: string) => boolean;
}

export const WORKSPACE_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/candidate/dashboard', isActive: (p) => p.startsWith('/candidate/dashboard') },
  { label: 'Find Jobs', to: '/jobs', isActive: (p) => p.startsWith('/jobs') },
  { label: 'Applications', to: '/candidate/applications', isActive: (p) => p.startsWith('/candidate/applications') },
  { label: 'AI Interviews', to: '/candidate/interview', isActive: (p) => p.startsWith('/candidate/interview') },
  { label: 'Profile', to: '/candidate/profile', isActive: (p) => p.startsWith('/candidate/profile') },
];

/** Search box; Enter goes to Find Jobs with the query. */
const NavSearch: React.FC<{ className?: string; onSubmitted?: () => void }> = ({ className = '', onSubmitted }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const inputId = useId();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/jobs?search=${encodeURIComponent(q)}` : '/jobs');
    setQuery('');
    onSubmitted?.();
  };

  return (
    <form role="search" aria-label="Quick job search" onSubmit={submit} className={className}>
      <label htmlFor={inputId} className="sr-only">
        Search jobs
      </label>
      <div className="relative flex items-center h-10 rounded-[8px] border border-line bg-surface transition-[border-color,box-shadow] focus-within:border-action focus-within:shadow-[0_0_0_3px_var(--color-accent-soft)]">
        <Search className="absolute left-3 w-4 h-4 text-muted pointer-events-none" aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search jobs..."
          className="w-full h-full bg-transparent pl-9 pr-3 text-sm text-ink placeholder:text-muted"
        />
      </div>
    </form>
  );
};

export const WorkspaceNavbar: React.FC = () => {
  const { pathname } = useLocation();
  const { logout } = useCandidateAuth();
  const name = useDisplayName();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close the mobile menu on navigation and on Escape
  useEffect(() => setIsMobileOpen(false), [pathname]);
  useEffect(() => {
    if (!isMobileOpen) return;
    // Move keyboard focus into the menu (its search field comes first)
    panelRef.current?.querySelector<HTMLElement>('input, a, button')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isMobileOpen]);

  const mobileLinkClass = (active: boolean) =>
    `flex items-center gap-3 px-3 py-3 rounded-[8px] text-[15px] font-medium transition-colors ${
      active ? 'bg-brand-soft text-link' : 'text-body hover:bg-soft hover:text-ink'
    }`;

  return (
    <header className={`${WORKSPACE_THEME_CLASS} sticky top-0 z-40 bg-surface border-b border-line font-sans`}>
      <div className="max-w-[1248px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-3 md:gap-8">
        <button
          ref={toggleRef}
          type="button"
          onClick={() => setIsMobileOpen((o) => !o)}
          aria-label={isMobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={isMobileOpen}
          aria-controls={panelId}
          className="md:hidden -ml-1 p-2 rounded-[8px] text-ink hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
        >
          {isMobileOpen ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
        </button>

        <Link
          to="/candidate/dashboard"
          aria-label="Clyptus dashboard"
          className="shrink-0 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-action"
        >
          <img src={clyptusLogo} alt="" className="h-9 w-auto object-contain" />
        </Link>

        <nav aria-label="Main" className="hidden md:flex self-stretch items-stretch gap-1 lg:gap-3">
          {WORKSPACE_NAV.map((item) => {
            const active = item.isActive(pathname);
            return (
              <Link
                key={item.label}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center px-2 lg:px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action ${
                  active ? 'text-link' : 'text-body hover:text-ink'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-2 right-2 lg:left-3 lg:right-3 -bottom-px h-0.5 rounded-full ${active ? 'bg-action' : 'bg-transparent'}`}
                />
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <NavSearch className="hidden lg:block w-[220px]" />
          <NotificationPopover />
          <UserMenu />
        </div>
      </div>

      {/* Mobile menu (below md) */}
      {isMobileOpen && (
        <div
          ref={panelRef}
          id={panelId}
          className="md:hidden absolute inset-x-0 top-full bg-surface border-b border-line shadow-card-hover max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <div className="px-4 py-4 space-y-4">
            <div className="flex items-center gap-3 px-1">
              <UserAvatar size={40} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink truncate">{name}</p>
                <p className="text-xs text-muted">Job Seeker</p>
              </div>
            </div>

            <NavSearch onSubmitted={() => setIsMobileOpen(false)} />

            <nav aria-label="Main menu" className="space-y-1">
              {WORKSPACE_NAV.map((item) => {
                const active = item.isActive(pathname);
                return (
                  <Link key={item.label} to={item.to} aria-current={active ? 'page' : undefined} className={mobileLinkClass(active)}>
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-line pt-3 space-y-1">
              <Link to="/candidate/saved-jobs" className={mobileLinkClass(pathname.startsWith('/candidate/saved-jobs'))}>
                <Bookmark className="w-4 h-4" aria-hidden="true" />
                Saved Jobs
              </Link>
              <Link to="/candidate/resume" className={mobileLinkClass(pathname.startsWith('/candidate/resume'))}>
                <FileText className="w-4 h-4" aria-hidden="true" />
                Resume
              </Link>
              <Link to="/candidate/notifications" className={mobileLinkClass(pathname.startsWith('/candidate/notifications'))}>
                <Bell className="w-4 h-4" aria-hidden="true" />
                Notifications
              </Link>
              <button
                type="button"
                onClick={() => {
                  setIsMobileOpen(false);
                  void logout();
                }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-[8px] text-[15px] font-medium text-red hover:bg-red-soft transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default WorkspaceNavbar;
