// ============================================================
// Organisation portal — jobs: list, create/edit, detail with the
// lifecycle actions (token-aware publish), assignees and AI helpers.
// ============================================================

import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Copy, KanbanSquare, Loader2, Pencil, Plus, Search, Sparkles, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { api, errorMessage, JobStatus } from '../lib/api';
import { fmtDate, fmtRelative, fmtSalary, label, splitList, useDebounced } from '../lib/format';
import { qk, STALE } from '../lib/queryKeys';
import { usePermissions } from '../lib/session';
import { DataTable } from '../ui/DataTable';
import { toast } from '../ui/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  FilterChips,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Sheet,
  Stat,
  StatusBadge,
  Textarea,
  TokenButton,
} from '../ui/ui';
import { SkillSelector } from '../recruiter/SkillSelector';
import { LocationSelector } from '../recruiter/LocationSelector';

interface JobRow {
  id: string;
  title: string;
  status: JobStatus;
  department: string | null;
  location: string | null;
  workMode: string;
  employmentType: string;
  openings: number;
  applications: number;
  createdBy: string;
  publishedAt: string | null;
  updatedAt: string;
}

interface JobDetail {
  id: string;
  title: string;
  description: string;
  responsibilities: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  experienceMin: number | null;
  experienceMax: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  location: string | null;
  workMode: string;
  employmentType: string;
  education: string | null;
  industry: string | null;
  department: string | null;
  openings: number;
  deadline: string | null;
  screeningQuestions: string[];
  status: JobStatus;
  reviewNote: string | null;
  createdById: string;
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
  assignees: { id: string; name: string }[];
  stageCounts: Record<string, number>;
  approvalRequired: boolean;
  publishCost: number;
  alreadyCharged: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

// ---------------- list ----------------

export function JobsPage() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get('view') === 'approvals' ? 'IN_REVIEW' : params.get('status') ?? '');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const isDateRangeInvalid = !!(startDate && endDate && startDate > endDate);
  const filters = { status, search: q, startDate: isDateRangeInvalid ? '' : startDate, endDate: isDateRangeInvalid ? '' : endDate, page };
  const { data, isFetching } = useQuery({
    queryKey: qk.jobs.list(filters),
    queryFn: () => api.page<JobRow>('/org/jobs', { ...filters, limit: 20 }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });
  useEffect(() => setPage(1), [status, q, startDate, endDate]);

  return (
    <>
      <PageHeader
        title="Jobs"
        subtitle={can('jobs.read.all') ? 'Every job in your organisation.' : 'Jobs you created or were assigned to.'}
        actions={
          can('jobs.create') && (
            <Link to="/org/jobs/new">
              <Button icon={Plus} className="bg-[#F45B0B] hover:bg-[#d94e07] active:bg-[#bf4405] text-white border-[#F45B0B] shadow-sm px-4 py-2 rounded-lg font-medium">
                New job
              </Button>
            </Link>
          )
        }
      />
      <DataTable
        loading={isFetching && !data}
        rows={data?.data}
        meta={data?.meta}
        onPage={setPage}
        onRowClick={(j) => navigate(`/org/jobs/${j.id}`)}
        toolbar={
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <FilterChips
                value={status}
                onChange={setStatus}
                options={[
                  { value: '', label: 'All' },
                  { value: 'PUBLISHED', label: 'Active' },
                  { value: 'DRAFT', label: 'Drafts' },
                  { value: 'IN_REVIEW', label: 'In review' },
                  { value: 'PAUSED', label: 'Paused' },
                  { value: 'CLOSED', label: 'Closed' },
                  { value: 'ARCHIVED', label: 'Archived' },
                ]}
              />
              <div className="relative min-w-[240px] flex-1 lg:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search title, department, location"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Created:</span>
                <Input type="date" aria-label="Created from" title="Created from" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-36 text-xs h-9" />
                <span className="text-slate-400 text-xs">to</span>
                <Input type="date" aria-label="Created to" title="Created to" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-36 text-xs h-9" />
                {(startDate || endDate) && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                  >
                    Clear dates
                  </Button>
                )}
                {isDateRangeInvalid && (
                  <span className="text-xs text-rose-600">Start date cannot be after end date</span>
                )}
              </div>
            </div>
        }
        empty={
          <EmptyState
            icon={Briefcase}
            title="No jobs yet"
            text="Create a job, publish it, then add candidates to start your pipeline."
            action={can('jobs.create') && <Link to="/org/jobs/new"><Button icon={Plus}>Create a job</Button></Link>}
          />
        }
        columns={[
          {
            key: 'title',
            header: 'Job',
            cell: (j) => (
              <div>
                <p className="font-medium text-slate-800">{j.title}</p>
                <p className="text-xs text-slate-500">{[j.department, j.location, label(j.workMode)].filter(Boolean).join(' · ')}</p>
              </div>
            ),
          },
          { key: 'status', header: 'Status', cell: (j) => <StatusBadge status={j.status} /> },
          { key: 'apps', header: 'Applications', cell: (j) => j.applications },
          { key: 'owner', header: 'Owner', hideOnMobile: true, cell: (j) => j.createdBy },
          { key: 'updated', header: 'Updated', hideOnMobile: true, cell: (j) => fmtRelative(j.updatedAt) },
        ]}
      />
    </>
  );
}

// ---------------- create / edit ----------------

const jobSchema = z
  .object({
    title: z.string().trim().min(3, 'At least 3 characters').max(150),
    description: z.string().trim().min(20, 'Describe the role in at least 20 characters'),
    responsibilities: z.string().optional(),
    requiredSkills: z.string().optional(),
    preferredSkills: z.string().optional(),
    experienceMin: z.coerce.number().int().min(0).max(60).optional().or(z.literal('')),
    experienceMax: z.coerce.number().int().min(0).max(60).optional().or(z.literal('')),
    salaryMin: z.coerce.number().int().min(0).optional().or(z.literal('')),
    salaryMax: z.coerce.number().int().min(0).optional().or(z.literal('')),
    currency: z.string().length(3).default('INR'),
    location: z.string().optional(),
    workMode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']),
    employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP']),
    education: z.string().optional(),
    industry: z.string().optional(),
    department: z.string().optional(),
    openings: z.coerce.number().int().min(1).max(1000),
    deadline: z.string().optional(),
    screeningQuestions: z.string().optional(),
  })
  .refine((v) => v.experienceMin === '' || v.experienceMax === '' || v.experienceMin == null || v.experienceMax == null || v.experienceMin <= v.experienceMax, {
    path: ['experienceMax'],
    message: 'Must be ≥ minimum',
  })
  .refine((v) => v.salaryMin === '' || v.salaryMax === '' || v.salaryMin == null || v.salaryMax == null || v.salaryMin <= v.salaryMax, {
    path: ['salaryMax'],
    message: 'Must be ≥ minimum',
  });

type JobForm = z.infer<typeof jobSchema>;
const num = (v: unknown) => (v === '' || v == null || Number.isNaN(v) ? undefined : Number(v));

export function JobFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = !!id;
  const { data: job } = useQuery({ queryKey: qk.jobs.detail(id ?? 'new'), queryFn: () => api.get<JobDetail>(`/org/jobs/${id}`), enabled: editing });
  const { register, handleSubmit, reset, setValue, watch, formState } = useForm<JobForm>({
    resolver: zodResolver(jobSchema),
    defaultValues: { workMode: 'ONSITE', employmentType: 'FULL_TIME', openings: 1, currency: 'INR' },
  });

  const { data: notifPrefs } = useQuery({
    queryKey: qk.notifications.prefs,
    queryFn: () => api.get<{ types: string[]; muted: string[] }>('/org/notifications/preferences'),
  });
  const updateNotifPrefs = useMutation({
    mutationFn: (mutedTypes: string[]) => api.put<{ types: string[]; muted: string[] }>('/org/notifications/preferences', { mutedTypes }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications.prefs });
      toast.success('Notification preferences updated');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const aiGenerate = useMutation({
    mutationFn: async () => {
      const title = watch('title');
      if (!title || title.trim().length < 3) {
        throw new Error('Please enter a job title (at least 3 characters) first.');
      }
      return api.post<{ description: string; requiredSkills: string[]; preferredSkills: string[] }>(
        '/org/ai/generate-job-content',
        {
          title: title.trim(),
          description: watch('description') || undefined,
          requiredSkills: splitList(watch('requiredSkills') ?? ''),
        },
      );
    },
    onSuccess: (data) => {
      if (data.description) setValue('description', data.description, { shouldDirty: true, shouldValidate: true });
      if (data.requiredSkills?.length) setValue('requiredSkills', data.requiredSkills.join(', '), { shouldDirty: true });
      if (data.preferredSkills?.length) setValue('preferredSkills', data.preferredSkills.join(', '), { shouldDirty: true });
      qc.invalidateQueries({ queryKey: qk.tokens.all });
      qc.invalidateQueries({ queryKey: qk.me });
      toast.success('Generated job description and skills using AI');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  useEffect(() => {
    if (job)
      reset({
        ...job,
        responsibilities: job.responsibilities ?? '',
        requiredSkills: job.requiredSkills.join(', '),
        preferredSkills: job.preferredSkills.join(', '),
        screeningQuestions: job.screeningQuestions.join('\n'),
        experienceMin: job.experienceMin ?? '',
        experienceMax: job.experienceMax ?? '',
        salaryMin: job.salaryMin ?? '',
        salaryMax: job.salaryMax ?? '',
        location: job.location ?? '',
        education: job.education ?? '',
        industry: job.industry ?? '',
        department: job.department ?? '',
        deadline: job.deadline ? job.deadline.slice(0, 10) : '',
      } as JobForm);
  }, [job, reset]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (formState.isDirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [formState.isDirty]);

  const save = useMutation({
    mutationFn: (v: JobForm) => {
      const body = {
        ...v,
        requiredSkills: splitList(v.requiredSkills ?? ''),
        preferredSkills: splitList(v.preferredSkills ?? ''),
        screeningQuestions: (v.screeningQuestions ?? '').split('\n').map((s) => s.trim()).filter(Boolean),
        experienceMin: num(v.experienceMin),
        experienceMax: num(v.experienceMax),
        salaryMin: num(v.salaryMin),
        salaryMax: num(v.salaryMax),
        deadline: v.deadline ? new Date(v.deadline).toISOString() : undefined,
        location: v.location || undefined,
        education: v.education || undefined,
        industry: v.industry || undefined,
        department: v.department || undefined,
        responsibilities: v.responsibilities || undefined,
      };
      return editing ? api.patch<{ id: string }>(`/org/jobs/${id}`, body) : api.post<{ id: string }>('/org/jobs', body);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.jobs.all });
      toast.success(editing ? 'Job updated' : 'Draft job created');
      reset(undefined, { keepValues: true });
      navigate(`/org/jobs/${res.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (editing && !job) return <PageSkeleton />;
  const err = formState.errors;

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
      <PageHeader
        back={{ to: editing ? `/org/jobs/${id}` : '/org/jobs', label: editing ? 'Job' : 'Jobs' }}
        title={editing ? `Edit ${job.title}` : 'New job'}
        subtitle={editing ? undefined : 'Saved as a draft. Publishing happens from the job page.'}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-6 p-5 lg:col-span-1">
          <div>
            <h3 className="mb-4 text-lg font-semibold text-slate-800">Posting details</h3>
            <Field label="Job type">
              <Select {...register('employmentType')}>
                <option value="FULL_TIME">Permanent / Full time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERNSHIP">Internship</option>
                <option value="PART_TIME">Part time</option>
              </Select>
            </Field>
          </div>

          <div className="space-y-1">
            <span className="text-sm font-medium text-slate-700">Schedule job post</span>
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-500">
              Scheduled posting is currently unavailable. Jobs are created as drafts and published manually or via the approval workflow.
            </p>
          </div>

          <Field label="Expiry date">
            <Input type="date" {...register('deadline')} />
          </Field>

          <div className="space-y-3">
            <h3 className="text-lg font-semibold text-slate-800">Notify me for</h3>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 accent-[#F45B0B] text-[#F45B0B] focus:ring-[#F45B0B]"
                checked={!(notifPrefs?.muted ?? []).includes('application.assigned')}
                disabled={updateNotifPrefs.isPending}
                onChange={(e) => {
                  const currentMuted = notifPrefs?.muted ?? [];
                  const newMuted = e.target.checked
                    ? currentMuted.filter((t) => t !== 'application.assigned' && t !== 'application.stage')
                    : [...new Set([...currentMuted, 'application.assigned', 'application.stage'])];
                  updateNotifPrefs.mutate(newMuted);
                }}
              />
              Individual applications & stage moves
            </label>
            <p className="text-xs text-slate-400">Settings are saved directly to your member profile.</p>
          </div>
        </Card>

        <Card className="space-y-6 p-5 lg:col-span-2">
          <div>
            <h3 className="mb-4 text-lg font-semibold text-slate-800">Job details</h3>
            <Field label="Job title *" error={err.title?.message}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input {...register('title')} placeholder="Search job title" className="pl-9" />
              </div>
            </Field>
          </div>

          <div className="space-y-3">
            <span className="text-sm font-medium text-slate-700">Experience *</span>
            <div className="flex gap-2">
              <button
                type="button"
                className={`rounded-full border px-4 py-1.5 text-xs transition-colors ${
                  watch('experienceMin') === 0 && watch('experienceMax') === 0
                    ? 'border-[#F45B0B] bg-[#FFF2EB] font-medium text-[#F45B0B]'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
                onClick={() => {
                  setValue('experienceMin', 0, { shouldDirty: true, shouldValidate: true });
                  setValue('experienceMax', 0, { shouldDirty: true, shouldValidate: true });
                }}
              >
                Fresher only
              </button>
              <button
                type="button"
                className={`rounded-full border px-4 py-1.5 text-xs transition-colors ${
                  Number(watch('experienceMin')) >= 1
                    ? 'border-[#F45B0B] bg-[#FFF2EB] font-medium text-[#F45B0B]'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
                onClick={() => {
                  setValue('experienceMin', 1, { shouldDirty: true, shouldValidate: true });
                  if (!watch('experienceMax') || Number(watch('experienceMax')) < 1) {
                    setValue('experienceMax', 5, { shouldDirty: true, shouldValidate: true });
                  }
                }}
              >
                Experienced only
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Min experience (years) *" error={err.experienceMin?.message}>
              <Input type="number" min={0} {...register('experienceMin')} placeholder="Years" />
            </Field>
            <Field label="Max experience (years) *" error={err.experienceMax?.message}>
              <Input type="number" min={0} {...register('experienceMax')} placeholder="Years" />
            </Field>
          </div>

          <button
            type="button"
            disabled={aiGenerate.isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#FFF2EB] hover:bg-[#FDE2D2] active:bg-[#FCD2BC] border border-[#FDC5A7] text-[#F45B0B] font-medium py-2.5 px-4 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F45B0B]/30 disabled:opacity-50 disabled:cursor-not-allowed shadow-none"
            onClick={() => aiGenerate.mutate()}
          >
            {aiGenerate.isPending ? <Loader2 className="h-4 w-4 animate-spin text-[#F45B0B]" /> : <Sparkles className="h-4 w-4 text-[#F45B0B]" />}
            <span>Generate skills & job description by AI</span>
          </button>

          <Field label="Job description *" error={err.description?.message}>
            <Textarea rows={8} {...register('description')} placeholder="Outlines the roles and responsibilities the candidate will perform in this role" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Required skills" hint="Type or select from suggestions">
              <SkillSelector
                value={watch('requiredSkills') || ''}
                onChange={(val) => setValue('requiredSkills', val, { shouldDirty: true, shouldValidate: true })}
                placeholder="React, TypeScript"
              />
            </Field>
            <Field label="Preferred skills" hint="Type or select from suggestions">
              <SkillSelector
                value={watch('preferredSkills') || ''}
                onChange={(val) => setValue('preferredSkills', val, { shouldDirty: true, shouldValidate: true })}
                placeholder="GraphQL"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Location">
              <LocationSelector
                value={watch('location') || ''}
                locationsValue={watch('location') || ''}
                hideToggle={true}
                placeholder="Enter location"
                onChange={(loc, locs) => {
                  setValue('location', locs || loc, { shouldDirty: true, shouldValidate: true });
                }}
              />
            </Field>
            <Field label="Work mode">
              <Select {...register('workMode')}>
                <option value="ONSITE">On-site</option>
                <option value="HYBRID">Hybrid</option>
                <option value="REMOTE">Remote</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Min salary" error={err.salaryMin?.message}>
              <Input type="number" min={0} {...register('salaryMin')} />
            </Field>
            <Field label="Max salary" error={err.salaryMax?.message}>
              <Input type="number" min={0} {...register('salaryMax')} />
            </Field>
          </div>
        </Card>
      </div>

      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center justify-center rounded-lg bg-white border border-slate-300 px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 active:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F45B0B]/20"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={save.isPending}
          className="inline-flex items-center justify-center rounded-lg bg-[#F45B0B] hover:bg-[#d94e07] active:bg-[#bf4405] border border-[#F45B0B] px-5 py-2 text-sm font-medium text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F45B0B]/40 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          {editing ? 'Save changes' : 'Create draft'}
        </button>
      </div>
    </form>
  );
}

// ---------------- detail ----------------

const ACTION_LABEL: Record<string, string> = {
  submit: 'Submit for approval',
  publish: 'Publish',
  approve: 'Approve & publish',
  reject: 'Send back',
  pause: 'Pause',
  resume: 'Resume',
  close: 'Close',
  reopen: 'Reopen',
  archive: 'Archive',
};

function availableActions(job: JobDetail, can: (...k: string[]) => boolean): string[] {
  const a: string[] = [];
  const s = job.status;
  if (s === 'DRAFT') {
    if (job.approvalRequired && can('jobs.update')) a.push('submit');
    if (can('jobs.publish') && (!job.approvalRequired || can('jobs.approve'))) a.push('publish');
    if (can('jobs.archive')) a.push('archive');
  }
  if (s === 'IN_REVIEW' && can('jobs.approve')) a.push('approve', 'reject');
  if (s === 'PUBLISHED' && can('jobs.update')) a.push('pause', 'close');
  if (s === 'PAUSED') {
    if (can('jobs.publish')) a.push('resume');
    if (can('jobs.update')) a.push('close');
  }
  if (s === 'CLOSED') {
    if (can('jobs.publish')) a.push('reopen');
    if (can('jobs.archive')) a.push('archive');
  }
  return [...new Set(a)];
}

export function JobDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const { data: job, isLoading } = useQuery({ queryKey: qk.jobs.detail(id), queryFn: () => api.get<JobDetail>(`/org/jobs/${id}`), staleTime: STALE.detail });
  const [pending, setPending] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [aiResult, setAiResult] = useState<{ title: string; text: string } | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.jobs.all });
    qc.invalidateQueries({ queryKey: qk.tokens.all });
    qc.invalidateQueries({ queryKey: qk.me });
  };

  const act = useMutation({
    mutationFn: ({ action, note }: { action: string; note?: string }) => api.post(`/org/jobs/${id}/actions/${action}`, { note }),
    onSuccess: (_r, v) => {
      toast.success(`${ACTION_LABEL[v.action]} — done`);
      setPending(null);
      setNote('');
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const duplicate = useMutation({
    mutationFn: () => api.post<{ id: string }>(`/org/jobs/${id}/duplicate`),
    onSuccess: (r) => {
      toast.success('Draft copy created');
      qc.invalidateQueries({ queryKey: qk.jobs.all });
      navigate(`/org/jobs/${r.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const ai = useMutation({
    mutationFn: (kind: 'improve-jd' | 'interview-questions') =>
      api.post<{ suggestion?: string; questions?: string }>(`/org/ai/${kind}/${id}`).then((r) => ({ kind, r })),
    onSuccess: ({ kind, r }) => {
      setAiResult({ title: kind === 'improve-jd' ? 'Suggested description' : 'Suggested interview questions', text: r.suggestion ?? r.questions ?? '' });
      qc.invalidateQueries({ queryKey: qk.tokens.all });
      qc.invalidateQueries({ queryKey: qk.me });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading || !job) return <PageSkeleton />;
  const actions = availableActions(job, can);
  const isPublish = (a: string) => ['publish', 'approve'].includes(a);

  return (
    <>
      <PageHeader
        back={{ to: '/org/jobs', label: 'Jobs' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {job.title} <StatusBadge status={job.status} />
          </span>
        }
        subtitle={[job.department, job.location, label(job.workMode), label(job.employmentType)].filter(Boolean).join(' · ')}
        actions={
          <>
            {actions.map((a) =>
              isPublish(a) ? (
                <TokenButton key={a} cost={job.publishCost} alreadyPaid={job.alreadyCharged} loading={act.isPending && act.variables?.action === a} onConfirm={() => act.mutate({ action: a })}>
                  {ACTION_LABEL[a]}
                </TokenButton>
              ) : (
                <Button
                  key={a}
                  variant={a === 'archive' || a === 'close' ? 'secondary' : a === 'reject' ? 'secondary' : 'primary'}
                  loading={act.isPending && act.variables?.action === a}
                  onClick={() => (a === 'reject' || a === 'close' || a === 'archive' ? setPending(a) : act.mutate({ action: a }))}
                >
                  {ACTION_LABEL[a]}
                </Button>
              ),
            )}
            {can('jobs.update') && ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'PAUSED'].includes(job.status) && (
              <Link to={`/org/jobs/${id}/edit`}>
                <Button variant="secondary" icon={Pencil}>
                  Edit
                </Button>
              </Link>
            )}
            {can('jobs.create') && (
              <Button variant="ghost" icon={Copy} onClick={() => duplicate.mutate()} loading={duplicate.isPending}>
                Duplicate
              </Button>
            )}
          </>
        }
      />

      {job.reviewNote && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <b>Reviewer note:</b> {job.reviewNote}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Pipeline"
              action={
                can('applications.read.all', 'applications.read.assigned') && (
                  <Link to={`/org/jobs/${id}/pipeline`}>
                    <Button size="sm" icon={KanbanSquare}>
                      Open pipeline
                    </Button>
                  </Link>
                )
              }
            />
            <div className="grid grid-cols-3 gap-3 p-5 sm:grid-cols-4 lg:grid-cols-8">
              {Object.entries(job.stageCounts).map(([stage, count]) => (
                <div key={stage} className="rounded-lg bg-slate-50 px-2 py-2 text-center">
                  <p className="text-lg font-semibold text-slate-800">{count}</p>
                  <p className="text-[11px] text-slate-500">{label(stage)}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">Description</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{job.description}</p>
            {job.responsibilities && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">Responsibilities</h3>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{job.responsibilities}</p>
              </>
            )}
            {job.screeningQuestions.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">Screening questions</h3>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
                  {job.screeningQuestions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ol>
              </>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-5">
            <dl className="grid grid-cols-2 gap-4">
              <Stat label="Experience" value={job.experienceMin != null || job.experienceMax != null ? `${job.experienceMin ?? 0}–${job.experienceMax ?? '∞'} yrs` : '—'} />
              <Stat label="Salary" value={job.salaryMin || job.salaryMax ? `${fmtSalary(job.salaryMin, job.currency)} – ${fmtSalary(job.salaryMax, job.currency)}` : '—'} />
              <Stat label="Openings" value={job.openings} />
              <Stat label="Deadline" value={fmtDate(job.deadline)} />
              <Stat label="Created by" value={job.createdBy?.name} />
              <Stat label="Published" value={fmtDate(job.publishedAt)} />
            </dl>
            <div className="mt-4 space-y-2">
              <p className="text-xs text-slate-500">Required skills</p>
              <div className="flex flex-wrap gap-1.5">{job.requiredSkills.map((s) => <Badge key={s} tone="indigo">{s}</Badge>)}</div>
              {job.preferredSkills.length > 0 && (
                <>
                  <p className="pt-2 text-xs text-slate-500">Preferred skills</p>
                  <div className="flex flex-wrap gap-1.5">{job.preferredSkills.map((s) => <Badge key={s}>{s}</Badge>)}</div>
                </>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader
              title="Assigned recruiters"
              action={
                can('jobs.assign') && (
                  <Button size="sm" variant="secondary" icon={Users} onClick={() => setAssigning(true)}>
                    Manage
                  </Button>
                )
              }
            />
            <ul className="divide-y divide-slate-100">
              {job.assignees.length ? job.assignees.map((a) => <li key={a.id} className="px-5 py-2.5 text-sm text-slate-700">{a.name}</li>) : <li className="px-5 py-4 text-sm text-slate-500">Nobody assigned yet.</li>}
            </ul>
          </Card>
          {can('ai.use') && (
            <Card className="p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Sparkles className="h-4 w-4 text-indigo-500" /> AI assistant
              </h3>
              <div className="flex flex-col gap-2">
                <TokenButton variant="secondary" cost={10} loading={ai.isPending && ai.variables === 'improve-jd'} onConfirm={() => ai.mutate('improve-jd')}>
                  Improve description
                </TokenButton>
                <TokenButton variant="secondary" cost={10} loading={ai.isPending && ai.variables === 'interview-questions'} onConfirm={() => ai.mutate('interview-questions')}>
                  Suggest interview questions
                </TokenButton>
              </div>
              <p className="mt-2 text-xs text-slate-400">Suggestions only — nothing changes until you edit the job.</p>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!pending}
        title={`${ACTION_LABEL[pending ?? 'close']}?`}
        message={
          pending === 'reject'
            ? 'Tell the author what needs to change.'
            : pending === 'archive'
              ? 'Archived jobs are hidden from lists but kept for reporting.'
              : 'Closed jobs stop accepting new candidates. You can reopen later.'
        }
        tone={pending === 'reject' ? 'primary' : 'danger'}
        confirmLabel={ACTION_LABEL[pending ?? 'close']}
        loading={act.isPending}
        onClose={() => setPending(null)}
        onConfirm={() => act.mutate({ action: pending, note: note || undefined })}
      >
        {pending === 'reject' && <Textarea className="mt-3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change?" />}
      </ConfirmDialog>

      {assigning && <AssignSheet job={job} onClose={() => setAssigning(false)} />}

      <Sheet open={!!aiResult} onClose={() => setAiResult(null)} title={aiResult?.title ?? ''} wide>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{aiResult?.text}</p>
        <Button className="mt-4" variant="secondary" icon={Copy} onClick={() => navigator.clipboard.writeText(aiResult?.text ?? '').then(() => toast.success('Copied'))}>
          Copy
        </Button>
      </Sheet>
    </>
  );
}

function AssignSheet({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: members } = useQuery({
    queryKey: qk.members.options,
    queryFn: () => api.get<{ id: string; name: string; role: string }[]>('/org/members/options'),
    staleTime: STALE.reference,
  });
  const [selected, setSelected] = useState(new Set(job.assignees.map((a) => a.id)));
  const save = useMutation({
    mutationFn: () => api.put(`/org/jobs/${job.id}/assignees`, { userIds: [...selected] }),
    onSuccess: () => {
      toast.success('Assignees updated');
      qc.invalidateQueries({ queryKey: qk.jobs.all });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const eligible = (members ?? []).filter((m) => m.role !== 'ORGANISATION_SUPER_ADMIN');
  return (
    <Sheet
      open
      onClose={onClose}
      title="Assign recruiters"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-1.5">
        {eligible.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
            <input
              type="checkbox"
              className="rounded border-slate-300"
              checked={selected.has(m.id)}
              onChange={() => {
                const next = new Set(selected);
                next.has(m.id) ? next.delete(m.id) : next.add(m.id);
                setSelected(next);
              }}
            />
            <span className="flex-1 text-slate-700">{m.name}</span>
            <span className="text-xs text-slate-400">{label(m.role)}</span>
          </label>
        ))}
      </div>
    </Sheet>
  );
}
