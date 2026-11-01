// ============================================================
// Clyptus Job Portal - Candidate Portal
// WorkspaceFooter — footer for signed-in candidate pages (2026 design).
// Links without a page yet show a "coming soon" toast instead of routing
// to a dead URL (same rule as the landing footer).
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Globe, Instagram, Linkedin, Youtube } from 'lucide-react';
import clyptusLogo from '@/assets/clyptuslogo1.png';
import { toast } from '@/portals/org/ui/toast';
import { WORKSPACE_THEME_CLASS } from '../lib/useWorkspaceTheme';

type FooterLink = { label: string; to?: string };

const COLUMNS: Array<{ title: string; links: FooterLink[] }> = [
  {
    title: 'For Job Seekers',
    links: [
      { label: 'Find Jobs', to: '/jobs' },
      { label: 'Saved Jobs', to: '/candidate/saved-jobs' },
      { label: 'Applications', to: '/candidate/applications' },
      { label: 'AI Interviews', to: '/candidate/interview' },
      { label: 'Profile', to: '/candidate/profile' },
      { label: 'Career Tips' },
    ],
  },
  {
    title: 'For Employers',
    links: [
      { label: 'Post a Job', to: '/org/login' },
      { label: 'Find Candidates', to: '/org/login' },
      { label: 'Recruitment Solutions', to: '/apply' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About Us' },
      { label: 'Careers' },
      { label: 'Blog' },
      { label: 'Privacy Policy' },
      { label: 'Terms of Service' },
      { label: 'Contact Us' },
    ],
  },
];

const SOCIALS: Array<{ label: string; Icon: React.ElementType; href?: string }> = [
  { label: 'LinkedIn', Icon: Linkedin, href: 'https://www.linkedin.com/company/clyptus/home/' },
  { label: 'YouTube', Icon: Youtube },
  { label: 'Instagram', Icon: Instagram, href: 'https://www.instagram.com/clyptussoftwaresolutions/' },
];

const comingSoon = (label: string) => toast.info(`${label} is coming soon.`);

const FOCUS = 'rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action';
const LINK = `text-[13px] leading-5 text-muted hover:text-ink transition-colors ${FOCUS}`;

/** Only English for now; the menu is ready for more languages. */
const LanguageSelector: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;
    optionRef.current?.focus();
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Language: English"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((o) => !o)}
        className={`inline-flex items-center gap-2 text-[13px] text-body hover:text-ink transition-colors ${FOCUS}`}
      >
        <Globe className="w-4 h-4" aria-hidden="true" />
        English
        <ChevronDown className={`w-4 h-4 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="Language"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            } else if (e.key === 'Tab') setIsOpen(false);
          }}
          className="absolute right-0 bottom-full mb-2 w-40 bg-surface rounded-[10px] border border-line shadow-card-hover py-1 z-30"
        >
          <button
            ref={optionRef}
            type="button"
            role="menuitemradio"
            aria-checked="true"
            onClick={close}
            className="w-full flex items-center justify-between px-3 py-2 text-sm text-ink hover:bg-soft focus:bg-soft focus-visible:outline-none"
          >
            English
            <Check className="w-4 h-4 text-action" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};

export const WorkspaceFooter: React.FC = () => (
  <footer className={`${WORKSPACE_THEME_CLASS} bg-surface border-t border-line font-sans`}>
    <div className="max-w-[1248px] mx-auto px-4 sm:px-6 pt-8 pb-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[1.5fr_1fr_1fr_1fr] gap-8">
        <div>
          <Link to="/candidate/dashboard" aria-label="Clyptus dashboard" className={`inline-block ${FOCUS}`}>
            <img src={clyptusLogo} alt="" className="h-9 w-auto object-contain" />
          </Link>
          <p className="mt-3 text-[13px] leading-5 text-muted">
            Explore. Apply. Grow.
            <br />
            Your next opportunity is here.
          </p>
          <ul className="mt-4 flex items-center gap-3" aria-label="Clyptus on social media">
            {SOCIALS.map(({ label, Icon, href }) => (
              <li key={label}>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Clyptus on ${label} (opens in a new tab)`}
                    className={`inline-flex p-1 text-ink hover:text-action transition-colors ${FOCUS}`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-label={`Clyptus on ${label} (coming soon)`}
                    onClick={() => comingSoon(`Our ${label} channel`)}
                    className={`inline-flex p-1 text-ink hover:text-action transition-colors ${FOCUS}`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h2 className="text-[13px] font-semibold text-ink">{column.title}</h2>
            <ul className="mt-3 space-y-1.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  {link.to ? (
                    <Link to={link.to} className={LINK}>
                      {link.label}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => comingSoon(link.label)} className={`${LINK} text-left`}>
                      {link.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="mt-8 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4">
        <p className="text-xs text-muted">© {new Date().getFullYear()} Clyptus. All rights reserved.</p>
        <LanguageSelector />
      </div>
    </div>
  </footer>
);

export default WorkspaceFooter;
