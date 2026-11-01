// ============================================================
// Clyptus Job Portal - Candidate Portal
// Step 5: Candidate Self-Introduction Video Flow & AI Video Interview
// Feature: Record or Upload 5-minute optional self-introduction video
// Storage: Private Cloudflare R2 bucket (clyptus-candidate-media)
// Live AI Interview: Marked as COMING SOON
// ============================================================

import React, { useState } from 'react';
import { Button } from '@/portals/org/ui/ui';
import {
  Video,
  Sparkles,
  Clock,
  Camera,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  Upload,
  RefreshCw,
  FileVideo,
  Play,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { VideoRecordModal } from '../workspace/profile/sections/VideoRecordModal';
import { VideoUploadModal } from '../workspace/profile/sections/VideoUploadModal';
import { useVideoProfile } from '../workspace/profile/hooks/useVideoProfile';
import { MAX_SECONDS, MIN_SECONDS } from '../../lib/video-profile.constants';

interface Step5VideoInterviewProps {
  onStart?: () => Promise<void>;
  onSkip: () => Promise<void>;
  onComplete?: () => Promise<void>;
  onBack: () => void;
  isLoading?: boolean;
  initialVideoProfile?: any;
}

// Global feature flag for live AI interview feature
const VIDEO_INTERVIEW_ENABLED = false;

export const Step5VideoInterview: React.FC<Step5VideoInterviewProps> = ({
  onStart,
  onSkip,
  onComplete,
  onBack,
  isLoading = false,
  initialVideoProfile,
}) => {
  const {
    videoProfile,
    isLoading: isProfileLoading,
    uploadMutation,
    uploadProgress,
    isProcessing,
    processingStatus,
    processingError,
  } = useVideoProfile();

  const [isRecordModalOpen, setIsRecordModalOpen] = useState<boolean>(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);

  // Check if candidate already has a video attached (via query or initial profile)
  const hasVideo = Boolean(videoProfile?.hasVideo || initialVideoProfile?.hasVideo || initialVideoProfile?.storageKey);
  const durationSeconds = videoProfile?.durationSeconds || initialVideoProfile?.durationSeconds;

  const formatDuration = (secs?: number): string => {
    if (!secs) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.round(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSaveRecorded = async (file: File, duration: number) => {
    try {
      await uploadMutation.mutateAsync({
        file,
        consent: true,
        clientDurationSeconds: duration,
      });
      setIsRecordModalOpen(false);
    } catch (err) {
      // Re-throw so VideoRecordModal catches and displays retry state without closing
      throw err;
    }
  };

  const handleSaveUploaded = async (file: File, duration: number) => {
    try {
      await uploadMutation.mutateAsync({
        file,
        consent: true,
        clientDurationSeconds: duration,
      });
      setIsUploadModalOpen(false);
    } catch (err) {
      // Re-throw so VideoUploadModal catches and displays retry state without closing
      throw err;
    }
  };

  const handleFinish = async () => {
    if (onComplete) {
      await onComplete();
    } else {
      await onSkip();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-serif text-slate-900">
          Video Self-Introduction & Interview
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Record or upload an optional 5-minute self-introduction to showcase your experience, skills, and projects to hiring teams.
        </p>
      </div>

      {/* Main Self-Introduction Video Card */}
      <div className="bg-gradient-to-br from-orange-50/70 via-white to-amber-50/40 border border-orange-200/70 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <Video className="w-6 h-6" />
          </div>

          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-xs font-bold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>3x Profile Visibility</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              5-Minute Candidate Self-Introduction Video
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Introduce yourself, highlight your top technical projects, describe your core skills, and share what you are currently learning. Recruiters strongly prioritize candidates with personalized video introductions.
            </p>
          </div>
        </div>

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl space-y-1 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Clock className="w-4 h-4 text-orange-600" />
              <span>Up to 5 Minutes</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Optional, 30s min to 5m max. Can be re-recorded anytime.
            </p>
          </div>

          <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl space-y-1 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Camera className="w-4 h-4 text-orange-600" />
              <span>Record or Upload</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Use camera & mic directly or upload an MP4, WebM, MOV, or MKV.
            </p>
          </div>

          <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl space-y-1 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Private Cloudflare R2</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Encrypted cloud storage accessible only to verified recruiters.
            </p>
          </div>
        </div>

        {/* Structured Talking Points Guide */}
        <div className="bg-white/90 border border-orange-200/80 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-orange-950 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-orange-600" />
              <span>What to cover in your 5-minute introduction</span>
            </h4>
            <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
              30s min · 5m max
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-orange-50/40 border border-orange-100/80">
              <div className="w-5 h-5 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-[11px] flex-shrink-0 mt-0.5">
                1
              </div>
              <div>
                <span className="font-semibold text-slate-900 block">Introduction & Background</span>
                <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                  Your name, education, current role, and a brief summary of your professional journey.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-orange-50/40 border border-orange-100/80">
              <div className="w-5 h-5 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-[11px] flex-shrink-0 mt-0.5">
                2
              </div>
              <div>
                <span className="font-semibold text-slate-900 block">Work Experience & Key Projects</span>
                <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                  Key responsibilities, major technical projects built, and concrete problems solved.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-orange-50/40 border border-orange-100/80">
              <div className="w-5 h-5 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-[11px] flex-shrink-0 mt-0.5">
                3
              </div>
              <div>
                <span className="font-semibold text-slate-900 block">Core Technical Skills</span>
                <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                  Languages, frameworks, databases, and architectural patterns you are strongest in.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-orange-50/40 border border-orange-100/80">
              <div className="w-5 h-5 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-[11px] flex-shrink-0 mt-0.5">
                4
              </div>
              <div>
                <span className="font-semibold text-slate-900 block">Current Upskilling & Goals</span>
                <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                  What technologies or concepts you are currently learning and your next career goals.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Action State: Processing vs Uploaded Video Success vs Upload/Record Entry Point */}
        {isProcessing ? (
          <div className="p-4 sm:p-5 rounded-xl bg-orange-50/80 border border-orange-200/90 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center flex-shrink-0 shadow-2xs">
                  <RefreshCw className="w-5 h-5 animate-spin" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[11px] font-bold mb-1">
                    <span>{processingStatus === 'QUEUED' ? 'Queued' : 'Processing Video'}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Self-Introduction Video Processing
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Your video is being prepared and saved to secure storage.
                  </p>
                </div>
              </div>
            </div>

            {/* Complete Onboarding Action */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-3 border-t border-orange-200/60">
              <Button
                type="button"
                variant="primary"
                disabled={isLoading}
                onClick={handleFinish}
                className="w-full sm:w-auto px-6 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-semibold rounded-lg shadow-sm flex items-center justify-center gap-2"
              >
                <span>Continue & Finish Onboarding</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ) : hasVideo ? (
          <div className="p-4 sm:p-5 rounded-xl bg-emerald-50/80 border border-emerald-200/90 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-2xs">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Cloudflare R2 Media Active</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Self-Introduction Video Attached
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {durationSeconds ? `Duration: ${formatDuration(durationSeconds)} · ` : ''}
                    Stored securely in private R2 bucket for verified recruiter playback.
                  </p>
                </div>
              </div>

              {/* Replace Controls */}
              <div className="flex items-center gap-2 pt-1 sm:pt-0">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={uploadMutation.isPending || isLoading || isProcessing}
                  onClick={() => setIsRecordModalOpen(true)}
                  className="text-xs px-3 py-1.5 border-slate-300 text-slate-700 hover:bg-white"
                >
                  <Camera className="w-3.5 h-3.5 mr-1 text-slate-500" />
                  Re-record
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={uploadMutation.isPending || isLoading || isProcessing}
                  onClick={() => setIsUploadModalOpen(true)}
                  className="text-xs px-3 py-1.5 border-slate-300 text-slate-700 hover:bg-white"
                >
                  <Upload className="w-3.5 h-3.5 mr-1 text-slate-500" />
                  Upload New
                </Button>
              </div>
            </div>

            {/* Complete Onboarding Action */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-3 border-t border-emerald-200/60">
              <Button
                type="button"
                variant="primary"
                disabled={isLoading || uploadMutation.isPending || isProcessing}
                onClick={handleFinish}
                className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow-sm flex items-center justify-center gap-2"
              >
                <span>Continue & Finish Onboarding</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              {/* Record Video Button */}
              <Button
                type="button"
                variant="primary"
                disabled={uploadMutation.isPending || isLoading || isProcessing}
                onClick={() => setIsRecordModalOpen(true)}
                className="w-full sm:w-auto px-6 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-semibold rounded-lg shadow-sm flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>Record Video (Up to 5 min)</span>
              </Button>

              {/* Upload Video Button */}
              <Button
                type="button"
                variant="secondary"
                disabled={uploadMutation.isPending || isLoading || isProcessing}
                onClick={() => setIsUploadModalOpen(true)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-lg border-orange-300 text-orange-700 hover:bg-orange-50 font-semibold flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Video File</span>
              </Button>

              {/* Skip for now Button */}
              <Button
                type="button"
                variant="secondary"
                disabled={uploadMutation.isPending || isLoading || isProcessing}
                onClick={onSkip}
                className="w-full sm:w-auto px-5 py-2.5 text-slate-600 hover:text-slate-800 font-medium flex items-center justify-center gap-1.5"
              >
                <span>Skip for now</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>

            <p className="text-xs text-slate-400 italic">
              Optional step. You can always record, upload, or update your self-introduction video later from your profile dashboard.
            </p>
          </div>
        )}
      </div>

      {/* Secondary Card: Automated AI Video Interview (Marked COMING SOON) */}
      <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-slate-200 text-slate-600 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-5 h-5 text-slate-500" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-bold mb-1">
                <span>COMING SOON</span>
              </div>
              <h4 className="text-sm font-bold text-slate-800">
                Interactive AI Video Interview
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed max-w-xl">
                Practice 3 dynamic behavioral and technical questions with our upcoming AI interviewer, featuring automated transcription and scoring.
              </p>
            </div>
          </div>

          <div className="flex-shrink-0">
            <Button
              type="button"
              variant="secondary"
              disabled={true}
              onClick={onStart}
              className="w-full sm:w-auto px-4 py-2 text-xs bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300 font-medium rounded-lg"
            >
              <span>Start Interview — COMING SOON</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Navigation Footer */}
      <div className="pt-4 flex items-center justify-between border-t border-slate-200">
        <Button
          type="button"
          variant="secondary"
          onClick={onBack}
          className="px-5 py-2.5 rounded-lg border-slate-300 text-slate-700"
          disabled={isLoading || uploadMutation.isPending}
        >
          Back
        </Button>

        <button
          type="button"
          onClick={onSkip}
          disabled={isLoading || uploadMutation.isPending}
          className="text-xs font-semibold text-slate-600 hover:text-orange-600 transition-colors"
        >
          {hasVideo ? 'Finish Onboarding →' : 'Skip & Finish Onboarding →'}
        </button>
      </div>

      {/* Reusable Record Modal */}
      <VideoRecordModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSave={handleSaveRecorded}
        isUploading={uploadMutation.isPending}
        uploadProgress={uploadProgress}
      />

      {/* Reusable Upload Modal */}
      <VideoUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onUpload={handleSaveUploaded}
        isUploading={uploadMutation.isPending}
        uploadProgress={uploadProgress}
      />
    </div>
  );
};
