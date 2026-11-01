// ============================================================
// Organisation portal — AI interview campaigns list (search, status
// and source filters, server pagination).
// ============================================================

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Bot, Plus } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AiInterviewCampaignSummary, api } from '../../lib/api';
import { fmtNum, fmtRelative, useDebounced } from '../../lib/format';
import { qk, STALE } from '../../lib/queryKeys';
import { DataTable } from '../../ui/DataTable';
import { Button, EmptyState, FilterChips, Input, PageHeader, PermissionGate, Select, StatusBadge } from '../../ui/ui';
import { SourceBadge, fmtDuration } from './shared';

type SourceFilter = '' | 'STANDALONE' | 'JOB';

/** Links bound to a candidate, whatever happened next (claimed, accepted or declined). */
export const claimedCount = (c: AiInterviewCampaignSummary['counts']) => c.claimed + c.accepted + c.declined;

export function AiInterviewCampaignsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState<SourceFilter>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const filters = { search: q, status, source, page };
  useEffect(() => setPage(1), [q, status, source]);

  const { data, isFetching } = useQuery({
    queryKey: qk.aiInterviews.campaigns(filters),
    queryFn: () => api.aiInterviewCampaigns({ ...filters, limit: 20 }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });

  return (
    <>
      <PageHeader
        back={{ to: '/org/ai-interviews', label: 'AI Interviews' }}
        title="AI interview campaigns"
        subtitle="Every set of interview links your organisation has generated."
        actions={
          <PermissionGate perm="interviews.schedule">
            <Link to="/org/ai-interviews/new">
              <Button icon={Plus}>Create AI interview</Button>
            </Link>
          </PermissionGate>
        }
      />
      <DataTable
        loading={isFetching && !data}
        rows={data?.data}
        meta={data?.meta}
        onPage={setPage}
        onRowClick={(c) => navigate(`/org/ai-interviews/campaigns/${c.id}`)}
        toolbar={
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36" aria-label="Status">
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="CLOSED">Closed</option>
              </Select>
              <FilterChips<SourceFilter>
                value={source}
                onChange={setSource}
                options={[
                  { value: '', label: 'All sources' },
                  { value: 'STANDALONE', label: 'Standalone' },
                  { value: 'JOB', label: 'Job-linked' },
                ]}
              />
            </div>
            <Input placeholder="Search campaigns" value={search} onChange={(e) => setSearch(e.target.value)} className="lg:w-72" />
          </div>
        }
        empty={<EmptyState icon={Bot} title="No campaigns found" text="Create an AI interview to generate shareable interview links." />}
        columns={[
          {
            key: 'title',
            header: 'Campaign',
            cell: (c) => (
              <div>
                <p className="font-medium text-slate-800">{c.title}</p>
                <p className="text-xs text-slate-500">
                  {fmtRelative(c.createdAt)}
                  {c.createdBy ? ` · ${c.createdBy.name}` : ''}
                </p>
              </div>
            ),
          },
          { key: 'source', header: 'Source', cell: (c) => <SourceBadge source={c.source} /> },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
          { key: 'duration', header: 'Duration', hideOnMobile: true, cell: (c) => fmtDuration(c.selectedDurationSeconds) },
          { key: 'links', header: 'Links', cell: (c) => fmtNum(c.counts.links) },
          {
            key: 'claimed',
            header: 'Claimed',
            hideOnMobile: true,
            cell: (c) => <span title="Links bound to a candidate (claimed, accepted or declined)">{fmtNum(claimedCount(c.counts))}</span>,
          },
          { key: 'completed', header: 'Completed', cell: (c) => fmtNum(c.counts.interviewsCompleted) },
          { key: 'assessed', header: 'Assessed', hideOnMobile: true, cell: (c) => fmtNum(c.counts.assessed) },
        ]}
      />
    </>
  );
}
