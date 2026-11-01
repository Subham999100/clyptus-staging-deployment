import { DashboardSearch } from "../recruiter/AdvancedSearchPage";
// ============================================================
// Organisation portal — role-aware dashboard. The API scopes every
// number to what the viewer may see, so one page serves all roles.
// ============================================================

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CalendarDays,
  Coins,
  FileSignature,
  FileText,
  LogIn,
  LogOut,
  Search,
  SquareCheckBig,
  UserCog,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import React from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { fmtNum, fmtRelative, label } from "../lib/format";
import { qk, STALE } from "../lib/queryKeys";
import { usePermissions } from "../lib/session";
import { Button, EmptyState, PageSkeleton } from "../ui/ui";
import "../recruiter/dashboard.css";

interface Dashboard {
  jobs: Record<string, number>;
  funnel: { stage: string; count: number }[];
  applicationsTotal: number;
  interviews: { upcoming: number; feedbackDue: number };
  offers: Record<string, number>;
  hires: number;
  members: { orgAdmins: number; recruiters: number; suspended: number } | null;
  tokens: {
    balance: number;
    spendable: number;
    allocatedToMembers: number;
    myAllocation: { remaining: number } | null;
  } | null;
  openTasks: number;
  alerts: { kind: string; count: number; label: string; link: string }[];
  recentActivity: {
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    actor: string;
  }[];
}

// Gradient stops per funnel stage, in the API's stage order.
const FUNNEL_COLORS: [string, string][] = [
  ["#6366f1", "#8b5cf6"],
  ["#6366f1", "#818cf8"],
  ["#6366f1", "#a78bfa"],
  ["#f59e0b", "#fbbf24"],
  ["#06b6d4", "#22d3ee"],
  ["#10b981", "#34d399"],
  ["#f43f5e", "#fb7185"],
];

type Tone =
  | "orange"
  | "blue"
  | "green"
  | "purple"
  | "amber"
  | "red"
  | "indigo"
  | "sky";

function StatCard({
  label: text,
  value,
  hint,
  icon: Icon,
  to,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon: React.ElementType;
  to: string;
  tone: Tone;
}) {
  return (
    <Link to={to} className={`rd-stat rd-tone-${tone}`}>
      <span className="rd-stat-icon">
        <Icon size={20} />
      </span>
      <span className="rd-stat-body">
        <span className="rd-stat-label">{text}</span>
        <span className="rd-stat-value">{value}</span>
        {hint && <span className="rd-stat-hint">{hint}</span>}
      </span>
      <span className="rd-stat-arrow" aria-hidden="true">
        <ArrowRight size={14} />
      </span>
    </Link>
  );
}

function activityIcon(action: string) {
  const a = action.toLowerCase();
  if (a.includes("logout")) return LogOut;
  if (a.includes("login")) return LogIn;
  if (a.includes("search")) return Search;
  if (a.includes("job")) return FileText;
  if (a.includes("interview")) return CalendarDays;
  if (a.includes("offer")) return FileSignature;
  if (a.includes("member") || a.includes("user")) return UserCog;
  return Activity;
}

function HeroArt() {
  return (
    <div className="rd-hero-art" aria-hidden="true">
      <span className="rd-art-card rd-art-card-back">
        <span className="rd-art-avatar">
          <UserRound size={16} />
        </span>
        <span className="rd-art-lines">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="rd-art-card rd-art-card-front">
        <span className="rd-art-avatar rd-art-avatar-solid">
          <UserRound size={18} />
        </span>
        <span className="rd-art-lines">
          <i />
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="rd-art-lens">
        <UserRound size={30} />
      </span>
      <span className="rd-art-handle" />
      <span className="rd-art-spark rd-art-spark-1" />
      <span className="rd-art-spark rd-art-spark-2" />
    </div>
  );
}

export function DashboardPage() {
  const { me, can, role } = usePermissions();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.dashboard,
    queryFn: () => api.get<Dashboard>("/org/dashboard"),
    staleTime: STALE.list,
  });

  if (isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="The dashboard could not load"
        text="Check your connection and try again."
        action={
          <Button variant="secondary" onClick={() => refetch()}>
            Retry
          </Button>
        }
      />
    );
  }
  if (isLoading || !data) return <PageSkeleton />;

  const activeJobs = (data.jobs.PUBLISHED ?? 0) + (data.jobs.PAUSED ?? 0);
  const openOffers =
    (data.offers.PENDING_APPROVAL ?? 0) +
    (data.offers.APPROVED ?? 0) +
    (data.offers.SENT ?? 0);
  const shortlisted =
    data.funnel.find((f) => f.stage === "SHORTLISTED")?.count ?? 0;
  const isRecruiter = role === "RECRUITER";

  return (
    <div className="rd-dashboard">
      <header className="rd-hero">
        <div>
          <h1>
            Welcome back, {me?.user.firstName}{" "}
            <span className="rd-wave" aria-hidden="true">
              👋
            </span>
          </h1>
          <p>
            {isRecruiter
              ? "Here is what needs your attention today."
              : `Overview of hiring at ${me?.organisation.name}.`}
          </p>
        </div>
        {can("members.read") && (
          <Link to="/org/members" className="rd-hero-action">
            <Button variant="secondary" icon={UserPlus}>
              Team
            </Button>
          </Link>
        )}
        <HeroArt />
      </header>

      {can("candidates.search") && <DashboardSearch />}
      {data.alerts.length > 0 && (
        <div className="rd-alerts">
          {data.alerts.map((a) => (
            <Link key={a.kind} to={a.link} className="rd-alert">
              <AlertTriangle size={16} />
              <span>
                <b>{a.count}</b> {a.label}
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="rd-stats">
        {can("jobs.read.all", "jobs.read.assigned") && (
          <StatCard
            label={isRecruiter ? "My active jobs" : "Active jobs"}
            value={fmtNum(activeJobs)}
            hint={`${data.jobs.DRAFT ?? 0} drafts · ${data.jobs.IN_REVIEW ?? 0} in review`}
            icon={Briefcase}
            tone="orange"
            to="/org/jobs"
          />
        )}
        {can("applications.read.all", "applications.read.assigned") && (
          <StatCard
            label="Applications"
            value={fmtNum(data.applicationsTotal)}
            hint={`${shortlisted} shortlisted`}
            icon={FileText}
            tone="blue"
            to="/org/applications"
          />
        )}
        {can("interviews.read") && (
          <StatCard
            label="Interviews (7 days)"
            value={fmtNum(data.interviews.upcoming)}
            hint={`${data.interviews.feedbackDue} scorecards due from you`}
            icon={CalendarDays}
            tone="green"
            to="/org/interviews"
          />
        )}
        {can("offers.read") && (
          <StatCard
            label="Hires"
            value={fmtNum(data.hires)}
            hint={`${openOffers} open offers`}
            icon={UserCog}
            tone="purple"
            to="/org/offers"
          />
        )}
        {data.members && (
          <StatCard
            label="Team"
            value={fmtNum(data.members.recruiters + data.members.orgAdmins)}
            hint={`${data.members.orgAdmins} admins · ${data.members.recruiters} recruiters`}
            icon={Users}
            tone="sky"
            to="/org/members"
          />
        )}
        {data.tokens && (
          <StatCard
            label={data.tokens.myAllocation ? "My tokens" : "Token balance"}
            value={fmtNum(
              data.tokens.myAllocation
                ? data.tokens.myAllocation.remaining
                : data.tokens.balance,
            )}
            hint={
              data.tokens.myAllocation
                ? `Org balance ${fmtNum(data.tokens.balance)}`
                : `${fmtNum(data.tokens.allocatedToMembers)} allocated to members`
            }
            icon={Coins}
            tone="amber"
            to="/org/tokens"
          />
        )}
        {can("offers.read") && (
          <StatCard
            label="Offers in progress"
            value={fmtNum(openOffers)}
            hint={`${data.offers.PENDING_APPROVAL ?? 0} awaiting approval`}
            icon={FileSignature}
            tone="red"
            to="/org/offers"
          />
        )}
        {can("tasks.use") && (
          <StatCard
            label="Open tasks"
            value={fmtNum(data.openTasks)}
            icon={SquareCheckBig}
            tone="indigo"
            to="/org/tasks"
          />
        )}
      </div>

      <div className="rd-bottom">
        <section className="rd-panel">
          <div className="rd-panel-head">
            <div>
              <h2>Hiring funnel</h2>
              <p>
                {isRecruiter ? "Applications on your jobs" : "All applications"}
              </p>
            </div>
          </div>
          <div className="rd-chart">
            {data.applicationsTotal === 0 ? (
              <EmptyState
                title="No applications yet"
                text="Add candidates to a published job to see the funnel."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.funnel.map((f) => ({
                    ...f,
                    name: label(f.stage),
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
                  barCategoryGap={4}
                >
                  <defs>
                    {FUNNEL_COLORS.map(([from, to], i) => (
                      <linearGradient
                        key={i}
                        id={`rd-funnel-${i}`}
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="0"
                      >
                        <stop offset="0%" stopColor={from} />
                        <stop offset="100%" stopColor={to} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid
                    horizontal={false}
                    strokeDasharray="3 3"
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="#64748b"
                    fontSize={12}
                    width={80}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#fff7ed" }}
                    contentStyle={{
                      borderRadius: 8,
                      borderColor: "#fde3cf",
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={20}>
                    {data.funnel.map((_, i) => (
                      <Cell
                        key={i}
                        fill={`url(#rd-funnel-${i % FUNNEL_COLORS.length})`}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="rd-panel">
          <div className="rd-panel-head">
            <h2>Recent activity</h2>
            {can("audit.read.org", "audit.read.self") && (
              <Link to="/org/audit" className="rd-view-all">
                View all <ArrowRight size={14} />
              </Link>
            )}
          </div>
          {data.recentActivity.length ? (
            <ul className="rd-activity">
              {data.recentActivity.map((a) => {
                const Icon = activityIcon(a.action);
                return (
                  <li key={a.id}>
                    <span className="rd-activity-icon">
                      <Icon size={15} />
                    </span>
                    <span className="rd-activity-text">
                      <span className="rd-activity-actor">{a.actor}</span> -{" "}
                      {label(a.action)}
                    </span>
                    <time dateTime={a.createdAt}>{fmtRelative(a.createdAt)}</time>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No activity yet" />
          )}
        </section>
      </div>
    </div>
  );
}
