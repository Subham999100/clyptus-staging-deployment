// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: FaceAttentionIndicator (Milestone 4A.5)
// Unobtrusive Candidate-Facing Face & Screen-Attention Indicator
// Displays approximate visual head-orientation estimate without fabricating scores.
// ============================================================

import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  UserX,
  AlertCircle,
  Loader2,
  Info,
  ShieldCheck,
} from 'lucide-react';
import {
  AttentionStatus,
  ATTENTION_DISPLAY_TEXT,
} from '../hooks/useFaceAttentionDetector';

interface FaceAttentionIndicatorProps {
  status: AttentionStatus;
  displayText?: string;
  className?: string;
}

export const FaceAttentionIndicator: React.FC<FaceAttentionIndicatorProps> = ({
  status,
  displayText,
  className = '',
}) => {
  const [showPrivacyInfo, setShowPrivacyInfo] = useState<boolean>(false);
  const text = displayText || ATTENTION_DISPLAY_TEXT[status];

  // Visual style config per state
  const config = (() => {
    switch (status) {
      case 'TOWARD_SCREEN':
        return {
          icon: Eye,
          badgeBg: 'bg-emerald-50',
          badgeText: 'text-emerald-700',
          border: 'border-emerald-200',
          dotColor: 'bg-emerald-500',
          ariaLabel: 'Visual estimate: Candidate is looking toward the screen',
        };
      case 'LOOKING_AWAY':
        return {
          icon: EyeOff,
          badgeBg: 'bg-amber-50',
          badgeText: 'text-amber-800',
          border: 'border-amber-200',
          dotColor: 'bg-amber-500',
          ariaLabel: 'Visual estimate: Candidate is looking away from the screen',
        };
      case 'FACE_NOT_DETECTED':
        return {
          icon: UserX,
          badgeBg: 'bg-stone-50',
          badgeText: 'text-stone-700',
          border: 'border-stone-200',
          dotColor: 'bg-stone-400',
          ariaLabel: 'Face not detected in camera frame',
        };
      case 'INITIALIZING':
        return {
          icon: Loader2,
          badgeBg: 'bg-[#FFF1E6]',
          badgeText: 'text-[#C2410C]',
          border: 'border-[#FDBA74]/50',
          dotColor: 'bg-[#C2410C]',
          iconAnimate: 'animate-spin',
          ariaLabel: 'Initializing face detection model',
        };
      case 'UNAVAILABLE':
      default:
        return {
          icon: AlertCircle,
          badgeBg: 'bg-gray-50',
          badgeText: 'text-gray-600',
          border: 'border-gray-200',
          dotColor: 'bg-gray-400',
          ariaLabel: 'Screen-attention detection is currently unavailable',
        };
    }
  })();

  const StatusIcon = config.icon;

  return (
    <div
      id="face-attention-indicator"
      className={`bg-white rounded-xl border border-[#E8DFD4] p-3 shadow-2xs space-y-2 text-xs ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        {/* Status Badge */}
        <div className="flex items-center gap-2">
          <span
            id="face-attention-status-badge"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${config.badgeBg} ${config.badgeText} ${config.border}`}
            aria-label={config.ariaLabel}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${config.dotColor}`} />
            <StatusIcon className={`w-3.5 h-3.5 ${config.iconAnimate || ''}`} />
            <span>{text}</span>
          </span>
        </div>

        {/* Privacy & Methodology Disclosure Trigger */}
        <button
          type="button"
          id="face-attention-info-btn"
          onClick={() => setShowPrivacyInfo((prev) => !prev)}
          className="text-[#78716C] hover:text-[#1B1A17] transition-colors p-1 rounded-md hover:bg-[#FAF6F1] flex items-center gap-1 text-[11px] cursor-pointer"
          title="Privacy and detection info"
          aria-expanded={showPrivacyInfo}
        >
          <Info className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Info</span>
        </button>
      </div>

      {/* Explanatory Context Note */}
      <p className="text-[11px] text-[#78716C] leading-relaxed">
        Approximate visual orientation estimate. This is not proof of attention or cheating.
      </p>

      {/* Expandable Privacy & Technical Explainer */}
      {showPrivacyInfo && (
        <div
          id="face-attention-privacy-details"
          className="p-2.5 rounded-lg bg-[#FAF6F1] border border-[#E8DFD4] text-[11px] text-[#5C564E] space-y-1.5 animate-fadeIn"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[#1B1A17]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>100% Client-Side Processing</span>
          </div>
          <p className="leading-normal">
            Detection runs entirely in your local browser using MediaPipe. Video frames,
            facial coordinates, and attention estimates are never recorded, transmitted to
            Gemini, or used for automated candidate scoring.
          </p>
        </div>
      )}
    </div>
  );
};
