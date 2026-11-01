// ============================================================
// Clyptus Job Portal - Candidate Portal
// Step 4: Resume Upload & Auto-Parsing Engine (Pixel-Perfect Matching Reference)
// Two-column responsive layout, Clyptus brand tokens, custom styled drag & drop zone
// Private & Encrypted, Auto Profile Population indicators
// ============================================================

import React, { useState, useRef, useEffect } from 'react';
import { candidateApi } from '../../lib/api';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Check,
} from 'lucide-react';

export interface Step4ResumeUploadProps {
  initialResumeMeta?: {
    hasResume: boolean;
    fileName: string | null;
    fileSize: number | null;
    uploadedAt: string | null;
  };
  onSave: () => Promise<void>;
  onBack: () => void;
  isLoading: boolean;
  stepper?: React.ReactNode;
}

type ParseStage = 'IDLE' | 'UPLOADING' | 'READING' | 'EXTRACTING' | 'DONE' | 'FAILED';

export const Step4ResumeUpload: React.FC<Step4ResumeUploadProps> = ({
  initialResumeMeta,
  onSave,
  onBack,
  isLoading,
  stepper,
}) => {
  const [hasUploadedResume, setHasUploadedResume] = useState(!!initialResumeMeta?.hasResume);
  const [resumeFileName, setResumeFileName] = useState(initialResumeMeta?.fileName || '');
  const [resumeFileSize, setResumeFileSize] = useState(initialResumeMeta?.fileSize || 0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [stage, setStage] = useState<ParseStage>(initialResumeMeta?.hasResume ? 'DONE' : 'IDLE');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autoFilledSummary, setAutoFilledSummary] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const handleFileUpload = async (file: File) => {
    setErrorMessage(null);

    // Client-side validations
    const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
    if (file.size > MAX_BYTES) {
      setErrorMessage('File size exceeds the 8 MB maximum limit.');
      return;
    }

    const validExtensions = ['.pdf', '.doc', '.docx'];
    const hasValidExt = validExtensions.some((ext) => file.name.toLowerCase().endsWith(ext));
    if (!hasValidExt) {
      setErrorMessage('Unsupported file format. Please upload a PDF, DOC, or DOCX document.');
      return;
    }

    setStage('UPLOADING');
    setResumeFileName(file.name);
    setResumeFileSize(file.size);

    const formData = new FormData();
    formData.append('file', file);

    try {
      // Step A: Upload file
      await candidateApi.upload('/candidate/profile/resume', formData);
      setHasUploadedResume(true);

      // Step B: Progress stages Reading -> Extracting -> Done
      setStage('READING');
      await new Promise((r) => setTimeout(r, 900));

      setStage('EXTRACTING');
      await new Promise((r) => setTimeout(r, 1200));

      // Step C: Trigger parse merge to fill empty fields
      try {
        const mergeRes: any = await candidateApi.post('/candidate/profile/resume/parse-merge');
        if (mergeRes && mergeRes.autoFilledFields) {
          setAutoFilledSummary(mergeRes.autoFilledFields);
        }
      } catch (mergeErr) {
        // If merge failed or profile already filled, continue gracefully
      }

      setStage('DONE');
    } catch (err: any) {
      setStage('FAILED');
      setErrorMessage(
        err?.message ||
          "We couldn't read this file - you can continue and fill your profile manually.",
      );
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handleNext = async () => {
    if (!hasUploadedResume) {
      setErrorMessage('Resume upload is mandatory. Please upload your resume to proceed.');
      return;
    }
    await onSave();
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-start w-full">
      {/* Left Column: Information Section */}
      <div className={`md:col-span-3 lg:col-span-3 pt-1 sm:pt-2 ${stepper ? 'md:pt-16' : ''}`}>
        <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
          <span className="w-5 h-[3px] bg-[#FF5A0A] rounded-full inline-block" />
          <span className="text-xs font-semibold tracking-wider text-[#647A9B] uppercase">
            STEP 4 OF 5
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101A33] leading-[1.1]">
          Upload<br />
          <span className="text-[#FF5A0A]">Resume</span>
        </h1>

        <div className="w-6 h-[3.5px] bg-[#FF5A0A] rounded-full mt-3 mb-3.5 sm:mb-4" />

        <p className="text-sm text-[#647A9B] leading-relaxed max-w-[280px]">
          Upload your resume in PDF or DOCX format (Max 8 MB). Our system will extract and verify your information.
        </p>
      </div>

      {/* Right Column: Stepper + Form Card */}
      <div className="md:col-span-9 lg:col-span-9">
        {stepper && <div className="mb-4 sm:mb-6">{stepper}</div>}

        <div className="bg-white rounded-2xl border border-[#DFE7F2] p-5 sm:p-7 lg:p-8 shadow-[0_4px_24px_rgba(16,26,51,0.04)]">
          {errorMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">{errorMessage}</p>
                {stage === 'FAILED' && hasUploadedResume && (
                  <p className="mt-1 text-slate-600">
                    Your file has been saved. You can proceed to the next step and complete your profile manually, or re-upload another file.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Upload Box / Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`relative border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all ${
              isDragOver
                ? 'border-[#FF5A0A] bg-[#FFF4EB]/50 scale-[1.005]'
                : hasUploadedResume && stage === 'DONE'
                ? 'border-emerald-300 bg-emerald-50/20'
                : 'border-[#DFE7F2] bg-white hover:border-[#FF5A0A]/50 hover:bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleFileUpload(e.target.files[0]);
                }
              }}
            />

            {stage === 'UPLOADING' || stage === 'READING' || stage === 'EXTRACTING' ? (
              <div className="py-6 space-y-4 max-w-sm mx-auto">
                <div className="relative w-12 h-12 mx-auto flex items-center justify-center">
                  <Loader2 className="w-10 h-10 text-[#FF5A0A] animate-spin" />
                </div>

                <div>
                  <p className="font-bold text-sm text-[#101A33]">
                    {stage === 'UPLOADING' && '1/3 · Uploading resume to secure private vault...'}
                    {stage === 'READING' && '2/3 · Inspecting document structure and virus scanning...'}
                    {stage === 'EXTRACTING' && '3/3 · Extracting skills, education, and career details...'}
                  </p>
                  <p className="text-xs text-[#647A9B] mt-1">{resumeFileName}</p>
                </div>

                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[#FF5A0A] h-full transition-all duration-500 rounded-full"
                    style={{
                      width:
                        stage === 'UPLOADING' ? '35%' : stage === 'READING' ? '70%' : '95%',
                    }}
                  />
                </div>
              </div>
            ) : hasUploadedResume && stage === 'DONE' ? (
              <div className="py-4 space-y-3">
                <div className="w-14 h-14 bg-emerald-100 text-[#079B73] rounded-full flex items-center justify-center mx-auto shadow-xs">
                  <CheckCircle2 className="w-7 h-7 text-[#079B73]" />
                </div>

                <div>
                  <p className="font-bold text-[#101A33] text-base">{resumeFileName}</p>
                  <p className="text-xs text-[#647A9B] mt-0.5">
                    {(resumeFileSize / 1024).toFixed(1)} KB · Encrypted & Stored Securely
                  </p>
                </div>

                {/* Badges for Auto-filled sections */}
                {autoFilledSummary.length > 0 && (
                  <div className="p-3 bg-white border border-emerald-200 rounded-xl max-w-md mx-auto text-left shadow-2xs">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 mb-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Resume data extracted into empty profile fields:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {autoFilledSummary.map((field) => (
                        <span
                          key={field}
                          className="px-2 py-0.5 rounded-md bg-emerald-50 text-[11px] font-semibold text-emerald-700 border border-emerald-200 flex items-center gap-1"
                        >
                          <Check className="w-3 h-3 text-emerald-600" />
                          {field.charAt(0).toUpperCase() + field.slice(1)} (From resume)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-4 rounded-lg border border-[#DFE7F2] bg-white hover:bg-slate-50 text-xs font-semibold text-[#101A33] transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    Replace Resume
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 py-2">
                <div className="w-14 h-14 rounded-full bg-[#FFF4EB] flex items-center justify-center mx-auto mb-3">
                  <UploadCloud className="w-6 h-6 text-[#FF5A0A]" />
                </div>

                <div>
                  <p className="text-sm sm:text-base font-semibold text-[#101A33]">
                    Drag and drop your resume here, or{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[#FF5A0A] hover:text-[#E54F06] underline font-semibold cursor-pointer"
                    >
                      browse files
                    </button>
                  </p>
                  <p className="text-xs sm:text-sm text-[#647A9B] mt-1.5">
                    Supported formats: PDF, DOC, DOCX (Up to 8 MB)
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-[#101A33] font-medium pt-5">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#079B73]" />
                    <span>Private & Encrypted</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#FF5A0A]" />
                    <span>Auto Profile Population</span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="pt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={onBack}
              disabled={isLoading}
              className="h-11 px-7 rounded-xl border border-[#DFE7F2] bg-white hover:bg-slate-50 text-sm font-semibold text-[#101A33] transition-colors disabled:opacity-50 cursor-pointer"
            >
              Back
            </button>

            <button
              type="button"
              onClick={handleNext}
              disabled={isLoading || !hasUploadedResume}
              className={`h-11 px-7 text-sm font-semibold rounded-xl transition-colors flex items-center gap-1.5 ${
                !hasUploadedResume
                  ? 'bg-[#E2E8F0] text-slate-400 cursor-not-allowed'
                  : 'bg-[#FF5A0A] hover:bg-[#E54F06] active:bg-[#D94500] text-white shadow-sm cursor-pointer'
              }`}
            >
              {isLoading ? 'Saving...' : 'Save & Continue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
