// ============================================================
// Organisation portal — AI interview campaign detail: frozen job
// description, interview links (copy / revoke / generate more) and
// candidates & results (AI score only when the server has one).
// ============================================================

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, ChevronDown, ChevronRight, FileText, Link2, Lock, Plus, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AiInterviewCampaignDetail,
  AiInterviewCandidateResultRow,
  AiInterviewGeneratedLink,
  AiInterviewLinkRow,
  AiInterviewLinkStatus,
  api,
  errorMessage,
} from '../../lib/api';
import { fmtDate, fmtDateTime, fmtNum, label, useDebounced } from '../../lib/format';
import { qk, STALE } from '../../lib/queryKeys';
import { usePermissions } from '../../lib/session';
import { DataTable } from '../../ui/DataTable';
import { toast } from '../../ui/toast';
import { Button, Card, ConfirmDialog, EmptyState, Field, Input, PageHeader, PageSkeleton, Select, Sheet, Stat, StatusBadge, Tabs } from '../../ui/ui';
import { claimedCount } from './campaigns';
import {
  CopyButton,
  DEFAULT_EXPIRY_DAYS,
  EXPIRY_DAYS_MAX,
  GeneratedLinksPanel,
  InterviewStatusBadge,
  LINK_COUNT_MAX,
  LINK_STATUSES,
  LinkStatusBadge,
  ScoreCell,
  SourceBadge,
  fmtDuration,
  inviteUrl,
} from './shared';

type TabKey = 'links' | 'candidates';

export function AiInterviewCampaignDetailPage() {
  const { campaignId } = useParams();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const canManage = can('interviews.schedule');
  const [params, setParams] = useSearchParams();
  const tab: TabKey = params.get('tab') === 'candidates' ? 'candidates' : 'links';
  const [showJd, setShowJd] = useState(false);
  const [closing, setClosing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const { data: c, isLoading, error } = useQuery({
    queryKey: qk.aiInterviews.campaign(campaignId),
    queryFn: () => api.aiInterviewCampaign(campaignId),
    enabled: !!campaignId,
    staleTime: STALE.detail,
    retry: false,
  });

  const close = useMutation({
    mutationFn: () => api.closeAiInterviewCampaign(campaignId),
    onSuccess: (updated) => {
      qc.setQueryData(qk.aiInterviews.campaign(campaignId), updated);
      qc.invalidateQueries({ queryKey: qk.aiInterviews.all });
      toast.success('Campaign closed. Pending links were revoked.');
      setClosing(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <PageSkeleton />;
  if (!c) {
    return (
      <EmptyState
        icon={Link2}
        title="Campaign not found"
        text={errorMessage(error, 'This campaign does not exist or belongs to another organisation.')}
        action={
          <Link to="/org/ai-interviews/campaigns">
            <Button variant="secondary">Back to campaigns</Button>
          </Link>
        }
      />
    );
  }

  const active = c.status === 'ACTIVE';
  const canGenerate = canManage && active && c.source === 'STANDALONE';

  return (
    <>
      <PageHeader
        back={{ to: '/org/ai-interviews/campaigns', label: 'AI interview campaigns' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {c.title}
            <SourceBadge source={c.source} />
            <StatusBadge status={c.status} />
          </span>
        }
        subtitle={`${fmtDuration(c.selectedDurationSeconds)} interview · created ${fmtDateTime(c.createdAt)}${c.createdBy ? ` by ${c.createdBy.name}` : ''}`}
        actions={
          <>
            {canGenerate && (
              <Button icon={Plus} onClick={() => setGenerating(true)}>
                Generate more links
              </Button>
            )}
            {canManage && active && (
              <Button variant="secondary" icon={Lock} onClick={() => setClosing(true)}>
                Close campaign
              </Button>
            )}
          </>
        }
      />

      <Card className="mb-6 p-5">
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Links" value={fmtNum(c.counts.links)} />
          <Stat label="Claimed" value={fmtNum(claimedCount(c.counts))} />
          <Stat label="Accepted" value={fmtNum(c.counts.accepted)} />
          <Stat label="Completed interviews" value={fmtNum(c.counts.interviewsCompleted)} />
          <Stat label="Assessed" value={fmtNum(c.counts.assessed)} />
          <Stat label={c.closedAt ? 'Closed' : 'Default link expiry'} value={c.closedAt ? fmtDate(c.closedAt) : c.linkExpiresInDays ? `${c.linkExpiresInDays} days` : '—'} />
        </dl>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <button type="button" onClick={() => setShowJd((v) => !v)} aria-expanded={showJd} className="flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline">
            {showJd ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {showJd ? 'Hide job description' : 'Show job description'}
            <span className="font-normal text-slate-400">· {fmtNum(c.jobDescriptionLength ?? c.jobDescription?.length)} characters</span>
          </button>
          {showJd && <pre className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700">{c.jobDescription}</pre>}
        </div>
      </Card>

      <Tabs<TabKey>
        value={tab}
        onChange={(t) => setParams(t === 'links' ? {} : { tab: t }, { replace: true })}
        tabs={[
          { key: 'links', label: 'Interview links', count: c.counts.links },
          { key: 'candidates', label: 'Candidates & results', count: claimedCount(c.counts) },
        ]}
      />
      {tab === 'links' ? <LinksTab campaign={c} canManage={canManage} /> : <CandidatesTab campaignId={c.id} />}

      <ConfirmDialog
        open={closing}
        title="Close this campaign?"
        message="No new candidates can join and every pending link (unclaimed or claimed but not yet accepted) is revoked. This cannot be undone."
        tone="danger"
        confirmLabel="Close campaign"
        loading={close.isPending}
        onClose={() => setClosing(false)}
        onConfirm={() => close.mutate()}
      />
      {generating && <GenerateMoreSheet campaign={c} onClose={() => setGenerating(false)} />}
    </>
  );
}

// ---------------- interview links ----------------

function LinksTab({ campaign, canManage }: { campaign: AiInterviewCampaignDetail; canManage: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AiInterviewLinkStatus | ''>('');
  const [page, setPage] = useState(1);
  const [revoking, setRevoking] = useState<AiInterviewLinkRow | null>(null);
  const filters = { status, page };
  useEffect(() => setPage(1), [status]);

  const { data, isFetching } = useQuery({
    queryKey: qk.aiInterviews.links(campaign.id, filters),
    queryFn: () => api.aiInterviewLinks(campaign.id, { ...filters, limit: 25 }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });

  const revoke = useMutation({
    mutationFn: (row: AiInterviewLinkRow) => api.revokeAiInterviewLink(campaign.id, row.invitationId),
    onSuccess: () => {
      toast.success('Link revoked');
      setRevoking(null);
      qc.invalidateQueries({ queryKey: qk.aiInterviews.all });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const rows = data?.data.map((r) => ({ ...r, id: r.invitationId }));

  return (
    <>
      <DataTable
        loading={isFetching && !data}
        rows={rows}
        meta={data?.meta}
        onPage={setPage}
        toolbar={
          <Select value={status} onChange={(e) => setStatus(e.target.value as AiInterviewLinkStatus | '')} className="w-44" aria-label="Link status">
            <option value="">All link statuses</option>
            {LINK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
        }
        empty={<EmptyState icon={Link2} title="No links match" text={status ? 'Try another status filter.' : 'This campaign has no interview links yet.'} />}
        columns={[
          { key: 'num', header: 'Link', cell: (r) => (r.linkNumber != null ? `#${r.linkNumber}` : 'Job invitation') },
          { key: 'status', header: 'Status', cell: (r) => <LinkStatusBadge status={r.status} /> },
          {
            key: 'cand',
            header: 'Candidate',
            cell: (r) =>
              r.candidate ? (
                <div>
                  <p className="font-medium text-slate-800">{r.candidate.name}</p>
                  {r.candidate.email && <p className="text-xs text-slate-500">{r.candidate.email}</p>}
                </div>
              ) : (
                <span className="text-slate-400">Not claimed</span>
              ),
          },
          { key: 'claimed', header: 'Claimed', hideOnMobile: true, cell: (r) => fmtDateTime(r.claimedAt) },
          { key: 'expires', header: 'Expires', hideOnMobile: true, cell: (r) => fmtDate(r.expiresAt) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            cell: (r) => (
              <div className="flex justify-end gap-2">
                {r.token && <CopyButton text={inviteUrl(r.token)} success="Link copied" />}
                {canManage && (r.status === 'UNCLAIMED' || r.status === 'CLAIMED') && (
                  <Button size="sm" variant="ghost" icon={Ban} className="text-rose-600 hover:bg-rose-50" onClick={() => setRevoking(r)}>
                    Revoke
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={!!revoking}
        title="Revoke this link?"
        message={
          revoking?.candidate
            ? `${revoking.candidate.name} will no longer be able to accept this interview.`
            : 'Anyone holding this link will no longer be able to use it.'
        }
        tone="danger"
        confirmLabel="Revoke link"
        loading={revoke.isPending}
        onClose={() => setRevoking(null)}
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </>
  );
}

function GenerateMoreSheet({ campaign, onClose }: { campaign: AiInterviewCampaignDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const [count, setCount] = useState('1');
  const [days, setDays] = useState(String(campaign.linkExpiresInDays ?? DEFAULT_EXPIRY_DAYS));
  const [links, setLinks] = useState<AiInterviewGeneratedLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const countOk = /^\d+$/.test(count) && +count >= 1 && +count <= LINK_COUNT_MAX;
  const daysOk = /^\d+$/.test(days) && +days >= 1 && +days <= EXPIRY_DAYS_MAX;

  const generate = useMutation({
    mutationFn: () => api.generateAiInterviewLinks(campaign.id, { linkCount: Number(count), linkExpiresInDays: Number(days) }),
    onSuccess: (res) => {
      setLinks(res.links);
      setError(null);
      qc.invalidateQueries({ queryKey: qk.aiInterviews.all });
    },
    onError: (e) => setError(errorMessage(e, 'Could not generate links.')),
  });

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title="Generate more links"
      footer={
        links ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!countOk || !daysOk} loading={generate.isPending} onClick={() => generate.mutate()}>
              Generate {countOk ? fmtNum(Number(count)) : ''} link{count === '1' ? '' : 's'}
            </Button>
          </>
        )
      }
    >
      {links ? (
        <GeneratedLinksPanel links={links} title={campaign.title} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">New links use the same job description and {fmtDuration(campaign.selectedDurationSeconds)} duration.</p>
          <Field label="Number of links" error={countOk ? undefined : `Enter a whole number from 1 to ${LINK_COUNT_MAX}.`}>
            <Input type="number" min={1} max={LINK_COUNT_MAX} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
          <Field label="Link expiry (days)" error={daysOk ? undefined : `Enter a whole number of days from 1 to ${EXPIRY_DAYS_MAX}.`}>
            <Input type="number" min={1} max={EXPIRY_DAYS_MAX} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
          {error && <div role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        </div>
      )}
    </Sheet>
  );
}

// ---------------- candidates & results ----------------

export function CandidatesTab({ campaignId }: { campaignId: string }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AiInterviewLinkStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const filters = { search: q, status, page };
  useEffect(() => setPage(1), [q, status]);

  const { data, isFetching } = useQuery({
    queryKey: qk.aiInterviews.candidates(campaignId, filters),
    queryFn: () => api.aiInterviewCandidates(campaignId, { ...filters, limit: 25 }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });

  const rows = data?.data.map((r) => ({ ...r, id: r.invitationId }));
  const reportPath = (r: AiInterviewCandidateResultRow) => `/org/ai-interviews/campaigns/${campaignId}/candidates/${r.invitationId}`;

  return (
    <DataTable
      loading={isFetching && !data}
      rows={rows}
      meta={data?.meta}
      onPage={setPage}
      toolbar={
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Select value={status} onChange={(e) => setStatus(e.target.value as AiInterviewLinkStatus | '')} className="w-44" aria-label="Link status">
            <option value="">All link statuses</option>
            {LINK_STATUSES.filter((s) => s !== 'UNCLAIMED').map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <Input placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} className="lg:w-72" />
        </div>
      }
      empty={<EmptyState icon={Users} title="No candidates yet" text="Candidates appear here once they open and claim an interview link." />}
      columns={[
        {
          key: 'cand',
          header: 'Candidate',
          cell: (r) => (
            <div>
              <p className="font-medium text-slate-800">{r.candidate?.name ?? 'Unknown candidate'}</p>
              {r.candidate?.email && <p className="text-xs text-slate-500">{r.candidate.email}</p>}
            </div>
          ),
        },
        { key: 'link', header: 'Link status', cell: (r) => <LinkStatusBadge status={r.linkStatus} /> },
        { key: 'interview', header: 'Interview', cell: (r) => <InterviewStatusBadge status={r.interviewStatus} /> },
        { key: 'completed', header: 'Completed', hideOnMobile: true, cell: (r) => fmtDateTime(r.completedAt) },
        { key: 'score', header: 'AI score', cell: (r) => <ScoreCell score={r.overallScore} assessment={r.assessmentStatus} interview={r.interviewStatus} /> },
        {
          key: 'report',
          header: '',
          className: 'text-right',
          cell: (r) =>
            r.hasReport ? (
              <Link to={reportPath(r)} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
                <FileText className="h-3.5 w-3.5" />
                View full report
              </Link>
            ) : null,
        },
      ]}
    />
  );
}
