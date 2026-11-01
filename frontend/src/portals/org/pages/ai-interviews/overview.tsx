// ============================================================
// Organisation portal — AI interviews overview: totals across every
// campaign plus the most recent campaigns.
// ============================================================

import { useQuery } from '@tanstack/react-query';
import { Bot, CheckCircle2, ClipboardCheck, Link2, Plus, UserCheck, Layers } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../../lib/api';
import { fmtNum, fmtRelative } from '../../lib/format';
import { qk, STALE } from '../../lib/queryKeys';
import { Button, Card, CardHeader, EmptyState, KpiCard, PageHeader, PageSkeleton, PermissionGate, StatusBadge } from '../../ui/ui';
import { SourceBadge, fmtDuration } from './shared';

export function AiInterviewsOverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: qk.aiInterviews.overview,
    queryFn: () => api.aiInterviewOverview(),
    staleTime: STALE.list,
  });

  const createButton = (
    <PermissionGate perm="interviews.schedule">
      <Link to="/org/ai-interviews/new">
        <Button icon={Plus}>Create AI interview</Button>
      </Link>
    </PermissionGate>
  );

  if (isLoading) return <PageSkeleton />;

  const t = data?.totals;
  const recent = data?.recentCampaigns ?? [];

  return (
    <>
      <PageHeader
        title="AI Interviews"
        subtitle="Generate shareable AI interview links from a job description and review every candidate's results."
        actions={
          <>
            <Link to="/org/ai-interviews/campaigns">
              <Button variant="secondary">All campaigns</Button>
            </Link>
            {createButton}
          </>
        }
      />
      {error && <div className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage(error, 'Could not load AI interview totals.')}</div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Campaigns" value={fmtNum(t?.campaigns)} hint={t ? `${fmtNum(t.activeCampaigns)} active` : undefined} icon={Layers} to="/org/ai-interviews/campaigns" />
        <KpiCard label="Links generated" value={fmtNum(t?.links)} icon={Link2} tone="sky" />
        <KpiCard label="Claimed links" value={fmtNum(t?.claimedLinks)} icon={UserCheck} tone="violet" />
        <KpiCard label="Completed interviews" value={fmtNum(t?.completedInterviews)} icon={CheckCircle2} tone="emerald" />
        <KpiCard label="Assessed interviews" value={fmtNum(t?.assessedInterviews)} icon={ClipboardCheck} tone="amber" />
      </div>

      <Card>
        <CardHeader
          title="Recent campaigns"
          action={
            <Link to="/org/ai-interviews/campaigns" className="text-xs font-medium text-indigo-600 hover:underline">
              View all
            </Link>
          }
        />
        {recent.length ? (
          <ul className="divide-y divide-slate-100">
            {recent.map((c) => (
              <li key={c.id}>
                <Link to={`/org/ai-interviews/campaigns/${c.id}`} className="flex flex-col gap-2 px-5 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{c.title}</p>
                    <p className="text-xs text-slate-500">
                      {fmtDuration(c.selectedDurationSeconds)} · created {fmtRelative(c.createdAt)}
                      {c.createdBy ? ` by ${c.createdBy.name}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{fmtNum(c.counts.links)} links</span>
                    <span>· {fmtNum(c.counts.interviewsCompleted)} completed</span>
                    <span>· {fmtNum(c.counts.assessed)} assessed</span>
                    <SourceBadge source={c.source} />
                    <StatusBadge status={c.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bot} title="No AI interview campaigns yet" text="Paste a job description to generate unique interview links — no job posting needed." action={createButton} />
        )}
      </Card>
    </>
  );
}
