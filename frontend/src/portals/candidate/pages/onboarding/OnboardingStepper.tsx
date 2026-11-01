// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: OnboardingStepper
// Responsive 5-step stepper aligned over form card
// Zero outer starting/ending lines; only connects between step circles
// ============================================================

import React from 'react';
import { Check } from 'lucide-react';

export interface StepDef {
  number: number;
  label: string;
  shortLabel: string;
}

export const ONBOARDING_STEPS: StepDef[] = [
  { number: 1, label: 'Basic details', shortLabel: 'Basic' },
  { number: 2, label: 'Education', shortLabel: 'Education' },
  { number: 3, label: 'Professional details', shortLabel: 'Professional' },
  { number: 4, label: 'Resume upload', shortLabel: 'Resume' },
  { number: 5, label: 'AI video interview', shortLabel: 'AI Interview' },
];

interface OnboardingStepperProps {
  currentStep: number;
  completedStepMax: number;
  onStepClick: (step: number) => void;
}

export const OnboardingStepper: React.FC<OnboardingStepperProps> = ({
  currentStep,
  completedStepMax,
  onStepClick,
}) => {
  // Connector line progress:
  // Container starts strictly at center of step 1 (10% of total width)
  // and ends at center of step 5 (90% of total width).
  // Total span is 80% of width (4 segments of 25% each).
  const progressPercent =
    currentStep === 1
      ? 12.5 // subtle forward indicator towards step 2
      : Math.min(100, Math.max(0, ((Math.min(currentStep, Math.max(currentStep, completedStepMax)) - 1) / (ONBOARDING_STEPS.length - 1)) * 100));

  return (
    <div className="w-full relative z-10 select-none pt-1 pb-3 sm:pb-4">
      <div className="w-full relative flex items-center justify-between">
        {/* Connector Line behind steps (strictly connecting center of step 1 to center of step 5) */}
        {/* No starting line before step 1; no ending line after step 5 */}
        <div className="absolute top-3.5 sm:top-4 left-[10%] right-[10%] h-[2px] bg-[#DFE7F2] -z-0 pointer-events-none">
          <div
            className="h-full bg-[#FF5A0A] transition-all duration-500 pointer-events-none"
            style={{
              width: `${progressPercent}%`,
            }}
          />
        </div>

        {ONBOARDING_STEPS.map((step) => {
          const isCompleted = step.number < currentStep || (step.number <= completedStepMax && step.number !== currentStep);
          const isCurrent = step.number === currentStep;
          const isClickable = step.number <= completedStepMax || isCompleted;

          return (
            <button
              key={step.number}
              type="button"
              disabled={!isClickable}
              onClick={() => isClickable && onStepClick(step.number)}
              title={step.label}
              className={`group flex flex-col items-center flex-1 min-w-0 relative z-10 transition-all px-0.5 sm:px-1 select-none ${
                isClickable ? 'cursor-pointer' : 'cursor-not-allowed opacity-90'
              }`}
            >
              {/* Step Circle Badge */}
              <div
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-all shadow-2xs shrink-0 ${
                  isCurrent
                    ? 'bg-[#FF5A0A] text-white shadow-xs'
                    : isCompleted
                    ? 'bg-[#079B73] text-white hover:bg-[#068764]'
                    : 'bg-white border border-[#DFE7F2] text-[#647A9B]'
                }`}
              >
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                ) : (
                  step.number
                )}
              </div>

              {/* Step Title Label */}
              <span
                className={`mt-1.5 sm:mt-2 text-[10px] sm:text-xs text-center leading-tight transition-colors truncate max-w-full px-0.5 ${
                  isCurrent
                    ? 'text-[#FF5A0A] font-semibold'
                    : isCompleted
                    ? 'text-[#101A33] font-medium'
                    : 'text-[#647A9B] font-medium'
                }`}
              >
                {step.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
