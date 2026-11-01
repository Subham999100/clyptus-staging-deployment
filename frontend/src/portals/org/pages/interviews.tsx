// ============================================================
// Organisation portal — interviews: schedule (UTC stored, local shown),
// reschedule, complete/cancel/no-show, structured scorecards.
// ============================================================

import { zodResolver } from "@hookform/resolvers/zod";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Briefcase,
  Building2,
  CalendarClock,
  Layers,
  MapPin,
  Search,
  Star,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { z } from "zod";
import { api, errorMessage } from "../lib/api";
import { label, toLocalInput } from "../lib/format";
import { qk, STALE } from "../lib/queryKeys";
import { usePermissions } from "../lib/session";
import { DataTable } from "../ui/DataTable";
import { toast } from "../ui/toast";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Sheet,
  Stat,
  StatusBadge,
  Textarea,
} from "../ui/ui";

interface InterviewRow {
  id: string;
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  status: string;
  candidate: string;
  job: { id: string; title: string };
  applicationId: string;
  interviewers: { id: string; name: string }[];
  feedbackCount: number;
  myFeedbackDue: boolean;
}

type View = "upcoming" | "feedback" | "past" | "all";

function formatInterviewDateTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  const month = d.toLocaleDateString("en-US", { month: "short" });
  const day = d.toLocaleDateString("en-US", { day: "2-digit" });
  const time = d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${month} ${day}, ${time}`;
}

export function InterviewsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const mineParam = params.get("mine");
  const activeTab: View =
    tabParam === "feedback" || mineParam === "true"
      ? "feedback"
      : tabParam === "past"
      ? "past"
      : tabParam === "all"
      ? "all"
      : "upcoming";
  const [view, setView] = useState<View>(activeTab);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const nextView: View =
      params.get("tab") === "feedback" || params.get("mine") === "true"
        ? "feedback"
        : params.get("tab") === "past"
        ? "past"
        : params.get("tab") === "all"
        ? "all"
        : "upcoming";
    setView(nextView);
    setPage(1);
  }, [params]);

  const handleTabChange = (nextView: View) => {
    setView(nextView);
    setPage(1);
    setParams({ tab: nextView });
  };

  const now = new Date().toISOString();
  const filters =
    view === "upcoming"
      ? { from: now, status: "SCHEDULED" }
      : view === "feedback"
      ? { feedbackDue: "true" }
      : view === "past"
      ? { to: now }
      : {};

  const { data, isFetching } = useQuery({
    queryKey: qk.interviews.list({ view, page }),
    queryFn: () =>
      api.page<InterviewRow>("/org/interviews", {
        ...filters,
        page,
        limit: 20,
      }),
    placeholderData: keepPreviousData,
    staleTime: STALE.list,
  });

  const rows = data?.data;

  return (
    <div className="interviews-workspace min-h-[calc(100vh-4rem)] -m-4 sm:-m-6 p-4 sm:p-8">
      {/* Page Heading */}
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
          Interviews
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Times are shown in your local timezone.
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex items-center gap-8 border-b border-slate-200">
        {[
          { key: "upcoming", label: "Upcoming" },
          { key: "feedback", label: "Awaiting my feedback" },
          { key: "past", label: "Past" },
          { key: "all", label: "All" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => handleTabChange(t.key as View)}
            className={`pb-3 text-sm font-medium transition-colors relative ${
              view === t.key
                ? "text-[#F45B0B] font-semibold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label}
            {view === t.key && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F45B0B] rounded-full" />
            )}
          </button>
        ))}
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
        <DataTable
          loading={isFetching && !data}
          rows={rows}
          meta={data?.meta}
          onPage={setPage}
          onRowClick={(r) => navigate(`/org/interviews/${r.id}`)}
          empty={
            <EmptyState
              icon={CalendarClock}
              title="No interviews here"
              text="Schedule interviews from an application in the Shortlisted or Interview stage."
            />
          }
          columns={[
            {
              key: "when",
              header: "When",
              cell: (r) => (
                <div className="py-1">
                  <p className="font-semibold text-[#0F172A] text-sm">
                    {formatInterviewDateTime(r.scheduledAt)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {r.durationMinutes} min · {label(r.mode)}
                  </p>
                </div>
              ),
            },
            {
              key: "cand",
              header: "Candidate",
              cell: (r) => (
                <div className="py-1">
                  <p className="font-semibold text-[#0F172A] text-sm">{r.candidate}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{r.job.title}</p>
                </div>
              ),
            },
            {
              key: "title",
              header: "Interview",
              hideOnMobile: true,
              cell: (r) => (
                <span className="text-sm font-medium text-[#0F172A]">{r.title}</span>
              ),
            },
            {
              key: "panel",
              header: "Panel",
              hideOnMobile: true,
              cell: (r) => (
                <span className="text-sm text-slate-700">
                  {r.interviewers.map((i) => i.name).join(", ")}
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              cell: (r) => (
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
                      r.status === "SCHEDULED"
                        ? "bg-[#EBF5FB] text-[#1B6CA8] ring-1 ring-inset ring-[#D0E5FA]"
                        : r.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                        : r.status === "CANCELLED"
                        ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200"
                    }`}
                  >
                    {label(r.status)}
                  </span>
                  {r.myFeedbackDue && view !== "feedback" && (
                    <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                      Feedback due
                    </span>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}

// ---------------- schedule / reschedule ----------------

const scheduleSchema = z.object({
  title: z.string().trim().min(2, "Required").max(150),
  scheduledAt: z
    .string()
    .min(1, "Pick a date and time")
    .refine(
      (v) => new Date(v).getTime() > Date.now() - 60_000,
      "Must be in the future",
    ),
  durationMinutes: z.coerce.number().int().min(15).max(480),
  mode: z.enum(["VIDEO", "PHONE", "ONSITE"]),
  location: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
});

export interface CandidateSummary {
  name: string;
  jobTitle?: string;
  company?: string;
  location?: string;
  experience?: string;
  employmentType?: string;
}

export function ScheduleInterviewSheet({
  applicationId,
  candidateName,
  candidateSummary,
  interview,
  onClose,
  onSuccess,
}: {
  applicationId?: string;
  candidateName?: string;
  candidateSummary?: CandidateSummary;
  interview?: {
    id: string;
    title: string;
    scheduledAt: string;
    durationMinutes: number;
    mode: string;
    location: string | null;
    notes: string | null;
    interviewers: { id: string }[];
  };
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const qc = useQueryClient();
  const { me, can } = usePermissions();

  const { data: members } = useQuery({
    queryKey: qk.members.options,
    queryFn: () =>
      api.get<{ id: string; name: string }[]>("/org/members/options"),
    staleTime: STALE.reference,
  });

  // The application detail carries metadata list rows don't, but needs its own permission.
  const canReadApplication = can(
    "applications.read.all",
    "applications.read.assigned",
  );
  const { data: fetchedApp } = useQuery({
    queryKey: qk.applications.detail(applicationId ?? ""),
    queryFn: () => api.get<any>(`/org/applications/${applicationId}`),
    enabled: !!applicationId && canReadApplication,
    staleTime: STALE.detail,
  });

  // Passed values win; anything still missing is omitted, never invented.
  const fetchedCandidate = fetchedApp?.candidate;
  const resolvedSummary: CandidateSummary = {
    name:
      candidateSummary?.name || candidateName || fetchedCandidate?.name || "",
    jobTitle: candidateSummary?.jobTitle || fetchedApp?.job?.title || undefined,
    company:
      candidateSummary?.company ||
      fetchedCandidate?.currentCompany ||
      fetchedCandidate?.headline ||
      undefined,
    location: candidateSummary?.location || fetchedCandidate?.location || undefined,
    experience:
      candidateSummary?.experience ||
      (fetchedCandidate?.experienceYears != null
        ? `${fetchedCandidate.experienceYears} yrs`
        : undefined),
    employmentType:
      candidateSummary?.employmentType ||
      fetchedApp?.job?.employmentType ||
      undefined,
  };
  const summaryMeta = [
    { icon: Building2, text: resolvedSummary.company },
    { icon: MapPin, text: resolvedSummary.location },
    { icon: Briefcase, text: resolvedSummary.experience },
    { icon: Layers, text: resolvedSummary.employmentType },
  ].filter((m): m is { icon: typeof Building2; text: string } => !!m.text);

  const [panelSearch, setPanelSearch] = useState("");
  const [panel, setPanel] = useState<Set<string>>(
    new Set(
      interview
        ? interview.interviewers.map((i) => i.id)
        : me
        ? [me.user.id]
        : [],
    ),
  );

  const { register, handleSubmit, formState } = useForm<
    z.infer<typeof scheduleSchema>
  >({
    resolver: zodResolver(scheduleSchema),
    defaultValues: interview
      ? {
          ...interview,
          scheduledAt: toLocalInput(interview.scheduledAt),
          mode: interview.mode as "VIDEO",
          location: interview.location ?? "",
          notes: interview.notes ?? "",
        }
      : { title: "Interview", durationMinutes: 45, mode: "VIDEO" },
  });

  const canAssign = can("interviews.assign_interviewer");

  const save = useMutation({
    mutationFn: (v: z.infer<typeof scheduleSchema>) => {
      const body = {
        ...v,
        scheduledAt: new Date(v.scheduledAt).toISOString(),
        interviewerIds: [...panel],
      };
      return interview
        ? api.patch(`/org/interviews/${interview.id}`, body)
        : api.post("/org/interviews", { ...body, applicationId });
    },
    onSuccess: () => {
      toast.success(interview ? "Interview updated" : "Interview scheduled");
      qc.invalidateQueries({ queryKey: qk.interviews.all });
      qc.invalidateQueries({ queryKey: qk.applications.all });
      qc.invalidateQueries({ queryKey: qk.pipeline.all });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      if (onSuccess) {
        onSuccess();
      } else {
        onClose();
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const err = formState.errors;
  const filteredMembers = (members ?? []).filter((m) =>
    m.name.toLowerCase().includes(panelSearch.toLowerCase().trim()),
  );

  return (
    <Sheet
      open
      onClose={onClose}
      className="max-w-xl"
      title={
        interview
          ? "Reschedule interview"
          : resolvedSummary.name
            ? `Schedule interview · ${resolvedSummary.name}`
            : "Schedule interview"
      }
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!panel.size || save.isPending}
            onClick={handleSubmit((v) => save.mutate(v))}
            className="px-6 py-2 rounded-lg bg-[#F45B0B] hover:bg-[#d94e07] text-white text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {save.isPending ? "Scheduling..." : interview ? "Save" : "Schedule"}
          </button>
        </div>
      }
    >
      {/* Candidate Summary Card */}
      <div className="mb-6 rounded-xl border border-[#FFE8E0] bg-[#FFF6F3] p-4 flex items-center gap-4">
        <Avatar
          name={resolvedSummary.name}
          className="h-12 w-12 bg-[#FFDFD6] text-lg font-bold text-[#E04F16]"
        />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-[#0F172A] leading-snug">
            {resolvedSummary.name || "Loading candidate…"}
          </h3>
          {resolvedSummary.jobTitle && (
            <p className="text-xs text-slate-500 mb-1.5">
              {resolvedSummary.jobTitle}
            </p>
          )}
          {summaryMeta.length > 0 && (
            <div
              data-testid="candidate-summary-meta"
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600"
            >
              {summaryMeta.map(({ icon: Icon, text }, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className="text-slate-300">|</span>}
                  <span className="inline-flex items-center gap-1">
                    <Icon size={13} className="text-slate-400" />
                    {text}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </div>

      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        <Field label="Title" error={err.title?.message}>
          <Input {...register("title")} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date & time" error={err.scheduledAt?.message}>
            <Input type="datetime-local" {...register("scheduledAt")} />
          </Field>
          <Field label="Duration (min)" error={err.durationMinutes?.message}>
            <Input
              type="number"
              min={15}
              step={15}
              {...register("durationMinutes")}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Mode">
            <Select {...register("mode")}>
              <option value="VIDEO">Video</option>
              <option value="PHONE">Phone</option>
              <option value="ONSITE">On-site</option>
            </Select>
          </Field>
          <Field label="Link or location">
            <Input
              placeholder="Enter meeting link or location"
              {...register("location")}
            />
          </Field>
        </div>

        <Field label="Notes for the panel (optional)">
          <Textarea
            rows={3}
            placeholder="Add any notes or instructions for the interviewers..."
            {...register("notes")}
          />
        </Field>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Interview panel{" "}
            {!canAssign && (
              <span className="text-slate-400 font-normal">
                (you can only add yourself)
              </span>
            )}
          </label>
          <div className="relative mb-2">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              placeholder="Search and add interviewers"
              value={panelSearch}
              onChange={(e) => setPanelSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:border-[#F45B0B] focus:ring-1 focus:ring-[#F45B0B]"
            />
          </div>
          <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
            {filteredMembers.map((m) => {
              const disabled = !canAssign && m.id !== me?.user.id;
              const checked = panel.has(m.id);
              return (
                <label
                  key={m.id}
                  className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                    disabled
                      ? "opacity-50 border-slate-200 bg-slate-50 cursor-not-allowed"
                      : checked
                      ? "border-[#F45B0B]/40 bg-[#FFF9F6] cursor-pointer"
                      : "border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={checked}
                    onChange={() => {
                      const next = new Set(panel);
                      next.has(m.id) ? next.delete(m.id) : next.add(m.id);
                      setPanel(next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#F45B0B] accent-[#F45B0B] focus:ring-[#F45B0B]"
                  />
                  <span className="font-medium text-slate-800">{m.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      </form>
    </Sheet>
  );
}

// ---------------- detail ----------------

interface InterviewDetail {
  id: string;
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  status: string;
  notes: string | null;
  application: {
    id: string;
    stage: string;
    candidateName: string;
    job: { id: string; title: string };
  };
  interviewers: { id: string; name: string }[];
  feedback: {
    id: string;
    author: string;
    rating: number;
    recommendation: string;
    strengths: string | null;
    concerns: string | null;
    notes: string | null;
    createdAt: string;
  }[];
  createdBy: string;
  canGiveFeedback: boolean;
}

const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  recommendation: z.enum(["STRONG_YES", "YES", "NO", "STRONG_NO"]),
  strengths: z.string().max(3000).optional(),
  concerns: z.string().max(3000).optional(),
  notes: z.string().max(3000).optional(),
});

export function InterviewDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const key = qk.interviews.detail(id);
  const { data: i, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api.get<InterviewDetail>(`/org/interviews/${id}`),
  });
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"cancel" | "no_show" | null>(null);
  const { register, handleSubmit, reset } = useForm<
    z.infer<typeof feedbackSchema>
  >({
    resolver: zodResolver(feedbackSchema),
    defaultValues: { rating: 3, recommendation: "YES" },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qk.interviews.all });
    qc.invalidateQueries({ queryKey: qk.dashboard });
  };
  const act = useMutation({
    mutationFn: (action: string) =>
      api.post(`/org/interviews/${id}/actions/${action}`),
    onSuccess: () => {
      toast.success("Interview updated");
      setConfirm(null);
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const feedback = useMutation({
    mutationFn: (v: z.infer<typeof feedbackSchema>) =>
      api.post(`/org/interviews/${id}/feedback`, v),
    onSuccess: () => {
      toast.success("Feedback submitted");
      reset();
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading || !i) return <PageSkeleton />;
  const canManage = can("interviews.schedule") && i.status === "SCHEDULED";

  return (
    <>
      <PageHeader
        back={{ to: "/org/interviews", label: "Interviews" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {i.title} <StatusBadge status={i.status} />
          </span>
        }
        subtitle={
          <>
            <Link
              to={`/org/applications/${i.application.id}`}
              className="text-indigo-600 hover:underline"
            >
              {i.application.candidateName}
            </Link>{" "}
            · {i.application.job.title}
          </>
        }
        actions={
          canManage && (
            <>
              <Button
                onClick={() => act.mutate("complete")}
                loading={act.isPending && act.variables === "complete"}
              >
                Mark as done
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Reschedule
              </Button>
              <Button variant="secondary" onClick={() => setConfirm("no_show")}>
                No-show
              </Button>
              <Button variant="danger" onClick={() => setConfirm("cancel")}>
                Cancel
              </Button>
            </>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <dl className="grid grid-cols-2 gap-4">
            <Stat label="When" value={formatInterviewDateTime(i.scheduledAt)} />
            <Stat label="Duration" value={`${i.durationMinutes} min`} />
            <Stat label="Mode" value={label(i.mode)} />
            <Stat label="Scheduled by" value={i.createdBy} />
          </dl>
          {i.location && (
            <p className="mt-4 break-all text-sm">
              {/^https:\/\//.test(i.location) ? (
                <a
                  href={i.location}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-indigo-600 hover:underline"
                >
                  {i.location}
                </a>
              ) : (
                i.location
              )}
            </p>
          )}
          <p className="mb-1 mt-4 text-xs text-slate-500">Panel</p>
          <ul className="space-y-1 text-sm text-slate-700">
            {i.interviewers.map((p) => (
              <li key={p.id}>{p.name}</li>
            ))}
          </ul>
          {i.notes && (
            <p className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              {i.notes}
            </p>
          )}
        </Card>
        <div className="space-y-6 lg:col-span-2">
          {i.canGiveFeedback && (
            <Card>
              <CardHeader
                title="Your scorecard"
                subtitle="Focus on job-relevant evidence."
              />
              <form
                className="space-y-4 p-5"
                onSubmit={handleSubmit((v) => feedback.mutate(v))}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Overall rating (1–5)">
                    <Select {...register("rating")}>
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} {"★".repeat(n)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Recommendation">
                    <Select {...register("recommendation")}>
                      <option value="STRONG_YES">Strong yes</option>
                      <option value="YES">Yes</option>
                      <option value="NO">No</option>
                      <option value="STRONG_NO">Strong no</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Strengths">
                  <Textarea rows={2} {...register("strengths")} />
                </Field>
                <Field label="Concerns">
                  <Textarea rows={2} {...register("concerns")} />
                </Field>
                <Field label="Other notes">
                  <Textarea rows={2} {...register("notes")} />
                </Field>
                <div className="flex justify-end">
                  <Button type="submit" loading={feedback.isPending}>
                    Submit feedback
                  </Button>
                </div>
              </form>
            </Card>
          )}
          <Card>
            <CardHeader
              title={`Feedback (${i.feedback.length}/${i.interviewers.length})`}
            />
            {i.feedback.length ? (
              <ul className="divide-y divide-slate-100">
                {i.feedback.map((f) => (
                  <li key={f.id} className="space-y-1.5 px-5 py-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {f.author}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="flex text-amber-400">
                          {Array.from({ length: f.rating }).map((_, k) => (
                            <Star
                              key={k}
                              className="h-3.5 w-3.5 fill-current"
                            />
                          ))}
                        </span>
                        <Badge
                          tone={
                            f.recommendation.includes("YES") ? "green" : "red"
                          }
                        >
                          {label(f.recommendation)}
                        </Badge>
                      </span>
                    </div>
                    {f.strengths && (
                      <p className="text-slate-600">
                        <b className="text-slate-700">Strengths:</b>{" "}
                        {f.strengths}
                      </p>
                    )}
                    {f.concerns && (
                      <p className="text-slate-600">
                        <b className="text-slate-700">Concerns:</b> {f.concerns}
                      </p>
                    )}
                    {f.notes && <p className="text-slate-600">{f.notes}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-slate-400">
                No feedback yet.
              </p>
            )}
          </Card>
        </div>
      </div>
      {editing && (
        <ScheduleInterviewSheet
          interview={i}
          applicationId={i.application.id}
          candidateSummary={{
            name: i.application.candidateName,
            jobTitle: i.application.job.title,
          }}
          onClose={() => setEditing(false)}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm === "cancel" ? "Cancel this interview?" : "Mark as no-show?"
        }
        tone="danger"
        confirmLabel={
          confirm === "cancel" ? "Cancel interview" : "Mark no-show"
        }
        loading={act.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => act.mutate(confirm)}
      />
    </>
  );
}
