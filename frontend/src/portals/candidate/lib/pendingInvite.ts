// ============================================================
// Clyptus Job Portal - Candidate Portal
// Pending AI interview invitation (shareable link token) kept across
// login / registration / onboarding so the candidate can return to it.
// ============================================================

export const PENDING_INTERVIEW_INVITE_KEY = 'clyptus.pendingInterviewInvite';

export function getPendingInterviewInvite(): string | null {
  try {
    return localStorage.getItem(PENDING_INTERVIEW_INVITE_KEY);
  } catch {
    return null;
  }
}

export function setPendingInterviewInvite(token: string): void {
  try {
    localStorage.setItem(PENDING_INTERVIEW_INVITE_KEY, token);
  } catch {
    // Storage may be unavailable in restricted environments
  }
}

/** Clears the stored token; when `token` is given, only if it is the one stored. */
export function clearPendingInterviewInvite(token?: string): void {
  try {
    if (token && localStorage.getItem(PENDING_INTERVIEW_INVITE_KEY) !== token) return;
    localStorage.removeItem(PENDING_INTERVIEW_INVITE_KEY);
  } catch {
    // Storage may be unavailable
  }
}

export const interviewInvitePath = (token: string) => `/interview-invite/${encodeURIComponent(token)}`;
