// ============================================================
// Clyptus Job Portal - Candidate Portal
// Profile service layer: every call the Candidate Profile page makes.
// Real endpoints go through candidateApi; anything the backend does not
// provide yet is marked "TODO: connect to backend".
// Video profile calls live in candidateApi + hooks/useVideoProfile.
// ============================================================

import { candidateApi } from './api';
import { RESUME_ACCEPT, RESUME_MAX_BYTES, RESUME_MAX_MB } from './constants';
import {
  CandidateFullProfile,
  CandidateResumeMetadata,
  UpdateCandidateProfileRequest,
} from './types';

export interface OrganisationOption {
  id: string;
  name: string;
}

export interface VideoInterviewStartResult {
  enabled: boolean;
  status: string;
  message?: string;
}

export interface VideoInterviewReport {
  id: string;
  createdAt: string;
  overallScore: number;
  summary: string;
}

/** Returns an error message, or null when the file is an acceptable resume. */
export function validateResumeFile(file: File): string | null {
  if (file.type !== RESUME_ACCEPT && !file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files are supported.';
  }
  if (file.size > RESUME_MAX_BYTES) {
    return `File is too large. Maximum size is ${RESUME_MAX_MB} MB.`;
  }
  if (file.size === 0) {
    return 'The selected file is empty.';
  }
  return null;
}

export const profileApi = {
  // ---- Profile ------------------------------------------------
  getProfile(): Promise<CandidateFullProfile> {
    return candidateApi.get<CandidateFullProfile>('/candidate/profile');
  },

  updateProfile(payload: Partial<UpdateCandidateProfileRequest>): Promise<CandidateFullProfile> {
    return candidateApi.updateProfile<CandidateFullProfile>(payload);
  },

  /** Active hiring organisations, for the blocked-organisations picker. */
  getOrganisations(): Promise<OrganisationOption[]> {
    return candidateApi.get<OrganisationOption[]>('/candidate/profile/organisations');
  },

  // ---- Photo & cover (both return the updated profile) --------
  uploadPhoto: (file: Blob | File) => candidateApi.uploadPhoto(file),
  deletePhoto: () => candidateApi.deletePhoto(),
  uploadCover: (file: Blob | File) => candidateApi.uploadCover(file),
  deleteCover: () => candidateApi.deleteCover(),

  // ---- Resume -------------------------------------------------
  getResume(): Promise<CandidateResumeMetadata> {
    return candidateApi.get<CandidateResumeMetadata>('/candidate/profile/resume');
  },

  uploadResume(file: File, onProgress?: (percent: number) => void): Promise<CandidateResumeMetadata> {
    const formData = new FormData();
    formData.append('file', file);
    return candidateApi.upload<CandidateResumeMetadata>('/candidate/profile/resume', formData, onProgress);
  },

  deleteResume(): Promise<{ message: string }> {
    return candidateApi.delete<{ message: string }>('/candidate/profile/resume');
  },

  downloadResume(fileName: string): Promise<void> {
    return candidateApi.downloadBlob('/candidate/profile/resume/download', fileName);
  },

  /** Fetches the resume with auth and returns an object URL; caller must revoke it. */
  async getResumePreviewUrl(): Promise<string> {
    const blob = await candidateApi.getBlob('/candidate/profile/resume/download');
    return URL.createObjectURL(blob);
  },

  // ---- AI video interview -------------------------------------
  /** Backend stub: currently always returns { enabled: false, status: 'COMING_SOON' }. */
  startVideoInterview(): Promise<VideoInterviewStartResult> {
    return candidateApi.post<VideoInterviewStartResult>('/candidate/video-interview/start');
  },

  /**
   * TODO: connect to backend — GET /candidate/video-interview/reports does not exist yet.
   * Returns an empty list so the UI can render its empty state.
   */
  async getVideoInterviewReports(): Promise<VideoInterviewReport[]> {
    return [];
  },
};
