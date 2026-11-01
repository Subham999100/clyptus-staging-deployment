// ============================================================
// Clyptus Job Portal - Candidate Portal
// UserMenu — avatar + name + "Job Seeker" + chevron, opening the account
// menu. Keyboard: Enter/Space/↓ opens, ↑/↓/Home/End move, Esc closes and
// returns focus, Tab closes.
// Settings is left out until a settings page exists.
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Bookmark, ChevronDown, FileText, LogOut, User } from 'lucide-react';
import { useCandidateAuth, useCandidateProfile } from '../lib/session';
import { joinFullName } from '../lib/name.util';

export function useDisplayName(): string {
  const { user } = useCandidateAuth();
  if (!user) return 'Candidate';
  return user.fullName?.trim() || joinFullName(user.firstName, user.lastName) || 'Candidate';
}

/** Profile photo, or the initials on an orange tint. */
export const UserAvatar: React.FC<{ size?: number; className?: string }> = ({ size = 40, className = '' }) => {
  const { data: profile } = useCandidateProfile();
  const name = useDisplayName();
  const [failed, setFailed] = useState(false);
  const photoUrl = profile?.photoUrl;
  useEffect(() => setFailed(false), [photoUrl]);

  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join('') || 'C';

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt=""
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className={`rounded-full object-cover shrink-0 ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`rounded-full bg-brand-soft text-action font-bold text-sm inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {initials}
    </span>
  );
};

interface MenuItem {
  label: string;
  icon: React.ElementType;
  to?: string;
  onSelect?: () => void;
  danger?: boolean;
}

export const UserMenu: React.FC = () => {
  const { logout } = useCandidateAuth();
  const name = useDisplayName();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const menuId = useId();

  const items: MenuItem[] = [
    { label: 'My Profile', icon: User, to: '/candidate/profile' },
    { label: 'Saved Jobs', icon: Bookmark, to: '/candidate/saved-jobs' },
    { label: 'Resume', icon: FileText, to: '/candidate/resume' },
    { label: 'Notifications', icon: Bell, to: '/candidate/notifications' },
    { label: 'Log out', icon: LogOut, onSelect: () => void logout(), danger: true },
  ];

  const close = (returnFocus = true) => {
    setIsOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => setIsOpen(false), [location.pathname]);

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[0]?.focus();
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [isOpen]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsOpen(true);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    const index = itemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      itemRefs.current[(index + delta + items.length) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      itemRefs.current[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const itemClass = (danger?: boolean) =>
    `w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-left transition-colors focus-visible:outline-none ${
      danger ? 'text-red hover:bg-red-soft focus:bg-red-soft' : 'text-body hover:bg-soft hover:text-ink focus:bg-soft focus:text-ink'
    }`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Account menu for ${name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((o) => !o)}
        onKeyDown={handleTriggerKeyDown}
        className="flex items-center gap-3 rounded-[10px] p-1 lg:pr-2 hover:bg-soft transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        <UserAvatar />
        <span className="hidden lg:block text-left leading-tight">
          <span className="block text-sm font-semibold text-ink max-w-[160px] truncate">{name}</span>
          <span className="block text-xs text-muted mt-0.5">Job Seeker</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-ink transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-full mt-2 w-60 bg-surface rounded-[12px] border border-line shadow-card-hover py-1.5 z-50"
        >
          <div className="px-4 py-2.5 border-b border-line mb-1" role="presentation">
            <p className="text-sm font-semibold text-ink truncate">{name}</p>
            <p className="text-xs text-muted">Job Seeker</p>
          </div>
          {items.map((item, i) => {
            const Icon = item.icon;
            const content = (
              <>
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </>
            );
            return (
              <React.Fragment key={item.label}>
                {item.danger && <div className="my-1 border-t border-line" role="separator" />}
                {item.to ? (
                  <Link
                    ref={(el) => (itemRefs.current[i] = el)}
                    to={item.to}
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => close(false)}
                    className={itemClass()}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    ref={(el) => (itemRefs.current[i] = el)}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      close(false);
                      item.onSelect?.();
                    }}
                    className={itemClass(item.danger)}
                  >
                    {content}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default UserMenu;
