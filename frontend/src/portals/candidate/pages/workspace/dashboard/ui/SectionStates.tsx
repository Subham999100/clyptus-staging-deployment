// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Per-section states: SectionError (message + Retry) and SectionEmpty
// (icon, friendly text, optional action). One failing API only affects
// its own card.
// ============================================================

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { DashButton } from './DashButton';

export interface SectionErrorProps {
  message: string;
  onRetry: () => void;
  isRetrying?: boolean;
  className?: string;
}

export const SectionError: React.FC<SectionErrorProps> = ({ message, onRetry, isRetrying = false, className = '' }) => (
  <div role="alert" className={`flex flex-col items-center text-center gap-3 py-8 px-4 ${className}`}>
    <span className="w-10 h-10 rounded-full bg-red-soft text-red inline-flex items-center justify-center" aria-hidden="true">
      <AlertCircle className="w-5 h-5" />
    </span>
    <p className="text-sm text-body max-w-xs">{message}</p>
    <button
      type="button"
      onClick={onRetry}
      disabled={isRetrying}
      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] border border-line-strong bg-surface text-sm font-semibold text-ink hover:bg-soft disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
      {isRetrying ? 'Retrying…' : 'Retry'}
    </button>
  </div>
);

export interface SectionEmptyProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: { label: string; to: string };
  className?: string;
}

export const SectionEmpty: React.FC<SectionEmptyProps> = ({ icon, title, description, action, className = '' }) => (
  <div className={`flex flex-col items-center text-center gap-2 py-8 px-4 ${className}`}>
    <span className="w-11 h-11 rounded-[12px] bg-brand-soft text-action inline-flex items-center justify-center mb-1 [&>svg]:w-5 [&>svg]:h-5" aria-hidden="true">
      {icon}
    </span>
    <p className="text-[15px] font-semibold text-ink">{title}</p>
    {description && <p className="text-sm text-muted max-w-sm">{description}</p>}
    {action && (
      <DashButton to={action.to} size="sm" className="mt-2">
        {action.label}
      </DashButton>
    )}
  </div>
);
