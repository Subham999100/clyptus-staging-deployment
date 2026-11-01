import { VoiceSearch } from "./VoiceSearch";
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  PlusCircle,
  ChevronDown,
  GraduationCap,
  Briefcase,
  Sparkles,
  SlidersHorizontal,
  Bot
} from "lucide-react";
import { SearchPage } from "./SearchPage";
import { SearchHistory } from "./SearchHistory";
import { EducationFilters } from "./EducationFilters";
import { LanguageSelector } from "./LanguageSelector";
import { KeywordChipInput } from "./KeywordChipInput";
import { LocationSelector } from "./LocationSelector";
import { IndustrySelector } from "./IndustrySelector";
import { CompanySelector } from "./CompanySelector";
import { DesignationSelector } from "./DesignationSelector";
import { cleanSearch, searchUrl, interpretNaturalQuery, ExtractedQueryCriteria, AGE_OPTIONS } from "./search-tools";
import { usePermissions } from "../lib/session";
import "./recruiter.css";
import "./search-form.css";
export function CandidateSearchEntry() {
  const [p] = useSearchParams();
  return p.get("mode") !== "form" &&
    (p.has("results") ||
      Object.keys(cleanSearch(Object.fromEntries(p))).length > 0) ? (
    <SearchPage />
  ) : (
    <AdvancedSearchPage />
  );
}
export function AdvancedSearchPage() {
  const [params] = useSearchParams(),
    navigate = useNavigate(),
    { can } = usePermissions();
  const defaults = {
    includePreferred: "true",
    includeUnknownSalary: "true",
    includeUnknownNotice: "true",
    booleanMode: "false",
    excludeSynonyms: "false",
  };
  const [v, setV] = useState<Record<string, string>>(() => ({
    ...defaults,
    ...cleanSearch(Object.fromEntries(params)),
  }));
  const [error, setError] = useState("");
  const [jdError, setJdError] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [searchTab, setSearchTab] = useState("form"),
    [jd, setJd] = useState(""),
    [voiceQuery, setVoiceQuery] = useState("");

  const [extractedCriteria, setExtractedCriteria] = useState<ExtractedQueryCriteria | null>(null);
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewLocation, setReviewLocation] = useState("");
  const [reviewMinExp, setReviewMinExp] = useState("");
  const [reviewMaxExp, setReviewMaxExp] = useState("");
  const [reviewMinSalLakhs, setReviewMinSalLakhs] = useState("");
  const [reviewMaxSalLakhs, setReviewMaxSalLakhs] = useState("");
  const [reviewNoticeDays, setReviewNoticeDays] = useState("");
  const [reviewWorkMode, setReviewWorkMode] = useState("");

  const handleDirectJdSearch = (rawText: string) => {
    if (!rawText.trim()) return;
    const result = interpretNaturalQuery(rawText);
    const cleanParams: Record<string, string> = {};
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
    navigate(searchUrl(cleanParams));
  };
  const handleExtract = handleDirectJdSearch;
  const [months, setMonths] = useState(
      !!(v.minExperienceMonths || v.maxExperienceMonths),
    ),
    [thousands, setThousands] = useState(
      !!(Number(v.minSalary) % 100000 || Number(v.maxSalary) % 100000),
    );
  const [activity, setActivity] = useState(
    v.activeDays
      ? "activeDays"
      : v.updatedDays
        ? "updatedDays"
        : "activityDays",
  );
  const set = (k: string, value: string) => setV((s) => ({ ...s, [k]: value }));
  const field = (k: string, label: string, max = 120) => (
    <label className="r-field">
      {label}
      <input
        value={v[k] || ""}
        maxLength={max}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );
  const select = (k: string, label: string, options: string[][]) => (
    <label className="r-field">
      {label}
      <span className="r-select-wrap">
        <select value={v[k] || ""} onChange={(e) => set(k, e.target.value)}>
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </span>
    </label>
  );
  const toggle = (k: string, label: string) => (
    <label className="r-toggle">
      <input
        type="checkbox"
        checked={v[k] === "true"}
        onChange={(e) => set(k, String(e.target.checked))}
      />
      <span className="r-switch" aria-hidden="true" />
      {label}
    </label>
  );
  const rangeOptions = (n: number, label: string) => [
    ["", label],
    ...Array.from({ length: n + 1 }, (_, i) => [String(i), String(i)]),
  ];
  const exp = (prefix: string, label: string) => (
    <div>
      {select(
        prefix + "Experience",
        `Experience (${label})`,
        rangeOptions(60, "Years"),
      )}
      {months &&
        select(
          prefix + "ExperienceMonths",
          `Additional months (${label})`,
          rangeOptions(11, "Months"),
        )}
    </div>
  );
  const salary = (prefix: string, label: string) => {
    const raw = v[prefix + "Salary"],
      total = Number(raw || 0),
      lakh = Math.floor(total / 100000),
      rest = Math.floor((total % 100000) / 1000);
    return (
      <div>
        <label className="r-field">
          Annual salary ({label})
          <span className="r-select-wrap">
            <select
              aria-label={`Salary lakhs ${label}`}
              value={raw == null || raw === "" ? "" : String(lakh)}
              onChange={(e) =>
                set(
                  prefix + "Salary",
                  e.target.value === ""
                    ? ""
                    : String(Number(e.target.value) * 100000 + rest * 1000),
                )
              }
            >
              {rangeOptions(1000, "Lakhs (INR)").map(([key, text]) => (
                <option value={key} key={key}>
                  {text}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </span>
        </label>
        {thousands && (
          <label className="r-field">
            Additional thousands ({label})
            <span className="r-select-wrap">
              <select
                value={rest}
                onChange={(e) =>
                  set(
                    prefix + "Salary",
                    String(lakh * 100000 + Number(e.target.value) * 1000),
                  )
                }
              >
                {Array.from({ length: 100 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
              <ChevronDown size={16} />
            </span>
          </label>
        )}
      </div>
    );
  };
  const chips = (key: string, values: string[][]) => (
    <div className="r-chip-options" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {values.map(([value, label]) => (
        <button
          type="button"
          key={value}
          aria-pressed={(v[key] || "") === value}
          className={(v[key] || "") === value ? "r-chip active" : "r-chip"}
          onClick={() => set(key, v[key] === value ? "" : value)}
        >
          {label}
          <span aria-hidden="true">{(v[key] || "") === value ? " ✓" : " +"}</span>
        </button>
      ))}
    </div>
  );

  const toggleArray = (k: string, value: string) => {
    const arr = (v[k] || "").split(",").filter(Boolean);
    const newArr = arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
    set(k, newArr.join(","));
  };

  const multiChips = (key: string, values: string[][]) => (
    <div className="r-chip-options" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {values.map(([value, label]) => {
        const active = (v[key] || "").split(",").filter(Boolean).includes(value);
        return (
          <button
            type="button"
            key={value}
            aria-pressed={active}
            className={active ? "r-chip active" : "r-chip"}
            onClick={() => toggleArray(key, value)}
          >
            {label}
            <span aria-hidden="true">{active ? " ✓" : " +"}</span>
          </button>
        );
      })}
    </div>
  );
  const educationChips = [
    ["phdUnder4", "PhD in under 4 years"],
    ["certified", "Has certifications"],
  ];
  const experienceChips = [
    ["startup", "Has startup experience"],
    ["promoted", "Promoted in current company"],
    ["founder", "Has founder experience"],
    ["earlyStartup", "Early employee of startup"],
    ["portfolio", "Has a blog/portfolio"],
    ["structuredHistory", "Structured career history"],
  ];
  const workModeChips = [
    ["ONSITE", "On-site"],
    ["HYBRID", "Hybrid"],
    ["REMOTE", "Remote"],
  ];
  const employmentTypeChips = [
    ["FULL_TIME", "Full-time"],
    ["PART_TIME", "Part-time"],
    ["CONTRACT", "Contract"],
    ["INTERNSHIP", "Internship"],
  ];
  const visaChips = [
    ["H1B", "Have H1 Visa"],
    ["L1", "Have L1 Visa"],
    ["TN", "TN Permit Holder"],
    ["US_WORK_AUTH", "Authorized to work in US"],
  ];
  const scope = [
    ["current", "Current only"],
    ["past", "Past only"],
    ["any", "Current or past"],
  ];
  const submit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError("");
    setJdError("");
    setVoiceError("");

    if (searchTab === "jd") {
      if (!jd.trim()) return;
      handleDirectJdSearch(jd);
      return;
    }

    if (searchTab === "voice") {
      if (!voiceQuery.trim()) return;
      handleDirectJdSearch(voiceQuery);
      return;
    }

    if (
      v.maxExperience &&
      Number(v.minExperience || 0) * 12 + Number(v.minExperienceMonths || 0) >
        Number(v.maxExperience) * 12 + Number(v.maxExperienceMonths || 0)
    )
      return setError("Minimum experience exceeds maximum.");
    if (v.minSalary && v.maxSalary && Number(v.minSalary) > Number(v.maxSalary))
      return setError("Minimum salary exceeds maximum.");
    for (const k of ["ug", "pg", "phd"] as const) {
      if (
        v[k] === "specific" &&
        !v[k + "Text"]?.trim() &&
        !v[k + "Course"]?.trim() &&
        !v[k + "Institute"]?.trim() &&
        !v[k + "YearFrom"] &&
        !v[k + "YearTo"]
      )
        return setError(`Enter the specific ${k.toUpperCase()} qualification details.`);
      if (
        v[k + "YearFrom"] &&
        v[k + "YearTo"] &&
        Number(v[k + "YearFrom"]) > Number(v[k + "YearTo"])
      )
        return setError(`Passing year From cannot be after To for ${k.toUpperCase()}.`);
    }
    if (v.minAge && v.maxAge && Number(v.minAge) > Number(v.maxAge))
      return setError("Minimum age exceeds maximum.");
    navigate(searchUrl(v));
  };
  const sectionHead = (title: React.ReactNode, aside?: React.ReactNode) => (
    <div className="r-sf-section-head">
      <h2>{title}</h2>
      {aside}
    </div>
  );
  const scopeSelect = (
    key: string,
    fallback: string,
    ariaLabel: string,
    options: string[][],
  ) => (
    <span className="r-select-wrap r-sf-scope-select">
      <select
        aria-label={ariaLabel}
        value={v[key] || fallback}
        onChange={(e) => set(key, e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  );
  const flagChip = (key: string, label: string) => (
    <button
      type="button"
      aria-pressed={v[key] === "true"}
      className={v[key] === "true" ? "r-chip active" : "r-chip"}
      onClick={() => set(key, v[key] === "true" ? "" : "true")}
    >
      {label} <span aria-hidden="true">{v[key] === "true" ? "✓" : "+"}</span>
    </button>
  );
  const experienceSelect = (prefix: "min" | "max", label: string) => (
    <label className="r-field">
      Experience ({label})
      <div className="r-sf-combo">
        <select
          aria-label={`Experience (${label})`}
          value={v[prefix + "Experience"] || ""}
          onChange={(e) => set(prefix + "Experience", e.target.value)}
        >
          <option value="">Years</option>
          {Array.from({ length: 30 }, (_, i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
        {months && (
          <>
            <span className="r-sf-combo-divider" />
            <select
              aria-label={`Experience months (${label})`}
              value={v[prefix + "ExperienceMonths"] || ""}
              onChange={(e) => set(prefix + "ExperienceMonths", e.target.value)}
            >
              <option value="">Months</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    </label>
  );
  return (
    <div className="recruiter-workspace r-detailed-search r-sf">
      <header className="r-sf-heading">
        <div>
          <h1>
            <Sparkles size={22} className="r-sf-heading-icon" /> Find the right candidates with AI
          </h1>
          <p>Use powerful filters to search and discover the best talent for your open roles.</p>
        </div>
        <span className="r-country">
          India <ChevronDown size={14} />
        </span>
        <Sparkles className="r-sf-spark r-sf-spark-1" aria-hidden="true" />
        <Sparkles className="r-sf-spark r-sf-spark-2" aria-hidden="true" />
      </header>
      <div className="r-advanced-grid r-sf-grid">
        <form
          id="advanced-search"
          onSubmit={submit}
          className="r-advanced-form r-sf-card"
        >
          <div className="r-tabs r-sf-tabs" role="tablist" aria-label="Search method">
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "form"}
              className={searchTab === "form" ? "active" : ""}
              onClick={() => {
                setSearchTab("form");
                setExtractedCriteria(null);
              }}
            >
              Search form <span className="r-sf-beta">BETA</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "jd"}
              className={searchTab === "jd" ? "active" : ""}
              onClick={() => setSearchTab("jd")}
            >
              Search by Job Description
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "voice"}
              className={searchTab === "voice" ? "active" : ""}
              onClick={() => setSearchTab("voice")}
            >
              Voice Search
            </button>
          </div>
          {searchTab === "voice" && (
            <div className="r-sf-section">
              <VoiceSearch
                value={voiceQuery}
                onChange={(text) => {
                  setVoiceQuery(text);
                  if (voiceError) setVoiceError("");
                }}
                onGenerate={() => handleDirectJdSearch(voiceQuery)}
                error={voiceError}
              />
            </div>
          )}
          {searchTab === "jd" && (
            <div className="r-sf-section r-sf-jd">
              <div className="r-sf-jd-intro">
                <div>
                  <h2>Find the right candidate matches in seconds!</h2>
                  <p>Write or paste job description here to search using AI.</p>
                </div>
              </div>
              <div className="r-sf-jd-box">
                <div className="r-sf-jd-box-head">Write or paste job description here to search</div>
                <div className="r-sf-jd-box-body">
                  <textarea
                    value={jd}
                    maxLength={5000}
                    onChange={(e) => {
                      setJd(e.target.value.slice(0, 5000));
                      if (jdError) setJdError("");
                    }}
                    placeholder="Try something like: I'm looking for software engineering leader over 10 years of experience with AWS and Java in Bengaluru."
                  />
                  <span className="r-sf-jd-bot">
                    <Bot size={16} />
                  </span>
                </div>
              </div>
              <div className="r-sf-jd-count">{jd.length}/5000 characters limit</div>
              {jdError && <div className="r-sf-error r-sf-jd-error">{jdError}</div>}
              <div className="r-sf-jd-actions">
                <button type="button" onClick={() => { setJd(""); setJdError(""); setExtractedCriteria(null); }} className="r-link">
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
          )}

          {searchTab === "form" && (
            <>
              <section className="r-sf-section">
                {sectionHead(
                  "Keywords & skills",
                  <div className="r-search-toggles r-sf-inline-toggle">
                    {toggle("booleanMode", "Boolean search")}
                  </div>,
                )}
                <span className="r-sf-label">
                  Keywords <span className="r-sf-ai">(AI-powered)</span>
                </span>
                <div className="r-keyword-row r-sf-keyword-row">
                  <div className="r-sf-keyword-input">
                    <KeywordChipInput
                      value={v.search || ""}
                      skillsValue={v.skills || ""}
                      mandatorySkillsValue={v.mandatorySkills || ""}
                      onChange={(searchVal, skillsVal, mandatorySkillsVal) => {
                        setV((prev) => ({
                          ...prev,
                          search: searchVal,
                          skills: skillsVal,
                          mandatorySkills: mandatorySkillsVal,
                        }));
                      }}
                    />
                  </div>
                  <span className="r-select-wrap r-sf-search-in">
                    <select aria-label="Search keywords in" value={v.searchIn || "profile"} onChange={(e) => set("searchIn", e.target.value)}>
                      <option value="profile">Profile</option>
                      <option value="resume">Attached resume</option>
                      <option value="skills">Skills</option>
                      <option value="headline">Title / designation</option>
                      <option value="titleSkills">Title / designation / skills</option>
                    </select>
                    <ChevronDown size={15} />
                  </span>
                </div>
                <div className="r-search-toggles r-sf-toggles">
                  {toggle("excludeSynonyms", "Exclude synonyms")}
                </div>
                {v.showExcludeKeywords !== "true" ? (
                  <button type="button" className="r-link r-sf-add" onClick={() => set("showExcludeKeywords", "true")}>
                    ⊕ Add keywords to exclude from search
                  </button>
                ) : (
                  <div className="r-sf-icon-input">
                    <Search size={17} />
                    <input type="text" value={v.exclude || ""} onChange={(e) => set("exclude", e.target.value)} placeholder="Enter keywords to exclude" />
                  </div>
                )}
              </section>

              <section className="r-sf-section">
                {sectionHead("Location")}
                <LocationSelector
                  value={v.location || ""}
                  locationsValue={v.locations || ""}
                  includePreferred={v.includePreferred === "true"}
                  onToggleIncludePreferred={(checked) => set("includePreferred", checked ? "true" : "")}
                  onChange={(locationVal, locationsVal) => {
                    setV((prev) => ({
                      ...prev,
                      location: locationVal,
                      locations: locationsVal,
                    }));
                  }}
                />
                {v.showPreferredLocation !== "true" ? (
                  <button type="button" className="r-link r-sf-add" onClick={() => set("showPreferredLocation", "true")}>+ Add different preferred location</button>
                ) : (
                  <div className="r-sf-subfield">
                    <div className="r-sf-subfield-head">
                      <span className="r-sf-label">Preferred location</span>
                      <button
                        type="button"
                        className="r-link r-sf-remove"
                        onClick={() => {
                          set("preferredLocation", "");
                          set("showPreferredLocation", "");
                        }}
                      >
                        Remove
                      </button>
                    </div>
                    <LocationSelector
                      value={v.preferredLocation || ""}
                      onChange={(locationVal) => set("preferredLocation", locationVal)}
                      placeholder="Enter preferred location"
                      hideToggle={true}
                    />
                  </div>
                )}
              </section>

              <section className="r-sf-section">
                {sectionHead("Experience (yrs)")}
                <div className="r-pair r-sf-pair">
                  {experienceSelect("min", "minimum")}
                  {experienceSelect("max", "maximum")}
                </div>
                {!months && (
                  <button type="button" className="r-link r-sf-add" onClick={() => setMonths(true)}>+ Add Months</button>
                )}
              </section>

              <section className="r-sf-section">
                {sectionHead("Notice period")}
                <div className="r-chip-options">
                  {[
                    ["Immediate joiner", "0"],
                    ["Upto 30 days", "30"],
                    ["Upto 45 days", "45"],
                    ["Upto 60 days", "60"],
                    ["Upto 90 days", "90"],
                    ["Any", ""],
                  ].map(([label, val]) => {
                    const isActive = val === "" ? !v.noticeDays : v.noticeDays === val;
                    return (
                      <button
                        type="button"
                        key={label}
                        className={`r-chip ${isActive ? 'active' : ''}`}
                        onClick={() => set("noticeDays", val === "" ? "" : v.noticeDays === val ? "" : val)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <span className="r-sf-label">Include candidates:</span>
                <div className="r-sf-checks">
                  <label className="r-check"><input type="checkbox" checked={v.includeUnknownNotice === "true"} onChange={(e) => set("includeUnknownNotice", String(e.target.checked))} /> Without notice period</label>
                  <label className="r-check"><input type="checkbox" checked={v.servingNotice === "true"} onChange={(e) => set("servingNotice", String(e.target.checked))} /> Serving notice period</label>
                </div>
              </section>

              <section className="r-sf-section">
                {sectionHead("Annual Salary")}
                <div className="r-pair r-sf-pair">
                  {salary("min", "Minimum")}
                  {salary("max", "Maximum")}
                </div>
                {!thousands && (
                  <button type="button" className="r-link r-sf-add" onClick={() => setThousands(true)}>+ Add Thousand</button>
                )}
                <label className="r-check r-sf-check-gap">
                  <input type="checkbox" checked={v.includeUnknownSalary === "true"} onChange={(e) => set("includeUnknownSalary", String(e.target.checked))} /> Include profiles who have not mentioned current salary
                </label>
              </section>

              <details className="r-sf-section r-search-accordion r-sf-collapsible" open>
                <summary>
                  <GraduationCap size={18} />
                  Education details
                  <ChevronDown size={18} />
                </summary>
                <div className="r-sf-education">
                  <EducationFilters
                    values={v}
                    set={set}
                    showPhd={
                      v.showPhd === "true" ||
                      !!v.phd ||
                      !!v.phdCourse ||
                      !!v.phdInstitute ||
                      !!v.phdYearFrom ||
                      !!v.phdYearTo
                    }
                    setShowPhd={(show) => set("showPhd", show ? "true" : "false")}
                  />
                </div>
              </details>

              <details className="r-sf-section r-search-accordion r-sf-collapsible" open>
                <summary>
                  <Briefcase size={18} />
                  Employment details
                  <ChevronDown size={18} />
                </summary>
                <div className="r-sf-employment">
                  <div className="r-sf-group">
                    <span className="r-sf-label">Industry</span>
                    <IndustrySelector
                      value={v.industry || ""}
                      onChange={(industryVal) => set("industry", industryVal)}
                    />
                    <div className="r-sf-scope">
                      Include:
                      {scopeSelect("industryScope", "any", "Industry scope", [
                        ["any", "Current or past industry"],
                        ["current", "Current industry"],
                        ["past", "Past industry"],
                      ])}
                    </div>
                    <div className="r-search-toggles r-sf-toggles">
                      {toggle("includeUnknownIndustry", "Include candidates without industry information")}
                    </div>
                  </div>
                  <div className="r-sf-group">
                    <span className="r-sf-label">Company</span>
                    <CompanySelector
                      value={v.company || ""}
                      onChange={(companyVal) => set("company", companyVal)}
                      placeholder="Enter company name"
                    />
                    <div className="r-sf-scope">
                      Include:
                      {scopeSelect("companyScope", "current", "Company scope", [
                        ["current", "Current employees"],
                        ["past", "Past employees"],
                        ["any", "Current or past employees"],
                      ])}
                    </div>
                    {v.showExcludeCompany !== "true" ? (
                      <button type="button" className="r-link r-sf-add" onClick={() => set("showExcludeCompany", "true")}>⊕ Add company to exclude from search</button>
                    ) : (
                      <div className="r-sf-subfield">
                        <span className="r-sf-label">Exclude companies</span>
                        <CompanySelector
                          value={v.excludeCompany || ""}
                          onChange={(val) => set("excludeCompany", val)}
                          placeholder="Add companies to exclude"
                        />
                        <div className="r-sf-scope">
                          Exclude:
                          {scopeSelect("excludeCompanyScope", "current", "Exclude company scope", [
                            ["current", "Current employees"],
                            ["past", "Past employees"],
                            ["any", "Current or past employees"],
                          ])}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="r-sf-group">
                    <span className="r-sf-label">Designation</span>
                    <DesignationSelector
                      value={v.designation || ""}
                      onChange={(designationVal) => set("designation", designationVal)}
                      placeholder="Enter designation"
                    />
                    <div className="r-sf-scope">
                      Match in:
                      {scopeSelect("designationScope", "current", "Designation scope", [
                        ["current", "Current designation"],
                        ["past", "Past designation"],
                        ["any", "Current or past designation"],
                      ])}
                    </div>
                  </div>
                </div>
              </details>

              <details className="r-sf-section r-search-accordion r-sf-collapsible" open>
                <summary>
                  <Sparkles size={18} />
                  Smart insights
                  <ChevronDown size={18} />
                </summary>
                <div className="r-sf-rows">
                  <div className="r-sf-row">
                    <span className="r-sf-label">Education</span>
                    {multiChips("insights", educationChips)}
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Experience</span>
                    {multiChips("insights", experienceChips)}
                  </div>
                </div>
              </details>

              <details className="r-sf-section r-search-accordion r-sf-collapsible" open>
                <summary>
                  <SlidersHorizontal size={18} />
                  Additional details
                  <ChevronDown size={18} />
                </summary>
                <div className="r-sf-rows">
                  <div className="r-sf-row">
                    <span className="r-sf-label">Work mode</span>
                    {chips("workMode", workModeChips)}
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Employment type</span>
                    {chips("employmentType", employmentTypeChips)}
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Languages</span>
                    <div>
                      <p className="r-sf-note">ⓘ Filter not applicable to sourced profiles</p>
                      <LanguageSelector
                        value={v.languages || v.language || ""}
                        onChange={(val) => {
                          set("languages", val);
                          set("language", val);
                        }}
                      />
                    </div>
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Visa status</span>
                    <div className="r-chip-options">
                      {visaChips.map(([value, label]) => (
                        <button
                          type="button"
                          key={value}
                          aria-pressed={(v.workAuthorisation || "") === value}
                          className={(v.workAuthorisation || "") === value ? "r-chip active" : "r-chip"}
                          onClick={() => set("workAuthorisation", v.workAuthorisation === value ? "" : value)}
                        >
                          {label}
                          <span aria-hidden="true">{(v.workAuthorisation || "") === value ? " ✓" : " +"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Hide candidate profiles</span>
                    <div className="r-chip-options">
                      {flagChip("hideEmailed", "Already contacted by Email")}
                      {flagChip("hideUnlocked", "Already unlocked resumes")}
                      {flagChip("hideViewed", "Profiles I’ve viewed")}
                    </div>
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Age (Years)</span>
                    <div>
                      <p className="r-sf-note">ⓘ Filter not applicable to sourced profiles</p>
                      <div className="r-pair r-sf-pair r-sf-age">
                        <div className="r-field">
                          <span className="r-select-wrap">
                            <select
                              aria-label="Age minimum"
                              value={v.minAge || ""}
                              onChange={(e) => set("minAge", e.target.value)}
                            >
                              <option value="">Min</option>
                              {AGE_OPTIONS.map((a) => (
                                <option key={a} value={String(a)}>{a}</option>
                              ))}
                            </select>
                            <ChevronDown size={15} />
                          </span>
                        </div>
                        <div className="r-field">
                          <span className="r-select-wrap">
                            <select
                              aria-label="Age maximum"
                              value={v.maxAge || ""}
                              onChange={(e) => set("maxAge", e.target.value)}
                            >
                              <option value="">Max</option>
                              {AGE_OPTIONS.map((a) => (
                                <option key={a} value={String(a)}>{a}</option>
                              ))}
                            </select>
                            <ChevronDown size={15} />
                          </span>
                        </div>
                      </div>
                      <label className="r-check r-sf-check-gap">
                        <input
                          type="checkbox"
                          checked={v.includeUnknownAge === "true"}
                          onChange={(e) => set("includeUnknownAge", e.target.checked ? "true" : "")}
                        />
                        Include profiles without age
                      </label>
                    </div>
                  </div>
                  <div className="r-sf-row">
                    <span className="r-sf-label">Resume & attachments</span>
                    <div className="r-chip-options">
                      {flagChip("hasResume", "Profiles with attached resume")}
                    </div>
                  </div>
                </div>
              </details>

              <footer className="r-sf-footer">
                <div className="r-sf-activity">
                  <span className="r-sf-activity-label">Candidate activity</span>
                  <div className="r-activity-controls">
                    <label>
                      <span className="sr-only">Activity type</span>
                      <select
                        aria-label="Activity type"
                        value={activity}
                        onChange={(e) => {
                          const next = e.target.value;
                          setV((s) => ({
                            ...s,
                            [activity]: "",
                            [next]: s[activity] || "",
                          }));
                          setActivity(next);
                        }}
                      >
                        <option value="activityDays">Active/updated</option>
                        <option value="updatedDays">Updated</option>
                        <option value="activeDays">Active</option>
                      </select>
                    </label>
                    <div className="r-activity-divider" />
                    <select
                      aria-label="Activity period"
                      value={v[activity] || ""}
                      onChange={(e) => set(activity, e.target.value)}
                    >
                      <option value="">Any time</option>
                      {[
                        ["1", "In last day"],
                        ["7", "In last 7 days"],
                        ["30", "In last month"],
                        ["90", "In last 3 months"],
                        ["180", "In last 6 months"],
                        ["365", "In last year"],
                      ].map(([k, t]) => (
                        <option value={k} key={k}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {error && <p role="alert" className="r-sf-error">{error}</p>}
                <div className="r-sf-footer-actions">
                  <button
                    type="button"
                    className="r-link"
                    onClick={() => {
                      setV({ ...defaults });
                      setError("");
                    }}
                  >
                    Clear all
                  </button>
                  <button type="submit" className="r-button r-primary">
                    <Search size={16} />
                    Search candidates
                  </button>
                </div>
              </footer>
            </>
          )}
        </form>
        {can("candidates.search") && (
          <aside>
            <SearchHistory />
          </aside>
        )}
      </div>
    </div>
  );
}
export function DashboardSearch() {
  const navigate = useNavigate();
  const [keywords, setKeywords] = useState(""),
    [skills, setSkills] = useState(""),
    [mandatorySkills, setMandatorySkills] = useState(""),
    [location, setLocation] = useState(""),
    [locations, setLocations] = useState(""),
    [includePreferred, setIncludePreferred] = useState(true),
    [experience, setExperience] = useState("");
  return (
    <div className="recruiter-workspace r-dashboard-search">
      <section className="r-card r-quick-search-card">
        <h2>
          <span className="r-heading-icon" aria-hidden="true">
            <Search size={18} />
          </span>
          Quick search
        </h2>
        <form
          className="r-quick-search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(
              searchUrl({
                search: keywords,
                skills,
                mandatorySkills,
                location,
                locations,
                includePreferred: includePreferred ? "true" : undefined,
                minExperience: experience,
              }),
            );
          }}
        >
          <div className="r-field">
            <span>Keywords</span>
            <KeywordChipInput
              value={keywords}
              skillsValue={skills}
              mandatorySkillsValue={mandatorySkills}
              onChange={(searchVal, skillsVal, mandatorySkillsVal) => {
                setKeywords(searchVal);
                setSkills(skillsVal);
                setMandatorySkills(mandatorySkillsVal);
              }}
              placeholder="Skills or job title"
            />
          </div>
          <div className="r-field">
            <span>Location</span>
            <LocationSelector
              value={location}
              locationsValue={locations}
              hideToggle
              onChange={(locVal, locsVal) => {
                setLocation(locVal);
                setLocations(locsVal);
              }}
              placeholder="Current or preferred location"
            />
          </div>
          <div className="r-location-toggle-row r-quick-search-full">
            <label className="r-location-toggle-switch">
              <input
                type="checkbox"
                checked={includePreferred}
                onChange={(e) => setIncludePreferred(e.target.checked)}
                aria-label="Include relocating candidates"
              />
              <span className="r-location-toggle-slider" />
            </label>
            <span className="r-location-toggle-text">
              Include relocating candidates
            </span>
          </div>
          <label className="r-field r-quick-search-full">
            Minimum experience
            <input
              type="number"
              min={0}
              max={60}
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              placeholder="Years"
            />
          </label>
          <button
            type="submit"
            className="r-button r-primary r-quick-search-full"
          >
            <Search size={17} />
            Search
          </button>
        </form>
        <Link className="r-link" to="/org/candidates">
          <SlidersHorizontal size={17} />
          Advanced search
        </Link>
      </section>
      <SearchHistory />
    </div>
  );
}

