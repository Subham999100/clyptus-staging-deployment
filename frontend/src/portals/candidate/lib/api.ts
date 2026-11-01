// ============================================================
// Clyptus Job Portal - Candidate Portal
// Dedicated Axios API Client
// Strict token isolation: in-memory access token, HttpOnly refresh cookie
// ============================================================

import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import {
  ApiError,
  CandidateNotification,
  CandidateSavedJob,
  CandidateFullProfile,
  AiInterviewSession,
  CreateAiInterviewSessionRequest,
  CompleteAiInterviewSessionRequest,
  PrepareQuestionsResponse,
  CurrentQuestionResponse,
  SubmitAnswerResponse,
  AiInterviewAnswerSubmissionStatus,
  SubmitAiInterviewAnswerRequest,
  AiInterviewRecordingResponse,
  InitializeAiInterviewRecordingRequest,
  CompleteAiInterviewRecordingRequest,
  SignAiInterviewRecordingUploadRequest,
  AbortAiInterviewRecordingRequest,
  CandidateImprovementReportResponse,
  AiInterviewLinkPreview,
  CandidateLinkClaimResponse,
  AcceptAiInterviewInvitationResponse,
  CandidateAiInterviewInvitation,
} from './types';
import { VideoProfileResponse } from './video-profile.constants';
import { candidateSession } from '../../../lib/portal-sessions';
import { installSessionRefresh } from '../../../lib/portal-session';

export const getCandidateToken = (): string | null => candidateSession.getToken();
export const setCandidateToken = (token: string): void => candidateSession.setSession(token);
export const clearCandidateToken = (): void => candidateSession.clear();

export const candidateAxios: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Token attachment and refresh-on-401 (registered first so it sees the raw error).
installSessionRefresh(
  candidateAxios,
  () => candidateSession,
  () => window.dispatchEvent(new CustomEvent('clyptus:candidate-session-expired')),
);

candidateAxios.interceptors.request.use((config) => {
  // When posting FormData, remove Content-Type so browser sets multipart boundary automatically
  if (config.data instanceof FormData && config.headers) {
    delete config.headers['Content-Type'];
    delete config.headers['content-type'];
    if (typeof (config.headers as any).delete === 'function') {
      (config.headers as any).delete('Content-Type');
      (config.headers as any).delete('content-type');
    }
  }
  return config;
});

// Response interceptor: unwrap success envelope and handle 401 session expiry
candidateAxios.interceptors.response.use(
  (response) => {
    const body = response.data;
    // Unwrap standard NestJS ApiResponse envelope { success: true, data: T } or { statusCode: 200, data: T }
    if (body && typeof body === 'object' && 'data' in body) {
      return body.data;
    }
    return body;
  },
  (error) => {
    const status = error.response?.status;

    const responseData = error.response?.data;
    const serverError = responseData?.error;
    const resolvedMessage =
      (typeof serverError === 'object' ? serverError?.message : null) ||
      (typeof serverError === 'string' ? serverError : null) ||
      (typeof responseData?.message === 'string' ? responseData.message : null) ||
      (Array.isArray(responseData?.message) ? responseData.message.join(', ') : null) ||
      error.message ||
      'An unexpected error occurred';

    const errorPayload: ApiError = {
      code: (typeof serverError === 'object' ? serverError?.code : null) || (status ? `HTTP_${status}` : 'NETWORK_ERROR'),
      message: resolvedMessage,
      details: (typeof serverError === 'object' ? serverError?.details : null) || responseData?.details,
      status,
      rawMessages: Array.isArray(responseData?.message) ? responseData.message : undefined,
    };

    return Promise.reject(errorPayload);
  },
);

type Params = Record<string, string | number | boolean | undefined | null>;

function cleanParams(params?: Params) {
  if (!params) return undefined;
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  );
}

// ------------------------------------------------------------
// Saved jobs / notifications helpers
// ------------------------------------------------------------
const MAX_PAGES = 10;
const LEGACY_SAVED_JOBS_KEY = 'clyptus_candidate_saved_jobs';
let legacyMigration: Promise<void> | null = null;

/** One-time best-effort upload of device-local saved jobs; the key is cleared afterwards. */
function migrateLegacySavedJobs(): Promise<void> {
  if (legacyMigration) return legacyMigration;
  legacyMigration = (async () => {
    let ids: string[] = [];
    try {
      const raw = localStorage.getItem(LEGACY_SAVED_JOBS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      ids = Array.isArray(parsed)
        ? parsed.map((j: { jobId?: unknown }) => j?.jobId).filter((v): v is string => typeof v === 'string').slice(0, 100)
        : [];
    } catch {
      ids = [];
    }
    const results = await Promise.allSettled(
      ids.map((id) => candidateApi.put(`/candidate/saved-jobs/${encodeURIComponent(id)}`, {})),
    );
    // Keep the key only if the failure could be transient (network/5xx); 4xx means the job is gone.
    const transient = results.some(
      (r) => r.status === 'rejected' && !(((r.reason as { status?: number })?.status ?? 0) >= 400 && ((r.reason as { status?: number })?.status ?? 0) < 500),
    );
    if (transient) {
      legacyMigration = null;
      return;
    }
    try {
      localStorage.removeItem(LEGACY_SAVED_JOBS_KEY);
    } catch {
      // storage unavailable
    }
  })();
  return legacyMigration;
}

interface ServerCandidateNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  read: boolean;
  createdAt: string;
}

const NOTIFICATION_LINKS: Record<string, string> = {
  APPLICATION_STATUS: '/candidate/applications',
  INTERVIEW_INVITE: '/candidate/dashboard',
  OFFER: '/candidate/applications',
};

function toCandidateNotification(n: ServerCandidateNotification): CandidateNotification {
  return {
    id: n.id,
    title: n.title,
    message: n.body ?? '',
    type: n.type as CandidateNotification['type'],
    read: n.read,
    createdAt: n.createdAt,
    link: NOTIFICATION_LINKS[n.type],
  };
}

export const candidateApi = {
  async get<T>(url: string, params?: Params, config?: AxiosRequestConfig): Promise<T> {
    const res = (await candidateAxios.get(url, {
      ...config,
      params: cleanParams(params),
    })) as unknown as T;
    return res;
  },

  async post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = (await candidateAxios.post(url, data, config)) as unknown as T;
    return res;
  },

  async patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = (await candidateAxios.patch(url, data, config)) as unknown as T;
    return res;
  },

  async put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = (await candidateAxios.put(url, data, config)) as unknown as T;
    return res;
  },

  async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const res = (await candidateAxios.delete(url, config)) as unknown as T;
    return res;
  },

  async upload<T>(url: string, formData: FormData, onProgress?: (percent: number) => void): Promise<T> {
    const res = (await candidateAxios.post(url, formData, {
      // Files up to 10 MB need far longer than the 15 s default on slow connections
      timeout: 120000,
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total && onProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    })) as unknown as T;
    return res;
  },

  async getBlob(url: string): Promise<Blob> {
    // Goes through candidateAxios so an expired access token is refreshed and the request retried once.
    const blob = (await candidateAxios.get(url, { responseType: 'blob', timeout: 30000 })) as unknown as Blob;
    return new Blob([blob], { type: blob.type || 'application/octet-stream' });
  },

  async downloadBlob(url: string, filename: string): Promise<void> {
    const blob = await candidateApi.getBlob(url);
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(downloadUrl);
  },

  // Photo/cover endpoints return the full updated profile.
  async uploadPhoto(file: Blob | File): Promise<CandidateFullProfile> {
    const formData = new FormData();
    formData.append('avatar', file, 'avatar.webp');
    return candidateApi.upload<CandidateFullProfile>('/candidate/profile/photo', formData);
  },

  async deletePhoto(): Promise<CandidateFullProfile> {
    return candidateApi.delete<CandidateFullProfile>('/candidate/profile/photo');
  },

  async uploadCover(file: Blob | File): Promise<CandidateFullProfile> {
    const formData = new FormData();
    formData.append('cover', file, 'cover.webp');
    return candidateApi.upload<CandidateFullProfile>('/candidate/profile/cover', formData);
  },

  async deleteCover(): Promise<CandidateFullProfile> {
    return candidateApi.delete<CandidateFullProfile>('/candidate/profile/cover');
  },

  async updateProfile<T = any>(data: any): Promise<T> {
    return candidateApi.patch<T>('/candidate/profile', data);
  },

  async getVideoProfile<T = VideoProfileResponse>(): Promise<T> {
    return candidateApi.get<T>('/candidate/video-profile');
  },

  async uploadVideoProfile<T = VideoProfileResponse>(
    file: Blob | File,
    consent: boolean,
    durationSeconds?: number,
    onUploadProgress?: (progressEvent: any) => void,
  ): Promise<T> {
    const originalName = file instanceof File ? file.name : '';
    // Normalize MIME type to standard base format without unquoted codec parameters (e.g. "video/webm;codecs=vp9,opus" -> "video/webm")
    const rawType = (file.type || '').split(';')[0].trim().toLowerCase();
    const ext = originalName ? originalName.slice(originalName.lastIndexOf('.')).toLowerCase() : '';

    let cleanType = rawType;
    let targetExt = ext;

    if (rawType === 'video/mp4' || ext === '.mp4') {
      cleanType = 'video/mp4';
      targetExt = '.mp4';
    } else if (rawType === 'video/webm' || ext === '.webm') {
      cleanType = 'video/webm';
      targetExt = '.webm';
    } else if (rawType === 'video/quicktime' || ext === '.mov') {
      cleanType = 'video/quicktime';
      targetExt = '.mov';
    } else if (rawType === 'video/x-matroska' || rawType === 'video/mkv' || ext === '.mkv') {
      cleanType = 'video/x-matroska';
      targetExt = '.mkv';
    } else if (rawType && rawType.startsWith('video/')) {
      cleanType = rawType;
      targetExt = ext || '.webm';
    } else {
      cleanType = 'video/webm';
      targetExt = '.webm';
    }

    const fileName = originalName || `video-profile${targetExt}`;

    const videoFile =
      file instanceof File && file.type === cleanType
        ? file
        : new File([file], fileName, { type: cleanType });

    let initData: {
      uploadUrl: string;
      storageKey: string;
      uploadId: string;
      expiresInSeconds: number;
      maxSizeBytes: number;
      contentType: string;
    };

    try {
      // Step 1: Request presigned upload URL and candidate-scoped key from Clyptus backend
      const initiateRes = await candidateAxios.post<{
        uploadUrl: string;
        storageKey: string;
        uploadId: string;
        expiresInSeconds: number;
        maxSizeBytes: number;
        contentType: string;
      }>('/candidate/video-profile/upload-url', {
        fileName,
        contentType: cleanType,
        sizeBytes: videoFile.size,
        durationSeconds: durationSeconds != null ? durationSeconds : undefined,
        consent,
      });

      initData = (initiateRes as any)?.data || initiateRes;
    } catch (initErr: any) {
      // STRICT REQUIREMENT: Only fall back to multipart if initial presigned endpoint itself is confirmed 404
      const status = initErr?.response?.status ?? initErr?.status;
      if (status === 404) {
        const formData = new FormData();
        formData.append('video', videoFile, fileName);
        formData.append('consent', String(consent));
        formData.append('consentGiven', String(consent));
        if (durationSeconds != null) {
          formData.append('durationSeconds', String(durationSeconds));
          formData.append('clientDurationSeconds', String(durationSeconds));
        }

        return candidateAxios.post('/candidate/video-profile', formData, {
          onUploadProgress,
          timeout: 120000,
        }) as Promise<T>;
      }

      // If Step 1 failed with anything other than 404, rethrow immediately without fallback
      throw initErr;
    }

    const { uploadUrl, storageKey, uploadId, contentType: targetContentType } = initData;

    // Step 2: Upload original video directly to Cloudflare R2 via presigned PUT URL
    // Use clean axios instance so candidate Authorization Bearer headers are not sent to Cloudflare R2 S3 API
    // Never fall back to multipart if Step 2 begins or fails
    await axios.put(uploadUrl, videoFile, {
      headers: {
        'Content-Type': targetContentType || cleanType,
      },
      onUploadProgress,
      timeout: 300000,
    });

    // Step 3: Confirm upload with backend (verifies object in R2 and updates DB atomically)
    // Never fall back to multipart if Step 3 fails
    const completeRes = await candidateAxios.post<T>(
      '/candidate/video-profile/complete-upload',
      {
        uploadId,
        storageKey,
        durationSeconds: durationSeconds != null ? durationSeconds : undefined,
        consent,
      },
    );

    const result: any = (completeRes as any)?.data || completeRes;
    return result as T;
  },

  async deleteVideoProfile<T = any>(): Promise<T> {
    return candidateApi.delete<T>('/candidate/video-profile');
  },

  async getVideoProcessingStatus<T = any>(): Promise<T> {
    return candidateApi.get<T>('/candidate/video-profile/status');
  },

  async getVideoPlaybackUrl(): Promise<{
    playbackUrl: string;
    thumbnailUrl: string | null;
    expiresInSeconds: number;
    storageProvider: 'r2' | 'local';
  }> {
    return candidateApi.get('/candidate/video-profile/playback');
  },

  // ============================================================
  // SAVED JOBS + NOTIFICATIONS (server-backed)
  // ============================================================

  // 1. SAVED JOBS
  async getSavedJobs(): Promise<CandidateSavedJob[]> {
    await migrateLegacySavedJobs();
    const all: CandidateSavedJob[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const res = await candidateApi.get<{ items: CandidateSavedJob[]; totalPages: number }>(
        `/candidate/saved-jobs?page=${page}&limit=100`,
      );
      all.push(...res.items);
      if (page >= res.totalPages) break;
    }
    return all;
  },

  async toggleSaveJob(job: {
    id: string;
    title?: string;
    companyName?: string;
    location?: string;
    workMode?: string;
    salaryMin?: number;
    salaryMax?: number;
    department?: string;
  }): Promise<{ saved: boolean; jobs: CandidateSavedJob[] }> {
    const current = await candidateApi.getSavedJobs();
    const exists = current.some((j) => j.jobId === job.id);
    const encoded = encodeURIComponent(job.id);
    if (exists) {
      await candidateApi.delete(`/candidate/saved-jobs/${encoded}`);
    } else {
      await candidateApi.put(`/candidate/saved-jobs/${encoded}`, {});
    }
    return { saved: !exists, jobs: await candidateApi.getSavedJobs() };
  },

  async isJobSaved(jobId: string): Promise<boolean> {
    const jobs = await candidateApi.getSavedJobs();
    return jobs.some((j) => j.jobId === jobId);
  },

  // 2. NOTIFICATIONS (server notifications + recruiter direct messages)
  async getNotifications(): Promise<CandidateNotification[]> {
    const [server, messages] = await Promise.all([
      candidateApi
        .get<{ items: ServerCandidateNotification[] }>('/candidate/notifications?page=1&limit=100')
        .then((r) => r.items.map(toCandidateNotification)),
      candidateApi.get<CandidateNotification[]>('/candidate/recruiter-messages').catch(() => [] as CandidateNotification[]),
    ]);
    return [...messages, ...server].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async markNotificationRead(id: string): Promise<CandidateNotification[]> {
    if (id.startsWith('recruiter-message-')) {
      await candidateApi.patch(`/candidate/recruiter-messages/${encodeURIComponent(id.slice('recruiter-message-'.length))}/read`, {});
    } else {
      await candidateApi.patch(`/candidate/notifications/${encodeURIComponent(id)}/read`, {});
    }
    return candidateApi.getNotifications();
  },

  async markAllNotificationsRead(): Promise<CandidateNotification[]> {
    await Promise.all([
      candidateApi.patch('/candidate/recruiter-messages/read-all', {}),
      candidateApi.post('/candidate/notifications/read-all', {}),
    ]);
    return candidateApi.getNotifications();
  },

  // 3. SHARE PROFILE TOKEN & PUBLIC VIEW
  async getShareProfileConfig(): Promise<{ enabled: boolean; token: string }> {
    try {
      const raw = localStorage.getItem('clyptus_candidate_share_config');
      if (raw) return JSON.parse(raw);
      const generated = {
        enabled: false,
        token: Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 8),
      };
      localStorage.setItem('clyptus_candidate_share_config', JSON.stringify(generated));
      return generated;
    } catch {
      return { enabled: false, token: 'public-preview' };
    }
  },

  async toggleShareProfile(enabled: boolean): Promise<{ enabled: boolean; token: string }> {
    const config = await candidateApi.getShareProfileConfig();
    const updated = { ...config, enabled };
    localStorage.setItem('clyptus_candidate_share_config', JSON.stringify(updated));
    return updated;
  },

  async regenerateShareProfileToken(): Promise<{ enabled: boolean; token: string }> {
    const newToken = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 8);
    const updated = { enabled: true, token: newToken };
    localStorage.setItem('clyptus_candidate_share_config', JSON.stringify(updated));
    return updated;
  },

  // 4. APPLICATION WITHDRAW
  async withdrawApplication(applicationId: string): Promise<{ success: boolean; message: string }> {
    try {
      const raw = localStorage.getItem('clyptus_candidate_withdrawn_apps');
      const withdrawn: string[] = raw ? JSON.parse(raw) : [];
      if (!withdrawn.includes(applicationId)) {
        withdrawn.push(applicationId);
        localStorage.setItem('clyptus_candidate_withdrawn_apps', JSON.stringify(withdrawn));
      }
      return { success: true, message: 'Application withdrawn successfully.' };
    } catch {
      return { success: true, message: 'Application withdrawn.' };
    }
  },

  getWithdrawnApplicationIds(): string[] {
    try {
      const raw = localStorage.getItem('clyptus_candidate_withdrawn_apps');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  // 5. AI VIDEO INTERVIEW SESSION (Milestone 1 Session Foundation)
  async createAiInterviewSession(data: CreateAiInterviewSessionRequest): Promise<AiInterviewSession> {
    return candidateApi.post<AiInterviewSession>('/candidate/ai-interviews', data);
  },

  async startAiInterviewSession(sessionId: string): Promise<AiInterviewSession> {
    return candidateApi.post<AiInterviewSession>(`/candidate/ai-interviews/${sessionId}/start`, {});
  },

  async getAiInterviewSession(sessionId: string): Promise<AiInterviewSession> {
    return candidateApi.get<AiInterviewSession>(`/candidate/ai-interviews/${sessionId}`);
  },

  async prepareAiInterviewQuestions(sessionId: string): Promise<PrepareQuestionsResponse> {
    // Generative AI question synthesis requires dedicated timeout margin (45s) vs standard 15s CRUD
    return candidateApi.post<PrepareQuestionsResponse>(
      `/candidate/ai-interviews/${sessionId}/prepare-questions`,
      {},
      { timeout: 45000 },
    );
  },

  async getAiInterviewQuestions(sessionId: string): Promise<PrepareQuestionsResponse> {
    return candidateApi.get<PrepareQuestionsResponse>(`/candidate/ai-interviews/${sessionId}/questions`);
  },

  async completeAiInterviewSession(
    sessionId: string,
    data?: CompleteAiInterviewSessionRequest,
  ): Promise<AiInterviewSession> {
    return candidateApi.post<AiInterviewSession>(`/candidate/ai-interviews/${sessionId}/complete`, data || {});
  },

  async getAiInterviewCurrentQuestion(sessionId: string): Promise<CurrentQuestionResponse> {
    return candidateApi.get<CurrentQuestionResponse>(`/candidate/ai-interviews/${sessionId}/current-question`);
  },

  async submitAiInterviewAnswer(
    sessionId: string,
    data: SubmitAiInterviewAnswerRequest,
  ): Promise<SubmitAnswerResponse> {
    const formData = new FormData();
    formData.append('questionId', data.questionId);
    formData.append('submissionToken', data.submissionToken);
    formData.append('audio', data.audio, 'answer.webm');

    return candidateApi.post<SubmitAnswerResponse>(
      `/candidate/ai-interviews/${sessionId}/submit-answer`,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        timeout: 60000,
      },
    );
  },

  async getAiInterviewAnswerSubmissions(sessionId: string): Promise<AiInterviewAnswerSubmissionStatus[]> {
    return candidateApi.get<AiInterviewAnswerSubmissionStatus[]>(
      `/candidate/ai-interviews/${sessionId}/answer-submissions`,
    );
  },

  async retryAiInterviewAnswerSubmission(sessionId: string, submissionId: string): Promise<AiInterviewAnswerSubmissionStatus> {
    return candidateApi.post<AiInterviewAnswerSubmissionStatus>(
      `/candidate/ai-interviews/${sessionId}/answer-submissions/${submissionId}/retry`,
      {},
    );
  },

  // 6. AI INTERVIEW RECORDING (Milestones 3A, 3B, 3C)
  async initializeAiInterviewRecording(
    sessionId: string,
    data: InitializeAiInterviewRecordingRequest,
  ): Promise<AiInterviewRecordingResponse> {
    return candidateApi.post<AiInterviewRecordingResponse>(
      `/candidate/ai-interviews/sessions/${sessionId}/recording`,
      data,
    );
  },

  async signAiInterviewRecordingUpload(
    sessionId: string,
    data: SignAiInterviewRecordingUploadRequest,
  ): Promise<AiInterviewRecordingResponse> {
    return candidateApi.post<AiInterviewRecordingResponse>(
      `/candidate/ai-interviews/sessions/${sessionId}/recording/upload-url`,
      data,
    );
  },

  async completeAiInterviewRecording(
    sessionId: string,
    data?: CompleteAiInterviewRecordingRequest,
  ): Promise<AiInterviewRecordingResponse> {
    return candidateApi.post<AiInterviewRecordingResponse>(
      `/candidate/ai-interviews/sessions/${sessionId}/recording/complete`,
      data || {},
    );
  },

  async getAiInterviewRecording(sessionId: string): Promise<AiInterviewRecordingResponse> {
    return candidateApi.get<AiInterviewRecordingResponse>(
      `/candidate/ai-interviews/sessions/${sessionId}/recording`,
    );
  },

  async abortAiInterviewRecording(
    sessionId: string,
    data?: AbortAiInterviewRecordingRequest,
  ): Promise<AiInterviewRecordingResponse> {
    return candidateApi.post<AiInterviewRecordingResponse>(
      `/candidate/ai-interviews/sessions/${sessionId}/recording/abort`,
      data || {},
    );
  },

  // 7. CANDIDATE AI INTERVIEW IMPROVEMENT REPORT (Milestone 4A)
  async getAiInterviewImprovementReport(
    sessionId: string,
  ): Promise<CandidateImprovementReportResponse> {
    return candidateApi.get<CandidateImprovementReportResponse>(
      `/candidate/ai-interviews/${sessionId}/improvement-report`,
    );
  },

  async getCandidateAiInterviewReports(): Promise<CandidateImprovementReportResponse[]> {
    return candidateApi.get<CandidateImprovementReportResponse[]>('/candidate/ai-interviews/reports');
  },

  // 8. SHAREABLE RECRUITER AI INTERVIEW LINKS (Milestone 2)
  // Public preview: no login required (an existing candidate token is sent if present, as on other public pages).
  async getAiInterviewLinkPreview(token: string): Promise<AiInterviewLinkPreview> {
    return candidateApi.get<AiInterviewLinkPreview>(`/public/ai-interview-links/${encodeURIComponent(token)}`);
  },

  async claimAiInterviewLink(token: string): Promise<CandidateLinkClaimResponse> {
    return candidateApi.post<CandidateLinkClaimResponse>(`/candidate/ai-interviews/links/${encodeURIComponent(token)}/claim`, {});
  },

  // Invitations bound to this candidate: recruiter-assigned (job applications) and claimed campaign links.
  async listAiInterviewInvitations(): Promise<CandidateAiInterviewInvitation[]> {
    return candidateApi.get<CandidateAiInterviewInvitation[]>('/candidate/ai-interviews/invitations');
  },

  async acceptAiInterviewInvitation(invitationId: string): Promise<AcceptAiInterviewInvitationResponse> {
    return candidateApi.post<AcceptAiInterviewInvitationResponse>(`/candidate/ai-interviews/invitations/${invitationId}/accept`, {});
  },

  async declineAiInterviewInvitation(invitationId: string, reason?: string): Promise<CandidateAiInterviewInvitation> {
    return candidateApi.post<CandidateAiInterviewInvitation>(
      `/candidate/ai-interviews/invitations/${invitationId}/decline`,
      reason ? { reason } : {},
    );
  },
};
