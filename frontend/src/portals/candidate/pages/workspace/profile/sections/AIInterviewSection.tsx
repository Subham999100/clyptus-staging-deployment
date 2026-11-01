// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: AI Video Interview practice entry point and report preview.
// Starting opens the candidate interview route. Reports still use the
// profile API's practice-report contract.
// ============================================================

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, BarChart3, Bot, Camera, Mic, Phone, Play, Sparkles, Video } from 'lucide-react';
import { Modal } from '../../../../components/Modal';
import { InlineError, Skeleton } from '../../../../components/CardStates';
import { profileApi } from '../../../../lib/profileApi';
import { candidateQueryKeys } from '../../../../lib/queryKeys';
import { formatDate } from '../../../../lib/format';
import { CandidateFullProfile } from '../../../../lib/types';
import { VideoInterviewModal } from './VideoInterviewModal';

export interface AIInterviewSectionProps {
  profile: CandidateFullProfile;
  /** True while video-profile processing prevents starting another interview. */
  disabled: boolean;
}

/**
 * Illustrative preview of the interview screen. No photo or camera here: the
 * real camera feed only appears inside an interview, after permission is granted.
 */
const InterviewPreview: React.FC = () => (
  <div className="grid grid-cols-[1.4fr_1fr] gap-2 aspect-[16/9] rounded-[10px] overflow-hidden">
    <div className="bg-chip border border-line rounded-[10px] flex flex-col items-center justify-center gap-2 p-3 text-center">
      <span className="w-10 h-10 rounded-full bg-white border border-line flex items-center justify-center text-muted">
        <Camera className="w-5 h-5" aria-hidden="true" />
      </span>
      <p className="text-[11px] leading-snug text-muted max-w-[14rem]">Your camera preview will appear here</p>
    </div>
    <div className="bg-surface border border-line rounded-[10px] p-2.5 flex flex-col" aria-hidden="true">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
        <span className="w-6 h-6 rounded-full bg-brand-soft text-link flex items-center justify-center">
          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
        AI Interviewer
      </div>
      <p className="mt-2 text-[10px] leading-snug text-muted bg-white border border-line rounded-lg p-2">
        Tell me about a time you solved a complex problem.
      </p>
      <div className="mt-auto flex items-center justify-center gap-1.5 pt-2">
        <span className="w-6 h-6 rounded-full bg-white border border-line flex items-center justify-center text-ink">
          <Mic className="w-3 h-3" aria-hidden="true" />
        </span>
        <span className="w-6 h-6 rounded-full bg-white border border-line flex items-center justify-center text-ink">
          <Video className="w-3 h-3" aria-hidden="true" />
        </span>
        <span className="w-6 h-6 rounded-full bg-danger flex items-center justify-center text-white">
          <Phone className="w-3 h-3 rotate-[135deg]" aria-hidden="true" />
        </span>
      </div>
    </div>
  </div>
);

export const AIInterviewSection: React.FC<AIInterviewSectionProps> = ({ profile, disabled }) => {
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isReportsOpen, setIsReportsOpen] = useState(false);

  const reportsQuery = useQuery({
    queryKey: candidateQueryKeys.videoInterviewReports,
    queryFn: () => profileApi.getVideoInterviewReports(),
    enabled: isReportsOpen,
  });

  return (
    <section
      aria-labelledby="ai-interview-heading"
      className={`flex flex-col bg-white rounded-[12px] border border-line p-5 sm:p-6 shadow-card ${
        disabled ? 'opacity-75' : ''
      }`}
    >
      <h2 id="ai-interview-heading" className="candidate-heading text-lg font-bold text-ink flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-link" aria-hidden="true" />
        AI Video Interview
      </h2>

      <div className="mt-4">
        <InterviewPreview />
      </div>

      <p className="text-sm text-muted mt-3">Practice interview questions based on your resume.</p>

      {disabled && (
        <p className="mt-2 flex items-start gap-2 text-xs text-warning">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          Video profile processing is in progress. Please wait before starting an interview.
        </p>
      )}

      <div className="mt-auto pt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsStartOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-action hover:bg-action-hover text-on-action text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:bg-line disabled:text-muted disabled:cursor-not-allowed"
        >
          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          Start interview
        </button>
        <button
          type="button"
          onClick={() => setIsReportsOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-soft hover:border-line-strong transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          <BarChart3 className="w-4 h-4" aria-hidden="true" />
          View reports
        </button>
      </div>
      <p className="text-[11px] text-muted text-center mt-2">AI-generated practice feedback</p>

      <VideoInterviewModal isOpen={isStartOpen} onClose={() => setIsStartOpen(false)} />

      <Modal
        isOpen={isReportsOpen}
        onClose={() => setIsReportsOpen(false)}
        title="Interview reports"
        subtitle="Feedback from your AI practice interviews."
        showFooter={false}
        maxWidth="md"
      >
        {reportsQuery.isLoading ? (
          <div aria-busy="true" className="space-y-4">
            <span className="sr-only">Loading reports…</span>
            {[0, 1].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-5/6" />
              </div>
            ))}
          </div>
        ) : reportsQuery.isError ? (
          <InlineError
            message="Couldn't load your interview reports."
            onRetry={() => void reportsQuery.refetch()}
            isRetrying={reportsQuery.isFetching}
          />
        ) : reportsQuery.data && reportsQuery.data.length > 0 ? (
          <ul className="divide-y divide-line">
            {reportsQuery.data.map((report) => (
              <li key={report.id} className="py-3">
                <p className="text-sm font-semibold text-ink">
                  Score {report.overallScore}/100 · {formatDate(report.createdAt)}
                </p>
                <p className="text-sm text-muted mt-0.5">{report.summary}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            No reports yet. Complete a practice interview to get AI-generated feedback here.
          </p>
        )}
      </Modal>
    </section>
  );
};

export default AIInterviewSection;
