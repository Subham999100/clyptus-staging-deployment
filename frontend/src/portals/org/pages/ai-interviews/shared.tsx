// ============================================================
// Organisation portal — AI interview campaigns: shared labels,
// status badges, score cell and the generated-links panel.
// ============================================================

import { Check, Copy, Share2 } from 'lucide-react';
import React, { useState } from 'react';
import {
  AiInterviewAssessmentState,
  AiInterviewCampaignSource,
  AiInterviewGeneratedLink,
  AiInterviewLinkStatus,
  AiInterviewSessionState,
} from '../../lib/api';
import { fmtDate, fmtNum, label } from '../../lib/format';
import { toast } from '../../ui/toast';
import { Badge, Button, Card, CardHeader, Tone } from '../../ui/ui';

export const JD_MAX = 20_000;
export const JD_MIN = 50;
export const LINK_COUNT_MAX = 500;
export const EXPIRY_DAYS_MAX = 90;
export const DEFAULT_EXPIRY_DAYS = 14;
export const DEFAULT_DURATION = 1200;
export const DURATION_OPTIONS = [600, 900, 1200, 1500].map((seconds) => ({ value: seconds, label: `${seconds / 60} minutes` }));

export const LINK_STATUSES: AiInterviewLinkStatus[] = ['UNCLAIMED', 'CLAIMED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'];

export const fmtDuration = (seconds?: number | null) => (seconds ? `${Math.round(seconds / 60)} min` : '—');

/** The candidate-facing URL is built on the client from the opaque token. */
export const inviteUrl = (token: string) => `${window.location.origin}/interview-invite/${encodeURIComponent(token)}`;

/** Server scores are 0-100 and may carry one decimal; never inferred when absent. */
export const fmtScore = (score: number) => `${Math.round(score * 10) / 10} / 100`;
export const isScore = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const LINK_TONE: Record<AiInterviewLinkStatus, Tone> = {
  UNCLAIMED: 'blue',
  CLAIMED: 'amber',
  ACCEPTED: 'green',
  DECLINED: 'red',
  EXPIRED: 'gray',
  REVOKED: 'gray',
};

const INTERVIEW_TONE: Record<AiInterviewSessionState, Tone> = {
  NOT_STARTED: 'gray',
  READY: 'blue',
  IN_PROGRESS: 'indigo',
  COMPLETION_PENDING: 'amber',
  COMPLETED: 'green',
  EXPIRED: 'gray',
  ABANDONED: 'red',
};

export function LinkStatusBadge({ status }: { status: AiInterviewLinkStatus }) {
  return <Badge tone={LINK_TONE[status] ?? 'gray'}>{label(status)}</Badge>;
}

export function InterviewStatusBadge({ status }: { status: AiInterviewSessionState | null | undefined }) {
  if (!status) return <span className="text-slate-400">—</span>;
  return <Badge tone={INTERVIEW_TONE[status] ?? 'gray'}>{label(status)}</Badge>;
}

export function SourceBadge({ source }: { source: AiInterviewCampaignSource }) {
  return <Badge tone={source === 'JOB' ? 'violet' : 'sky'}>{source === 'JOB' ? 'Job-linked' : 'Standalone'}</Badge>;
}

/** Human status for a missing score — explains why there is no number. */
export function assessmentLabel(assessment: AiInterviewAssessmentState, interview?: AiInterviewSessionState | null) {
  if (assessment === 'FAILED') return 'Assessment failed';
  if (assessment === 'PENDING' || assessment === 'PROCESSING') return 'Assessment pending';
  if (assessment === 'COMPLETED') return 'Assessment completed';
  if (interview === 'COMPLETED' || interview === 'COMPLETION_PENDING') return 'Assessment pending';
  return 'Interview not completed';
}

/** "NN / 100" only when the server sent a numeric score; otherwise "—" plus the assessment status. */
export function ScoreCell({ score, assessment, interview }: { score: number | null; assessment: AiInterviewAssessmentState; interview?: AiInterviewSessionState | null }) {
  if (isScore(score)) return <span className="font-semibold text-slate-800">{fmtScore(score)}</span>;
  return (
    <span className="text-slate-500">
      — <span className="text-xs text-slate-400">{assessmentLabel(assessment, interview)}</span>
    </span>
  );
}

export async function copyText(text: string, success = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(success);
  } catch {
    toast.error('Could not copy automatically — select the link and copy it manually.');
  }
}

export const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export async function shareLink(url: string, title: string) {
  try {
    await navigator.share({ title, text: `Interview invitation: ${title}`, url });
  } catch {
    // The user dismissed the share sheet — nothing to do.
  }
}

export function CopyButton({ text, success, size = 'sm', children = 'Copy' }: { text: string; success?: string; size?: 'sm' | 'md'; children?: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant="secondary"
      icon={done ? Check : Copy}
      onClick={(e) => {
        e.stopPropagation();
        void copyText(text, success).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {children}
    </Button>
  );
}

/** Freshly generated links: full URLs, per-link copy/share and copy-all (newline separated). */
export function GeneratedLinksPanel({ links, title, actions }: { links: AiInterviewGeneratedLink[]; title: string; actions?: React.ReactNode }) {
  const urls = links.map((l) => inviteUrl(l.token));
  const share = canShare();
  return (
    <Card>
      <CardHeader
        title={`${fmtNum(links.length)} interview link${links.length === 1 ? '' : 's'} generated`}
        subtitle="Each link can be claimed by one candidate. Share each link with a single person."
        action={<CopyButton text={urls.join('\n')} success={`Copied ${links.length} link${links.length === 1 ? '' : 's'}`}>Copy all</CopyButton>}
      />
      <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto" aria-label="Generated interview links">
        {links.map((l, i) => (
          <li key={l.invitationId} className="flex flex-col gap-2 px-5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">
                Link #{l.linkNumber} · expires {fmtDate(l.expiresAt)}
              </p>
              <p className="break-all font-mono text-xs text-slate-700" data-testid="generated-link">
                {urls[i]}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <CopyButton text={urls[i]} success="Link copied" />
              {share && (
                <Button size="sm" variant="ghost" icon={Share2} onClick={() => void shareLink(urls[i], title)}>
                  Share
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {actions && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{actions}</div>}
    </Card>
  );
}
