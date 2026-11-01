// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: SectionTabs — sticky in-page navigation for the profile.
// Sticks below the shell top bar, scrolls horizontally on small screens,
// and keeps the active tab scrolled into view.
// ============================================================

import React, { useEffect, useRef } from 'react';
import { PROFILE_TABS, ProfileSectionKey } from './profileSections';

export interface SectionTabsProps {
  activeKey: ProfileSectionKey;
  onSelect: (key: ProfileSectionKey) => void;
  /** Distance from the viewport top to stick at (the shell header's height). */
  stickyTop?: number;
}

export const SectionTabs: React.FC<SectionTabsProps> = ({ activeKey, onSelect, stickyTop = 64 }) => {
  const stripRef = useRef<HTMLDivElement>(null);

  // Keep the active tab visible inside the horizontally scrolling strip
  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>(`[data-tab="${activeKey}"]`);
    if (!strip || !active) return;
    const left = active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2;
    if (typeof strip.scrollTo === 'function') strip.scrollTo({ left, behavior: 'smooth' });
    else strip.scrollLeft = left;
  }, [activeKey]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIndex = (index + (e.key === 'ArrowRight' ? 1 : -1) + PROFILE_TABS.length) % PROFILE_TABS.length;
    stripRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${PROFILE_TABS[nextIndex].key}"]`)?.focus();
  };

  return (
    <nav
      aria-label="Profile sections"
      style={{ top: stickyTop }}
      className="sticky z-30 -mx-4 sm:mx-0 bg-canvas border-b border-line"
    >
      <div ref={stripRef} className="candidate-scroll-x flex gap-1 overflow-x-auto px-4 sm:px-2">
        {PROFILE_TABS.map((tab, index) => {
          const isActive = tab.key === activeKey;
          return (
            <button
              key={tab.key}
              type="button"
              data-tab={tab.key}
              aria-current={isActive ? 'location' : undefined}
              onClick={() => onSelect(tab.key)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={`relative shrink-0 px-3 sm:px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action ${
                isActive ? 'text-link' : 'text-muted hover:text-ink'
              }`}
            >
              {tab.label}
              <span
                aria-hidden="true"
                className={`absolute left-2 right-2 -bottom-px h-0.5 rounded-full transition-colors ${
                  isActive ? 'bg-brand' : 'bg-transparent'
                }`}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default SectionTabs;
