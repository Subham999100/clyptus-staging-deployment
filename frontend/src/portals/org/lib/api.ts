// ============================================================
// Organisation portal — typed API helpers on top of the shared apiClient.
// apiClient already unwraps the HTTP body ({ success, data, meta }) and
// rejects with the backend error object ({ code, message, details }).
// ============================================================

import { apiClient } from '../../../services/api';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export interface ApiError {
  code?: string;
  message?: string;
  details?: unknown;
}

type Envelope<T> = { data: T; meta?: PageMeta };
type Params = Record<string, string | number | boolean | undefined | null>;

function clean(params?: Params) {
  if (!params) return undefined;
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

export const api = {
  async get<T>(url: string, params?: Params): Promise<T> {
    const res = (await apiClient.get(url, { params: clean(params) })) as unknown as Envelope<T>;
    return res.data;
  },
  async page<T>(url: string, params?: Params): Promise<Page<T>> {
    const res = (await apiClient.get(url, { params: clean(params) })) as unknown as Envelope<T[]>;
    return { data: res.data ?? [], meta: res.meta ?? { page: 1, limit: 20, total: res.data?.length ?? 0, totalPages: 1 } };
  },
  async post<T>(url: string, body?: unknown, options?: { timeout?: number }): Promise<T> {
    return ((await apiClient.post(url, body ?? {}, options)) as unknown as Envelope<T>).data;
  },
  async patch<T>(url: string, body?: unknown): Promise<T> {
    return ((await apiClient.patch(url, body ?? {})) as unknown as Envelope<T>).data;
  },
  async put<T>(url: string, body?: unknown): Promise<T> {
    return ((await apiClient.put(url, body ?? {})) as unknown as Envelope<T>).data;
  },
  async del<T>(url: string): Promise<T> {
    return ((await apiClient.delete(url)) as unknown as Envelope<T>).data;
  },
  async download(url: string, filename: string) {
    const response = await apiClient.get(url, { responseType: 'blob', timeout: 60000 });
    const blob = response.data as Blob;
    const disposition = String(response.headers?.['content-disposition'] || '');
    const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1];
    const serverFilename = encoded ? decodeURIComponent(encoded) : plain;
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = serverFilename || filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  },
  async supportList(params?: Params): Promise<OrgSupportTicketsResponse> {
    const res = (await apiClient.get('/org/support', { params: clean(params) })) as any;
    return {
      data: res.data ?? [],
      meta: res.meta ?? { page: 1, limit: 15, total: res.data?.length ?? 0, totalPages: 1 },
      summary: res.summary ?? { open: 0, inProgress: 0, resolved: 0 },
    };
  },
  async supportGet(id: string): Promise<OrgSupportTicket> {
    const res = (await apiClient.get(`/org/support/${id}`)) as any;
    return res.data ?? res;
  },
  async supportCreate(body: { subject: string; description: string; priority?: string; category?: string }): Promise<OrgSupportTicket> {
    const res = (await apiClient.post('/org/support', body)) as any;
    return res.data ?? res;
  },
  async supportMessage(id: string, body: { body: string }): Promise<OrgSupportMessage> {
    const res = (await apiClient.post(`/org/support/${id}/messages`, body)) as any;
    return res.data ?? res;
  },
  async getPermissionCatalog(): Promise<OrgPermissionCatalogResponse> {
    return api.get<OrgPermissionCatalogResponse>('/org/permissions/catalog');
  },
  async getMember(id: string): Promise<OrgMemberPermissionDetail> {
    return api.get<OrgMemberPermissionDetail>(`/org/members/${id}`);
  },
  async updateMemberPermissions(id: string, permissions: string[]): Promise<OrgMemberPermissionDetail> {
    return api.put<OrgMemberPermissionDetail>(`/org/members/${id}/permissions`, { permissions });
  },

  // ---- AI interview campaigns (shareable interview links) ----
  async aiInterviewOverview(): Promise<AiInterviewOverview> {
    return api.get<AiInterviewOverview>('/org/ai-interviews/overview');
  },
  async aiInterviewCampaigns(params?: Params): Promise<Page<AiInterviewCampaignSummary>> {
    return api.page<AiInterviewCampaignSummary>('/org/ai-interviews/campaigns', params);
  },
  async createAiInterviewCampaign(body: CreateAiInterviewCampaignInput): Promise<{ campaign: AiInterviewCampaignDetail; links: AiInterviewGeneratedLink[] }> {
    return api.post('/org/ai-interviews/campaigns', body, { timeout: 60000 });
  },
  async aiInterviewCampaign(campaignId: string): Promise<AiInterviewCampaignDetail> {
    return api.get<AiInterviewCampaignDetail>(`/org/ai-interviews/campaigns/${campaignId}`);
  },
  async generateAiInterviewLinks(campaignId: string, body: { linkCount: number; linkExpiresInDays?: number }): Promise<{ links: AiInterviewGeneratedLink[] }> {
    return api.post(`/org/ai-interviews/campaigns/${campaignId}/links`, body, { timeout: 60000 });
  },
  async aiInterviewLinks(campaignId: string, params?: Params): Promise<Page<AiInterviewLinkRow>> {
    return api.page<AiInterviewLinkRow>(`/org/ai-interviews/campaigns/${campaignId}/links`, params);
  },
  async revokeAiInterviewLink(campaignId: string, invitationId: string): Promise<AiInterviewLinkRow> {
    return api.post<AiInterviewLinkRow>(`/org/ai-interviews/campaigns/${campaignId}/links/${invitationId}/revoke`);
  },
  async closeAiInterviewCampaign(campaignId: string): Promise<AiInterviewCampaignDetail> {
    return api.post<AiInterviewCampaignDetail>(`/org/ai-interviews/campaigns/${campaignId}/close`);
  },
  async aiInterviewCandidates(campaignId: string, params?: Params): Promise<Page<AiInterviewCandidateResultRow>> {
    return api.page<AiInterviewCandidateResultRow>(`/org/ai-interviews/campaigns/${campaignId}/candidates`, params);
  },
  async aiInterviewCandidateReport(campaignId: string, invitationId: string): Promise<AiInterviewCandidateReport> {
    return api.get<AiInterviewCandidateReport>(`/org/ai-interviews/campaigns/${campaignId}/candidates/${invitationId}/report`);
  },
};

export const orgApi = api;

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const e = err as ApiError;
  return e?.message || fallback;
}

export function isAuthError(err: unknown): boolean {
  const code = (err as ApiError)?.code;
  return code === 'Unauthorized';
}

// ---------------- shared types ----------------

export type OrgRole = 'ORGANISATION_SUPER_ADMIN' | 'ORGANISATION_ADMIN' | 'RECRUITER';
export type JobStatus = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'PAUSED' | 'CLOSED' | 'ARCHIVED';
export type Stage = 'APPLIED' | 'SCREENING' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED' | 'WITHDRAWN';

export interface Me {
  user: { id: string; email: string; firstName: string; lastName: string; role: OrgRole; title: string | null; timezone: string; mustChangePassword?: boolean };
  organisation: { id: string; name: string; slug: string; status: string; tier: string; maxRecruiters: number; logoUrl: string | null };
  permissions: string[];
  unreadNotifications: number;
  tokens: { balance: number; spendable: number } | null;
}

export interface Wallet {
  balance: number;
  lifetimeReceived: number;
  consumed: number;
  allocatedToMembers: number;
  unallocated: number;
  myAllocation: { allocated: number; consumed: number; remaining: number } | null;
  spendable: number;
  costs: Record<string, number>;
  lowBalanceThreshold: number;
  confirmThreshold: number;
}

export interface UserRef {
  id: string;
  name: string;
  email?: string;
}

export interface OrgSupportMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
  author: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
  };
}

export interface OrgSupportTicket {
  id: string;
  ticketNumber: number;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  resolutionNotes?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  createdByUser?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
  };
  messages?: OrgSupportMessage[];
}

export interface OrgSupportTicketsResponse {
  data: OrgSupportTicket[];
  meta: PageMeta;
  summary: {
    open: number;
    inProgress: number;
    resolved: number;
  };
}

export interface OrgPermissionItem {
  key: string;
  group: string;
  label: string;
  description?: string;
}

export interface OrgPermissionCatalogResponse {
  catalog: OrgPermissionItem[];
  ceilings: Record<OrgRole, string[]>;
  defaults: Record<OrgRole, string[]>;
  grantable: {
    ORGANISATION_ADMIN?: string[];
    RECRUITER?: string[];
  };
}

export interface OrgMemberPermissionDetail {
  id: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string;
  role: OrgRole;
  status: string;
  title: string | null;
  timezone: string;
  joinedAt: string;
  permissions: string[];
  ceiling: string[];
  grantable: string[];
  canManage: boolean;
  tokens: {
    allocated: number;
    consumed: number;
    remaining: number;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

// ---------------- AI interview campaigns ----------------

export type AiInterviewCampaignSource = 'STANDALONE' | 'JOB';
export type AiInterviewCampaignStatus = 'ACTIVE' | 'CLOSED';
/** Server-computed display status of one interview link / invitation. */
export type AiInterviewLinkStatus = 'UNCLAIMED' | 'CLAIMED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REVOKED';
export type AiInterviewSessionState = 'NOT_STARTED' | 'READY' | 'IN_PROGRESS' | 'COMPLETION_PENDING' | 'COMPLETED' | 'EXPIRED' | 'ABANDONED';
export type AiInterviewAssessmentState = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | null;

export interface AiInterviewCampaignCounts {
  links: number;
  unclaimed: number;
  claimed: number;
  accepted: number;
  declined: number;
  expired: number;
  revoked: number;
  interviewsCompleted: number;
  assessed: number;
}

export interface AiInterviewCampaignSummary {
  id: string;
  title: string;
  source: AiInterviewCampaignSource;
  jobId: string | null;
  status: AiInterviewCampaignStatus;
  selectedDurationSeconds: number;
  linkExpiresInDays: number | null;
  createdAt: string;
  closedAt: string | null;
  createdBy: { id: string; name: string } | null;
  counts: AiInterviewCampaignCounts;
}

export interface AiInterviewCampaignDetail extends AiInterviewCampaignSummary {
  organisationName: string | null;
  jobDescription: string;
  jobDescriptionLength: number;
}

export interface AiInterviewOverview {
  totals: {
    campaigns: number;
    activeCampaigns: number;
    links: number;
    claimedLinks: number;
    completedInterviews: number;
    assessedInterviews: number;
  };
  recentCampaigns: AiInterviewCampaignSummary[];
}

export interface CreateAiInterviewCampaignInput {
  title: string;
  jobDescription: string;
  durationSeconds: number;
  linkCount: number;
  linkExpiresInDays?: number;
}

export interface AiInterviewGeneratedLink {
  invitationId: string;
  linkNumber: number;
  token: string;
  expiresAt: string;
  status: AiInterviewLinkStatus;
}

export interface AiInterviewCandidateRef {
  name: string;
  email: string | null;
}

export interface AiInterviewLinkRow {
  invitationId: string;
  linkNumber: number | null;
  status: AiInterviewLinkStatus;
  token: string | null;
  expiresAt: string;
  claimedAt: string | null;
  createdAt: string;
  candidate: AiInterviewCandidateRef | null;
}

export interface AiInterviewCandidateResultRow {
  invitationId: string;
  linkNumber: number | null;
  candidate: AiInterviewCandidateRef | null;
  linkStatus: AiInterviewLinkStatus;
  interviewStatus: AiInterviewSessionState;
  claimedAt: string | null;
  completedAt: string | null;
  assessmentStatus: AiInterviewAssessmentState;
  /** Present only when the assessment is COMPLETED — never inferred client-side. */
  overallScore: number | null;
  applicationId: string | null;
  hasReport: boolean;
}

export interface AiInterviewDimensionEvidence {
  score: number;
  evidenceQuote: string | null;
  evidenceExcerpts?: string[];
  evidenceAdjustments?: string[];
  evidenceStatus: 'SUPPORTED' | 'NO_SUPPORTING_EVIDENCE';
}

export interface AiInterviewQuestionAssessment {
  questionId: string;
  order: number;
  category: string;
  competency: string;
  score: number;
  feedback: string;
  dimensions?: Record<string, AiInterviewDimensionEvidence>;
}

/** Existing recruiter assessment shape (rubric v2; legacy rows may omit weights / per-question dimensions). */
export interface AiInterviewAssessment {
  id: string;
  aiInterviewSessionId?: string;
  sessionId?: string;
  mode: string;
  status: string;
  overallScore: number | null;
  summary: string;
  rubricVersion: string | null;
  dimensionWeights: Record<string, number> | null;
  dimensions: Record<string, number | null>;
  strengths: string[];
  gaps: string[];
  recommendations: string[];
  questionAssessments?: AiInterviewQuestionAssessment[];
  evaluatedAt: string;
  createdAt: string;
}

export interface AiInterviewAskedQuestion {
  questionId: string;
  order: number;
  category: string;
  competency: string;
  prompt: string;
}

export interface AiInterviewCandidateReport {
  invitationId: string;
  campaignId: string;
  campaignTitle: string;
  candidate: AiInterviewCandidateRef | null;
  linkStatus: AiInterviewLinkStatus;
  interviewStatus: AiInterviewSessionState;
  startedAt: string | null;
  completedAt: string | null;
  questions: AiInterviewAskedQuestion[];
  /** Always false: transcripts are deleted after assessment by design. */
  answersRetained: boolean;
  assessmentStatus: AiInterviewAssessmentState;
  assessment: AiInterviewAssessment | null;
}
