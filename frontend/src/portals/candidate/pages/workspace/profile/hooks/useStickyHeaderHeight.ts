// ============================================================
// Clyptus Job Portal - Candidate Portal
// Hook: useStickyHeaderHeight — live height of the shell's sticky
// <header>. It is 64px on mobile but grows a second nav row from md up,
// so the profile tabs and scroll offsets measure it instead of guessing.
// ============================================================

import { useEffect, useState } from 'react';

const FALLBACK_PX = 64;

export function useStickyHeaderHeight(): number {
  const [height, setHeight] = useState(FALLBACK_PX);

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('header.sticky') ?? document.querySelector<HTMLElement>('header');
    if (!header) return;

    const measure = () => setHeight(header.offsetHeight || FALLBACK_PX);
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return height;
}
