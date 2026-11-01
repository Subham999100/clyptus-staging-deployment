// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Resume — current file card (name, updated date, Default badge),
// Preview (in a modal) / Download, and "Upload new resume" (PDF only,
// size-checked, with upload progress). Uses /candidate/profile/resume.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileText, Loader2, Upload } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { profileApi, validateResumeFile } from '../../../../lib/profileApi';
import { candidateQueryKeys } from '../../../../lib/queryKeys';
import { RESUME_ACCEPT, RESUME_MAX_MB } from '../../../../lib/constants';
import { formatBytes, formatDate } from '../../../../lib/format';
import { CandidateFullProfile } from '../../../../lib/types';
import { toast } from '@/portals/org/ui/toast';

export interface ResumeSectionProps {
  profile: CandidateFullProfile;
}

const PdfIcon: React.FC = () => (
  <span className="w-10 h-10 rounded-lg bg-danger-soft text-danger flex items-center justify-center shrink-0" aria-hidden="true">
    <FileText className="w-5 h-5" aria-hidden="true" />
  </span>
);

const outlineButton =
  'inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:border-line-strong hover:bg-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60 disabled:cursor-not-allowed';

export const ResumeSection: React.FC<ResumeSectionProps> = ({ profile }) => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const resume = profile.resume;
  const hasResume = Boolean(resume?.hasResume && resume.fileName);
  const isUploading = uploadProgress !== null;

  // Release the blob URL when the preview closes or the component unmounts
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const error = validateResumeFile(file);
    if (error) {
      toast.error(error);
      return;
    }

    setUploadProgress(0);
    try {
      const metadata = await profileApi.uploadResume(file, setUploadProgress);
      queryClient.setQueryData<CandidateFullProfile>(candidateQueryKeys.profile, (prev) =>
        prev ? { ...prev, resume: { ...prev.resume, ...metadata, hasResume: true } } : prev,
      );
      toast.success('Resume uploaded.');
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.resume });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload resume.');
    } finally {
      setUploadProgress(null);
    }
  };

  const handlePreview = async () => {
    setIsLoadingPreview(true);
    try {
      setPreviewUrl(await profileApi.getResumePreviewUrl());
    } catch (err: any) {
      toast.error(err?.message || 'Could not open the resume preview.');
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleDownload = async () => {
    if (!resume?.fileName) return;
    setIsDownloading(true);
    try {
      await profileApi.downloadResume(resume.fileName);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download resume.');
    } finally {
      setIsDownloading(false);
    }
  };

  const openPicker = () => fileInputRef.current?.click();

  return (
    <>
      <SectionCard
        title="Resume"
        onEdit={hasResume ? openPicker : undefined}
        editAriaLabel="Replace resume"
      >
        {hasResume && resume ? (
          <div className="flex items-center gap-3 p-3 rounded-[10px] border border-line">
            <PdfIcon />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink truncate" title={resume.fileName ?? undefined}>
                {resume.fileName}
              </p>
              <p className="text-xs text-muted">
                Updated {formatDate(resume.uploadedAt)}
                {resume.fileSize ? ` · ${formatBytes(resume.fileSize)}` : ''}
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-brand-soft text-link text-xs font-semibold shrink-0">
              Default
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted">
            Upload your resume so recruiters can review your experience in detail.
          </p>
        )}

        {hasResume && (
          <div className="grid grid-cols-2 gap-3 mt-3">
            <button type="button" onClick={handlePreview} disabled={isLoadingPreview} className={outlineButton}>
              {isLoadingPreview ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
              Preview
            </button>
            <button type="button" onClick={handleDownload} disabled={isDownloading} className={outlineButton}>
              {isDownloading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              Download
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={openPicker}
          disabled={isUploading}
          aria-describedby="resume-upload-hint"
          className="mt-3 w-full flex flex-col items-center justify-center gap-0.5 px-3 py-3 rounded-[10px] border border-dashed border-line-strong text-sm font-semibold text-ink hover:border-brand hover:text-link hover:bg-brand-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:cursor-wait"
        >
          <span className="inline-flex items-center gap-2">
            <Upload className="w-4 h-4" aria-hidden="true" />
            {isUploading ? `Uploading… ${uploadProgress}%` : hasResume ? 'Upload new resume' : 'Upload resume'}
          </span>
          <span id="resume-upload-hint" className="text-[11px] font-normal text-muted">
            PDF only · max {RESUME_MAX_MB} MB
          </span>
        </button>

        {isUploading && (
          <div
            className="mt-2 h-1.5 rounded-full bg-soft overflow-hidden"
            role="progressbar"
            aria-label="Resume upload progress"
            aria-valuenow={uploadProgress ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full bg-brand transition-all" style={{ width: `${uploadProgress}%` }} />
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept={`${RESUME_ACCEPT},.pdf`}
          onChange={handleFileChange}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        />
      </SectionCard>

      <Modal
        isOpen={previewUrl !== null}
        onClose={() => setPreviewUrl(null)}
        title={resume?.fileName || 'Resume preview'}
        showFooter={false}
        maxWidth="2xl"
      >
        {previewUrl && (
          <iframe src={previewUrl} title="Resume preview" className="w-full h-[70vh] rounded-lg border border-line" />
        )}
      </Modal>
    </>
  );
};

export default ResumeSection;
