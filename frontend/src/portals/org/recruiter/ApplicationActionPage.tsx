import { useQuery } from "@tanstack/react-query";
import {
  Briefcase,
  Building2,
  ChevronRight,
  Layers,
  MapPin,
  Search,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useDebounced } from "../lib/format";
import { qk, STALE } from "../lib/queryKeys";
import { ScheduleInterviewSheet } from "../pages/interviews";
import { CreateOfferSheet } from "../pages/offers";
import { Avatar, Pagination } from "../ui/ui";
import { QueryError } from "./display";
import "./recruiter.css";
import "./application-action.css";

type App = {
  id: string;
  candidate: {
    id: string;
    name: string;
    currentCompany?: string | null;
    headline?: string | null;
    location?: string | null;
    experienceYears?: number | null;
  };
  job: {
    id: string;
    title: string;
    employmentType?: string | null;
  };
  stage: string;
};

// Only fields the API actually returned; the list endpoint sends fewer than the detail one.
function summarise(a: App) {
  return {
    company: a.candidate.currentCompany || a.candidate.headline || undefined,
    location: a.candidate.location || undefined,
    experience:
      a.candidate.experienceYears != null
        ? `${a.candidate.experienceYears} yrs`
        : undefined,
    employmentType: a.job.employmentType || undefined,
  };
}

export function ScheduleInterviewPage() {
  return <ApplicationAction kind="interview" />;
}

export function NewOfferPage() {
  return <ApplicationAction kind="offer" />;
}

function ApplicationAction({ kind }: { kind: "interview" | "offer" }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const appIdParam = params.get("applicationId");

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [stage, setStage] = useState(
    kind === "interview" ? "SHORTLISTED" : "INTERVIEW",
  );
  const [selected, setSelected] = useState<App | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const q = useDebounced(search);
  const result = useQuery({
    queryKey: ["org", "applications", "action-picker", kind, q, stage, page],
    queryFn: () =>
      api.page<App>("/org/applications", { search: q, stage, page, limit: 20 }),
  });

  // Direct-link or refresh support for ?applicationId=<id>
  // Shares the sheet's cache entry so a deep link fetches the application once.
  const directAppQuery = useQuery({
    queryKey: qk.applications.detail(appIdParam ?? ""),
    queryFn: () => api.get<any>(`/org/applications/${appIdParam}`),
    enabled: !!appIdParam && !selected,
    staleTime: STALE.detail,
  });

  useEffect(() => {
    if (appIdParam && directAppQuery.data) {
      const a = directAppQuery.data;
      setSelected({
        id: a.id,
        candidate: {
          id: a.candidate.id,
          name: a.candidate.name,
          currentCompany: a.candidate.currentCompany || a.candidate.headline,
          headline: a.candidate.headline,
          location: a.candidate.location,
          experienceYears: a.candidate.experienceYears,
        },
        job: {
          id: a.job.id,
          title: a.job.title,
          employmentType: a.job.employmentType,
        },
        stage: a.stage,
      });
      setIsDrawerOpen(true);
    }
  }, [appIdParam, directAppQuery.data]);

  const list = result.data?.data ?? [];

  // Auto-select candidate if exactly one matches (not while a direct link is loading),
  // and drop a selection that a new search or stage filter has hidden.
  useEffect(() => {
    if (!result.isSuccess || appIdParam || isDrawerOpen) return;
    if (!selected) {
      if (list.length === 1) setSelected(list[0]);
    } else if (!list.some((a) => a.id === selected.id)) {
      setSelected(list.length === 1 ? list[0] : null);
    }
  }, [list, selected, appIdParam, isDrawerOpen, result.isSuccess]);

  const handleSelectApplication = (app: App) => {
    setSelected(app);
    setIsDrawerOpen(true);
    setParams({ applicationId: app.id });
  };

  // Acts only on an explicit (or sole-result) selection, never a guessed first row.
  const handlePrimaryButtonClick = () => {
    if (!selected) return;
    setIsDrawerOpen(true);
    setParams({ applicationId: selected.id });
  };

  const handleDrawerClose = () => {
    setIsDrawerOpen(false);
    setParams({});
  };

  const handleSuccess = () => {
    setIsDrawerOpen(false);
    setSelected(null);
    setParams({});
    navigate(kind === "interview" ? "/org/interviews" : "/org/offers");
  };

  const isInterview = kind === "interview";

  return (
    <div className="recruiter-workspace r-aa">
      <header className="r-heading r-aa-heading">
        <div>
          <span className="r-aa-eyebrow">
            {isInterview ? "INTERVIEWS" : "OFFERS"}
          </span>
          <h1>{isInterview ? "Schedule interview" : "Create offer"}</h1>
          <p>Choose an eligible application to continue.</p>
        </div>
      </header>
      <section className="r-card r-aa-card">
        <div className="r-pair r-aa-fields">
          <label className="r-field">
            Find candidate or job
            <span className="r-aa-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="text"
                placeholder="Search candidate or job"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </span>
          </label>
          <label className="r-field">
            Application stage
            <select
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                setPage(1);
              }}
            >
              {(isInterview
                ? ["SHORTLISTED", "INTERVIEW"]
                : ["INTERVIEW", "OFFER"]
              ).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="r-button r-primary r-aa-continue"
            onClick={handlePrimaryButtonClick}
            disabled={!selected}
            title={selected ? undefined : "Choose an application from the list"}
          >
            <span>Select application</span>
            <ChevronRight size={16} />
          </button>
        </div>
        {result.isError ? (
          <QueryError
            error={result.error}
            retry={() => void result.refetch()}
          />
        ) : result.isPending ? (
          <p>Loading applications…</p>
        ) : list.length ? (
          list.map((a) => {
            const meta = summarise(a);
            return (
              <div
                className={`r-list-row r-aa-row${selected?.id === a.id ? " is-selected" : ""}`}
                key={a.id}
                onClick={() => setSelected(a)}
              >
                <div className="r-aa-candidate">
                  <Avatar name={a.candidate.name} className="r-aa-avatar" />
                  <div>
                    <strong>{a.candidate.name}</strong>
                    <p>{a.job.title}</p>
                    <div className="r-aa-meta">
                      {meta.company && (
                        <span>
                          <Building2 size={13} aria-hidden="true" />
                          {meta.company}
                        </span>
                      )}
                      {meta.location && (
                        <span>
                          <MapPin size={13} aria-hidden="true" />
                          {meta.location}
                        </span>
                      )}
                      {meta.experience && (
                        <span>
                          <Briefcase size={13} aria-hidden="true" />
                          {meta.experience}
                        </span>
                      )}
                      {meta.employmentType && (
                        <span>
                          <Layers size={13} aria-hidden="true" />
                          {meta.employmentType}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="r-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectApplication(a);
                  }}
                >
                  Select application
                </button>
              </div>
            );
          })
        ) : (
          <p>No eligible applications found.</p>
        )}
        <Pagination meta={result.data?.meta} onPage={setPage} />
      </section>
      {selected &&
        isDrawerOpen &&
        (isInterview ? (
          <ScheduleInterviewSheet
            applicationId={selected.id}
            candidateName={selected.candidate.name}
            candidateSummary={{
              name: selected.candidate.name,
              jobTitle: selected.job.title,
              ...summarise(selected),
            }}
            onClose={handleDrawerClose}
            onSuccess={handleSuccess}
          />
        ) : (
          <CreateOfferSheet
            applicationId={selected.id}
            defaultTitle={selected.job.title}
            onClose={handleDrawerClose}
          />
        ))}
    </div>
  );
}
