import { BulkEmailSheet } from "./BulkEmailSheet";
import { VoiceSearch } from "./VoiceSearch";
import { CommentModal } from "./CommentModal";
import { WhatsAppCampaignSheet } from "./WhatsAppCampaignSheet";
import { SmsDrawer } from "./SmsDrawer";
import { SearchHistory } from "./SearchHistory";
import {
  searchFields,
  searchBody,
  cleanSearch,
  interpretNaturalQuery,
  ExtractedQueryCriteria,
  AGE_OPTIONS,
} from "./search-tools";
import { EducationFilters } from "./EducationFilters";
import { LanguageSelector } from "./LanguageSelector";
import { LocationSelector } from "./LocationSelector";
import { IndustrySelector } from "./IndustrySelector";
import { CompanySelector } from "./CompanySelector";
import { DesignationSelector } from "./DesignationSelector";
import React, { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Mail,
  MessageCircle,
  MessageSquare,
  Smartphone,
  Search,
  SlidersHorizontal,
  FolderPlus,
  Bookmark,
  X,
  Sparkles,
  ChevronDown,
  Bot,
  Globe,
  Unlock,
  Download,
  Phone,
  MapPin,
  Briefcase,
  Lock,
  Check,
  Pencil,
  CheckCheck,
} from "lucide-react";
import { POPULAR_SKILLS, filterAndRankSkills } from "./skills-data";
import { api, errorMessage } from "../lib/api";
import { usePermissions } from "../lib/session";
import { toast } from "../ui/toast";
import { Sheet } from "../ui/ui";
import {
  Folder,
  SavedSearch,
  TalentCard,
  MaskedGlobalCandidate,
  GlobalSearchResponse,
  root,
  talentKeys,
} from "./types";
import { ProfileCard, QueryError } from "./display";
import "./recruiter.css";
import "./search-results.css";

function GlobalCandidateCard({
  candidate: c,
  onUnlock,
  isUnlocking,
  canUnlock,
}: {
  candidate: MaskedGlobalCandidate;
  onUnlock: (userId: string) => void;
  isUnlocking: boolean;
  canUnlock: boolean;
}) {
  const fullName = `${c.firstName} ${c.lastName}`.trim();
  const initials = `${c.firstName?.[0] || ""}${c.lastName?.[0] || ""}`;

  return (
    <article className="r-card r-candidate r-foundit-card" style={{ marginBottom: 16 }}>
      <div className="r-foundit-layout">
        <div className="r-foundit-left">
          <div className="r-foundit-header">
            <div className="r-foundit-avatar" aria-hidden="true">
              {initials || "U"}
            </div>
            <div className="r-foundit-identity">
              <div
                className="r-foundit-name-row"
                style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
              >
                <h2 className="r-foundit-name">
                  <Link to={`/org/candidates/${encodeURIComponent(c.userId)}`} className="r-foundit-name-link">
                    {fullName}
                  </Link>
                </h2>
                {c.isInPool && (
                  <span
                    style={{
                      background: "#e0f2fe",
                      color: "#0369a1",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      fontWeight: 600,
                    }}
                  >
                    Already in your pool
                  </span>
                )}
                {c.isUnlocked ? (
                  <span
                    style={{
                      background: "#dcfce7",
                      color: "#15803d",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      fontWeight: 600,
                    }}
                  >
                    Unlocked
                  </span>
                ) : (
                  <span
                    style={{
                      background: "#fef3c7",
                      color: "#b45309",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      fontWeight: 600,
                    }}
                  >
                    Masked Profile
                  </span>
                )}
              </div>
              <div className="r-foundit-stats">
                <span>
                  <Briefcase size={14} className="r-stat-icon" />
                  {c.experienceYears != null ? `${c.experienceYears} Years Exp` : "Exp not specified"}
                </span>
                {c.currentCompany && (
                  <span>
                    Current: <strong>{c.currentCompany}</strong>
                  </span>
                )}
                {c.location && (
                  <span>
                    <MapPin size={14} className="r-stat-icon" />
                    {c.location}
                  </span>
                )}
              </div>
              {c.headline && (
                <p style={{ margin: "4px 0 0", color: "var(--r-text)", fontWeight: 500 }}>
                  {c.headline}
                </p>
              )}
            </div>
          </div>

          <dl className="r-foundit-meta-dl">
            {c.skills && c.skills.length > 0 && (
              <>
                <dt>Skills:</dt>
                <dd className="r-foundit-skills-wrap">
                  {c.skills.slice(0, 10).map((skill, i) => (
                    <span key={i} className="r-skill-tag">
                      {skill}
                    </span>
                  ))}
                  {c.skills.length > 10 && (
                    <span className="r-skill-tag" style={{ color: "var(--r-muted)" }}>
                      +{c.skills.length - 10} more
                    </span>
                  )}
                </dd>
              </>
            )}

            {c.bio && (
              <>
                <dt>Summary:</dt>
                <dd style={{ color: "var(--r-muted)", fontSize: "13px" }}>
                  {c.bio.length > 200 ? `${c.bio.slice(0, 200)}...` : c.bio}
                </dd>
              </>
            )}
          </dl>
        </div>

        <div className="r-foundit-right">
          <div className="r-foundit-contact-block" style={{ marginTop: 8 }}>
            <div className="r-contact-phone-row">
              <div className="r-phone-bubble" aria-hidden="true">
                <Phone size={13} />
              </div>
              <span className="r-phone-masked">
                {c.isUnlocked && c.phone ? c.phone : "Locked"}
              </span>
            </div>

            <div className="r-contact-phone-row" style={{ marginTop: 4 }}>
              <div className="r-phone-bubble" aria-hidden="true">
                <Mail size={13} />
              </div>
              <span className="r-phone-masked">
                {c.isUnlocked && c.email ? c.email : "Locked"}
              </span>
            </div>

            <div style={{ marginTop: 12 }}>
              {c.isUnlocked ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {c.candidateId && (
                    <button
                      type="button"
                      onClick={() => void api.download(`/org/recruiter/candidates/${encodeURIComponent(c.candidateId!)}/resume/download`, `${`${c.firstName}_${c.lastName}`.replace(/[^a-z0-9_-]/gi, "_")}_Resume`)}
                      className="r-button"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        justifyContent: "center",
                        padding: "6px 12px",
                        fontSize: "12px",
                      }}
                    >
                      <Download size={13} />
                      Download Resume
                    </button>
                  )}
                  {c.candidateId && (
                    <Link
                      to={`/org/candidates/${c.candidateId}`}
                      className="r-link"
                      style={{ fontSize: "12px", textAlign: "center" }}
                    >
                      Open in ATS Workspace →
                    </Link>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="r-primary-btn"
                  disabled={isUnlocking || !canUnlock}
                  onClick={() => onUnlock(c.userId)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "8px 14px",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  <Unlock size={14} />
                  {isUnlocking ? "Unlocking…" : "Unlock contact & resume · 2 tokens"}
                </button>
              )}
              {!c.isUnlocked && !canUnlock && <p className="r-muted">Resume access permission is required to unlock contact and resume.</p>}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

const allowed = searchFields;
const numbers = new Set([
  "activityDays",
  "minExperienceMonths",
  "maxExperienceMonths",
  "updatedDays",
  "minExperience",
  "maxExperience",
  "minSalary",
  "maxSalary",
  "noticeDays",
  "activeDays",
  "page",
  "limit",
]);
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const recorded = useRef(new Set<string>());
  const { can, me } = usePermissions();
  const qc = useQueryClient();
  const serial = params.toString();
  const filters = Object.fromEntries(
    [...params.entries()].filter(([k]) => allowed.includes(k)),
  );
  const globalSupportedFilters = new Set(["search", "skills", "mandatorySkills", "locations", "location", "minExperience", "maxExperience", "page", "limit"]);
  const globalUnsupportedFilters = Object.keys(filters).filter((key) => !globalSupportedFilters.has(key) && Boolean(filters[key]?.trim()));
  const [recent, setRecent] = useState<string[]>([]);
  const [draft, setDraft] = useState(filters);
  const [mobileFilters, setMobileFilters] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [emailTargets, setEmailTargets] = useState<string[]>([]);
  const [emailOpen, setEmailOpen] = useState(false),
    [selecting, setSelecting] = useState(false);
  const [whatsAppTargets, setWhatsAppTargets] = useState<string[]>([]);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [smsTargets, setSmsTargets] = useState<string[]>([]);
  const [smsOpen, setSmsOpen] = useState(false);
  const [commentCandidate, setCommentCandidate] = useState<TalentCard | null>(null);
  const [searchTab, setSearchTab] = useState("Search form BETA");
  const selectionEpoch = useRef(0);
  const selectionKey = JSON.stringify(
    Object.entries(filters)
      .filter(([k]) => !["page", "limit"].includes(k))
      .sort(),
  );
  useEffect(() => {
    setSelected([]);
    selectionEpoch.current++;
  }, [selectionKey]);

  const [folderPicker, setFolderPicker] = useState(false);
  const [folderId, setFolderId] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [searchName, setSearchName] = useState("");
  const [shared, setShared] = useState(false);
  const [jd, setJd] = useState("");
  const [voiceQuery, setVoiceQuery] = useState("");

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const toggleSection = (id: string) => setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  const [keywordPopupOpen, setKeywordPopupOpen] = useState(false);
  const [keywordMatchMode, setKeywordMatchMode] = useState<"any" | "all">("any");
  const [keywordText, setKeywordText] = useState("");

  const [showSalaryThousands, setShowSalaryThousands] = useState(false);
  const [showExpMonths, setShowExpMonths] = useState(false);
  const [showPreferredLocation, setShowPreferredLocation] = useState(false);
  const [showPhd, setShowPhd] = useState(false);
  const [showExcludeCompany, setShowExcludeCompany] = useState(false);

  const [extractedCriteria, setExtractedCriteria] = useState<ExtractedQueryCriteria | null>(null);
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewLocation, setReviewLocation] = useState("");
  const [reviewMinExp, setReviewMinExp] = useState("");
  const [reviewMaxExp, setReviewMaxExp] = useState("");
  const [reviewMinSalLakhs, setReviewMinSalLakhs] = useState("");
  const [reviewMaxSalLakhs, setReviewMaxSalLakhs] = useState("");
  const [reviewNoticeDays, setReviewNoticeDays] = useState("");
  const [reviewWorkMode, setReviewWorkMode] = useState("");

  useEffect(() => {
    if ((Number(draft.minSalary) % 100000 > 0) || (Number(draft.maxSalary) % 100000 > 0)) {
      setShowSalaryThousands(true);
    }
    if (draft.minExperienceMonths || draft.maxExperienceMonths) {
      setShowExpMonths(true);
    }
    if (draft.preferredLocation) {
      setShowPreferredLocation(true);
    }
    if (draft.phd || draft.phdText) {
      setShowPhd(true);
    }
    if (draft.excludeCompany) {
      setShowExcludeCompany(true);
    }
  }, [
    draft.minSalary,
    draft.maxSalary,
    draft.minExperienceMonths,
    draft.maxExperienceMonths,
    draft.preferredLocation,
    draft.phd,
    draft.phdText,
    draft.excludeCompany,
  ]);

  const handleDirectJdSearch = (rawText: string) => {
    if (!rawText.trim()) return;
    const result = interpretNaturalQuery(rawText);
    const cleanParams: Record<string, string> = {
      results: "1",
      page: "1",
      run: crypto.randomUUID(),
    };
    if (result.search?.trim()) cleanParams.search = result.search.trim();
    if (result.location?.trim()) cleanParams.location = result.location.trim();
    if (result.minExperience?.trim()) cleanParams.minExperience = result.minExperience.trim();
    if (result.maxExperience?.trim()) cleanParams.maxExperience = result.maxExperience.trim();
    if (result.minSalary?.trim()) cleanParams.minSalary = result.minSalary.trim();
    if (result.maxSalary?.trim()) cleanParams.maxSalary = result.maxSalary.trim();
    if (result.noticeDays?.trim()) cleanParams.noticeDays = result.noticeDays.trim();
    if (result.workMode?.trim()) cleanParams.workMode = result.workMode.trim();
    if (
      result.search &&
      (result.search.includes(" OR ") ||
        result.search.includes(" AND ") ||
        result.search.includes('"'))
    ) {
      cleanParams.booleanMode = "true";
    }
    setDraft(cleanParams);
    setParams(cleanParams);
    setSearchTab("Search form BETA");
    setExtractedCriteria(null);
  };
  const handleExtract = handleDirectJdSearch;
  useEffect(() => {
    setDraft(
      Object.fromEntries(
        [...new URLSearchParams(serial)].filter(([k]) => allowed.includes(k)),
      ),
    );
  }, [serial]);
  useEffect(() => {
    if (!me?.user.id) return;
    try {
      const stored: unknown = JSON.parse(
        sessionStorage.getItem(`clyptus_recent_searches:${me.user.id}`) ?? "[]",
      );
      setRecent(
        Array.isArray(stored)
          ? stored.filter((v): v is string => typeof v === "string").slice(0, 8)
          : [],
      );
    } catch {
      setRecent([]);
    }
  }, [me?.user.id]);
  const [searchScope, setSearchScope] = useState<"my" | "global">("my");

  const result = useQuery({
    queryKey: [...talentKeys, "search", filters],
    queryFn: () => api.page<TalentCard>(`${root}/candidates`, filters),
    enabled: searchScope === "my",
    staleTime: 15000,
  });

  const globalResult = useQuery({
    queryKey: [...talentKeys, "global-search", filters],
    queryFn: () =>
      api.post<GlobalSearchResponse>(`${root}/global-search`, {
        keyword: filters.search?.trim() || undefined,
        skills: filters.skills
          ? filters.skills.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined,
        mandatorySkills: filters.mandatorySkills?.split(",").map((s) => s.trim()).filter(Boolean),
        locations: [...(filters.locations?.split(",").map((s) => s.trim()).filter(Boolean) ?? []), ...(filters.location?.trim() ? [filters.location.trim()] : [])],
        minExperience: filters.minExperience ? Number(filters.minExperience) : undefined,
        maxExperience: filters.maxExperience ? Number(filters.maxExperience) : undefined,
        location: filters.location?.trim() || undefined,
        page: Number(filters.page || 1),
        limit: Math.min(Number(filters.limit || 20), 25),
      }),
    enabled: searchScope === "global" && can("candidates.search") && globalUnsupportedFilters.length === 0,
    staleTime: 15000,
  });
  const suggestions = useQuery({ queryKey: [...talentKeys, "search-suggestions"], queryFn: () => api.get<{ skills: string[]; locations: string[] }>(`${root}/search-suggestions`), staleTime: 5 * 60_000 });

  const unlockMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post<{ unlocked: boolean; charged: boolean; candidate: any }>(
        `${root}/global-candidates/${userId}/unlock`,
        {},
      ),
    onSuccess: (res) => {
      toast.success(
        res.charged
          ? "Candidate unlocked successfully! 2 tokens charged."
          : "Candidate unlocked (free applicant access).",
      );
      void qc.invalidateQueries({ queryKey: [...talentKeys, "global-search"] });
      void qc.invalidateQueries({ queryKey: talentKeys });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const run = params.get("run");
  useEffect(() => {
    if (
      !run ||
      !result.data ||
      result.isFetching ||
      !can("candidates.search") ||
      recorded.current.has(run)
    )
      return;
    recorded.current.add(run);
    void api
      .post(`${root}/recent-searches`, {
        requestId: run,
        filters: searchBody(filters),
      })
      .then(() =>
        qc.invalidateQueries({ queryKey: [...talentKeys, "recent-searches"] }),
      )
      .catch(() => {
        recorded.current.delete(run);
      });
  }, [run, result.data, result.isFetching, can]);
  const folders = useQuery({
    queryKey: [...talentKeys, "folders"],
    queryFn: () => api.get<Folder[]>(`${root}/folders`),
    enabled: can("candidates.save"),
  });
  const searches = useQuery({
    queryKey: [...talentKeys, "searches"],
    queryFn: () => api.get<SavedSearch[]>(`${root}/searches`),
    enabled: can("candidates.search"),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: talentKeys });
  };
  const addFolder = useMutation({
    mutationFn: () =>
      api.post<Folder>(`${root}/folders`, { name: newFolder.trim() }),
    onSuccess: (r) => {
      setFolderId(r.id);
      setNewFolder("");
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addToFolder = useMutation({
    mutationFn: () =>
      api.post(`${root}/folders/${folderId}/candidates`, {
        candidateIds: selected,
      }),
    onSuccess: () => {
      refresh();
      setSelected([]);
      setFolderPicker(false);
      toast.success("Added to folder");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () =>
      api.post(`${root}/folders/${filters.folderId}/remove`, {
        candidateIds: selected,
      }),
    onSuccess: () => {
      refresh();
      setSelected([]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const deleteFolder = useMutation({
    mutationFn: (id: string) => api.del(`${root}/folders/${id}`),
    onSuccess: () => {
      setParams({ results: "1" });
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveSearch = useMutation({
    mutationFn: () =>
      api.post(`${root}/searches`, {
        name: searchName.trim(),
        shared,
        filters: Object.fromEntries(
          Object.entries(filters).map(([k, v]) => [
            k,
            numbers.has(k) ? Number(v) : v,
          ]),
        ),
      }),
    onSuccess: () => {
      refresh();
      setSaveOpen(false);
      setSearchName("");
      toast.success("Search saved");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const deleteSearch = useMutation({
    mutationFn: (id: string) => api.del(`${root}/searches/${id}`),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const change = (key: string, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const apply = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    let currentDraft = { ...draft };
    if (searchTab === "Search by Job Description") {
      if (!jd.trim()) return;
      handleDirectJdSearch(jd);
      return;
    } else if (searchTab === "Voice Search") {
      if (!voiceQuery.trim()) return;
      handleDirectJdSearch(voiceQuery);
      return;
    }

    if (
      currentDraft.minSalary &&
      currentDraft.maxSalary &&
      Number(currentDraft.minSalary) > Number(currentDraft.maxSalary)
    ) {
      toast.error("Minimum salary exceeds maximum.");
      return;
    }

    const minTot =
      Number(currentDraft.minExperience || 0) * 12 +
      Number(currentDraft.minExperienceMonths || 0);
    const maxTot =
      Number(currentDraft.maxExperience || 0) * 12 +
      Number(currentDraft.maxExperienceMonths || 0);
    if (currentDraft.maxExperience && minTot > maxTot) {
      toast.error("Minimum experience exceeds maximum.");
      return;
    }

    for (const k of ["ug", "pg", "phd"] as const) {
      if (
        currentDraft[k] === "specific" &&
        !currentDraft[`${k}Text`]?.trim() &&
        !currentDraft[`${k}Course`]?.trim() &&
        !currentDraft[`${k}Institute`]?.trim() &&
        !currentDraft[`${k}YearFrom`] &&
        !currentDraft[`${k}YearTo`]
      ) {
        toast.error(`Enter the specific ${k.toUpperCase()} qualification details.`);
        return;
      }
      if (
        currentDraft[`${k}YearFrom`] &&
        currentDraft[`${k}YearTo`] &&
        Number(currentDraft[`${k}YearFrom`]) > Number(currentDraft[`${k}YearTo`])
      ) {
        toast.error(`Passing year From cannot be after To for ${k.toUpperCase()}.`);
        return;
      }
    }
    if (
      currentDraft.minAge &&
      currentDraft.maxAge &&
      Number(currentDraft.minAge) > Number(currentDraft.maxAge)
    ) {
      toast.error("Minimum age exceeds maximum.");
      return;
    }
    
    setParams(
      Object.fromEntries(
        Object.entries({
          ...currentDraft,
          page: "1",
          results: "1",
          run: crypto.randomUUID(),
        }).filter(([, v]) => v !== ""),
      ),
    );
    setMobileFilters(false);
    if (me?.user.id && currentDraft.search?.trim()) {
      const next = [
        currentDraft.search.trim(),
        ...recent.filter((s) => s !== currentDraft.search?.trim()),
      ].slice(0, 8);
      setRecent(next);
      try {
        sessionStorage.setItem(
          `clyptus_recent_searches:${me.user.id}`,
          JSON.stringify(next),
        );
      } catch {
        /* Optional tab-local history. */
      }
    }
  };
  const update = (key: string, value: string) =>
    setParams({
      ...filters,
      results: "1",
      ...(params.get("run") ? { run: params.get("run")! } : {}),
      [key]: value,
      ...(key !== "page" ? { page: "1" } : {}),
    });
  const toggle = (id: string) =>
    setSelected((ids) =>
      ids.includes(id)
        ? ids.filter((x) => x !== id)
        : ids.length < 1000
          ? [...ids, id]
          : ids,
    );
  const rows = result.data?.data ?? [];
  const meta = result.data?.meta;
  function field(key: string, label: string, type = "text", max?: number) {
    return (
      <label className="r-field">
        {label}
        <input
          value={draft[key] ?? ""}
          type={type}
          min={type === "number" ? 0 : undefined}
          max={max}
          maxLength={key === "skills" || key === "mandatorySkills" || key === "locations" ? 800 : 120}
          list={key === "skills" || key === "mandatorySkills" ? "recruiter-skill-suggestions" : key === "locations" || key === "location" ? "recruiter-location-suggestions" : undefined}
          onChange={(e) => change(key, e.target.value)}
        />
        {key === "skills" || key === "mandatorySkills" ? <datalist id="recruiter-skill-suggestions">{suggestions.data?.skills?.map((value) => <option key={value} value={value} />)}</datalist> : null}
        {key === "locations" || key === "location" ? <datalist id="recruiter-location-suggestions">{suggestions.data?.locations?.map((value) => <option key={value} value={value} />)}</datalist> : null}
      </label>
    );
  }
  return (
    <div className="recruiter-workspace r-sr">
      <header className="r-heading r-sr-heading">
        <div>
          <h1 className="r-sr-title">
            <Sparkles size={26} className="r-sr-spark" aria-hidden="true" /> Find the right candidates with AI
          </h1>
          <p className="r-sr-subtitle">
            Use powerful filters to search and discover the best talent for your open roles.
          </p>
        </div>
        <span className="r-country r-sr-country">
          India <ChevronDown size={14} />
        </span>
      </header>
      <form onSubmit={apply} className="r-search-form">
        <div className="r-tabs r-source-tabs r-sr-search-tabs">
          {["Search form BETA", "Search by Job Description", "Voice Search"].map((tab) => (
            <button
              type="button"
              key={tab}
              className={searchTab === tab ? "active" : ""}
              onClick={() => setSearchTab(tab)}
            >
              {tab === "Search form BETA" ? (
                <>Search form <span className="r-sr-beta">BETA</span></>
              ) : (
                tab
              )}
            </button>
          ))}
        </div>
        {searchTab === "Search form BETA" && (
          <div className="r-ai-results-banner">
            <div className="r-ai-banner-left">
              <Sparkles size={18} style={{ color: "#7c3aed" }} />
              <span className="r-ai-banner-title">
                AI - generated results for{" "}
                <strong>
                  {filters.search
                    ? `("${filters.search}")`
                    : filters.skills
                      ? `("${filters.skills}")`
                      : "All matching candidates in talent pool"}
                </strong>
              </span>
              <Link
                to={`/org/candidates?${new URLSearchParams({
                  ...cleanSearch({ ...filters, ...draft }),
                  mode: "form",
                }).toString()}`}
                className="r-ai-modify-link"
              >
                Modify search
              </Link>
            </div>
            <button
              type="button"
              className="r-save-search-btn"
              onClick={() => setSaveOpen(true)}
            >
              <Bookmark size={15} /> Save search
            </button>
          </div>
        )}
        {searchTab === "Voice Search" && (
          <VoiceSearch 
            value={voiceQuery}
            onChange={(text) => setVoiceQuery(text)}
            onGenerate={() => handleDirectJdSearch(voiceQuery)}
          />
        )}
        {searchTab === "Search by Job Description" && (
          <div style={{ padding: "0 4px", marginBottom: "24px" }}>
            <h2 style={{ margin: "0 0 16px" }}>Find the right candidate matches in seconds!</h2>
            <div className="r-jd-search-grid">
              <div>
                <div style={{ border: "1px solid var(--r-border)", borderRadius: "12px", overflow: "hidden", background: "white" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--r-border)", fontSize: "13px", color: "var(--r-text)", fontWeight: 600 }}>
                    Write or paste job description here to search
                  </div>
                  <div style={{ position: "relative" }}>
                    <textarea
                      value={jd}
                      maxLength={5000}
                      onChange={(e) => setJd(e.target.value.slice(0, 5000))}
                      placeholder="Paste job description here, e.g. 'Looking for a Senior Backend Engineer with 5+ years of experience in Java, Spring Boot and AWS in Bengaluru with notice period under 30 days'..."
                      style={{ width: "100%", height: "220px", border: "none", outline: "none", resize: "none", padding: "16px", fontSize: "1rem", color: "#333", fontFamily: "inherit" }}
                    />
                    <div style={{ position: "absolute", bottom: "16px", right: "16px", background: "#10b981", color: "white", borderRadius: "4px", padding: "4px", display: "flex" }}>
                      <Bot size={16} />
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", fontSize: "0.8rem", color: "var(--r-muted)", marginTop: "8px" }}>
                  {jd.length}/5000 characters limit
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "16px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setJd("");
                      setExtractedCriteria(null);
                    }}
                    className="r-link"
                    style={{ fontSize: "0.9rem", fontWeight: 600 }}
                  >
                    Clear All
                  </button>
                  <button 
                    type="button" 
                    disabled={!jd.trim()}
                    onClick={() => handleDirectJdSearch(jd)}
                    className="r-button r-primary"
                  >
                    Search Candidates
                  </button>
                </div>
              </div>
              <div>
                <SearchHistory />
              </div>
            </div>
          </div>
        )}



        {searchTab === "Search form BETA" && (
        <>
          <button
            type="button"
            className="r-button r-mobile-filters"
            aria-expanded={mobileFilters}
            onClick={() => setMobileFilters((v) => !v)}
          >
            <SlidersHorizontal size={16} />
            Filters
          </button>
          <div className="r-search-grid">
            <aside
              className={`r-filter-panel ${mobileFilters ? "r-filters-open" : ""}`}
              aria-label="Candidate filters"
            >
              {/* Filters Header Row */}
              <div className="r-filters-header-row">
                <h2 className="r-filters-title">Filters</h2>
                {Object.keys(filters).some((k) => !["page", "limit", "sort", "results", "run"].includes(k) && Boolean(filters[k])) && (
                  <button
                    type="button"
                    className="r-clear-all-link"
                    onClick={() => {
                      setDraft({});
                      setParams({ results: "1" });
                    }}
                  >
                    Clear All
                  </button>
                )}
              </div>

              {/* Applied Filters Summary Pills */}
              {(() => {
                const pills: Array<{ id: string; label: string; onRemove: () => void }> = [];
                if (filters.minExperience || filters.maxExperience) {
                  const lbl = filters.minExperience && filters.maxExperience
                    ? `${filters.minExperience}-${filters.maxExperience} yrs`
                    : filters.minExperience
                      ? `${filters.minExperience} years+`
                      : `Upto ${filters.maxExperience} yrs`;
                  pills.push({
                    id: "exp",
                    label: lbl,
                    onRemove: () => {
                      const copy = { ...filters };
                      delete copy.minExperience;
                      delete copy.maxExperience;
                      setParams(copy);
                    },
                  });
                }
                if (filters.noticeDays) {
                  const lbl = filters.noticeDays === "0" ? "Immediate joiner" : `Upto ${filters.noticeDays} days`;
                  pills.push({ id: "notice", label: lbl, onRemove: () => update("noticeDays", "") });
                }
                if (filters.location) {
                  pills.push({ id: "loc", label: filters.location, onRemove: () => update("location", "") });
                }
                if (filters.skills) {
                  pills.push({ id: "skills", label: filters.skills, onRemove: () => update("skills", "") });
                }
                if (filters.company) {
                  pills.push({ id: "company", label: filters.company, onRemove: () => update("company", "") });
                }
                if (filters.designation) {
                  pills.push({ id: "desig", label: filters.designation, onRemove: () => update("designation", "") });
                }
                if (filters.minSalary || filters.maxSalary) {
                  const lbl = filters.minSalary
                    ? `₹${Math.floor(Number(filters.minSalary) / 100000)}L+`
                    : `Upto ₹${Math.floor(Number(filters.maxSalary || 0) / 100000)}L`;
                  pills.push({
                    id: "salary",
                    label: lbl,
                    onRemove: () => {
                      const copy = { ...filters };
                      delete copy.minSalary;
                      delete copy.maxSalary;
                      setParams(copy);
                    },
                  });
                }
                if (filters.industry) {
                  pills.push({ id: "industry", label: filters.industry, onRemove: () => update("industry", "") });
                }
                if (filters.workMode) {
                  pills.push({ id: "workMode", label: filters.workMode, onRemove: () => update("workMode", "") });
                }
                if (filters.languages || filters.language) {
                  const lbl = filters.languages || filters.language;
                  pills.push({
                    id: "languages",
                    label: lbl,
                    onRemove: () => {
                      const copy = { ...filters };
                      delete copy.languages;
                      delete copy.language;
                      setParams(
                        Object.fromEntries(
                          Object.entries(copy).filter(([, v]) => v !== ""),
                        ),
                      );
                    },
                  });
                }

                if (!pills.length) return null;
                return (
                  <div className="r-applied-filters-section">
                    <div className="r-applied-count-label">
                      {pills.length} Filters Applied
                    </div>
                    <div className="r-applied-chips-wrap">
                      {pills.map((pill) => (
                        <span key={pill.id} className="r-applied-chip">
                          {pill.label}
                          <button
                            type="button"
                            onClick={pill.onRemove}
                            className="r-applied-chip-remove"
                            aria-label={`Remove ${pill.label}`}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Find keywords within results - Matching Reference Image 1 */}
              <div className="r-find-keywords-container">
                <div className="r-find-keywords-header-row">
                  <div className="r-find-keywords-label">Find keywords within results</div>
                  {Boolean(draft.search || filters.search) && (
                    <div className="r-find-keywords-status-group">
                      <CheckCheck size={16} className="r-keywords-checkcheck-icon" />
                      <button
                        type="button"
                        className="r-keywords-clear-link"
                        onClick={() => {
                          change("search", "");
                          setKeywordText("");
                          update("search", "");
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                <div className="r-find-keywords-input-wrap">
                  <Search size={16} className="r-find-keywords-icon" />
                  <input
                    aria-label="Keywords"
                    maxLength={500}
                    value={keywordText}
                    onChange={(e) => {
                      setKeywordText(e.target.value);
                      change("search", e.target.value);
                    }}
                    onFocus={() => setKeywordPopupOpen(true)}
                    placeholder="Enter keywords here"
                    className="r-find-keywords-input"
                  />
                  {keywordText && (
                    <button
                      type="button"
                      className="r-find-keywords-clear"
                      onClick={() => {
                        setKeywordText("");
                        change("search", "");
                      }}
                      aria-label="Clear keywords"
                    >
                      <X size={14} />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="r-find-keywords-submit-btn"
                    aria-label="Search"
                    style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0,0,0,0)", border: 0 }}
                  >
                    Search
                  </button>
                </div>

                {/* Active keyword pills matching Reference Image 1 */}
                {Boolean(draft.search || filters.search) && (
                  <div className="r-keyword-pills-list">
                    {(() => {
                      const rawQuery = draft.search || filters.search || "";
                      const groups = rawQuery.includes(";")
                        ? rawQuery.split(";").map((g) => g.trim()).filter(Boolean)
                        : [rawQuery];
                      return groups.map((grp, idx) => {
                        const cleanTerms = grp
                          .split(/ AND | OR |,/i)
                          .map((s) => s.replace(/^[("']+|[)"']+$/g, "").trim())
                          .filter(Boolean);
                        if (!cleanTerms.length) return null;
                        const displayLabel = cleanTerms.join(", ");
                        const prefix = keywordMatchMode === "all" ? "All" : "Any";
                        return (
                          <div key={idx} className="r-keyword-result-pill">
                            <span className="r-keyword-result-text">
                              <span className="r-keyword-result-prefix">{prefix}:</span> {displayLabel}
                            </span>
                            <button
                              type="button"
                              className="r-keyword-result-edit-btn"
                              onClick={() => {
                                setKeywordPopupOpen(true);
                              }}
                              aria-label={`Edit ${displayLabel}`}
                            >
                              <Pencil size={13} />
                            </button>
                            <span className="r-keyword-result-pipe">|</span>
                            <button
                              type="button"
                              className="r-keyword-result-remove-btn"
                              onClick={() => {
                                const nextGroups = groups.filter((_, i) => i !== idx);
                                const nextVal = nextGroups.join("; ");
                                change("search", nextVal);
                                update("search", nextVal);
                              }}
                              aria-label={`Remove ${displayLabel}`}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}

                {/* Interactive Card Popup matching Reference Image 1 */}
                {keywordPopupOpen && (
                  <div className="r-keyword-popup-card">
                    <div className="r-keyword-popup-header">
                      <span>Find keywords within results</span>
                      <button
                        type="button"
                        onClick={() => setKeywordPopupOpen(false)}
                        className="r-keyword-popup-close"
                        aria-label="Close keyword popup"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className="r-keyword-popup-match-row">
                      <span>Match:</span>
                      <label className="r-keyword-popup-radio">
                        <input
                          type="radio"
                          name="keywordMatchMode"
                          checked={keywordMatchMode === "any"}
                          onChange={() => setKeywordMatchMode("any")}
                        />
                        Any Keyword
                      </label>
                      <label className="r-keyword-popup-radio">
                        <input
                          type="radio"
                          name="keywordMatchMode"
                          checked={keywordMatchMode === "all"}
                          onChange={() => setKeywordMatchMode("all")}
                        />
                        All Keywords
                      </label>
                    </div>
                    {(() => {
                      const chips = (draft.search || "")
                        .split(/ AND | OR |,/i)
                        .map((s) => s.replace(/^[("']+|[)"']+$/g, "").trim())
                        .filter(Boolean);
                      return (
                        <>
                          <div className="r-keyword-popup-chips-input">
                            <Search size={16} className="r-find-keywords-icon" />
                            {chips.map((chip) => (
                              <span key={chip} className="r-keyword-chip-tag">
                                {chip}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = chips.filter((c) => c !== chip);
                                    change("search", next.join(", "));
                                  }}
                                  aria-label={`Remove ${chip}`}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))}
                            <input
                              value={keywordText}
                              onChange={(e) => setKeywordText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  if (keywordText.trim()) {
                                    const next = [...chips, keywordText.trim()];
                                    change("search", next.join(", "));
                                    setKeywordText("");
                                  }
                                }
                              }}
                              placeholder={chips.length ? "" : "Enter keywords here"}
                              className="r-keyword-popup-text-field"
                            />
                            {(chips.length > 0 || keywordText) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setKeywordText("");
                                  change("search", "");
                                }}
                                className="r-find-keywords-clear"
                                aria-label="Clear all keywords"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                          {keywordText.trim() && (
                            <div className="r-keyword-popup-suggestions">
                              {filterAndRankSkills(keywordText, chips)
                                .slice(0, 8)
                                .map((suggested) => (
                                  <div
                                    key={suggested}
                                    className="r-keyword-popup-suggestion-item"
                                    onClick={() => {
                                      const next = [...chips, suggested];
                                      change("search", next.join(", "));
                                      setKeywordText("");
                                    }}
                                  >
                                    {suggested}
                                  </div>
                                ))}
                            </div>
                          )}
                        </>
                      );
                    })()}
                    <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="r-button r-primary"
                        style={{ fontSize: "12px", padding: "6px 14px", background: "#7c3aed" }}
                        onClick={() => {
                          if (keywordText.trim()) {
                            const chips = (draft.search || "")
                              .split(/ AND | OR |,/i)
                              .map((s) => s.replace(/^[("']+|[)"']+$/g, "").trim())
                              .filter(Boolean);
                            const next = [...chips, keywordText.trim()];
                            change("search", next.join(", "));
                            setKeywordText("");
                          }
                          setKeywordPopupOpen(false);
                          apply();
                        }}
                      >
                        Apply keyword
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 1. Location */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["location"] ? "open" : ""}`}
                  onClick={() => toggleSection("location")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Location</span>
                    {(draft.location || draft.locations || draft.preferredLocation) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("location", "");
                            change("locations", "");
                            change("preferredLocation", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["location"] ? "Collapse Location" : "Expand Location"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("location");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["location"] && (
                  <div className="r-accordion-body">
                    <LocationSelector
                      value={draft.location}
                      locationsValue={draft.locations}
                      includePreferred={draft.includePreferred === "true"}
                      onToggleIncludePreferred={(checked) =>
                        change("includePreferred", checked ? "true" : "")
                      }
                      onChange={(location, locations) => {
                        change("location", location);
                        change("locations", locations);
                      }}
                      placeholder="Enter location"
                    />
                    {showPreferredLocation ? (
                      <div style={{ marginTop: "12px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                          <span style={{ fontSize: "12px", fontWeight: 500, color: "var(--r-text)" }}>
                            Preferred location
                          </span>
                          <button
                            type="button"
                            className="r-link"
                            style={{ fontSize: "11px", color: "var(--r-muted)" }}
                            onClick={() => {
                              change("preferredLocation", "");
                              setShowPreferredLocation(false);
                            }}
                          >
                            Remove
                          </button>
                        </div>
                        <LocationSelector
                          value={draft.preferredLocation}
                          onChange={(locationVal) => change("preferredLocation", locationVal)}
                          placeholder="Enter preferred location"
                          hideToggle={true}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="r-link"
                        style={{ marginTop: "10px" }}
                        onClick={() => setShowPreferredLocation(true)}
                      >
                        + Add different preferred location
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Experience (yrs) */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["experience"] ? "open" : ""}`}
                  onClick={() => toggleSection("experience")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Experience (yrs)</span>
                    {(draft.minExperience || draft.maxExperience) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("minExperience", "");
                            change("maxExperience", "");
                            change("minExperienceMonths", "");
                            change("maxExperienceMonths", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["experience"] ? "Collapse Experience" : "Expand Experience"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("experience");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["experience"] && (
                  <div className="r-accordion-body">
                    <div className="r-pair">
                      {field("minExperience", "Minimum", "number", 60)}
                      {field("maxExperience", "Maximum", "number", 60)}
                    </div>
                    {showExpMonths ? (
                      <div className="r-pair" style={{ marginTop: "8px" }}>
                        {field("minExperienceMonths", "+ Min Months", "number", 11)}
                        {field("maxExperienceMonths", "+ Max Months", "number", 11)}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="r-link"
                        style={{ marginTop: "8px" }}
                        onClick={() => setShowExpMonths(true)}
                      >
                        + Add Months
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Notice period */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["notice"] ? "open" : ""}`}
                  onClick={() => toggleSection("notice")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Notice period</span>
                    {(draft.noticeDays || draft.servingNotice === "true") && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("noticeDays", "");
                            change("servingNotice", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["notice"] ? "Collapse Notice period" : "Expand Notice period"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("notice");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["notice"] && (
                  <div className="r-accordion-body">
                    <div className="r-chip-options" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                      {[
                        ["Immediate joiner", "0"],
                        ["Upto 30 days", "30"],
                        ["Upto 45 days", "45"],
                        ["Upto 60 days", "60"],
                        ["Upto 90 days", "90"],
                        ["Any", ""],
                      ].map(([label, val]) => {
                        const isActive = val === "" ? !draft.noticeDays : draft.noticeDays === val;
                        return (
                          <button
                            type="button"
                            key={label}
                            className={`r-chip ${isActive ? "active" : ""}`}
                            onClick={() => {
                              if (val === "") {
                                change("noticeDays", "");
                              } else {
                                change("noticeDays", draft.noticeDays === val ? "" : val);
                              }
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <small style={{ fontWeight: 600, display: "block", marginBottom: "8px" }}>Include candidates:</small>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.includeUnknownNotice === "true"}
                        onChange={(e) => change("includeUnknownNotice", e.target.checked ? "true" : "")}
                      />
                      Without notice period
                    </label>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.servingNotice === "true"}
                        onChange={(e) => change("servingNotice", e.target.checked ? "true" : "")}
                      />
                      Serving notice period
                    </label>
                  </div>
                )}
              </div>

              {/* 4. Annual Salary */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["salary"] ? "open" : ""}`}
                  onClick={() => toggleSection("salary")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Annual Salary</span>
                    {(draft.minSalary || draft.maxSalary) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("minSalary", "");
                            change("maxSalary", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["salary"] ? "Collapse Annual Salary" : "Expand Annual Salary"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("salary");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["salary"] && (
                  <div className="r-accordion-body">
                    <div className="r-pair">
                      <label className="r-field">
                        Minimum Lacs
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={draft.minSalary ? Math.floor(Number(draft.minSalary) / 100000) || "" : ""}
                          onChange={(e) => {
                            const lac = e.target.value;
                            const th = draft.minSalary ? Math.floor((Number(draft.minSalary) % 100000) / 1000) : 0;
                            if (!lac && !th) change("minSalary", "");
                            else change("minSalary", String(Number(lac || 0) * 100000 + th * 1000));
                          }}
                        />
                      </label>
                      <label className="r-field">
                        Maximum Lacs
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={draft.maxSalary ? Math.floor(Number(draft.maxSalary) / 100000) || "" : ""}
                          onChange={(e) => {
                            const lac = e.target.value;
                            const th = draft.maxSalary ? Math.floor((Number(draft.maxSalary) % 100000) / 1000) : 0;
                            if (!lac && !th) change("maxSalary", "");
                            else change("maxSalary", String(Number(lac || 0) * 100000 + th * 1000));
                          }}
                        />
                      </label>
                    </div>
                    {showSalaryThousands ? (
                      <div className="r-pair" style={{ marginTop: "8px" }}>
                        <label className="r-field">
                          + Min Thousands
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={draft.minSalary ? Math.floor((Number(draft.minSalary) % 100000) / 1000) || "" : ""}
                            onChange={(e) => {
                              const th = e.target.value;
                              const lac = draft.minSalary ? Math.floor(Number(draft.minSalary) / 100000) : 0;
                              if (!lac && !th) change("minSalary", "");
                              else change("minSalary", String(lac * 100000 + Number(th || 0) * 1000));
                            }}
                          />
                        </label>
                        <label className="r-field">
                          + Max Thousands
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={draft.maxSalary ? Math.floor((Number(draft.maxSalary) % 100000) / 1000) || "" : ""}
                            onChange={(e) => {
                              const th = e.target.value;
                              const lac = draft.maxSalary ? Math.floor(Number(draft.maxSalary) / 100000) : 0;
                              if (!lac && !th) change("maxSalary", "");
                              else change("maxSalary", String(lac * 100000 + Number(th || 0) * 1000));
                            }}
                          />
                        </label>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="r-link"
                        style={{ marginTop: "8px" }}
                        onClick={() => setShowSalaryThousands(true)}
                      >
                        + Add Thousand
                      </button>
                    )}
                    <label className="r-check" style={{ marginTop: "12px" }}>
                      <input
                        type="checkbox"
                        checked={draft.includeUnknownSalary === "true"}
                        onChange={(e) => change("includeUnknownSalary", e.target.checked ? "true" : "")}
                      />
                      Include profiles who have not mentioned current salary
                    </label>
                  </div>
                )}
              </div>

              {/* 5. Education */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["education"] ? "open" : ""}`}
                  onClick={() => toggleSection("education")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Education</span>
                    {(draft.ug || draft.pg || draft.phd || draft.education) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("ug", "");
                            change("pg", "");
                            change("phd", "");
                            change("education", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["education"] ? "Collapse Education" : "Expand Education"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("education");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["education"] && (
                  <div className="r-accordion-body">
                    <EducationFilters
                      values={draft}
                      set={(k, v) => change(k, v)}
                      showPhd={
                        showPhd ||
                        draft.showPhd === "true" ||
                        !!draft.phd ||
                        !!draft.phdCourse ||
                        !!draft.phdInstitute ||
                        !!draft.phdYearFrom ||
                        !!draft.phdYearTo
                      }
                      setShowPhd={(show) => {
                        setShowPhd(show);
                        change("showPhd", show ? "true" : "false");
                      }}
                    />
                  </div>
                )}
              </div>

              {/* 6. Industry */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["industry"] ? "open" : ""}`}
                  onClick={() => toggleSection("industry")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Industry</span>
                    {draft.industry && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("industry", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["industry"] ? "Collapse Industry" : "Expand Industry"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("industry");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["industry"] && (
                  <div className="r-accordion-body">
                    <IndustrySelector
                      value={draft.industry}
                      onChange={(industry) => change("industry", industry)}
                      placeholder="Enter industry"
                    />
                    <small style={{ fontWeight: 600, display: "block", margin: "12px 0 8px" }}>Match in:</small>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.industryScope === "current"}
                        onChange={(e) => change("industryScope", e.target.checked ? "current" : "any")}
                      />
                      Current industry only
                    </label>
                    <small style={{ fontWeight: 600, display: "block", margin: "12px 0 8px" }}>Suggested</small>
                    <button
                      type="button"
                      className={`r-chip ${draft.industry === "Information Services" ? "active" : ""}`}
                      onClick={() => change("industry", draft.industry === "Information Services" ? "" : "Information Services")}
                    >
                      Information Services
                    </button>
                  </div>
                )}
              </div>

              {/* 7. Company */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["company"] ? "open" : ""}`}
                  onClick={() => toggleSection("company")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Company</span>
                    {(draft.company || draft.excludeCompany) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("company", "");
                            change("excludeCompany", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["company"] ? "Collapse Company" : "Expand Company"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("company");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["company"] && (
                  <div className="r-accordion-body">
                    <CompanySelector
                      value={draft.company}
                      onChange={(company) => change("company", company)}
                      placeholder="Enter company name"
                    />
                    <small style={{ fontWeight: 600, display: "block", margin: "12px 0 8px" }}>Include:</small>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.companyScope === "current"}
                        onChange={(e) => change("companyScope", e.target.checked ? "current" : "any")}
                      />
                      Current employees only
                    </label>
                    {showExcludeCompany ? (
                      <div style={{ marginTop: "10px" }}>
                        {field("excludeCompany", "Exclude company")}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="r-link"
                        style={{ marginTop: "12px" }}
                        onClick={() => setShowExcludeCompany(true)}
                      >
                        + Add company to exclude from search
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 8. Designation */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["designation"] ? "open" : ""}`}
                  onClick={() => toggleSection("designation")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Designation</span>
                    {draft.designation && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("designation", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["designation"] ? "Collapse Designation" : "Expand Designation"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("designation");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["designation"] && (
                  <div className="r-accordion-body">
                    <DesignationSelector
                      value={draft.designation}
                      onChange={(val) => change("designation", val)}
                      placeholder="Search designation"
                    />
                    <small style={{ fontWeight: 600, display: "block", margin: "12px 0 8px" }}>Match in:</small>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.designationScope === "current"}
                        onChange={(e) => change("designationScope", e.target.checked ? "current" : "any")}
                      />
                      Current designation only
                    </label>
                  </div>
                )}
              </div>

              {/* 9. Key Skills */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["skills"] ? "open" : ""}`}
                  onClick={() => toggleSection("skills")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Key Skills</span>
                    {(draft.skills || draft.mandatorySkills || draft.exclude) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("skills", "");
                            change("mandatorySkills", "");
                            change("exclude", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["skills"] ? "Collapse Key Skills" : "Expand Key Skills"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("skills");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["skills"] && (
                  <div className="r-accordion-body">
                    <label className="r-field">
                      Search in
                      <select
                        value={draft.searchIn ?? "profile"}
                        onChange={(e) => change("searchIn", e.target.value)}
                      >
                        <option value="profile">Profile</option>
                        <option value="skills">Key skills</option>
                        <option value="headline">Title / designation</option>
                        <option value="resume">Attached resume</option>
                        <option value="titleSkills">
                          Title / designation / skills
                        </option>
                      </select>
                    </label>
                    {field("exclude", "Exclude keywords")}
                    {field("skills", "Any of these skills (comma separated)")}
                    {field("mandatorySkills", "Must have every skill (comma separated)")}
                    <label className="r-check" style={{ marginTop: "8px" }}>
                      <input
                        type="checkbox"
                        checked={draft.excludeSynonyms === "true"}
                        onChange={(e) => change("excludeSynonyms", e.target.checked ? "true" : "")}
                      />
                      Exclude synonyms
                    </label>
                  </div>
                )}
              </div>

              {/* 10. Work Preference & Mode */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["workPreference"] ? "open" : ""}`}
                  onClick={() => toggleSection("workPreference")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Work Preference & Mode</span>
                    {(draft.workMode || draft.employmentType) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("workMode", "");
                            change("employmentType", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["workPreference"] ? "Collapse Work Preference & Mode" : "Expand Work Preference & Mode"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("workPreference");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["workPreference"] && (
                  <div className="r-accordion-body">
                    <small style={{ fontWeight: 600, display: "block", marginBottom: "8px" }}>Work Mode</small>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
                      {[
                        ["ONSITE", "On-site"],
                        ["HYBRID", "Hybrid"],
                        ["REMOTE", "Remote"],
                      ].map(([mode, label]) => (
                        <button
                          type="button"
                          key={mode}
                          className={`r-chip ${draft.workMode === mode ? "active" : ""}`}
                          onClick={() => change("workMode", draft.workMode === mode ? "" : mode)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <small style={{ fontWeight: 600, display: "block", marginBottom: "8px" }}>Employment Type</small>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {[
                        ["FULL_TIME", "Permanent full time"],
                        ["PART_TIME", "Part time"],
                        ["CONTRACT", "Contract"],
                        ["INTERNSHIP", "Internship"],
                      ].map(([type, label]) => (
                        <button
                          type="button"
                          key={type}
                          className={`r-chip ${draft.employmentType === type ? "active" : ""}`}
                          onClick={() => change("employmentType", draft.employmentType === type ? "" : type)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 11. Work authorisation */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["workAuth"] ? "open" : ""}`}
                  onClick={() => toggleSection("workAuth")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Work authorisation</span>
                    {draft.workAuthorisation && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("workAuthorisation", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["workAuth"] ? "Collapse Work authorisation" : "Expand Work authorisation"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("workAuth");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["workAuth"] && (
                  <div className="r-accordion-body">
                    <div className="r-chip-options" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      {[
                        ["INDIA_WORK_AUTH", "Authorized in India"],
                        ["H1B", "H1B Visa"],
                        ["L1", "L1 Visa"],
                        ["TN", "TN Permit"],
                        ["US_WORK_AUTH", "US Work Auth"],
                      ].map(([auth, label]) => (
                        <button
                          type="button"
                          key={auth}
                          className={`r-chip ${draft.workAuthorisation === auth ? "active" : ""}`}
                          onClick={() => change("workAuthorisation", draft.workAuthorisation === auth ? "" : auth)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 12. Languages */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["languages"] ? "open" : ""}`}
                  onClick={() => toggleSection("languages")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Languages</span>
                    {(draft.languages || draft.language) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("languages", "");
                            change("language", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["languages"] ? "Collapse Languages" : "Expand Languages"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("languages");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["languages"] && (
                  <div className="r-accordion-body">
                    <small style={{ color: "var(--r-muted)", display: "block", marginBottom: "8px" }}>
                      ⓘ Filter not applicable to sourced profiles
                    </small>
                    <LanguageSelector
                      value={draft.languages || draft.language || ""}
                      onChange={(val) => {
                        change("languages", val);
                        change("language", val);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* 13. Age (Years) */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["age"] ? "open" : ""}`}
                  onClick={() => toggleSection("age")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Age (Years)</span>
                    {(draft.minAge || draft.maxAge) && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("minAge", "");
                            change("maxAge", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["age"] ? "Collapse Age (Years)" : "Expand Age (Years)"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("age");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["age"] && (
                  <div className="r-accordion-body">
                    <small style={{ color: "var(--r-muted)", display: "block", marginBottom: "8px" }}>
                      ⓘ Filter not applicable to sourced profiles
                    </small>
                    <div className="r-pair" style={{ gap: "12px" }}>
                      <div className="r-field" style={{ margin: 0 }}>
                        <span className="r-select-wrap">
                          <select
                            aria-label="Age minimum"
                            value={draft.minAge || ""}
                            onChange={(e) => change("minAge", e.target.value)}
                          >
                            <option value="">Min</option>
                            {AGE_OPTIONS.map((a) => (
                              <option key={a} value={String(a)}>{a}</option>
                            ))}
                          </select>
                          <ChevronDown size={16} />
                        </span>
                      </div>
                      <div className="r-field" style={{ margin: 0 }}>
                        <span className="r-select-wrap">
                          <select
                            aria-label="Age maximum"
                            value={draft.maxAge || ""}
                            onChange={(e) => change("maxAge", e.target.value)}
                          >
                            <option value="">Max</option>
                            {AGE_OPTIONS.map((a) => (
                              <option key={a} value={String(a)}>{a}</option>
                            ))}
                          </select>
                          <ChevronDown size={16} />
                        </span>
                      </div>
                    </div>
                    <label className="r-check" style={{ marginTop: "10px" }}>
                      <input
                        type="checkbox"
                        checked={draft.includeUnknownAge === "true"}
                        onChange={(e) => change("includeUnknownAge", e.target.checked ? "true" : "")}
                      />
                      Include profiles without age
                    </label>
                  </div>
                )}
              </div>

              {/* 14. Smart insights */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["insights"] ? "open" : ""}`}
                  onClick={() => toggleSection("insights")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Smart insights</span>
                    {draft.insights && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("insights", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["insights"] ? "Collapse Smart insights" : "Expand Smart insights"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("insights");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["insights"] && (
                  <div className="r-accordion-body">
                    {[
                      ["startup", "Has startup experience"],
                      ["founder", "Has founder experience"],
                      ["promoted", "Promoted in current company"],
                      ["portfolio", "Has portfolio or blog link"],
                      ["certified", "Has professional certifications"],
                    ].map(([val, label]) => {
                      const activeList = (draft.insights || "").split(",").filter(Boolean);
                      const checked = activeList.includes(val);
                      return (
                        <label key={val} className="r-check" style={{ marginBottom: "6px" }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...activeList, val]
                                : activeList.filter((x) => x !== val);
                              change("insights", next.join(","));
                            }}
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 15. Candidate Status & Visibility */}
              <div className="r-accordion-item">
                <div
                  className={`r-accordion-header ${openSections["statusVisibility"] ? "open" : ""}`}
                  onClick={() => toggleSection("statusVisibility")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="r-accordion-title-wrap">
                    <span className="r-accordion-title">Candidate Status & Visibility</span>
                    {(draft.saved === "true" || draft.hideViewed === "true" || draft.hideEmailed === "true" || draft.hideUnlocked === "true" || draft.hasResume === "true") && (
                      <span className="r-accordion-active-badge">
                        <Check size={14} className="r-check-green" />
                        <button
                          type="button"
                          className="r-accordion-clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            change("saved", "");
                            change("hideViewed", "");
                            change("hideEmailed", "");
                            change("hideUnlocked", "");
                            change("hasResume", "");
                          }}
                        >
                          Clear
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="r-accordion-toggle-btn"
                    aria-label={openSections["statusVisibility"] ? "Collapse Candidate Status & Visibility" : "Expand Candidate Status & Visibility"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection("statusVisibility");
                    }}
                  >
                    <ChevronDown size={18} className="r-acc-chevron" />
                  </button>
                </div>
                {openSections["statusVisibility"] && (
                  <div className="r-accordion-body">
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.saved === "true"}
                        onChange={(e) => change("saved", e.target.checked ? "true" : "")}
                      />
                      Saved by me
                    </label>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.hideViewed === "true"}
                        onChange={(e) => change("hideViewed", e.target.checked ? "true" : "")}
                      />
                      Hide profiles I’ve viewed
                    </label>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.hideEmailed === "true"}
                        onChange={(e) => change("hideEmailed", e.target.checked ? "true" : "")}
                      />
                      Already contacted by Email
                    </label>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.hideUnlocked === "true"}
                        onChange={(e) => change("hideUnlocked", e.target.checked ? "true" : "")}
                      />
                      Already unlocked resumes
                    </label>
                    <label className="r-check">
                      <input
                        type="checkbox"
                        checked={draft.hasResume === "true"}
                        onChange={(e) => change("hasResume", e.target.checked ? "true" : "")}
                      />
                      Profiles with attached resume
                    </label>
                  </div>
                )}
              </div>

              {/* Sidebar Action Buttons matching Reference Image 1 & 2 */}
              <div className="r-sidebar-footer-actions">
                <button
                  type="button"
                  className="r-sidebar-cancel-btn"
                  onClick={() => {
                    setDraft(filters);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="r-sidebar-apply-btn"
                >
                  Apply Filters
                </button>
              </div>
            </aside>
          <section className="r-results" aria-label="Candidate search results">
            {/* Search Scope Toggle */}
            <div
              className="r-tabs r-sr-scope-tabs"
              role="tablist"
              aria-label="Search scope"
            >
              <button
                type="button"
                role="tab"
                aria-selected={searchScope === "my"}
                className={searchScope === "my" ? "active" : ""}
                onClick={() => setSearchScope("my")}
              >
                My candidates
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchScope === "global"}
                className={searchScope === "global" ? "active" : ""}
                onClick={() => setSearchScope("global")}
              >
                <Globe size={16} />
                Global talent pool
              </button>
            </div>

            {searchScope === "global" ? (
              <>
                {globalUnsupportedFilters.length > 0 && <p role="status" className="r-card">Global Talent Pool cannot apply these active filters: {globalUnsupportedFilters.join(", ")}. Clear them or use My Talent Pool so no criteria are silently ignored.</p>}
                <div className="r-row r-toolbar">
                  <strong aria-live="polite">
                    {globalResult.isPending
                      ? "Searching global talent pool…"
                      : `${globalResult.data?.total ?? 0} profiles in Global Talent Pool`}
                  </strong>
                  <div className="r-row">
                    <label>
                      Show{" "}
                      <select
                        aria-label="Profiles per page"
                        value={filters.limit ?? "20"}
                        onChange={(e) => update("limit", e.target.value)}
                      >
                        <option>10</option>
                        <option>20</option>
                        <option>25</option>
                      </select>
                    </label>
                  </div>
                </div>

                <p className="r-help">
                  Showing opted-in candidates discoverable across the network. Masked profiles can be unlocked for 2 tokens (free for candidates who applied to your organisation).
                </p>

                {globalResult.isError ? (
                  <QueryError
                    error={globalResult.error}
                    retry={() => void globalResult.refetch()}
                  />
                ) : globalResult.isPending ? (
                  <div className="r-card" role="status">
                    Searching global talent pool…
                  </div>
                ) : globalResult.data?.items?.length ? (
                  globalResult.data.items.map((c) => (
                    <GlobalCandidateCard
                      key={c.userId}
                      candidate={c}
                      onUnlock={(uid) => unlockMutation.mutate(uid)}
                      isUnlocking={unlockMutation.isPending}
                      canUnlock={can("candidates.resume.view")}
                    />
                  ))
                ) : (
                  <div className="r-card r-empty">
                    <Search size={32} />
                    <h2>No matching profiles in Global Talent Pool</h2>
                    <p>Try fewer keywords, adjusting experience, or clearing filters.</p>
                  </div>
                )}

                {globalResult.data && globalResult.data.totalPages > 1 && (
                  <div className="r-row r-pagination">
                    <button
                      type="button"
                      className="r-button"
                      disabled={globalResult.data.page <= 1 || globalResult.isFetching}
                      onClick={() => update("page", String(globalResult.data.page - 1))}
                    >
                      Previous
                    </button>
                    <span>
                      Page {globalResult.data.page} of {globalResult.data.totalPages}
                    </span>
                    <button
                      type="button"
                      className="r-button"
                      disabled={
                        globalResult.data.page >= globalResult.data.totalPages ||
                        globalResult.isFetching
                      }
                      onClick={() => update("page", String(globalResult.data.page + 1))}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="r-row r-toolbar">
                  <strong aria-live="polite">
                    {result.isPending
                      ? "Searching…"
                      : `${meta?.total ?? 0} profiles`}
                  </strong>
                  <div className="r-row">
                    <label>
                      Sort{" "}
                      <select
                        aria-label="Sort profiles"
                        value={filters.sort ?? "relevance"}
                        onChange={(e) => update("sort", e.target.value)}
                      >
                        <option value="relevance">Relevance</option>
                        <option value="updated">Last updated</option>
                        <option value="experience">Experience</option>
                        <option value="active">Last active</option>
                      </select>
                    </label>
                    <label>
                      Show{" "}
                      <select
                        aria-label="Profiles per page"
                        value={filters.limit ?? "20"}
                        onChange={(e) => update("limit", e.target.value)}
                      >
                        <option>20</option>
                        <option>40</option>
                        <option>50</option>
                      </select>
                    </label>
                  </div>
                </div>
                <div
                  className="r-tabs r-source-tabs"
                  role="tablist"
                  aria-label="Candidate origin"
                >
                  {[
                    ["", "All candidates"],
                    ["registered", "Registered candidates"],
                    ["sourced", "Sourced candidates"],
                  ].map(([key, label]) => (
                    <button
                      type="button"
                      role="tab"
                      key={key}
                      aria-selected={(filters.sourceGroup || "") === key}
                      className={
                        (filters.sourceGroup || "") === key ? "active" : ""
                      }
                      onClick={() => update("sourceGroup", key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="r-help">
                  {meta?.total ?? 0} matching profiles in this view. Profiles with
                  an unclassified source appear under All candidates.
                </p>
                <div className="r-row r-bulk">
                  <label className="r-check">
                    <input
                      type="checkbox"
                      checked={
                        !!rows.length && rows.every((c) => selected.includes(c.id))
                      }
                      disabled={!rows.length}
                      onChange={(e) =>
                        setSelected((ids) =>
                          e.target.checked
                            ? [
                                ...new Set([...ids, ...rows.map((c) => c.id)]),
                              ].slice(0, 1000)
                            : ids.filter((id) => !rows.some((c) => c.id === id)),
                        )
                      }
                    />
                    Select page · {selected.length} selected
                  </label>
                  {can("candidates.save") && (
                    <button
                      type="button"
                      className="r-link"
                      disabled={!selected.length}
                      onClick={() => setFolderPicker(true)}
                    >
                      <FolderPlus size={16} />
                      Add to folder
                    </button>
                  )}
                  {can("messages.use") &&
                    can("candidates.read") &&
                    can("candidates.resume.view") && (
                      <button
                        type="button"
                        className="r-link"
                        disabled={!selected.length}
                        onClick={() => {
                          setEmailTargets(selected);
                          setEmailOpen(true);
                        }}
                      >
                        <Mail size={16} />
                        Email
                      </button>
                    )}
                  {can("messages.use") && (
                    <button
                      type="button"
                      className="r-link"
                      disabled={!selected.length}
                      onClick={() => {
                        setWhatsAppTargets(selected);
                        setWhatsAppOpen(true);
                      }}
                    >
                      <MessageCircle size={16} />
                      WhatsApp
                    </button>
                  )}
                  {can("messages.use") && (
                    <button
                      type="button"
                      className="r-link"
                      disabled={!selected.length}
                      onClick={() => {
                        setSmsTargets(selected);
                        setSmsOpen(true);
                      }}
                    >
                      <Smartphone size={16} />
                      SMS
                    </button>
                  )}
                  {filters.folderId && can("candidates.save") && (
                    <button
                      type="button"
                      className="r-link"
                      disabled={!selected.length || remove.isPending}
                      onClick={() => remove.mutate()}
                    >
                      Remove from folder
                    </button>
                  )}
                  {can("candidates.search") && (
                    <button
                      type="button"
                      className="r-link"
                      onClick={() => setSaveOpen(true)}
                    >
                      <Bookmark size={16} />
                      Save search
                    </button>
                  )}
                </div>
                {result.isError ? (
                  <QueryError
                    error={result.error}
                    retry={() => void result.refetch()}
                  />
                ) : result.isPending ? (
                  <div className="r-card" role="status">
                    Loading candidates…
                  </div>
                ) : rows.length ? (
                  rows.map((c) => (
                    <ProfileCard
                      key={c.id}
                      candidate={c}
                      query={filters.search}
                      selected={selected.includes(c.id)}
                      onSelect={toggle}
                      onEmail={
                        can("messages.use") &&
                        can("candidates.read") &&
                        can("candidates.resume.view")
                          ? (id) => {
                              setEmailTargets([id]);
                              setEmailOpen(true);
                            }
                          : undefined
                      }
                      onWhatsApp={
                        can("messages.use")
                          ? (id) => {
                              setWhatsAppTargets([id]);
                              setWhatsAppOpen(true);
                            }
                          : undefined
                      }
                      onSms={
                        can("messages.use")
                          ? (id) => {
                              setSmsTargets([id]);
                              setSmsOpen(true);
                            }
                          : undefined
                      }
                      onComment={(candidate) => {
                        setCommentCandidate(candidate);
                      }}
                    />
                  ))
                ) : (
                  <div className="r-card r-empty">
                    <Search size={32} />
                    <h2>No matching profiles</h2>
                    <p>Try fewer keywords or clear a filter.</p>
                  </div>
                )}
                {meta && (
                  <div className="r-row r-pagination">
                    <button
                      type="button"
                      className="r-button"
                      disabled={meta.page <= 1 || result.isFetching}
                      onClick={() => update("page", String(meta.page - 1))}
                    >
                      Previous
                    </button>
                    <span>
                      Page {meta.page} of {meta.totalPages}
                    </span>
                    <button
                      type="button"
                      className="r-button"
                      disabled={meta.page >= meta.totalPages || result.isFetching}
                      onClick={() => update("page", String(meta.page + 1))}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
        </>
        )}
      </form>
      {emailOpen && (
        <BulkEmailSheet
          candidateIds={emailTargets}
          onClose={() => setEmailOpen(false)}
        />
      )}
      {commentCandidate && (
        <CommentModal
          candidate={commentCandidate}
          onClose={() => setCommentCandidate(null)}
        />
      )}
      {whatsAppOpen && (
        <WhatsAppCampaignSheet
          candidateIds={whatsAppTargets}
          onClose={() => setWhatsAppOpen(false)}
        />
      )}
      {smsOpen && (
        <SmsDrawer
          candidateIds={smsTargets}
          onClose={() => setSmsOpen(false)}
        />
      )}
      <section className="r-library">
        <div className="r-card">
          <h2>My folders</h2>
          <p className="r-muted">Private shortlists, saved to your account.</p>
          {folders.isError && (
            <QueryError
              error={folders.error}
              retry={() => void folders.refetch()}
            />
          )}
          <div className="r-row">
            <input
              aria-label="New folder name"
              maxLength={80}
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="e.g. Backend engineers"
            />
            <button
              className="r-button"
              disabled={
                !can("candidates.save") ||
                !newFolder.trim() ||
                addFolder.isPending
              }
              onClick={() => addFolder.mutate()}
            >
              Create
            </button>
          </div>
          {folders.data?.map((f) => (
            <div className="r-list-row" key={f.id}>
              <button
                className="r-link"
                onClick={() =>
                  setParams({
                    folderId: f.id,
                    results: "1",
                    run: crypto.randomUUID(),
                  })
                }
              >
                {f.name} ({f._count.candidates})
              </button>
              <button
                className="r-icon"
                aria-label={`Delete folder ${f.name}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete folder “${f.name}”? Candidates will stay in the talent pool.`,
                    )
                  )
                    deleteFolder.mutate(f.id);
                }}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
        <div className="r-card">
          <h2>Saved searches</h2>
          <p className="r-muted">
            Reuse your filters or a search shared by your team.
          </p>
          {searches.isError && (
            <QueryError
              error={searches.error}
              retry={() => void searches.refetch()}
            />
          )}{" "}
          {!searches.data?.length && <p>No saved searches yet.</p>}
          {searches.data?.map((s) => (
            <div className="r-list-row" key={s.id}>
              <button
                className="r-link"
                onClick={() =>
                  setParams({
                    ...Object.fromEntries(
                      Object.entries(s.filters).map(([k, v]) => [k, String(v)]),
                    ),
                    results: "1",
                    run: crypto.randomUUID(),
                    page: "1",
                  })
                }
              >
                {s.name}
                {s.shared ? " · Team" : ""}
              </button>
              {s.owned && (
                <button
                  className="r-icon"
                  aria-label={`Delete saved search ${s.name}`}
                  disabled={deleteSearch.isPending}
                  onClick={() => deleteSearch.mutate(s.id)}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      <Sheet
        open={folderPicker}
        onClose={() => setFolderPicker(false)}
        title="Add selected candidates to a folder"
        footer={
          <button
            className="r-button r-primary"
            disabled={!folderId || addToFolder.isPending}
            onClick={() => addToFolder.mutate()}
          >
            Add {selected.length} candidates
          </button>
        }
      >
        <label className="r-field">
          Choose existing folder
          <select
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
          >
            <option value="">Choose a folder</option>
            {folders.data?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f._count?.candidates ?? 0})
              </option>
            ))}
          </select>
        </label>
        <div style={{ marginTop: "16px", paddingTop: "14px", borderTop: "1px solid var(--r-border, #e2e8f0)" }}>
          <p style={{ fontSize: "13px", fontWeight: 600, color: "var(--r-text, #334155)", marginBottom: "8px" }}>
            Or create a new folder
          </p>
          <div className="r-row" style={{ gap: "8px" }}>
            <input
              aria-label="New folder name"
              maxLength={80}
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="e.g. Frontend shortlisted"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="r-button"
              disabled={!can("candidates.save") || !newFolder.trim() || addFolder.isPending}
              onClick={() => addFolder.mutate()}
            >
              {addFolder.isPending ? "Creating..." : "Create"}
            </button>
          </div>
        </div>
      </Sheet>
      <Sheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save this search"
        footer={
          <button
            className="r-button r-primary"
            disabled={!searchName.trim() || saveSearch.isPending}
            onClick={() => saveSearch.mutate()}
          >
            Save search
          </button>
        }
      >
        <label className="r-field">
          Name
          <input
            maxLength={80}
            value={searchName}
            onChange={(e) => setSearchName(e.target.value)}
          />
        </label>
        <label className="r-check">
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) => setShared(e.target.checked)}
          />
          Share filters with my organisation
        </label>
        <p>
          Shared searches omit private folder, saved-only and viewed-profile
          filters.
        </p>
      </Sheet>
    </div>
  );
}
