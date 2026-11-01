import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Copy } from "lucide-react";
import { api, errorMessage, PageMeta } from "../lib/api";
import { usePermissions } from "../lib/session";
import { Pagination } from "../ui/ui";
import { toast } from "../ui/toast";
import { QueryError } from "./display";
import { root, talentKeys } from "./types";
import "./recruiter.css";

type Metrics = {
  debited: number;
  refunded: number;
  net: number;
  resumeUnlocks: number;
};

type Report = {
  rows: Record<string, unknown>[];
  columns: string[];
  summary: { period: Metrics; daily: Metrics; monthly: Metrics } | null;
  pagination: PageMeta;
  scope: string;
  from: string;
  to: string;
  timeZone: string;
  canExport: boolean;
};

const DATE_COLUMNS = new Set(["Date", "Published", "Scheduled", "Created", "Sent"]);

function formatReportCell(column: string, val: unknown): { text: string; isDate: boolean } {
  if (val == null || val === "") return { text: "—", isDate: false };
  const str = String(val);
  if (column === "Member") {
    return { text: str.replace(/\s+null$/i, "").trim() || "—", isDate: false };
  }
  if (column === "Mode") {
    const upper = str.toUpperCase();
    if (upper === "VIDEO") return { text: "Video", isDate: false };
    if (upper === "IN_PERSON" || upper === "IN-PERSON") return { text: "In-person", isDate: false };
    if (upper === "PHONE") return { text: "Phone", isDate: false };
    return { text: str.charAt(0).toUpperCase() + str.slice(1).toLowerCase(), isDate: false };
  }
  if (DATE_COLUMNS.has(column) || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const formatted = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
        .format(d)
        .replace(/(am|pm)/i, (m) => m.toUpperCase());
      return { text: formatted, isDate: true };
    }
  }
  return { text: str, isDate: false };
}

function getSummaryCardTitles(toDateStr: string, todayStr: string) {
  const isToday = toDateStr === todayStr;
  const [y, m, d] = toDateStr.split("-").map(Number);
  const dateObj = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const dayFormatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dateObj);
  const monthYearFormatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    year: "numeric",
  }).format(dateObj);
  const dayMonthFormatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(dateObj);

  const card2Title = isToday ? `Today · ${dayFormatted}` : `Selected day · ${dayFormatted}`;
  const card3Title = isToday
    ? `Month to date · ${monthYearFormatted}`
    : `${monthYearFormatted} · through ${dayMonthFormatted}`;
  return { card2Title, card3Title };
}

function getDisplayColumns(type: string, backendColumns: string[]): string[] {
  if (type === "inventory") {
    // Reference Image 2 omits Email column on-screen
    return backendColumns.filter((c) => c !== "Email");
  }
  return backendColumns;
}

function getColumnHeaderLabel(type: string, col: string): string {
  if (type === "usage") {
    // Reference Image 1: 'Login email' -> 'Email', 'Searches performed' -> 'Searches'
    if (col === "Login email") return "Email";
    if (col === "Searches performed") return "Searches";
  }
  return col;
}

function renderReportCell(
  column: string,
  rawVal: unknown,
  _row: Record<string, unknown>,
) {
  const { text, isDate } = formatReportCell(column, rawVal);

  if (column === "Job ID") {
    return (
      <div className="r-cell-with-copy">
        <span className="r-job-id-text">{text}</span>
        <button
          type="button"
          className="r-copy-btn"
          title="Copy Job ID"
          aria-label="Copy Job ID"
          onClick={() => {
            if (rawVal != null) {
              void navigator.clipboard.writeText(String(rawVal));
              toast.success("Job ID copied to clipboard");
            }
          }}
        >
          <Copy size={13} />
        </button>
      </div>
    );
  }

  if (column === "Account status") {
    if (String(rawVal).toLowerCase() === "active") {
      return <span className="r-badge-active">Active</span>;
    }
    return <span className="r-badge-neutral">{text}</span>;
  }

  if (column === "Status") {
    const s = String(rawVal).toUpperCase();
    if (s === "PUBLISHED") {
      return <span className="r-badge-published">PUBLISHED</span>;
    }
    if (s === "SCHEDULED") {
      return <span className="r-badge-scheduled">SCHEDULED</span>;
    }
    if (s === "ACCEPTED" || s === "ACTIVE") {
      return <span className="r-badge-active">{text}</span>;
    }
    if (s === "SENT" || s === "DRAFT" || s === "PENDING") {
      return <span className="r-badge-published">{text}</span>;
    }
    return <span className="r-badge-neutral">{text}</span>;
  }

  return <span style={isDate ? { whiteSpace: "nowrap" } : undefined}>{text}</span>;
}

function getSectionHeaderInfo(type: string, total: number, scope: string) {
  const rowWord = total === 1 ? "row" : "rows";
  switch (type) {
    case "usage":
      return {
        title: "Member activity",
        countText: `${total} ${total === 1 ? "member" : "members"}`,
        hasDivider: false,
        noteRight: `${scope} · ${total} ${rowWord}. Debits include reserved AI tokens; refunds are shown separately.`,
        externalNote: null,
      };
    case "inventory":
      return {
        title: "Inventory consumption details",
        countText: `${total} ${rowWord}`,
        hasDivider: false,
        noteRight: `${scope} · ${total} ${rowWord}. Debits include reserved AI tokens; refunds are shown separately.`,
        externalNote: null,
      };
    case "jobs":
      return {
        title: "Published jobs",
        countText: `${total} ${total === 1 ? "job" : "jobs"}`,
        hasDivider: true,
        noteRight: null,
        externalNote: `${scope} · ${total} ${rowWord}. Jobs are filtered by publication date.`,
      };
    case "interviews":
      return {
        title: "Scheduled interviews",
        countText: `${total} ${total === 1 ? "interview" : "interviews"}`,
        hasDivider: false,
        noteRight: null,
        externalNote: `${scope} · ${total} ${rowWord}. Interviews are filtered by scheduled date.`,
      };
    case "offers":
    default:
      return {
        title: "Offers",
        countText: `${total} ${total === 1 ? "offer" : "offers"}`,
        hasDivider: false,
        noteRight: null,
        externalNote: `${scope} · ${total} ${rowWord}. Offers are filtered by creation date.`,
      };
  }
}

function getEmptyStateInfo(type: string) {
  switch (type) {
    case "inventory":
      return {
        title: "No activity in this period",
        subtitle: "Try another date range or feature.",
      };
    case "jobs":
      return {
        title: "No published jobs in this period",
        subtitle: "Try another date range.",
      };
    case "interviews":
      return {
        title: "No interviews scheduled in this period",
        subtitle: "Try another date range.",
      };
    case "offers":
      return {
        title: "No offers in this period",
        subtitle: "Try another date range.",
      };
    case "usage":
    default:
      return {
        title: "No activity in this period",
        subtitle: "Try another date range.",
      };
  }
}

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const { can, me } = usePermissions();

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const tabs: [string, string][] = [
    ...(can("tokens.read")
      ? [
          ["usage", "Usage summary report"] as [string, string],
          ["inventory", "Inventory consumption report"] as [string, string],
        ]
      : []),
    ...(can("jobs.read.all", "jobs.read.assigned")
      ? [["jobs", "Job posting detailed report"] as [string, string]]
      : []),
    ...(can("interviews.read") ? [["interviews", "Interview report"] as [string, string]] : []),
    ...(can("offers.read") ? [["offers", "Offer report"] as [string, string]] : []),
  ];

  const currentType = params.get("type") || tabs[0]?.[0] || "usage";
  const appliedFrom = params.get("from") || today.slice(0, 7) + "-01";
  const appliedTo = params.get("to") || today;
  const appliedFeature = params.get("feature") || "";

  // Local draft state for filters
  const [draftFrom, setDraftFrom] = useState(appliedFrom);
  const [draftTo, setDraftTo] = useState(appliedTo);
  const [draftFeature, setDraftFeature] = useState(appliedFeature);
  const [format, setFormat] = useState("pdf");
  const [downloading, setDownloading] = useState(false);

  // Sync draft state with URL applied filters on navigation / tab changes
  useEffect(() => {
    setDraftFrom(appliedFrom);
    setDraftTo(appliedTo);
    setDraftFeature(appliedFeature);
  }, [appliedFrom, appliedTo, appliedFeature]);

  // Dirty check: draft differs from applied
  const isDirty =
    draftFrom !== appliedFrom ||
    draftTo !== appliedTo ||
    (currentType === "inventory" && draftFeature !== appliedFeature);

  const validateDates = (fromStr: string, toStr: string): string | null => {
    if (!fromStr || !toStr) return "Please select both From and To dates.";
    if (fromStr > toStr) return "From date cannot be after To date.";
    const f = new Date(fromStr).getTime();
    const t = new Date(toStr).getTime();
    if (isNaN(f) || isNaN(t)) return "Invalid date selected.";
    const diffDays = (t - f) / (1000 * 60 * 60 * 24);
    if (diffDays > 366) return "Date range cannot exceed 366 days.";
    return null;
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateDates(draftFrom, draftTo);
    if (err) {
      toast.error(err);
      return;
    }
    setParams({
      type: currentType,
      from: draftFrom,
      to: draftTo,
      ...(currentType === "inventory" && draftFeature ? { feature: draftFeature } : {}),
    });
  };

  const filters = {
    type: currentType,
    from: appliedFrom,
    to: appliedTo,
    feature: currentType === "inventory" && appliedFeature ? appliedFeature : undefined,
    page: Number(params.get("page")) || 1,
    limit: 20,
  };

  const report = useQuery({
    queryKey: [...talentKeys, "reports", filters],
    queryFn: () => api.get<Report>(`${root}/reports`, filters),
    enabled: tabs.length > 0,
  });

  const canExport = can("exports.run", "reports.export.self");

  const exportReport = async () => {
    if (isDirty) {
      toast.error("Please apply filters before downloading.");
      return;
    }
    setDownloading(true);
    try {
      await api.download(
        `${root}/reports/export?${new URLSearchParams(
          Object.fromEntries(
            Object.entries({ ...filters, format })
              .filter(([, v]) => v != null)
              .map(([k, v]) => [k, String(v)]),
          ),
        )}`,
        `clyptus-${currentType}-${filters.from}-${filters.to}.${format}`,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  if (!tabs.length) {
    return (
      <div className="recruiter-workspace r-reports-page">
        <h1>Reports</h1>
        <p>No report categories are available with your current permissions.</p>
      </div>
    );
  }

  const { card2Title, card3Title } = getSummaryCardTitles(appliedTo, today);
  const displayColumns = report.data
    ? getDisplayColumns(currentType, report.data.columns)
    : [];
  const headerInfo = getSectionHeaderInfo(
    currentType,
    report.data?.pagination?.total ?? 0,
    report.data?.scope ?? "Own activity",
  );
  const emptyInfo = getEmptyStateInfo(currentType);

  return (
    <div className="recruiter-workspace r-reports-page">
      <header className="r-heading r-reports-header">
        <div>
          <span className="eyebrow r-reports-eyebrow">ACTIVITY &amp; USAGE</span>
          <h1 className="r-reports-title">Reports</h1>
          <p className="r-reports-subtitle">
            {can("analytics.org")
              ? `Organisation reports · ${me?.organisation?.name || ""}`
              : "Your recruitment activity and token usage."}
          </p>
        </div>
      </header>

      <div className="r-tabs r-report-tabs">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            className={currentType === key ? "active" : ""}
            onClick={() => {
              setParams({
                type: key,
                from: appliedFrom,
                to: appliedTo,
              });
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Top Filter Card */}
      <section className="r-card r-reports-filter-card">
        <form className="r-report-filters" onSubmit={handleApplyFilters}>
          <label className="r-field">
            <span className="r-field-label">From</span>
            <input
              type="date"
              required
              value={draftFrom}
              max={draftTo}
              onChange={(e) => setDraftFrom(e.target.value)}
            />
          </label>

          <label className="r-field">
            <span className="r-field-label">To</span>
            <input
              type="date"
              required
              value={draftTo}
              min={draftFrom}
              onChange={(e) => setDraftTo(e.target.value)}
            />
          </label>

          {currentType === "inventory" && (
            <label className="r-field">
              <span className="r-field-label">Product / feature</span>
              <select
                value={draftFeature}
                onChange={(e) => setDraftFeature(e.target.value)}
              >
                <option value="">All features</option>
                {[
                  "RESUME_VIEW",
                  "JOB_PUBLISH",
                  "AI_MATCH",
                  "AI_RESUME_PARSE",
                  "AI_JD_IMPROVE",
                  "AI_INTERVIEW_QUESTIONS",
                  "RECRUITER_CONVERSATION_OPEN",
                  "RECRUITER_VIDEO_UNLOCK",
                ].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
          )}

          <button type="submit" className="r-button r-primary r-apply-filters-btn">
            Apply filters
          </button>

          <label className="r-field">
            <span className="r-field-label">Download format</span>
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="pdf">PDF document</option>
              <option value="xlsx">Excel workbook (.xlsx)</option>
              <option value="csv">CSV</option>
            </select>
          </label>

          <button
            type="button"
            className="r-button r-download-btn"
            disabled={!canExport || isDirty || downloading || report.isPending || report.isError}
            onClick={() => void exportReport()}
          >
            <Download size={15} />
            <span>{downloading ? "Downloading…" : "Download report"}</span>
          </button>
        </form>

        <p className="r-help r-reports-help-text">
          Dates use India Standard Time. Exports include all matching rows, up to 10,000; use a smaller date range for larger reports.
        </p>

        {isDirty && (
          <p className="r-dirty-warning">Apply filters before downloading</p>
        )}

        {!canExport && (
          <p className="r-help r-permission-warning">
            Report downloads require “Download own recruiter reports” permission from your organisation administrator.
          </p>
        )}

        {/* 3 Summary Cards (Only on Usage and Inventory) */}
        {(currentType === "usage" || currentType === "inventory") && report.data?.summary && (
          <div className="r-reports-summary-grid">
            {(
              [
                ["period", "Selected period"],
                ["daily", card2Title],
                ["monthly", card3Title],
              ] as const
            ).map(([key, title]) => {
              const metric = report.data!.summary![key];
              return (
                <div className="r-reports-summary-card" key={key}>
                  <div className="r-summary-card-header">
                    <h3 className="r-summary-card-title">{title}</h3>
                  </div>
                  <div className="r-summary-card-body">
                    <div className="r-summary-metric-row">
                      <span className="r-summary-metric-label">Resume unlocks</span>
                      <span className="r-summary-metric-val">{metric.resumeUnlocks.toLocaleString()}</span>
                    </div>
                    <div className="r-summary-metric-row">
                      <span className="r-summary-metric-label">Tokens debited</span>
                      <span className="r-summary-metric-val">{metric.debited.toLocaleString()}</span>
                    </div>
                    <div className="r-summary-metric-row">
                      <span className="r-summary-metric-label">Tokens refunded</span>
                      <span className="r-summary-metric-val">{metric.refunded.toLocaleString()}</span>
                    </div>
                    <div className="r-summary-metric-row">
                      <span className="r-summary-metric-label">Net tokens used</span>
                      <span className="r-summary-metric-val">{metric.net.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* External note between Filter Card and Table Card (For Jobs, Interviews, Offers) */}
      {headerInfo.externalNote && report.data && (
        <div className="r-reports-external-note">
          <span>{headerInfo.externalNote}</span>
        </div>
      )}

      {/* Bottom Table Card */}
      <section className="r-card r-reports-table-card">
        <div className="r-table-card-header">
          <div className="r-table-card-heading">
            <h2 className="r-table-card-title">{headerInfo.title}</h2>
            {headerInfo.hasDivider && <span className="r-table-card-divider">|</span>}
            <span className="r-table-card-count">{headerInfo.countText}</span>
          </div>
          {headerInfo.noteRight && (
            <p className="r-table-card-note">{headerInfo.noteRight}</p>
          )}
        </div>

        {report.isError ? (
          <div className="r-reports-error-wrapper">
            <QueryError error={report.error} retry={() => void report.refetch()} />
          </div>
        ) : report.isPending ? (
          <div className="r-reports-loading" role="status">
            Loading report…
          </div>
        ) : report.data ? (
          <>
            <div className="r-table-scroll">
              <table className="r-report-table">
                <thead>
                  <tr>
                    {displayColumns.map((c) => (
                      <th scope="col" key={c}>
                        {getColumnHeaderLabel(currentType, c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.data.rows.length === 0 ? (
                    <tr>
                      <td colSpan={displayColumns.length} className="r-empty-cell">
                        <div className="r-empty-state">
                          <FileText className="r-empty-icon" size={44} strokeWidth={1.5} />
                          <p className="r-empty-title">{emptyInfo.title}</p>
                          <p className="r-empty-subtitle">{emptyInfo.subtitle}</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    report.data.rows.map((row, i) => (
                      <tr key={i}>
                        {displayColumns.map((c) => (
                          <td key={c}>
                            {renderReportCell(c, row[c], row)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              meta={report.data.pagination}
              onPage={(page) =>
                setParams({
                  ...Object.fromEntries(params),
                  type: currentType,
                  page: String(page),
                })
              }
            />
          </>
        ) : null}
      </section>
    </div>
  );
}
