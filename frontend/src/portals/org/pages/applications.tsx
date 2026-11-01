// ============================================================
// Organisation portal — applications list (with bulk move/reject and
// 5-second undo) and application detail (stage moves, history,
// interviews, offers, notes, AI match).
// ============================================================

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  Loader2,
  MoreVertical,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, errorMessage, Stage } from '../lib/api';
import { fmtDateTime, fmtRelative, label, useDebounced } from '../lib/format';
import { qk, STALE } from '../lib/queryKeys';
import { usePermissions } from '../lib/session';
import { toast } from '../ui/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  PageSkeleton,
  Select,
  Textarea,
  TokenButton,
} from '../ui/ui';
import { MatchExplanationView } from './candidates';
import { ScheduleInterviewSheet } from './interviews';
import { CreateOfferSheet } from './offers';

const STAGES: Stage[] = [
  'APPLIED',
  'SCREENING',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFER',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
];

export function PastelStageBadge({ stage }: { stage: Stage }) {
  const styles: Record<Stage, string> = {
    APPLIED: 'bg-blue-50 text-blue-700 border-blue-200',
    SCREENING: 'bg-purple-50 text-purple-700 border-purple-200',
    SHORTLISTED: 'bg-teal-50 text-teal-700 border-teal-200',
    INTERVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
    OFFER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    HIRED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
    WITHDRAWN: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[stage] || 'bg-slate-50 text-slate-700 border-slate-200'
      }`}
    >
      {label(stage)}
    </span>
  );
}

interface AppRow {
  id: string;
  stage: Stage;
  matchScore: number | null;
  candidate: { id: string; name: string; headline: string | null };
  job: { id: string; title: string };
  assignedTo: { id: string; name: string } | null;
  updatedAt: string;
}

export function ApplicationsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const [params] = useSearchParams();
  const [stage, setStage] = useState(params.get('stage') ?? '');
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTo, setBulkTo] = useState<Stage | ''>('');
  const [reason, setReason] = useState('');
  const q = useDebounced(search);
  const filters = { stage, search: q, page, assignedToId: mine ? 'me' : undefined };

  useEffect(() => setPage(1), [stage, q, mine]);

  const { data, isFetching } = useQuery({
    queryKey: qk.applications.list(filters),
    queryFn: () => api.page<AppRow>('/org/applications', { ...filters, limit: 25 }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });

  const bulk = useMutation({
    mutationFn: (v: { ids: string[]; toStage: Stage; reason?: string }) =>
      api.post<{ moved: string[]; failed: { id: string; reason: string }[] }>('/org/applications/bulk-move', v),
    onSuccess: (res, v) => {
      const previous = new Map((data?.data ?? []).map((a) => [a.id, a.stage]));
      qc.invalidateQueries({ queryKey: qk.applications.all });
      qc.invalidateQueries({ queryKey: qk.pipeline.all });
      setSelected(new Set());
      setBulkTo('');
      setReason('');
      if (res.failed.length) toast.error(`${res.failed.length} could not be moved: ${res.failed[0].reason}`);
      if (res.moved.length) {
        toast.success(`Moved ${res.moved.length} to ${label(v.toStage)}`, {
          label: 'Undo',
          onClick: () => {
            const groups = new Map<Stage, string[]>();
            res.moved.forEach((id) => {
              const from = previous.get(id);
              if (from) groups.set(from, [...(groups.get(from) ?? []), id]);
            });
            Promise.all(
              [...groups.entries()].map(([toStage, ids]) =>
                api.post('/org/applications/bulk-move', { ids, toStage, reason: 'Undo' }),
              ),
            )
              .then(() => toast.info('Reverted'))
              .catch((e) => toast.error(errorMessage(e)))
              .finally(() => qc.invalidateQueries({ queryKey: qk.applications.all }));
          },
        });
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const allIds = useMemo(() => (data?.data ?? []).map((a) => a.id), [data?.data]);
  const isAllSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(allIds));
    }
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  return (
    <div className="w-full">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Applications</h1>
        <p className="mt-0.5 text-sm text-[#64748B]">
          {can('applications.read.all')
            ? 'Review and manage all candidate applications across your organisation.'
            : 'Applications on your assigned job openings.'}
        </p>
      </div>

      {/* Bulk actions bar */}
      {selected.size > 0 && can('ats.bulk') && (
        <div className="sticky top-0 z-20 mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-sm shadow-sm animate-in fade-in duration-150">
          <span className="font-semibold text-[#E8630A]">{selected.size} selected</span>
          <Select
            value={bulkTo}
            onChange={(e) => setBulkTo(e.target.value as Stage)}
            className="w-44 text-xs font-medium"
          >
            <option value="">Move to…</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            disabled={!bulkTo}
            loading={bulk.isPending}
            onClick={() => bulkTo !== 'REJECTED' && bulk.mutate({ ids: [...selected], toStage: bulkTo as Stage })}
          >
            Apply
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {/* Pale Peach Filter Toolbar */}
      <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-4 mb-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Stage Dropdown */}
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
            aria-label="Filter by stage"
          >
            <option value="">All stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>

          {/* Assigned to me Checkbox */}
          <label className="flex items-center gap-2 text-xs font-medium text-[#334155] cursor-pointer select-none bg-white px-3 py-2 rounded-xl border border-[#CBD5E1] hover:border-[#94A3B8] transition">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => setMine(e.target.checked)}
              className="rounded text-[#E8630A] focus:ring-[#E8630A] border-slate-300 h-4 w-4"
            />
            <span>Assigned to me</span>
          </label>
        </div>

        {/* Search Input */}
        <div className="relative md:w-72">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
          <input
            type="text"
            placeholder="Search candidate or job"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Applications List Rows */}
      {isFetching && !data ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="bg-white rounded-xl border border-[#E5DFD7] p-4 shadow-xs animate-pulse flex items-center justify-between"
            >
              <div className="flex items-center gap-3 w-1/3">
                <div className="h-9 w-9 rounded-full bg-slate-100" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-24 rounded bg-slate-100" />
                  <div className="h-3 w-32 rounded bg-slate-100" />
                </div>
              </div>
              <div className="h-4 w-28 rounded bg-slate-100 hidden md:block" />
              <div className="h-5 w-20 rounded-full bg-slate-100" />
              <div className="h-4 w-12 rounded bg-slate-100" />
              <div className="h-4 w-16 rounded bg-slate-100 hidden sm:block" />
            </div>
          ))}
        </div>
      ) : (data?.data ?? []).length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5DFD7] p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-full bg-[#FFF7ED] text-[#E8630A] flex items-center justify-center mb-4">
            <ClipboardList className="h-6 w-6 stroke-[1.75]" />
          </div>
          <h3 className="text-base font-semibold text-[#0F172A]">No applications found</h3>
          <p className="text-sm text-[#64748B] mt-1 max-w-sm mx-auto">
            {search || stage || mine
              ? 'No applications match your active filters. Try clearing filters.'
              : 'Add candidates to published job openings to build a recruitment pipeline.'}
          </p>
          {(search || stage || mine) && (
            <button
              onClick={() => {
                setSearch('');
                setStage('');
                setMine(false);
              }}
              className="mt-4 text-xs font-semibold text-[#E8630A] hover:underline"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Table Header Row (Desktop) */}
          <div className="hidden lg:grid grid-cols-12 gap-3 px-5 py-2 text-[11px] font-bold text-[#64748B] uppercase tracking-wider select-none">
            <div className="col-span-1 flex items-center">
              {can('ats.bulk') && (
                <input
                  type="checkbox"
                  aria-label="Select all applications"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="rounded text-[#E8630A] focus:ring-[#E8630A] border-slate-300 h-4 w-4"
                />
              )}
            </div>
            <div className="col-span-4">Candidate</div>
            <div className="col-span-2">Job</div>
            <div className="col-span-2">Stage</div>
            <div className="col-span-1">Match</div>
            <div className="col-span-1">Assigned</div>
            <div className="col-span-1 text-right">Updated</div>
          </div>

          {/* Separate Compact White Rounded Rows */}
          {(data?.data ?? []).map((a) => {
            const isSelected = selected.has(a.id);
            const initials =
              a.candidate.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() || 'C';

            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/org/applications/${a.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') navigate(`/org/applications/${a.id}`);
                }}
                className={`bg-white rounded-xl border ${
                  isSelected ? 'border-[#FDBA74] bg-[#FFFBF7]' : 'border-[#E5DFD7]'
                } p-3 sm:px-5 shadow-xs hover:border-[#CBD5E1] hover:shadow-sm transition-all cursor-pointer flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:items-center group`}
              >
                {/* Checkbox */}
                <div className="col-span-1 flex items-center" onClick={(e) => e.stopPropagation()}>
                  {can('ats.bulk') && (
                    <input
                      type="checkbox"
                      aria-label={`Select application for ${a.candidate.name}`}
                      checked={isSelected}
                      onClick={(e) => toggleSelectOne(a.id, e)}
                      onChange={() => {}}
                      className="rounded text-[#E8630A] focus:ring-[#E8630A] border-slate-300 h-4 w-4 cursor-pointer"
                    />
                  )}
                </div>

                {/* Candidate Info with Initials Avatar */}
                <div className="col-span-4 flex items-center gap-3 min-w-0">
                  <div
                    className="h-9 w-9 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#E8630A] flex items-center justify-center text-xs font-bold shrink-0"
                    aria-hidden="true"
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0F172A] group-hover:text-[#E8630A] transition-colors truncate">
                      {a.candidate.name}
                    </p>
                    <p className="text-xs text-[#64748B] truncate">
                      {a.candidate.headline || 'No headline provided'}
                    </p>
                  </div>
                </div>

                {/* Job Title */}
                <div className="col-span-2 min-w-0">
                  <span className="lg:hidden text-[11px] font-semibold text-[#94A3B8] uppercase block">Job: </span>
                  <p className="text-xs font-medium text-[#334155] truncate">{a.job.title}</p>
                </div>

                {/* Stage Badge (Pastel Badge) */}
                <div className="col-span-2">
                  <span className="lg:hidden text-[11px] font-semibold text-[#94A3B8] uppercase block mb-1">
                    Stage:{' '}
                  </span>
                  <PastelStageBadge stage={a.stage} />
                </div>

                {/* Match Score */}
                <div className="col-span-1">
                  <span className="lg:hidden text-[11px] font-semibold text-[#94A3B8] uppercase block">Match: </span>
                  {a.matchScore != null ? (
                    <span className="text-xs font-semibold text-emerald-700">{a.matchScore}%</span>
                  ) : (
                    <span className="text-xs text-[#94A3B8]">—</span>
                  )}
                </div>

                {/* Assigned Recruiter */}
                <div className="col-span-1 min-w-0">
                  <span className="lg:hidden text-[11px] font-semibold text-[#94A3B8] uppercase block">
                    Assigned:{' '}
                  </span>
                  <p className="text-xs text-[#475569] truncate">{a.assignedTo?.name ?? '—'}</p>
                </div>

                {/* Updated Timestamp */}
                <div className="col-span-1 lg:text-right">
                  <span className="text-xs text-[#94A3B8]">{fmtRelative(a.updatedAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {data?.meta && data.meta.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between border-t border-[#F1ECE6] pt-4 text-xs text-[#64748B]">
          <span>
            Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total} applications)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-[#CBD5E1] bg-white text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(data.meta.totalPages, p + 1))}
              disabled={page >= data.meta.totalPages}
              className="p-1.5 rounded-lg border border-[#CBD5E1] bg-white text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Reject dialog for bulk rejection */}
      <ConfirmDialog
        open={bulkTo === 'REJECTED'}
        title={`Reject ${selected.size} applications?`}
        message="Add a reason — it is stored on each application record."
        tone="danger"
        confirmLabel="Reject"
        loading={bulk.isPending}
        onClose={() => setBulkTo('')}
        onConfirm={() =>
          bulk.mutate({ ids: [...selected], toStage: 'REJECTED', reason: reason.trim() || undefined })
        }
      >
        <Textarea className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </div>
  );
}

// ============================================================
// DETAIL PAGE (Match attachment 3)
// ============================================================

interface AppDetail {
  id: string;
  stage: Stage;
  rejectReason: string | null;
  matchScore: number | null;
  match: { score: number; explanation: any; at: string } | null;
  candidate: {
    id: string;
    name: string;
    headline: string | null;
    skills: string[];
    experienceYears: number | null;
    location: string | null;
    resumeUrl?: string | null;
    resumeText?: string | null;
    education?: string | null;
    noticePeriod?: string | null;
  };
  job: { id: string; title: string; status: string; requiredSkills: string[] };
  assignedTo: { id: string; name: string } | null;
  allowedMoves: Stage[];
  rejectReasonRequired: boolean;
  history: {
    id: string;
    fromStage: Stage | null;
    toStage: Stage;
    actor: string;
    reason: string | null;
    createdAt: string;
  }[];
  interviews: { id: string; title: string; scheduledAt: string; status: string; mode: string }[];
  offers: { id: string; title: string; status: string; salary: number; currency: string }[];
  notes: { id: string; body: string; author: string; createdAt: string }[];
}

export function ApplicationDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const key = qk.applications.detail(id);
  const { data: a, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api.get<AppDetail>(`/org/applications/${id}`),
    staleTime: STALE.detail,
  });

  const [to, setTo] = useState<Stage | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [offering, setOffering] = useState(false);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);
  const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);
  const [activeMenu, setActiveMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const { data: members } = useQuery({
    queryKey: qk.members.options,
    queryFn: () => api.get<{ id: string; name: string }[]>('/org/members/options'),
    enabled: can('applications.assign'),
    staleTime: STALE.reference,
  });

  const { data: aiInterviewReport } = useQuery({
    queryKey: ['org', 'applications', id, 'ai-interview-report'],
    queryFn: () => api.get<any>(`/org/applications/${id}/ai-interview/assessment`),
    enabled: !!id && (can('interviews.read') || can('applications.read.all') || can('applications.read.assigned')),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.status === 'COMPLETED' || query.state.data?.status === 'FAILED' ? false : 8000,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: qk.applications.all });
    qc.invalidateQueries({ queryKey: qk.pipeline.all });
  };

  const move = useMutation({
    mutationFn: (v: { toStage: Stage; reason?: string }) => api.post(`/org/applications/${id}/move`, v),
    onMutate: async (v) => {
      const prev = qc.getQueryData<AppDetail>(key);
      if (prev) qc.setQueryData(key, { ...prev, stage: v.toStage, allowedMoves: [] });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: (_r, v) => toast.success(`Moved to ${label(v.toStage)}`),
    onSettled: () => {
      setTo(null);
      setReason('');
      invalidate();
    },
  });

  const assign = useMutation({
    mutationFn: (userId: string) => api.patch(`/org/applications/${id}/assign`, { userId }),
    onSuccess: () => {
      toast.success('Assigned');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const match = useMutation({
    mutationFn: () => api.post(`/org/ai/match/${id}`),
    onSuccess: () => {
      toast.success('Match score updated');
      invalidate();
      qc.invalidateQueries({ queryKey: qk.tokens.all });
      qc.invalidateQueries({ queryKey: qk.me });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const addNote = useMutation({
    mutationFn: () => api.post(`/org/candidates/${a!.candidate.id}/notes`, { body: note, applicationId: id }),
    onSuccess: () => {
      setNote('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading || !a) return <PageSkeleton />;

  const needsReason = (s: Stage) => s === 'REJECTED' && a.rejectReasonRequired;
  const initials =
    a.candidate.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'C';

  const resumeFileName = a.candidate.resumeUrl
    ? a.candidate.resumeUrl.split('/').pop() || `${a.candidate.name.replace(/\s+/g, '_')}_Resume.pdf`
    : `${a.candidate.name.replace(/\s+/g, '_')}_Resume.pdf`;

  return (
    <div className="w-full">
      {/* Back to applications link */}
      <div className="mb-4">
        <Link
          to="/org/applications"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#E8630A] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to applications</span>
        </Link>
      </div>

      {/* Candidate Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#F1ECE6]">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className="h-14 w-14 rounded-full bg-[#FFF7ED] border-2 border-[#FED7AA] text-[#E8630A] flex items-center justify-center text-lg font-bold shrink-0 shadow-xs"
            aria-hidden="true"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">{a.candidate.name}</h1>
              <PastelStageBadge stage={a.stage} />
            </div>
            <p className="text-sm font-medium text-[#64748B] mt-0.5 truncate">
              {a.job.title}
              {a.candidate.headline ? ` · ${a.candidate.headline}` : ''}
            </p>
          </div>
        </div>

        {/* Overflow Action Menu */}
        <div className="relative self-end sm:self-center" ref={menuRef}>
          <button
            type="button"
            onClick={() => setActiveMenu(!activeMenu)}
            aria-label="More application actions"
            className="p-2 rounded-xl border border-[#CBD5E1] bg-white text-slate-600 hover:text-slate-800 hover:bg-slate-50 transition"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {activeMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg z-20 text-xs font-medium">
              {can('interviews.schedule') && ['SHORTLISTED', 'INTERVIEW'].includes(a.stage) && (
                <button
                  onClick={() => {
                    setActiveMenu(false);
                    setScheduling(true);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition"
                >
                  <CalendarPlus className="h-4 w-4 text-[#E8630A]" />
                  <span>Schedule interview</span>
                </button>
              )}
              {can('offers.create') && ['INTERVIEW', 'OFFER'].includes(a.stage) && (
                <button
                  onClick={() => {
                    setActiveMenu(false);
                    setOffering(true);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition"
                >
                  <FilePlus2 className="h-4 w-4 text-[#E8630A]" />
                  <span>Create offer</span>
                </button>
              )}
              <Link
                to={`/org/candidates/${a.candidate.id}`}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition"
              >
                <ExternalLink className="h-4 w-4 text-slate-400" />
                <span>View full candidate profile</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Four-Field Summary Bar (Text-only without decorative icons) */}
      <div className="bg-white rounded-2xl border border-[#E5DFD7] p-4 sm:p-5 shadow-sm grid grid-cols-2 sm:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[#F1ECE6] my-6">
        <div className="flex flex-col">
          <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">Experience</span>
          <span className="text-sm font-bold text-[#0F172A] mt-1">
            {a.candidate.experienceYears ? `${a.candidate.experienceYears} years` : 'Not available'}
          </span>
        </div>
        <div className="flex flex-col sm:pl-4 pt-3 sm:pt-0">
          <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">Location</span>
          <span className="text-sm font-bold text-[#0F172A] mt-1 truncate">
            {a.candidate.location || 'Not available'}
          </span>
        </div>
        <div className="flex flex-col sm:pl-4 pt-3 sm:pt-0">
          <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">Education</span>
          <span className="text-sm font-bold text-[#0F172A] mt-1 truncate">
            {a.candidate.education || 'Not available'}
          </span>
        </div>
        <div className="flex flex-col sm:pl-4 pt-3 sm:pt-0">
          <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">Notice period</span>
          <span className="text-sm font-bold text-[#0F172A] mt-1 truncate">
            {a.candidate.noticePeriod || 'Not available'}
          </span>
        </div>
      </div>

      {a.rejectReason && (
        <div className="mb-6 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
          <b>Rejected:</b> {a.rejectReason}
        </div>
      )}

      {/* Two-Column Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Left Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Exactly ONE "Move to" section */}
          {can('ats.move') && (
            <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#0F172A] mb-3">Move to</h2>
              {a.allowedMoves.length > 0 ? (
                <div className="flex flex-wrap gap-2.5">
                  {a.allowedMoves.map((s) => (
                    <button
                      key={s}
                      disabled={move.isPending}
                      onClick={() => (needsReason(s) ? setTo(s) : move.mutate({ toStage: s }))}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all shadow-xs disabled:opacity-60 disabled:cursor-not-allowed ${
                        s === 'REJECTED'
                          ? 'border border-rose-200 text-rose-700 bg-rose-50/50 hover:bg-rose-100'
                          : 'border border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#E8630A] hover:text-[#E8630A] hover:bg-[#FFF7ED]'
                      }`}
                    >
                      {label(s)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  No further stage transitions available for current status ({label(a.stage)}).
                </p>
              )}
            </div>
          )}

          {/* AI Match Card */}
          <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1ECE6]">
              <h2 className="text-sm font-bold text-[#0F172A]">AI Match</h2>
              {a.matchScore != null && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {a.matchScore}% Match
                </span>
              )}
            </div>
            <div className="pt-3">
              {a.match ? (
                <div className="space-y-3">
                  <div className="text-xs text-slate-700">
                    <MatchExplanationView match={a.match} />
                  </div>
                  <button
                    onClick={() => setIsMatchModalOpen(true)}
                    className="text-xs font-semibold text-[#E8630A] hover:underline"
                  >
                    View match details
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">No AI match run yet.</p>
                  {can('ai.use') && (
                    <TokenButton
                      size="sm"
                      variant="secondary"
                      icon={Sparkles}
                      cost={5}
                      loading={match.isPending}
                      onConfirm={() => match.mutate()}
                    >
                      Run AI match
                    </TokenButton>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Resume Card */}
          <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
            <h2 className="text-sm font-bold text-[#0F172A] mb-3">Resume</h2>
            <div className="flex items-center justify-between gap-4 p-3.5 bg-[#FAF8F5] rounded-xl border border-[#E5DFD7]">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-8 w-8 text-[#E8630A] stroke-[1.5] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0F172A] truncate">{resumeFileName}</p>
                  <p className="text-[11px] text-[#64748B]">PDF document · Uploaded with application</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsResumeModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#E8630A] text-xs font-semibold shadow-2xs transition-colors shrink-0"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>View</span>
              </button>
            </div>
          </div>

          {/* AI Interview Report Card (Preserved for compatibility) */}
          {aiInterviewReport && (
            <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-800">AI Interview Analysis</h2>
                  <p className="mt-1 text-xs text-slate-500">Recruiter-invited interview · authorized for this application</p>
                </div>
                <Badge
                  tone={
                    aiInterviewReport.status === 'COMPLETED'
                      ? 'green'
                      : aiInterviewReport.status === 'FAILED'
                      ? 'red'
                      : 'amber'
                  }
                >
                  {label(aiInterviewReport.status)}
                </Badge>
              </div>
              {aiInterviewReport.status === 'COMPLETED' ? (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-slate-700">{aiInterviewReport.summary}</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge tone="indigo">Overall {aiInterviewReport.overallScore}/100</Badge>
                    {aiInterviewReport.strengths?.slice(0, 3).map((item: string) => (
                      <Badge key={item} tone="green">
                        {item}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  The recruiter analysis will appear here after all answer transcripts are ready.
                </p>
              )}
            </div>
          )}

          {/* Assigned Recruiter Card */}
          {can('applications.assign') && (
            <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
              <h2 className="text-xs font-semibold text-[#64748B] mb-2">Assigned recruiter</h2>
              <Select
                value={a.assignedTo?.id ?? ''}
                onChange={(e) => e.target.value && assign.mutate(e.target.value)}
                className="w-full text-xs font-medium"
              >
                <option value="">Unassigned</option>
                {members?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Application Notes Card */}
          <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm">
            <h2 className="text-sm font-bold text-[#0F172A] mb-3">Notes on this application</h2>
            {can('candidates.notes.write') && (
              <div className="mb-4 flex gap-2">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a recruiter note…"
                  className="flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A]"
                />
                <Button
                  size="sm"
                  disabled={!note.trim()}
                  loading={addNote.isPending}
                  onClick={() => addNote.mutate()}
                >
                  Add
                </Button>
              </div>
            )}
            {a.notes.length ? (
              <ul className="space-y-2">
                {a.notes.map((n) => (
                  <li key={n.id} className="rounded-xl bg-[#FAF8F5] border border-[#F1ECE6] p-3 text-xs text-slate-700">
                    <p className="font-normal">{n.body}</p>
                    <span className="block text-[11px] text-[#94A3B8] mt-1">
                      {n.author} · {fmtRelative(n.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#94A3B8]">No notes added yet.</p>
            )}
          </div>
        </div>

        {/* Right Activity Timeline Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5DFD7] p-5 sm:p-6 shadow-sm">
            <h2 className="text-sm font-bold text-[#0F172A] mb-4">Activity timeline</h2>
            {a.history.length ? (
              <ol className="relative space-y-4">
                {a.history
                  .slice()
                  .reverse()
                  .map((h, idx, arr) => (
                    <li key={h.id} className="flex gap-3 relative">
                      {/* Pale orange marker */}
                      <span
                        className="mt-1 h-3 w-3 shrink-0 rounded-full bg-[#FDBA74] border-2 border-white ring-2 ring-[#FED7AA]"
                        aria-hidden="true"
                      />
                      {/* Connecting vertical line */}
                      {idx !== arr.length - 1 && (
                        <span
                          className="absolute left-[5px] top-4 w-0.5 bottom-[-16px] bg-[#FED7AA]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 pb-1">
                        <p className="text-xs font-semibold text-[#0F172A]">
                          {h.fromStage ? (
                            <>
                              {label(h.fromStage)} → <span className="text-[#E8630A]">{label(h.toStage)}</span>
                            </>
                          ) : (
                            <>
                              Added as <span className="text-[#E8630A]">{label(h.toStage)}</span>
                            </>
                          )}
                        </p>
                        <p className="text-[11px] text-[#64748B]">by {h.actor}</p>
                        {h.reason && (
                          <p className="mt-1 text-xs italic text-slate-600 bg-slate-50 rounded-lg p-2 border border-slate-100">
                            “{h.reason}”
                          </p>
                        )}
                        <p className="text-[11px] text-[#94A3B8] mt-0.5">{fmtRelative(h.createdAt)}</p>
                      </div>
                    </li>
                  ))}
              </ol>
            ) : (
              <p className="text-xs text-[#94A3B8]">No activity recorded yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Reject Reason Confirmation Modal */}
      <ConfirmDialog
        open={!!to}
        title="Reject this application?"
        message="A rejection reason is required and stays permanently in the application history."
        tone="danger"
        confirmLabel="Confirm rejection"
        loading={move.isPending}
        onClose={() => setTo(null)}
        onConfirm={() =>
          reason.trim()
            ? move.mutate({ toStage: to!, reason: reason.trim() })
            : toast.error('Please enter a rejection reason')
        }
      >
        <Textarea
          className="mt-3 text-xs"
          placeholder="Reason for rejection…"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmDialog>

      {/* Match Details Modal */}
      {isMatchModalOpen && a.match && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#E5DFD7] shadow-xl p-6 relative">
            <button
              onClick={() => setIsMatchModalOpen(false)}
              className="absolute right-4 top-4 p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="text-base font-bold text-[#0F172A] mb-3">AI Match Breakdown</h3>
            <div className="text-xs text-slate-700 space-y-3">
              <MatchExplanationView match={a.match} />
            </div>
          </div>
        </div>
      )}

      {/* Resume Viewer Modal */}
      {isResumeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-2xl max-h-[85vh] rounded-2xl border border-[#E5DFD7] shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-[#F1ECE6]">
              <div className="flex items-center gap-2.5">
                <FileText className="h-5 w-5 text-[#E8630A]" />
                <h3 className="text-sm font-bold text-[#0F172A]">{resumeFileName}</h3>
              </div>
              <button
                onClick={() => setIsResumeModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                aria-label="Close resume preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 bg-[#FAF8F5]">
              {a.candidate.resumeText ? (
                <div className="bg-white p-5 rounded-xl border border-[#E5DFD7] text-xs font-mono whitespace-pre-wrap text-slate-800 leading-relaxed shadow-xs">
                  {a.candidate.resumeText}
                </div>
              ) : (
                <div className="text-center py-12">
                  <p className="text-xs text-[#64748B]">Preview not available for this resume format.</p>
                </div>
              )}
            </div>
            <div className="p-4 border-t border-[#F1ECE6] flex justify-end gap-2 bg-white">
              <button
                type="button"
                onClick={() => setIsResumeModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#475569] hover:bg-slate-50 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {scheduling && (
        <ScheduleInterviewSheet
          applicationId={a.id}
          candidateName={a.candidate.name}
          onClose={() => setScheduling(false)}
        />
      )}
      {offering && (
        <CreateOfferSheet
          applicationId={a.id}
          defaultTitle={a.job.title}
          onClose={() => setOffering(false)}
        />
      )}
    </div>
  );
}
