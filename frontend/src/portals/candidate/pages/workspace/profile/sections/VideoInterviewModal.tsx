// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: VideoInterviewModal
// Practice entry modal for the candidate AI interview route
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';

interface VideoInterviewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VideoInterviewModal: React.FC<VideoInterviewModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interview-modal-title"
    >
      <div className="relative w-full max-w-md bg-white rounded-2xl border border-line shadow-2xl overflow-hidden text-ink">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-line bg-chip">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-brand-soft border border-action flex items-center justify-center text-link">
              <BrainCircuit className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 id="interview-modal-title" className="text-base font-serif font-semibold text-ink">
                AI Video Interview
              </h3>
              <p className="text-xs text-muted">15-minute timed AI interview</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-line transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-brand-soft border border-line flex items-center justify-center text-link mx-auto shadow-xs">
            <Bot className="w-8 h-8" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-brand-soft text-link border border-action">
              <Sparkles className="w-3 h-3" aria-hidden="true" /> Available to practice
            </span>
            <h4 className="text-lg font-serif font-semibold text-ink">Practice an AI interview</h4>
            <p className="text-xs text-muted leading-relaxed max-w-sm mx-auto">
              Start a guided interview with technical and behavioral questions tailored to your target job profile.
            </p>
          </div>

          <div className="text-left p-3.5 rounded-xl bg-chip border border-line space-y-2 text-xs text-muted">
            <div className="font-semibold text-ink">What to expect:</div>
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-link" aria-hidden="true" />
              <span>5 core questions in a 15-minute structured round</span>
            </div>
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-3.5 h-3.5 text-link" aria-hidden="true" />
              <span>Real-time speech & communication clarity feedback</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-link" aria-hidden="true" />
              <span>Verified badge highlighted directly on recruiter candidate search</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-line bg-chip flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-line hover:bg-white text-xs font-semibold text-muted transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            Close
          </button>
          <Link
            to="/candidate/interview"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-action hover:bg-action-hover text-white text-xs font-semibold shadow-xs transition-colors flex items-center gap-1.5"
          >
            <BrainCircuit className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Start practice interview</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
