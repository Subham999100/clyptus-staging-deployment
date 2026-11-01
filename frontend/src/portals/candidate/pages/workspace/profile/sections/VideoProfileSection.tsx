// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: VideoProfileSection
// Bottom row of the Candidate Profile:
// 1. "Video Profile" card: poster with play button + duration badge,
//    record / upload / replace / delete (ConfirmDialog)
// 2. AIInterviewSection card (see AIInterviewSection.tsx)
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Play, RotateCcw, Trash2, Upload, Video } from 'lucide-react';
import { CandidateFullProfile } from '../../../../lib/types';
import { useVideoProfile } from '../hooks/useVideoProfile';
import { VideoRecordModal } from './VideoRecordModal';
import { VideoUploadModal } from './VideoUploadModal';
import { AIInterviewSection } from './AIInterviewSection';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { InlineError } from '../../../../components/CardStates';
import { candidateApi } from '../../../../lib/api';
import { MAX_FILE_MB, MAX_SECONDS, MIN_SECONDS } from '../../../../lib/video-profile.constants';

interface VideoProfileSectionProps {
  profile: CandidateFullProfile;
}

export const VideoProfileSection: React.FC<VideoProfileSectionProps> = ({ profile }) => {
  const {
    videoProfile,
    isLoading,
    isError,
    isFetching,
    refetch,
    uploadMutation,
    deleteMutation,
    uploadProgress,
    processingStatus,
    isProcessing,
    processingError,
  } = useVideoProfile();

  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const hasVideo = Boolean(videoProfile?.hasVideo || profile.videoProfile);
  const videoMode = videoProfile?.videoMode || profile.videoMode || 'NONE';
  const interviewStatus =
    videoProfile?.videoInterviewStatus || profile.videoInterviewStatus || 'NOT_STARTED';

  const isProfileDisabled =
    videoMode === 'INTERVIEW' ||
    interviewStatus === 'IN_PROGRESS' ||
    interviewStatus === 'COMPLETED';
  const isInterviewDisabled = isProcessing;

  const [playbackUrl, setPlaybackUrl] = useState<string | null>(videoProfile?.playbackUrl || null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(videoProfile?.thumbnailUrl || null);
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const fetchFreshPlaybackUrl = async () => {
    setIsUrlLoading(true);
    setUrlError(null);
    try {
      const data = await candidateApi.getVideoPlaybackUrl();
      setPlaybackUrl(data.playbackUrl);
      setThumbnailUrl(data.thumbnailUrl);
    } catch (err: any) {
      setUrlError(err?.message || 'Failed to load video playback URL');
    } finally {
      setIsUrlLoading(false);
    }
  };

  useEffect(() => {
    if (videoProfile?.playbackUrl) {
      setPlaybackUrl(videoProfile.playbackUrl);
      setThumbnailUrl(videoProfile.thumbnailUrl || null);
      setUrlError(null);
    } else if (hasVideo && !playbackUrl && !isUrlLoading && !isProcessing) {
      void fetchFreshPlaybackUrl();
    }
  }, [videoProfile?.playbackUrl, videoProfile?.thumbnailUrl, hasVideo, isProcessing]);

  const handleVideoError = () => {
    setUrlError('Video session expired or failed to load. Click to refresh.');
  };

  const formatDuration = (secs?: number) => {
    const total = Math.max(0, Math.round(secs || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handlePlay = () => {
    setIsPlaying(true);
    void videoRef.current?.play().catch(() => {
      // Autoplay can be blocked; native controls are now visible so the user can press play.
    });
  };

  useEffect(() => {
    setIsPlaying(false);
  }, [playbackUrl]);

  const handleSaveRecorded = async (file: File, durationSeconds: number) => {
    try {
      await uploadMutation.mutateAsync({
        file,
        consent: true,
        clientDurationSeconds: durationSeconds,
      });
      setIsRecordModalOpen(false);
    } catch (err) {
      throw err;
    }
  };

  const handleSaveUploaded = async (file: File, durationSeconds: number) => {
    try {
      await uploadMutation.mutateAsync({
        file,
        consent: true,
        clientDurationSeconds: durationSeconds,
      });
      setIsUploadModalOpen(false);
    } catch (err) {
      throw err;
    }
  };

  const handleConfirmDelete = async () => {
    await deleteMutation.mutateAsync();
    setIsDeleteDialogOpen(false);
  };

  const primaryButton =
    'flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-action hover:bg-action-hover text-on-action text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:bg-line disabled:text-muted disabled:cursor-not-allowed';
  const outlineButton =
    'flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-soft hover:border-line-strong transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:text-muted disabled:cursor-not-allowed disabled:hover:bg-white';
  const isStatusUnknown = isLoading || (isError && !videoProfile);
  const showEmptyPanel = !isStatusUnknown && !isProcessing && !hasVideo;
  const actionsDisabled = isStatusUnknown || isProfileDisabled || uploadMutation.isPending || isProcessing;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
      <section
        aria-labelledby="video-profile-heading"
        className={`flex flex-col bg-white rounded-[12px] border border-line p-5 sm:p-6 shadow-card ${
          isProfileDisabled ? 'opacity-75' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="video-profile-heading" className="candidate-heading text-lg font-bold text-ink flex items-center gap-2">
            <Video className="w-5 h-5 text-link" aria-hidden="true" />
            Video Profile
          </h2>
          {isProcessing ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-brand-soft text-link">
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              <span>{processingStatus === 'QUEUED' ? 'Queued' : 'Processing'}</span>
            </span>
          ) : hasVideo ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-success-soft text-success">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Active
            </span>
          ) : null}
        </div>

        <div
          className={`mt-4 relative w-full aspect-video rounded-[10px] overflow-hidden flex items-center justify-center ${
            showEmptyPanel ? 'bg-chip border border-line' : 'bg-ink'
          }`}
          aria-busy={isLoading}
        >
          {isLoading ? (
            <div className="absolute inset-0 bg-ink opacity-80 animate-pulse motion-reduce:animate-none">
              <span className="sr-only">Loading video profile…</span>
            </div>
          ) : isError && !videoProfile ? (
            <InlineError
              onDark
              message="Couldn't load your video profile."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : isProcessing ? (
            <div className="flex flex-col items-center gap-2 p-4 text-center text-white/85 text-xs">
              <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
              <span>
                {processingStatus === 'QUEUED'
                  ? 'Upload received · Queued for processing...'
                  : 'Preparing your video and generating a preview...'}
              </span>
            </div>
          ) : !hasVideo ? (
            <div className="flex flex-col items-center gap-2 p-4 text-center">
              <span className="w-11 h-11 rounded-full bg-white border border-line flex items-center justify-center text-muted">
                <Video className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold text-ink">No video yet</span>
              <span className="text-xs text-muted">
                {MIN_SECONDS} seconds to {MAX_SECONDS / 60} minutes · MP4, WebM, MOV up to {MAX_FILE_MB} MB
              </span>
            </div>
          ) : isUrlLoading ? (
            <div className="flex flex-col items-center gap-2 text-white/80 text-xs">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              <span>Loading video...</span>
            </div>
          ) : urlError ? (
            <div className="flex flex-col items-center gap-2.5 p-4 text-center">
              <AlertCircle className="w-6 h-6 text-white" aria-hidden="true" />
              <p className="text-xs text-white/85 max-w-xs">{urlError}</p>
              <button
                type="button"
                onClick={fetchFreshPlaybackUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-action hover:bg-action-hover text-on-action text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh video
              </button>
            </div>
          ) : playbackUrl ? (
            <>
              <video
                ref={videoRef}
                src={playbackUrl}
                poster={thumbnailUrl || undefined}
                onError={handleVideoError}
                onPlay={() => setIsPlaying(true)}
                controls={isPlaying}
                preload="metadata"
                className="w-full h-full object-cover"
              />
              {!isPlaying && (
                <>
                  <button
                    type="button"
                    onClick={handlePlay}
                    aria-label="Play video profile"
                    className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/45 hover:bg-black/60 border-2 border-white/90 text-white flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <Play className="w-6 h-6 fill-current ml-0.5" aria-hidden="true" />
                  </button>
                  {videoProfile?.durationSeconds ? (
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                      {formatDuration(videoProfile.durationSeconds)}
                    </span>
                  ) : null}
                </>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={fetchFreshPlaybackUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-action text-on-action text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Load video
            </button>
          )}
        </div>

        <p className="text-sm text-muted mt-3">Introduce yourself beyond your resume.</p>

        {processingError && !isProcessing && (
          <div role="alert" className="mt-2 p-3 rounded-lg bg-danger-soft text-xs text-danger flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <div>
              <span className="font-semibold block">Processing Failed</span>
              <p className="mt-0.5">{processingError}</p>
            </div>
          </div>
        )}

        {isProfileDisabled && (
          <p className="mt-2 flex items-start gap-2 text-xs text-warning">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Reset or complete your AI Video Interview to record or upload a video profile instead.
          </p>
        )}

        <div className="mt-auto pt-4 flex flex-wrap gap-3">
          <button type="button" disabled={actionsDisabled} onClick={() => setIsRecordModalOpen(true)} className={primaryButton}>
            {hasVideo ? <RotateCcw className="w-4 h-4" aria-hidden="true" /> : <Video className="w-4 h-4" aria-hidden="true" />}
            {hasVideo ? 'Replace' : 'Record video'}
          </button>
          <button type="button" disabled={actionsDisabled} onClick={() => setIsUploadModalOpen(true)} className={outlineButton}>
            <Upload className="w-4 h-4" aria-hidden="true" />
            Upload video
          </button>
          {hasVideo && (
            <button
              type="button"
              onClick={() => setIsDeleteDialogOpen(true)}
              disabled={deleteMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-danger hover:bg-danger-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              )}
              Delete
            </button>
          )}
        </div>
      </section>

      <AIInterviewSection profile={profile} disabled={isInterviewDisabled} />

      <VideoRecordModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSave={handleSaveRecorded}
        isUploading={uploadMutation.isPending}
        uploadProgress={uploadProgress}
      />

      <VideoUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onUpload={handleSaveUploaded}
        isUploading={uploadMutation.isPending}
        uploadProgress={uploadProgress}
      />

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        title="Delete Video Profile?"
        message="Are you sure you want to delete your AI video profile? This will permanently remove your recorded video, thumbnail, and analysis report."
        confirmLabel="Yes, Delete Video"
        cancelLabel="Keep Video"
        variant="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => setIsDeleteDialogOpen(false)}
      />
    </div>
  );
};
