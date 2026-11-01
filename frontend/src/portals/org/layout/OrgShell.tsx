// ============================================================
// Organisation portal — app shell: permission-filtered sidebar
// (drawer on mobile), top bar with org, search (Ctrl/⌘+K), token chip,
// notifications and user menu. Owns the realtime connection.
// ============================================================

import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bell, Coins, Loader2, LogOut, Menu, Search, UserCircle2, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, isAuthError } from '../lib/api';
import { useDebounced } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import { ROLE_LABEL, clearToken, getToken, useLogout, useMe, useOrgSessionStatus, usePermissions } from '../lib/session';
import { orgSession } from '../../../lib/portal-sessions';
import { Toaster, toast } from '../ui/toast';
import { Avatar, Skeleton, cn } from '../ui/ui';
import { getNav, loaders } from './nav';
import { RecruiterNav } from '../recruiter/RecruiterNav';

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { can, me, role } = usePermissions();
  const { pathname } = useLocation();
  const navSections = getNav(role);

  return (
    <nav className="flex h-full flex-col" aria-label="Main">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-4">
        {me?.organisation.logoUrl ? (
          <img src={me.organisation.logoUrl} alt="" className="h-8 w-8 rounded-lg object-cover" />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            {me?.organisation.name?.[0] ?? 'C'}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800">{me?.organisation.name ?? 'Clyptus'}</p>
          <p className="text-[11px] text-slate-500">{me ? ROLE_LABEL[me.user.role] : ' '}</p>
        </div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navSections.map((section) => {
          const items = section.items.filter((i) => !i.perms || can(...i.perms));
          if (!items.length) return null;
          return (
            <div key={section.title}>
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{section.title}</p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active =
                    item.path === '/org'
                      ? pathname === '/org'
                      : pathname.startsWith(item.path) ||
                        (item.path === '/org/credits-allocation' && pathname.startsWith('/org/tokens')) ||
                        (item.path === '/org/recruiters' && (pathname.startsWith('/org/members') || pathname.startsWith('/org/recruiters')));
                  const Icon = item.icon;
                  return (
                    <li key={item.path}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/org'}
                        onMouseEnter={() => void loaders[item.chunk]()}
                        onFocus={() => void loaders[item.chunk]()}
                        onClick={onNavigate}
                        className={cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                          active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )}
                      >
                        <Icon className={cn('h-4 w-4', active ? 'text-indigo-600' : 'text-slate-400')} />
                        {item.label}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}

interface SearchMatch {
  id: string;
  title: string;
  subtitle?: string;
  to: string;
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { me, can, role } = usePermissions();
  const logout = useLogout();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const isSuperAdmin = role === 'ORGANISATION_SUPER_ADMIN';
  const debouncedQ = useDebounced(q.trim(), 300);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        setIsOpen(true);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!debouncedQ) {
      setResults([]);
      setHasSearched(false);
      setIsSearching(false);
      return;
    }

    let active = true;
    setIsSearching(true);

    const performSearch = async () => {
      try {
        if (isSuperAdmin) {
          const res = await api.page<any>('/org/members', { role: 'RECRUITER', search: debouncedQ, limit: 5 });
          if (!active) return;
          const items = (res.data || []).map((m: any) => ({
            id: m.id,
            title: m.name,
            subtitle: m.email,
            to: `/org/recruiters?search=${encodeURIComponent(m.name)}`,
          }));
          setResults(items);
          setHasSearched(true);
        } else if (can('candidates.read', 'candidates.search')) {
          const res = await api.page<any>('/org/candidates', { search: debouncedQ, limit: 5 });
          if (!active) return;
          const items = (res.data || []).map((c: any) => ({
            id: c.id,
            title: c.name,
            subtitle: c.currentRole || c.email,
            to: `/org/candidates/${c.id}`,
          }));
          setResults(items);
          setHasSearched(true);
        } else {
          const res = await api.page<any>('/org/jobs', { search: debouncedQ, limit: 5 });
          if (!active) return;
          const items = (res.data || []).map((j: any) => ({
            id: j.id,
            title: j.title,
            subtitle: j.location,
            to: `/org/jobs/${j.id}`,
          }));
          setResults(items);
          setHasSearched(true);
        }
      } catch {
        if (!active) return;
        setResults([]);
        setHasSearched(true);
      } finally {
        if (active) setIsSearching(false);
      }
    };

    performSearch();
    return () => {
      active = false;
    };
  }, [debouncedQ, isSuperAdmin, can]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;

    let currentMatches = results;
    if (debouncedQ !== term) {
      setIsSearching(true);
      try {
        if (isSuperAdmin) {
          const res = await api.page<any>('/org/members', { role: 'RECRUITER', search: term, limit: 5 });
          currentMatches = (res.data || []).map((m: any) => ({
            id: m.id,
            title: m.name,
            subtitle: m.email,
            to: `/org/recruiters?search=${encodeURIComponent(m.name)}`,
          }));
        } else if (can('candidates.read', 'candidates.search')) {
          const res = await api.page<any>('/org/candidates', { search: term, limit: 5 });
          currentMatches = (res.data || []).map((c: any) => ({
            id: c.id,
            title: c.name,
            subtitle: c.currentRole || c.email,
            to: `/org/candidates/${c.id}`,
          }));
        } else {
          const res = await api.page<any>('/org/jobs', { search: term, limit: 5 });
          currentMatches = (res.data || []).map((j: any) => ({
            id: j.id,
            title: j.title,
            subtitle: j.location,
            to: `/org/jobs/${j.id}`,
          }));
        }
        setResults(currentMatches);
        setHasSearched(true);
      } catch {
        currentMatches = [];
      } finally {
        setIsSearching(false);
      }
    }

    if (currentMatches.length === 0) {
      setIsOpen(true);
      toast.error(isSuperAdmin ? `Recruiter "${term}" not found.` : `No results found for "${term}".`);
      return;
    }

    setIsOpen(false);
    if (isSuperAdmin) {
      navigate(`/org/recruiters?search=${encodeURIComponent(term)}`);
    } else if (can('candidates.read', 'candidates.search')) {
      navigate(`/org/candidates?search=${encodeURIComponent(term)}`);
    } else {
      navigate(`/org/jobs?search=${encodeURIComponent(term)}`);
    }
  };

  return (
    <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
      <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Open menu" onClick={onMenu}>
        <Menu className="h-5 w-5" />
      </button>
      <div ref={searchContainerRef} className="relative max-w-md flex-1">
        <form onSubmit={submit} className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchRef}
            value={q}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setIsOpen(true);
            }}
            placeholder={isSuperAdmin ? 'Search recruiters…' : 'Search candidates or jobs…'}
            aria-label="Search"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-14 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          {isSearching ? (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 text-[10px] text-slate-400 sm:block">
              Ctrl K
            </kbd>
          )}
        </form>

        {isOpen && q.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
            {isSearching && results.length === 0 ? (
              <div className="flex items-center justify-center gap-2 p-4 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                <span>Searching...</span>
              </div>
            ) : hasSearched && results.length === 0 ? (
              <div className="p-4 text-center">
                <AlertCircle className="mx-auto mb-1.5 h-5 w-5 text-amber-500" />
                <p className="text-xs font-semibold text-slate-800">
                  {isSuperAdmin ? 'Recruiter not found' : 'Not found'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  No matches for <span className="font-medium text-slate-700">"{q.trim()}"</span>.
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {isSuperAdmin ? 'Recruiters' : 'Results'} ({results.length})
                </p>
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      if (isSuperAdmin) {
                        navigate(`/org/recruiters?search=${encodeURIComponent(item.title)}`);
                      } else {
                        navigate(item.to);
                      }
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-slate-50"
                  >
                    <Avatar name={item.title} className="h-6 w-6 text-[10px]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-800">{item.title}</p>
                      {item.subtitle && <p className="truncate text-[11px] text-slate-400">{item.subtitle}</p>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        {me?.tokens && (
          <Link
            to={isSuperAdmin ? '/org/credits-allocation' : '/org/tokens'}
            className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200 sm:flex"
            title={isSuperAdmin ? 'Available Credits' : 'Tokens you can spend'}
          >
            <Coins className="h-3.5 w-3.5" />
            {me.tokens.spendable.toLocaleString()}
          </Link>
        )}
        <Link to="/org/notifications" className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {!!me?.unreadNotifications && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
              {me.unreadNotifications > 9 ? '9+' : me.unreadNotifications}
            </span>
          )}
        </Link>
        <div className="relative">
          <button onClick={() => setMenu((v) => !v)} className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100" aria-haspopup="menu" aria-expanded={menu}>
            <Avatar name={me ? `${me.user.firstName} ${me.user.lastName}` : '?'} />
          </button>
          {menu && (
            <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg" role="menu" onMouseLeave={() => setMenu(false)}>
              <div className="border-b border-slate-100 px-4 py-2.5">
                <p className="truncate text-sm font-medium text-slate-800">
                  {me?.user.firstName} {me?.user.lastName}
                </p>
                <p className="truncate text-xs text-slate-500">{me?.user.email}</p>
              </div>
              <Link to="/org/profile" onClick={() => setMenu(false)} className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50" role="menuitem">
                <UserCircle2 className="h-4 w-4" /> Profile & settings
              </Link>
              <button onClick={logout} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50" role="menuitem">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function OrgShell() {
  const sessionStatus = useOrgSessionStatus();
  const token = getToken();
  const { data: me, error, isLoading, refetch, isFetching } = useMe();
  const [drawer, setDrawer] = useState(false);
  const qc = useQueryClient();
  const location = useLocation();
  useRealtime(!!me);

  // Any 401 anywhere means the session is gone: clear it and go to login.
  useEffect(() => {
    return qc.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.query.state.status === 'error' && isAuthError(event.query.state.error)) {
        clearToken();
        window.location.assign('/org/login');
      }
    });
  }, [qc]);

  useEffect(() => setDrawer(false), [location.pathname]);

  // index.html carries the platform admin title; the org portal names itself.
  useEffect(() => {
    const previous = document.title;
    document.title = me ? `${me.organisation.name} · Clyptus Hiring` : 'Clyptus Hiring';
    return () => {
      document.title = previous;
    };
  }, [me?.organisation.name]);

  // Wait for the session restore after a reload before deciding the user is signed out.
  if (sessionStatus === 'initializing') {
    return (
      <div className="org-portal flex h-screen items-center justify-center bg-slate-50 p-4">
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }
  if (sessionStatus === 'unavailable') {
    return (
      <div className="org-portal flex h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="font-semibold text-slate-800">Can't reach the server</p>
          <p className="mt-1 text-sm text-slate-500">Check your connection and try again. You're still signed in.</p>
          <button
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            onClick={() => void orgSession.retryBootstrap()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!token) return <Navigate to="/org/login" replace state={{ from: location.pathname }} />;
  // Only a rejected session signs you out; a network blip (e.g. API restarting) offers a retry instead.
  const sessionRejected = !!error && (isAuthError(error) || (error as { code?: string }).code === 'Forbidden');
  if (error && !sessionRejected && !me) {
    return (
      <div className="org-portal flex h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="font-semibold text-slate-800">Can't reach the server</p>
          <p className="mt-1 text-sm text-slate-500">Check your connection and try again. You're still signed in.</p>
          <button
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={isFetching}
            onClick={() => refetch()}
          >
            {isFetching ? 'Retrying…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }
  if (sessionRejected) {
    clearToken();
    return <Navigate to="/org/login" replace state={{ message: (error as { message?: string }).message }} />;
  }

  if (me?.user?.mustChangePassword) {
    return <Navigate to="/org/change-password" replace />;
  }

  const isRecruiter = me?.user.role === 'RECRUITER';
  return (
    <div className={`org-portal flex h-screen w-full bg-slate-50 text-slate-800 ${isRecruiter ? 'recruiter-shell' : ''}`}>
      {!isRecruiter && <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block">
        {isLoading ? <Skeleton className="m-4 h-8" /> : <Sidebar />}
      </aside>}
      {!isRecruiter && drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <aside className="relative h-full w-64 bg-white shadow-xl">
            <button className="absolute right-2 top-3 rounded-md p-1 text-slate-400" aria-label="Close menu" onClick={() => setDrawer(false)}>
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {isRecruiter ? <RecruiterNav /> : <Topbar onMenu={() => setDrawer(true)} />}
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}
