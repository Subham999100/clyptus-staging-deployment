// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: CardStates — shared loading skeletons and inline error
// (with Retry) used by profile cards that load their own data.
// ============================================================

import React from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';

/** Pulsing placeholder block. Decorative — wrap groups in an aria-busy region. */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`bg-soft rounded-md animate-pulse motion-reduce:animate-none ${className}`} aria-hidden="true" />
);

export interface SectionCardSkeletonProps {
  /** Number of list rows to draw. */
  rows?: number;
  /** Draw a logo square before each row (experience / education style). */
  withLogo?: boolean;
  className?: string;
}

/** Card-shaped skeleton matching SectionCard: heading + action, then rows. */
export const SectionCardSkeleton: React.FC<SectionCardSkeletonProps> = ({ rows = 2, withLogo = false, className = '' }) => (
  <div className={`bg-white rounded-[12px] border border-line p-5 sm:p-6 shadow-card ${className}`} aria-hidden="true">
    <div className="flex items-center justify-between mb-5">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-4 w-12" />
    </div>
    <div className="space-y-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3">
          {withLogo && <Skeleton className="w-10 h-10 rounded-lg shrink-0" />}
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-5/6" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export interface InlineErrorProps {
  message: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  /** Light text for use on dark media backgrounds. */
  onDark?: boolean;
  className?: string;
}

/** Small error notice with an optional Retry button, for use inside a card. */
export const InlineError: React.FC<InlineErrorProps> = ({ message, onRetry, isRetrying = false, onDark = false, className = '' }) => (
  <div
    role="alert"
    className={`flex flex-col items-center gap-2.5 p-4 text-center ${onDark ? 'text-white/85' : 'text-muted'} ${className}`}
  >
    <AlertCircle className={`w-6 h-6 ${onDark ? 'text-white' : 'text-danger'}`} aria-hidden="true" />
    <p className="text-xs max-w-xs">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-action hover:bg-action-hover text-on-action text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isRetrying ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        Retry
      </button>
    )}
  </div>
);
