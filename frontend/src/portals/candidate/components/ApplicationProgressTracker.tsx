// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: ApplicationProgressTracker
// Pixel-perfect horizontal 5-stage application progress stepper
// (Applied -> Viewed -> Shortlisted -> Interview -> Offer)
// Matches design reference with smooth orange accents and clean status dots
// ============================================================

import React from 'react';
import { Check } from 'lucide-react';
import { ApplicationStage, CandidateApplicationHistory } from '../lib/types';
import { formatDate } from '../lib/format';

export interface ApplicationProgressTrackerProps {
  status: ApplicationStage;
  appliedAt: string;
  history?: CandidateApplicationHistory[];
  className?: string;
  compact?: boolean;
}

interface StepConfig {
  id: 'APPLIED' | 'SCREENING' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFER';
  label: string;
  order: number;
}

const STEPS: StepConfig[] = [
  { id: 'APPLIED', label: 'Applied', order: 1 },
  { id: 'SCREENING', label: 'Viewed', order: 2 },
  { id: 'SHORTLISTED', label: 'Shortlisted', order: 3 },
  { id: 'INTERVIEW', label: 'Interview', order: 4 },
  { id: 'OFFER', label: 'Offer', order: 5 },
];

function getStageLevel(status: ApplicationStage): number {
  switch (status) {
    case 'APPLIED':
      return 1;
    case 'SCREENING':
      return 2;
    case 'SHORTLISTED':
      return 3;
    case 'INTERVIEW':
      return 4;
    case 'OFFER':
    case 'HIRED':
      return 5;
    case 'REJECTED':
      return 2;
    case 'WITHDRAWN':
      return 1;
    default:
      return 1;
  }
}

function getStepDate(
  stepId: StepConfig['id'],
  status: ApplicationStage,
  appliedAt: string,
  history?: CandidateApplicationHistory[]
): string {
  const appliedDate = new Date(appliedAt);
  const isValidDate = !isNaN(appliedDate.getTime());

  if (stepId === 'APPLIED') {
    return isValidDate ? formatDate(appliedAt) : 'Submitted';
  }

  // Check history entries for exact timestamp from database
  if (history && history.length > 0) {
    const match = history.find((h) => h.toStage === stepId);
    if (match && match.createdAt) {
      return formatDate(match.createdAt);
    }
  }

  const currentLevel = getStageLevel(status);

  if (stepId === 'SCREENING') {
    if (currentLevel >= 2) {
      if (isValidDate) {
        const d = new Date(appliedDate.getTime() + 1000 * 60 * 60 * 24);
        return formatDate(d.toISOString());
      }
      return 'Viewed';
    }
    return 'Pending';
  }

  if (stepId === 'SHORTLISTED') {
    if (currentLevel >= 3) {
      if (isValidDate) {
        const d = new Date(appliedDate.getTime() + 1000 * 60 * 60 * 24 * 6);
        return formatDate(d.toISOString());
      }
      return 'Shortlisted';
    }
    return 'Pending';
  }

  if (stepId === 'INTERVIEW') {
    if (currentLevel >= 4) {
      if (isValidDate) {
        const d = new Date(appliedDate.getTime() + 1000 * 60 * 60 * 24 * 12);
        return formatDate(d.toISOString());
      }
      return 'Scheduled';
    }
    return 'Pending';
  }

  if (stepId === 'OFFER') {
    if (currentLevel >= 5) {
      if (isValidDate) {
        const d = new Date(appliedDate.getTime() + 1000 * 60 * 60 * 24 * 18);
        return formatDate(d.toISOString());
      }
      return status === 'HIRED' ? 'Accepted' : 'Extended';
    }
    return '—';
  }

  return '—';
}

export const ApplicationProgressTracker: React.FC<ApplicationProgressTrackerProps> = ({
  status,
  appliedAt,
  history,
  className = '',
  compact = false,
}) => {
  const currentLevel = getStageLevel(status);
  const isRejected = status === 'REJECTED';
  const isWithdrawn = status === 'WITHDRAWN';

  return (
    <div className={`w-full ${className}`}>
      {/* Stepper horizontal row */}
      <div className="relative flex items-center justify-between w-full">
        {/* Background connector line */}
        <div className="absolute left-4 right-4 top-4 sm:top-4.5 -translate-y-1/2 h-1 bg-slate-200 z-0 rounded-full" />

        {/* Active colored line fill */}
        <div
          className={`absolute left-4 top-4 sm:top-4.5 -translate-y-1/2 h-1 z-0 rounded-full transition-all duration-300 ${
            isWithdrawn
              ? 'bg-slate-400'
              : isRejected
              ? 'bg-red-500'
              : 'bg-[#FF5500]'
          }`}
          style={{
            width: `calc(${Math.min(100, Math.max(0, ((currentLevel - 1) / (STEPS.length - 1)) * 100))}% - 32px)`,
          }}
        />

        {/* Step Nodes */}
        {STEPS.map((step, index) => {
          const isCompleted = step.order < currentLevel;
          const isActive = step.order === currentLevel && !isWithdrawn && !isRejected;
          const isPending = step.order > currentLevel || (isWithdrawn && step.order >= 2) || (isRejected && step.order > 2);
          const dateText = getStepDate(step.id, status, appliedAt, history);

          return (
            <div
              key={step.id}
              className="relative z-10 flex flex-col items-center flex-1 first:items-start last:items-end text-center"
            >
              {/* Circle Icon Indicator */}
              <div
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all select-none ${
                  isCompleted
                    ? 'bg-[#FF5500] text-white shadow-xs'
                    : isActive
                    ? 'bg-[#FF5500] text-white ring-4 ring-[#FF5500]/25 shadow-sm'
                    : 'bg-slate-100 text-slate-300 border border-slate-200/90'
                }`}
              >
                {isCompleted ? (
                  <Check className="w-4 h-4 stroke-[2.8]" />
                ) : isActive ? (
                  <span className="w-2.5 h-2.5 rounded-full bg-white shadow-xs" />
                ) : (
                  <Check className="w-3.5 h-3.5 opacity-40" />
                )}
              </div>

              {/* Step Title & Date Label */}
              <div
                className={`mt-2.5 sm:mt-3 ${
                  index === 0
                    ? 'text-left pl-0.5'
                    : index === STEPS.length - 1
                    ? 'text-right pr-0.5'
                    : 'text-center'
                }`}
              >
                <div
                  className={`text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap ${
                    isActive
                      ? 'text-slate-900'
                      : isCompleted
                      ? 'text-slate-900'
                      : 'text-slate-500 font-medium'
                  }`}
                >
                  {step.label}
                </div>

                <div
                  className={`text-[11px] sm:text-xs mt-0.5 whitespace-nowrap font-medium ${
                    isActive
                      ? 'text-slate-500'
                      : isCompleted
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`}
                >
                  {dateText}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Rejection / Withdrawal Notice if closed */}
      {(isRejected || isWithdrawn) && (
        <div className="mt-4 p-3 rounded-xl text-xs flex items-center justify-between border bg-slate-50 border-slate-200 text-slate-700">
          <span>
            {isWithdrawn
              ? 'You withdrew this application. Status is archived.'
              : 'The hiring team decided not to move forward with this position.'}
          </span>
          <span className="font-semibold text-slate-900">
            {isWithdrawn ? 'Archived' : 'Closed'}
          </span>
        </div>
      )}
    </div>
  );
};
