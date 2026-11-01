import React from 'react';
import { Loader2 } from 'lucide-react';

/** Lightweight Suspense fallback for lazy-loaded portals. */
export const PageSpinner: React.FC = () => (
  <div role="status" aria-live="polite" className="min-h-[40vh] w-full flex items-center justify-center">
    <Loader2 className="h-6 w-6 animate-spin text-muted" aria-hidden="true" />
    <span className="sr-only">Loading…</span>
  </div>
);

export default PageSpinner;
