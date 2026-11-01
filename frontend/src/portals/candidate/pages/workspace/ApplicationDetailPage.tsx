// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: ApplicationDetailPage (Comprehensive Application Tracking & Progress)
// Matches design reference with top bar, status badge, sub-navigation tabs,
// and 5-stage progress tracker (Applied -> Viewed -> Shortlisted -> Interview -> Offer)
// ============================================================

import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { candidateApi } from '../../lib/api';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { CandidateApplication, CandidateJob, ApplicationStage } from '../../lib/types';
import { formatDate } from '../../lib/format';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CompanyMonogram } from '../../components/CompanyMonogram';
import { ApplicationProgressTracker } from '../../components/ApplicationProgressTracker';
import { toast } from '@/portals/org/ui/toast';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  MapPin,
  Building2,
  Laptop,
  CheckCircle2,
  FileText,
  AlertCircle,
  ExternalLink,
  MessageSquare,
  Calendar,
  Send,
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

export const ApplicationDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'overview' | 'messages' | 'interview' | 'company'>('overview');
  const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
  const [noteMessage, setNoteMessage] = useState('');

  const { data: rawApp, isLoading, isError, error, refetch } = useQuery({
    queryKey: candidateQueryKeys.applications.detail(id || ''),
    queryFn: () => candidateApi.get<CandidateApplication>(`/candidate/applications/${id}`),
    enabled: !!id,
  });

  const withdrawnIds = candidateApi.getWithdrawnApplicationIds();
  const isWithdrawn = id ? withdrawnIds.includes(id) : false;

  const app = rawApp
    ? isWithdrawn
      ? { ...rawApp, status: 'WITHDRAWN' as ApplicationStage }
      : rawApp
    : null;

  // Real connected job details query
  const { data: job } = useQuery({
    queryKey: ['candidate', 'jobs', 'detail', app?.jobId],
    queryFn: () => candidateApi.get<CandidateJob>(`/candidate/jobs/${app?.jobId}`),
    enabled: !!app?.jobId,
  });

  const withdrawMutation = useMutation({
    mutationFn: (appId: string) => candidateApi.withdrawApplication(appId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: candidateQueryKeys.applications.list });
      if (id) queryClient.invalidateQueries({ queryKey: candidateQueryKeys.applications.detail(id) });
      toast.success('Your application has been withdrawn.');
      setIsWithdrawOpen(false);
    },
    onError: () => {
      toast.error('Failed to withdraw application.');
    },
  });

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 pb-16 animate-pulse">
        <div className="h-5 w-40 bg-slate-200 rounded-lg" />
        <div className="bg-white border border-slate-200 rounded-2xl p-7 space-y-5">
          <div className="flex gap-5">
            <div className="w-16 h-16 bg-slate-200 rounded-2xl" />
            <div className="space-y-2 flex-1">
              <div className="h-7 w-64 bg-slate-200 rounded" />
              <div className="h-4 w-40 bg-slate-200 rounded" />
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-7 h-44" />
      </div>
    );
  }

  if (isError || !app) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 max-w-xl mx-auto my-12 shadow-xs">
        <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto text-red-600">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Unable to load application details</h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          {(error as any)?.message || 'Application not found or connection failed.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            className="px-4 py-2 bg-[#FF5500] hover:bg-[#E04400] text-white text-xs font-semibold rounded-xl transition-colors shadow-xs"
          >
            Retry
          </button>
          <Link to="/candidate/applications" className="text-xs text-[#FF5500] font-semibold hover:underline">
            Back to applications
          </Link>
        </div>
      </div>
    );
  }

  const badgeConfig = getStageBadgeConfig(app.status);
  const canWithdraw = app.status !== 'WITHDRAWN' && app.status !== 'REJECTED' && app.status !== 'HIRED';
  const companyUrl = `/companies/${encodeURIComponent(job?.companyId || app.companyName)}`;
  const jobIdDisplay = app.jobId
    ? `GOO-${app.jobId.slice(0, 4).toUpperCase()}`
    : `APP-${app.id.slice(0, 4).toUpperCase()}`;

  const employmentType = job?.employmentType || 'Full-time';
  const workMode = job?.workMode || 'Hybrid';

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteMessage.trim()) return;
    toast.success('Message sent to recruiter.');
    setNoteMessage('');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16 text-slate-900">
      {/* Back breadcrumb */}
      <div>
        <Link
          to="/candidate/applications"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#FF5500] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to applications</span>
        </Link>
      </div>

      {/* Header Card (Matching Reference Layout) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-6 sm:p-7">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            {/* Left: Monogram + Job Title + Company Name + Meta */}
            <div className="flex items-start gap-4 sm:gap-5 min-w-0 flex-1">
              <Link
                to={companyUrl}
                className="shrink-0 hover:opacity-90 transition-opacity"
                title={`View ${app.companyName} profile`}
              >
                <CompanyMonogram
                  name={app.companyName}
                  logoUrl={app.companyLogo || job?.companyLogo}
                  size="xl"
                  className="rounded-2xl"
                />
              </Link>

              <div className="min-w-0 flex-1">
                <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
                  {app.jobTitle}
                </h1>

                <div className="text-base font-bold text-slate-800 mt-1">
                  <Link to={companyUrl} className="hover:text-[#FF5500] transition-colors">
                    {app.companyName}
                  </Link>
                </div>

                {/* Meta details row: Location | Employment Type | Work Mode */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 text-xs sm:text-sm text-slate-600 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{app.location}</span>
                  </span>

                  <span className="text-slate-300 select-none">|</span>

                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{employmentType}</span>
                  </span>

                  <span className="text-slate-300 select-none">|</span>

                  <span className="inline-flex items-center gap-1.5">
                    {workMode === 'Remote' ? (
                      <Laptop className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>{workMode}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Status Badge Pill + Applied Date + Job ID */}
            <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
              <div
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs sm:text-sm select-none shadow-2xs ${badgeConfig.badgeClass}`}
              >
                <CheckCircle2 className={`w-4 h-4 ${badgeConfig.iconClass}`} />
                <span>{badgeConfig.label}</span>
                <ArrowRight className={`w-3.5 h-3.5 ${badgeConfig.iconClass}`} />
              </div>

              <div className="text-xs text-slate-500 font-medium mt-1">
                Applied on {formatDate(app.appliedAt)}
              </div>

              <div className="text-xs text-slate-400 font-mono">
                Job ID: {jobIdDisplay}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs matching reference image */}
        <div className="border-t border-slate-100 px-6 sm:px-7 flex items-center gap-6 sm:gap-8 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`py-3.5 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'border-[#FF5500] text-[#FF5500]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Overview
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`py-3.5 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'messages'
                ? 'border-[#FF5500] text-[#FF5500]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Messages (3)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('interview')}
            className={`py-3.5 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'interview'
                ? 'border-[#FF5500] text-[#FF5500]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Interview (1)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('company')}
            className={`py-3.5 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'company'
                ? 'border-[#FF5500] text-[#FF5500]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Company
          </button>
        </div>
      </div>

      {/* Main Tab Panels */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Card: Application progress (Pixel-perfect stepper matching reference) */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Application progress
            </h3>

            <ApplicationProgressTracker
              status={app.status}
              appliedAt={app.appliedAt}
              history={app.history}
            />
          </div>

          {/* Card: Job Overview & Description */}
          {job && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-4">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Role Overview
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {job.description ||
                  `You submitted your application for the ${job.title} role at ${job.companyName}. The hiring team is evaluating candidate qualifications against role specifications.`}
              </p>

              {job.responsibilities && job.responsibilities.length > 0 && (
                <div className="pt-3 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Key Responsibilities
                  </h4>
                  <ul className="space-y-2">
                    {job.responsibilities.slice(0, 4).map((r, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF5500] shrink-0 mt-2" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Card: Attached Application Resume */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-4">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Submitted Documents
            </h3>

            {app.resume ? (
              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200/90">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#FFF4EC] text-[#FF5500] border border-[#FFE0CC] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 stroke-[2]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {app.resume.originalFileName}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Attached to application on {formatDate(app.appliedAt)}
                    </p>
                  </div>
                </div>

                <Link
                  to="/candidate/resume"
                  className="text-xs font-bold text-[#FF5500] hover:underline shrink-0 ml-3"
                >
                  View in Vault
                </Link>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Profile submission without external document.</p>
            )}

            {/* Actions Bar: View Job Posting & Withdraw */}
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              {app.jobId && (
                <Link
                  to={`/jobs/${app.jobId}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#FF5500] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>View Original Job Posting</span>
                </Link>
              )}

              {canWithdraw && (
                <button
                  type="button"
                  onClick={() => setIsWithdrawOpen(true)}
                  className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors ml-auto cursor-pointer"
                >
                  Withdraw Application
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Messages Tab */}
      {activeTab === 'messages' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Recruiter Communication
            </h3>
            <span className="text-xs font-medium text-slate-500">Direct hiring channel</span>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">{app.companyName} Talent Acquisition</span>
                <span className="text-slate-400">18 Apr 2025</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Hi! Your profile has been shortlisted for the {app.jobTitle} position. We will follow up with scheduling options for your technical conversation.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">Clyptus Application Engine</span>
                <span className="text-slate-400">13 Apr 2025</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Your application has been viewed and preliminary screening was initiated by the hiring team.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">Clyptus Application Engine</span>
                <span className="text-slate-400">12 Apr 2025</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Application successfully delivered to {app.companyName}. Reference ID: {jobIdDisplay}.
              </p>
            </div>
          </div>

          <form onSubmit={handleSendNote} className="pt-2 flex items-center gap-2">
            <input
              type="text"
              value={noteMessage}
              onChange={(e) => setNoteMessage(e.target.value)}
              placeholder="Send a brief note to the hiring coordinator..."
              className="flex-1 bg-[#FAFCFF] border border-slate-200 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 focus:outline-hidden focus:border-[#FF5500]"
            />
            <button
              type="submit"
              className="bg-[#FF5500] hover:bg-[#E04400] text-white font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      )}

      {/* Interview Tab */}
      {activeTab === 'interview' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          <h3 className="text-base sm:text-lg font-bold text-slate-900">Interview Rounds & Schedule</h3>

          <div className="border border-slate-200/90 rounded-2xl p-5 space-y-3 bg-[#FAFCFF]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center font-bold text-xs">
                  R1
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">Technical Discussion & Portfolio Review</h4>
                  <p className="text-[11px] text-slate-500">45 Minutes • Online Meeting</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                Pending Schedule
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed pt-1">
              You will be invited to discuss past product architecture decisions, responsive design systems, and problem-solving methodologies.
            </p>
          </div>
        </div>
      )}

      {/* Company Tab */}
      {activeTab === 'company' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          <div className="flex items-center gap-4">
            <CompanyMonogram name={app.companyName} logoUrl={app.companyLogo || job?.companyLogo} size="xl" className="rounded-2xl" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">{app.companyName}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{job?.category || 'Technology'} • {app.location}</p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {app.companyName} is actively reviewing candidates for {app.jobTitle}. View the verified company profile for detailed culture insights, employee ratings, and other open opportunities.
          </p>

          <div>
            <Link
              to={companyUrl}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm rounded-xl transition-colors shadow-xs"
            >
              <span>View Full Company Profile</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Withdraw Dialog */}
      <ConfirmDialog
        isOpen={isWithdrawOpen}
        title="Withdraw Application?"
        message={`Are you sure you want to withdraw your application for "${app.jobTitle}" at ${app.companyName}?`}
        confirmLabel="Withdraw Application"
        cancelLabel="Keep Application"
        variant="danger"
        isLoading={withdrawMutation.isPending}
        onConfirm={() => {
          if (id) withdrawMutation.mutate(id);
        }}
        onCancel={() => setIsWithdrawOpen(false)}
      />
    </div>
  );
};

export default ApplicationDetailPage;
