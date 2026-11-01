// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: JobStatusDropdown — job-seeking status pill in the profile
// header ("Open to work" / "Open to opportunities" / "Not looking").
// Menu button pattern: Arrow keys move, Enter/Space picks, Escape closes.
// Saves PATCH /candidate/profile { jobSeekingStatus } (optimistic + rollback).
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { CandidateFullProfile, JobSeekingStatus } from '../../../lib/types';
import { JOB_SEEKING_STATUS_OPTIONS } from '../../../lib/constants';
import { useProfileSectionUpdate } from './hooks/useProfileSectionUpdate';
import { toast } from '@/portals/org/ui/toast';

export interface JobStatusDropdownProps {
  profile: CandidateFullProfile;
}

/** Older profiles only have the openToWork boolean. */
export function resolveJobSeekingStatus(profile: CandidateFullProfile): JobSeekingStatus {
  return profile.jobSeekingStatus ?? (profile.openToWork ? 'OPEN_TO_WORK' : 'NOT_LOOKING');
}

export const JobStatusDropdown: React.FC<JobStatusDropdownProps> = ({ profile }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();
  const updateMutation = useProfileSectionUpdate({ successMessage: null });

  const status = resolveJobSeekingStatus(profile);
  const current = JOB_SEEKING_STATUS_OPTIONS.find((o) => o.value === status) ?? JOB_SEEKING_STATUS_OPTIONS[2];
  const currentIndex = JOB_SEEKING_STATUS_OPTIONS.indexOf(current);

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[currentIndex]?.focus();
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [isOpen, currentIndex]);

  const close = (returnFocus = true) => {
    setIsOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  const select = (value: JobSeekingStatus) => {
    close();
    if (value === status) return;
    const label = JOB_SEEKING_STATUS_OPTIONS.find((o) => o.value === value)?.label;
    updateMutation.mutate(
      { jobSeekingStatus: value },
      { onSuccess: () => toast.success(`Status set to "${label}".`) },
    );
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const count = JOB_SEEKING_STATUS_OPTIONS.length;
    const focused = itemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (focused + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
      itemRefs.current[next]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      itemRefs.current[e.key === 'Home' ? 0 : count - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={`Job-seeking status: ${current.label}. Change status`}
        onClick={() => setIsOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !isOpen) {
            e.preventDefault();
            setIsOpen(true);
          }
        }}
        disabled={updateMutation.isPending}
        className={`inline-flex items-center gap-1.5 h-7 pl-2.5 pr-2 rounded-full text-xs font-semibold transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-70 ${current.pillClass}`}
      >
        <span className={`w-2 h-2 rounded-full ${current.dotClass}`} aria-hidden="true" />
        {current.label}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="Job-seeking status"
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 top-full mt-1.5 z-40 w-60 bg-white rounded-xl border border-line shadow-xl py-1"
        >
          {JOB_SEEKING_STATUS_OPTIONS.map((option, i) => {
            const isSelected = option.value === status;
            return (
              <button
                key={option.value}
                ref={(el) => (itemRefs.current[i] = el)}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                tabIndex={-1}
                onClick={() => select(option.value)}
                className="w-full px-3 py-2 flex items-start gap-2.5 text-left hover:bg-chip focus-visible:bg-chip focus-visible:outline-none"
              >
                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${option.dotClass}`} aria-hidden="true" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-ink">{option.label}</span>
                  <span className="block text-xs text-muted">{option.description}</span>
                </span>
                {isSelected && <Check className="w-4 h-4 text-link mt-0.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default JobStatusDropdown;
