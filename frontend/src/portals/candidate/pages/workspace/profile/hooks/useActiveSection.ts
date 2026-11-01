// ============================================================
// Clyptus Job Portal - Candidate Portal
// Hook: useActiveSection — tracks which profile section is in view
// (IntersectionObserver) and smooth-scrolls to a section on demand.
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { ProfileSectionKey, sectionDomId } from '../profileSections';

/** Sticky tab strip (~48px) + breathing room, added below the shell header. */
const TABS_AND_GAP_PX = 64;

/**
 * @param headerHeight live height of the shell's sticky header (see useStickyHeaderHeight)
 */
export function useActiveSection(keys: ProfileSectionKey[], enabled = true, headerHeight = 64) {
  const STICKY_OFFSET_PX = headerHeight + TABS_AND_GAP_PX;
  const [activeKey, setActiveKey] = useState<ProfileSectionKey>(keys[0]);
  // While a click-triggered smooth scroll runs, ignore observer updates so the
  // highlight doesn't flicker through every section passed on the way.
  const lockUntilRef = useRef(0);

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return;

    const visible = new Map<ProfileSectionKey, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const key = (entry.target as HTMLElement).dataset.sectionKey as ProfileSectionKey;
          if (entry.isIntersecting) visible.set(key, entry.boundingClientRect.top);
          else visible.delete(key);
        }
        if (Date.now() < lockUntilRef.current || visible.size === 0) return;
        // Topmost visible section in document order wins
        const next = keys.find((k) => visible.has(k));
        if (next) setActiveKey(next);
      },
      // A section is "active" while it crosses the band just below the sticky tabs
      { rootMargin: `-${STICKY_OFFSET_PX}px 0px -55% 0px`, threshold: 0 },
    );

    keys.forEach((key) => {
      const el = document.getElementById(sectionDomId(key));
      if (el) {
        el.dataset.sectionKey = key;
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [keys, enabled, STICKY_OFFSET_PX]);

  const scrollToSection = useCallback(
    (key: ProfileSectionKey) => {
      const el = document.getElementById(sectionDomId(key));
      if (!el) return;
      setActiveKey(key);
      lockUntilRef.current = Date.now() + 800;
      const top = el.getBoundingClientRect().top + window.scrollY - STICKY_OFFSET_PX + 16;
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
      // Move focus with the view so keyboard and screen-reader users land in the section
      el.focus({ preventScroll: true });
    },
    [STICKY_OFFSET_PX],
  );

  return { activeKey, scrollToSection };
}
