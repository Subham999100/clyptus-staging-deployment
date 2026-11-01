// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: OnboardingPage (5-Step Wizard)
// Server authoritative state, auto-resumes at saved step, redirects on completion
// ============================================================

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { candidateApi, getCandidateToken } from '../../lib/api';
import { useCandidateAuth } from '../../lib/session';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { OnboardingStatusResponse } from '../../lib/types';
import { OnboardingHeader } from './OnboardingHeader';
import { OnboardingStepper, ONBOARDING_STEPS } from './OnboardingStepper';
import { Step1BasicDetails, Step1FormData } from './Step1BasicDetails';
import { Step2Education, Step2FormData } from './Step2Education';
import { Step3ProfessionalDetails, Step3FormData } from './Step3ProfessionalDetails';
import { Step4ResumeUpload } from './Step4ResumeUpload';
import { Step5VideoInterview } from './Step5VideoInterview';
import { PageSkeleton } from '@/portals/org/ui/ui';
import { toast } from '@/portals/org/ui/toast';
import { joinFullName } from '../../lib/name.util';
import { AlertCircle } from 'lucide-react';

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const token = getCandidateToken();
  const { isAuthenticated, isLoading: isAuthLoading, isUnavailable, sessionStatus } = useCandidateAuth();

  // Active step in the wizard (1-5)
  const [activeStep, setActiveStep] = useState<number>(1);
  const [completedMax, setCompletedMax] = useState<number>(1);
  const [serverError, setServerError] = useState<string | null>(null);
  const [step1FieldErrors, setStep1FieldErrors] = useState<Record<string, string>>({});
  const [selectedIsFresher, setSelectedIsFresher] = useState<boolean | undefined>(undefined);

  const parseStep1Errors = (err: any) => {
    const fieldErrors: Record<string, string> = {};
    const messages: string[] = [];

    if (Array.isArray(err?.rawMessages)) {
      messages.push(...err.rawMessages);
    } else if (Array.isArray(err?.message)) {
      messages.push(...err.message);
    } else if (typeof err?.message === 'string') {
      messages.push(...err.message.split(',').map((s: string) => s.trim()));
    }

    for (const msg of messages) {
      const lower = msg.toLowerCase();
      if (lower.includes('full name') || lower.includes('first name') || lower.includes('last name') || lower.includes('name')) {
        fieldErrors.fullName = msg;
      } else if (lower.includes('mobile') || lower.includes('phone')) {
        fieldErrors.phone = msg;
      } else if (lower.includes('city') || lower.includes('location')) {
        fieldErrors.location = msg;
      } else if (lower.includes('birth') || lower.includes('18')) {
        fieldErrors.dateOfBirth = msg;
      } else if (lower.includes('fresher') || lower.includes('work status')) {
        fieldErrors.isFresher = msg;
      }
    }

    return fieldErrors;
  };

  useEffect(() => {
    // Never decide "signed out" before the session restore or during an outage.
    if (sessionStatus === 'initializing' || isUnavailable) return;
    if (!token || (!isAuthLoading && !isAuthenticated)) {
      navigate('/login?next=/onboarding', { replace: true });
    }
  }, [token, isAuthenticated, isAuthLoading, isUnavailable, sessionStatus, navigate]);

  // 1. Fetch server-side onboarding status (Authoritative source of truth)
  const { data: status, isLoading, isError, refetch } = useQuery({
    queryKey: candidateQueryKeys.onboarding,
    queryFn: () => candidateApi.get<OnboardingStatusResponse>('/candidate/onboarding/status'),
    enabled: !!token && isAuthenticated,
    staleTime: 0,
  });

  // Sync active step with server-persisted state
  useEffect(() => {
    if (status) {
      if (status.onboardingStatus === 'COMPLETE') {
        // If already completed, redirect immediately to profile
        navigate('/candidate/profile', { replace: true });
        return;
      }

      const step = Math.min(5, Math.max(1, status.onboardingStep || 1));
      setActiveStep(step);
      setCompletedMax(Math.max(step, completedMax));
    }
  }, [status, navigate]);

  // Step 1 Save Mutation
  const step1Mutation = useMutation({
    mutationFn: (data: Step1FormData) =>
      candidateApi.patch('/candidate/onboarding/steps/1', data),
    onSuccess: (res: any) => {
      setServerError(null);
      setStep1FieldErrors({});
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.onboarding });
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      setActiveStep(2);
      setCompletedMax((prev) => Math.max(prev, 2));
    },
    onError: (err: any) => {
      const fieldErrors = parseStep1Errors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setStep1FieldErrors(fieldErrors);
        setServerError(null);
      } else {
        setStep1FieldErrors({});
        const msg = err?.message || 'Failed to save basic details. Please check your inputs.';
        setServerError(msg);
        toast.error(msg);
      }
    },
  });

  // Step 2 Save Mutation
  const step2Mutation = useMutation({
    mutationFn: (data: Step2FormData) =>
      candidateApi.patch('/candidate/onboarding/steps/2', data),
    onSuccess: (res: any) => {
      setServerError(null);
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.onboarding });
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      setActiveStep(3);
      setCompletedMax((prev) => Math.max(prev, 3));
    },
    onError: (err: any) => {
      setServerError(err?.message || 'Failed to save education details.');
    },
  });

  // Step 3 Save Mutation
  const step3Mutation = useMutation({
    mutationFn: (data: Step3FormData) =>
      candidateApi.patch('/candidate/onboarding/steps/3', data),
    onSuccess: (res: any) => {
      setServerError(null);
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.onboarding });
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      setActiveStep(4);
      setCompletedMax((prev) => Math.max(prev, 4));
    },
    onError: (err: any) => {
      setServerError(err?.message || 'Failed to save professional details.');
    },
  });

  // Step 4 Save Mutation
  const step4Mutation = useMutation({
    mutationFn: () => candidateApi.patch('/candidate/onboarding/steps/4', {}),
    onSuccess: (res: any) => {
      setServerError(null);
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.onboarding });
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      setActiveStep(5);
      setCompletedMax((prev) => Math.max(prev, 5));
    },
    onError: (err: any) => {
      setServerError(err?.message || 'Please upload a valid resume to proceed.');
    },
  });

  // Step 5 Skip or Complete Mutation
  const step5Mutation = useMutation({
    mutationFn: (action: 'START' | 'SKIP' | 'COMPLETE') =>
      candidateApi.patch('/candidate/onboarding/steps/5', { action }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.onboarding });
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      navigate('/candidate/profile', { replace: true });
    },
    onError: (err: any) => {
      setServerError(err?.message || 'Failed to finalize onboarding.');
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6">
        <PageSkeleton />
      </div>
    );
  }

  const profile: any = status?.profile || {};
  const user: any = status?.user || {};

  const renderStepper = () => (
    <OnboardingStepper
      currentStep={activeStep}
      completedStepMax={completedMax}
      onStepClick={(step) => {
        setServerError(null);
        setActiveStep(step);
      }}
    />
  );

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: '#F2F7FF',
        backgroundImage: `
          radial-gradient(circle at 12% 92%, rgba(195, 218, 254, 0.6) 0%, rgba(224, 237, 255, 0.25) 35%, transparent 60%),
          radial-gradient(circle at 5% 45%, rgba(254, 243, 238, 0.45) 0%, transparent 40%),
          radial-gradient(circle at 50% 8%, rgba(220, 232, 250, 0.45) 0%, transparent 45%),
          linear-gradient(135deg, #F3F7FD 0%, #EDF4FE 50%, #E8F0FC 100%)
        `,
      }}
    >
      {/* Shared Floating Onboarding Navbar */}
      <OnboardingHeader />

      {/* Main Wizard Form Frame Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-10 sm:pb-12">
        {serverError && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2.5 shadow-2xs">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-600" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Step 1: Basic Details (Redesigned Two-Column Layout) */}
        {activeStep === 1 && (
          <Step1BasicDetails
            initialData={{
              fullName: profile.fullName || user.fullName || joinFullName(user.firstName, user.lastName),
              email: user.email,
              phone: profile.phone,
              phoneCountryCode: profile.phoneCountryCode || '+91',
              location: profile.location,
              dateOfBirth: profile.dateOfBirth,
              isFresher:
                selectedIsFresher !== undefined
                  ? selectedIsFresher
                  : profile.isFresher !== undefined
                  ? Boolean(profile.isFresher)
                  : true,
              gender: profile.gender,
            }}
            onSave={async (data) => {
              setSelectedIsFresher(data.isFresher);
              await step1Mutation.mutateAsync(data);
            }}
            onBack={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            isLoading={step1Mutation.isPending}
            serverFieldErrors={step1FieldErrors}
            stepper={renderStepper()}
          />
        )}

        {/* Step 2: Education Background (Redesigned Two-Column Layout matching reference) */}
        {activeStep === 2 && (
          <Step2Education
            initialData={{
              highestQualification: profile.highestQualification || 'Graduate',
              education: profile.education || [],
            }}
            onSave={async (data) => {
              await step2Mutation.mutateAsync(data);
            }}
            onBack={() => setActiveStep(1)}
            isLoading={step2Mutation.isPending}
            stepper={renderStepper()}
          />
        )}

        {/* Step 3: Professional Details (Redesigned Two-Column Layout matching reference) */}
        {activeStep === 3 && (
          <Step3ProfessionalDetails
            initialData={{
              headline: profile.headline || '',
              skills: profile.skills || [],
              currentJobTitle: profile.currentJobTitle || '',
              currentCompany: profile.currentCompany || '',
              experienceYears: profile.experienceYears,
              experienceMonths: profile.experienceMonths,
              currentSalary: profile.currentSalary,
              expectedSalary: profile.expectedSalary,
              noticePeriod: profile.noticePeriod,
              projects: profile.projects || [],
              preferredLocations: profile.preferredLocations || [],
              preferredJobTypes: profile.preferredJobTypes || [],
              preferredWorkModes: profile.preferredWorkModes || [],
              gender: profile.gender,
            }}
            isFresher={
              selectedIsFresher !== undefined
                ? selectedIsFresher
                : profile.isFresher !== undefined
                ? Boolean(profile.isFresher)
                : true
            }
            userFullName={profile.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim()}
            userDegree={profile.education?.[0]?.degree}
            onSave={async (data) => {
              await step3Mutation.mutateAsync(data);
            }}
            onBack={() => setActiveStep(2)}
            isLoading={step3Mutation.isPending}
            stepper={renderStepper()}
          />
        )}

        {/* Step 4: Resume Upload (Redesigned Two-Column Framed Layout matching reference) */}
        {activeStep === 4 && (
          <Step4ResumeUpload
            initialResumeMeta={{
              hasResume: !!profile.resumeStorageKey,
              fileName: profile.resumeFileName,
              fileSize: profile.resumeFileSize,
              uploadedAt: profile.resumeUploadedAt,
            }}
            onSave={async () => {
              await step4Mutation.mutateAsync();
            }}
            onBack={() => setActiveStep(3)}
            isLoading={step4Mutation.isPending}
            stepper={renderStepper()}
          />
        )}

        {/* Step 5: Video Self-Introduction & AI Interview */}
        {activeStep === 5 && (
          <div className="max-w-3xl w-full mx-auto space-y-4 sm:space-y-6">
            <div className="mb-2 sm:mb-4">{renderStepper()}</div>
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
              <Step5VideoInterview
                onStart={async () => {
                  await step5Mutation.mutateAsync('START');
                }}
                onSkip={async () => {
                  await step5Mutation.mutateAsync('SKIP');
                }}
                onComplete={async () => {
                  await step5Mutation.mutateAsync('COMPLETE');
                }}
                onBack={() => setActiveStep(4)}
                isLoading={step5Mutation.isPending}
                initialVideoProfile={profile.videoProfile}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
