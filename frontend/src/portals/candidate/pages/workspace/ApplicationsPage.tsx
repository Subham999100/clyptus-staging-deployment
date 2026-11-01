// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: ApplicationsPage (Candidate Applications List)
// Displays comprehensive application tracking cards with the 5-stage progress tracker
// (Applied -> Viewed -> Shortlisted -> Interview -> Offer) matching reference design
// ============================================================

import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { candidateApi } from '../../lib/api';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { CandidateApplication, ApplicationStage } from '../../lib/types';
import { formatDate } from '../../lib/format';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CompanyMonogram } from '../../components/CompanyMonogram';
import { ApplicationProgressTracker } from '../../components/ApplicationProgressTracker';
import { toast } from '@/portals/org/ui/toast';
import {
  Briefcase,
  ArrowRight,
  AlertCircle,
  Clock,
  CheckCircle2,
  MapPin,
  ExternalLink,
} from 'lucide-react';

interface StageBadgeConfig {
  label: string;
  badgeClass: string;
  iconClass: string;
}

function getStageBadgeConfig(status: ApplicationStage): StageBadgeConfig {
  switch (status) {
    case 'SHORTLISTED':
      return {
        label: 'Shortlisted',
        badgeClass: 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]',
        iconClass: 'text-[#059669]',
      };
    case 'SCREENING':
      return {
        label: 'Under Review',
        badgeClass: 'bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]',
        iconClass: 'text-[#2563EB]',
      };
    case 'INTERVIEW':
      return {
        label: 'Interview Round',
        badgeClass: 'bg-[#FAF5FF] text-[#7C3AED] border border-[#E9D5FF]',
        iconClass: 'text-[#7C3AED]',
      };
    case 'OFFER':
      return {
        label: 'Offer Extended',
        badgeClass: 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]',
        iconClass: 'text-[#D97706]',
      };
    case 'HIRED':
      return {
        label: 'Offer Accepted',
        badgeClass: 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]',
        iconClass: 'text-[#059669]',
      };
    case 'REJECTED':
      return {
        label: 'Not Selected',
        badgeClass: 'bg-red-50 text-red-700 border border-red-200',
        iconClass: 'text-red-600',
      };
    case 'WITHDRAWN':
      return {
        label: 'Withdrawn',
        badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
        iconClass: 'text-slate-500',
      };
    case 'APPLIED':
    default:
      return {
        label: 'Applied',
        badgeClass: 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]',
        iconClass: 'text-[#059669]',
      };
  }
}

export const ApplicationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [withdrawTarget, setWithdrawTarget] = useState<CandidateApplication | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'shortlisted' | 'interview'>('all');

  const { data: rawApplications, isLoading, isError, error, refetch } = useQuery({
    queryKey: candidateQueryKeys.applications.list,
    queryFn: () => candidateApi.get<CandidateApplication[]>('/candidate/applications'),
  });

  const withdrawnIds = candidateApi.getWithdrawnApplicationIds();

  // Merge withdrawn status
  const applications = useMemo(() => {
    return (rawApplications || []).map((app) => {
      if (withdrawnIds.includes(app.id)) {
        return { ...app, status: 'WITHDRAWN' as ApplicationStage };
      }
      return app;
    });
  }, [rawApplications, withdrawnIds]);

  const filteredApplications = useMemo(() => {
    if (filterTab === 'shortlisted') {
      return applications.filter((a) => a.status === 'SHORTLISTED');
    }
    if (filterTab === 'interview') {
      return applications.filter((a) => a.status === 'INTERVIEW');
    }
    if (filterTab === 'active') {
      return applications.filter((a) => !['WITHDRAWN', 'REJECTED', 'HIRED'].includes(a.status));
    }
    return applications;
  }, [applications, filterTab]);

  const withdrawMutation = useMutation({
    mutationFn: (appId: string) => candidateApi.withdrawApplication(appId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.applications.list });
      toast.success('Your application has been withdrawn.');
      setWithdrawTarget(null);
    },
    onError: () => {
      toast.error('Failed to withdraw application.');
    },
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16 text-slate-900">
      {/* Page Title & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            My Job Applications
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track stage progression, interview rounds, and live status across employers.
          </p>
        </div>

        {applications.length > 0 && (
          <div className="flex items-center gap-1.5 p-1 bg-white border border-slate-200/90 rounded-xl text-xs font-semibold self-start sm:self-auto shadow-2xs">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                filterTab === 'all'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({applications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('active')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                filterTab === 'active'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('shortlisted')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                filterTab === 'shortlisted'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Shortlisted
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('interview')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                filterTab === 'interview'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Interviewing
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 space-y-5 animate-pulse shadow-xs"
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 bg-slate-200 rounded-2xl" />
                  <div className="space-y-2">
                    <div className="h-5 w-48 bg-slate-200 rounded" />
                    <div className="h-3 w-32 bg-slate-200 rounded" />
                  </div>
                </div>
                <div className="h-8 w-28 bg-slate-200 rounded-xl" />
              </div>
              <div className="h-20 bg-slate-100 rounded-xl w-full" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-8 text-center space-y-4 max-w-xl mx-auto my-12 shadow-xs">
          <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto text-red-600">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Unable to load applications
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {(error as any)?.message || 'A network error occurred while retrieving your applications.'}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="px-4 py-2 bg-[#FF5500] hover:bg-[#E04400] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filteredApplications.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-12 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 bg-slate-100 border border-slate-200 rounded-full flex items-center justify-center mx-auto text-slate-500">
            <Briefcase className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">No applications found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {filterTab === 'all'
              ? "You haven't submitted any job applications yet. Browse open roles and apply with your profile."
              : `No applications currently match the "${filterTab}" filter.`}
          </p>
          <div className="pt-2">
            <Link
              to="/jobs"
              className="inline-block px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04400] text-white font-bold rounded-xl text-xs transition-colors shadow-xs"
            >
              Browse Open Jobs
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredApplications.map((app) => {
            const badgeConfig = getStageBadgeConfig(app.status);
            const isWithdrawn = app.status === 'WITHDRAWN';
            const isRejected = app.status === 'REJECTED';
            const isHired = app.status === 'HIRED';
            const canWithdraw = !isWithdrawn && !isRejected && !isHired;
            const jobIdDisplay = app.jobId
              ? `GOO-${app.jobId.slice(0, 4).toUpperCase()}`
              : `APP-${app.id.slice(0, 4).toUpperCase()}`;

            return (
              <div
                key={app.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 shadow-xs hover:border-slate-300 transition-all space-y-6"
              >
                {/* Header row: Monogram + Job details + Status Badge */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <Link
                      to={`/candidate/applications/${app.id}`}
                      className="shrink-0 hover:opacity-90 transition-opacity"
                    >
                      <CompanyMonogram
                        name={app.companyName}
                        logoUrl={app.companyLogo}
                        size="lg"
                        className="rounded-2xl"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                        <Link
                          to={`/candidate/applications/${app.id}`}
                          className="hover:text-[#FF5500] transition-colors"
                        >
                          {app.jobTitle}
                        </Link>
                      </h3>

                      <div className="text-xs sm:text-sm font-semibold text-slate-700 mt-0.5">
                        {app.companyName}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{app.location}</span>
                        </span>

                        <span className="text-slate-300">•</span>

                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Applied on {formatDate(app.appliedAt)}</span>
                        </span>

                        <span className="text-slate-300">•</span>

                        <span className="font-mono text-slate-400">
                          {jobIdDisplay}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Status Badge Pill (Clickable directly to detail page) */}
                  <div className="flex items-center gap-2.5 self-start md:self-center shrink-0">
                    <Link
                      to={`/candidate/applications/${app.id}`}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs sm:text-sm select-none transition-transform hover:scale-[1.02] shadow-2xs ${badgeConfig.badgeClass}`}
                    >
                      <CheckCircle2 className={`w-4 h-4 ${badgeConfig.iconClass}`} />
                      <span>{badgeConfig.label}</span>
                      <ArrowRight className={`w-3.5 h-3.5 ${badgeConfig.iconClass}`} />
                    </Link>
                  </div>
                </div>

                {/* Card Body: 5-Stage Stepper Tracker */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-bold text-slate-900 mb-3 tracking-tight">
                    Application progress
                  </div>
                  <ApplicationProgressTracker
                    status={app.status}
                    appliedAt={app.appliedAt}
                    history={app.history}
                  />
                </div>

                {/* Footer Action Row */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    <Link
                      to={`/candidate/applications/${app.id}`}
                      className="inline-flex items-center gap-1.5 font-bold text-[#FF5500] hover:underline"
                    >
                      <span>View Full Application Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>

                    {app.jobId && (
                      <>
                        <span className="text-slate-300">•</span>
                        <Link
                          to={`/jobs/${app.jobId}`}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Job Posting</span>
                        </Link>
                      </>
                    )}
                  </div>

                  {canWithdraw && (
                    <button
                      type="button"
                      onClick={() => setWithdrawTarget(app)}
                      className="font-medium text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                    >
                      Withdraw
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Withdraw Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(withdrawTarget)}
        title="Withdraw Application?"
        message={`Are you sure you want to withdraw your application for "${withdrawTarget?.jobTitle}" at ${withdrawTarget?.companyName}? The hiring team will be notified and your submission will be archived.`}
        confirmLabel="Withdraw Application"
        cancelLabel="Keep Application"
        variant="danger"
        isLoading={withdrawMutation.isPending}
        onConfirm={() => {
          if (withdrawTarget) {
            withdrawMutation.mutate(withdrawTarget.id);
          }
        }}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
};

export default ApplicationsPage;
