import { POPULAR_SKILLS } from "./skills-data";
import { ALL_LOCATIONS } from "./locations-data";

export const searchFields = [
  "workAuthorisation",
  "activityDays",
  "sourceGroup",
  "booleanMode",
  "excludeSynonyms",
  "preferredLocation",
  "excludeCompany",
  "companyScope",
  "designationScope",
  "industryScope",
  "ug",
  "pg",
  "phd",
  "ugText",
  "pgText",
  "phdText",
  "ugCourse",
  "ugInstitute",
  "ugYearFrom",
  "ugYearTo",
  "pgCourse",
  "pgInstitute",
  "pgYearFrom",
  "pgYearTo",
  "phdCourse",
  "phdInstitute",
  "phdYearFrom",
  "phdYearTo",
  "servingNotice",
  "hasResume",
  "hideEmailed",
  "hideUnlocked",
  "language",
  "languages",
  "minAge",
  "maxAge",
  "includeUnknownAge",
  "workMode",
  "employmentType",
  "source",
  "insights",

  "search",
  "skills",
  "mandatorySkills",
  "locations",
  "exclude",
  "searchIn",
  "location",
  "company",
  "designation",
  "education",
  "industry",
  "minExperience",
  "maxExperience",
  "minExperienceMonths",
  "maxExperienceMonths",
  "minSalary",
  "maxSalary",
  "noticeDays",
  "activeDays",
  "updatedDays",
  "includePreferred",
  "includeUnknownSalary",
  "includeUnknownNotice",
  "includeUnknownIndustry",
  "saved",
  "hideViewed",
  "folderId",
  "sort",
  "page",
  "limit",
];
const numeric = new Set([
  "activityDays",
  "minExperience",
  "maxExperience",
  "minExperienceMonths",
  "maxExperienceMonths",
  "minSalary",
  "maxSalary",
  "noticeDays",
  "activeDays",
  "updatedDays",
  "ugYearFrom",
  "ugYearTo",
  "pgYearFrom",
  "pgYearTo",
  "phdYearFrom",
  "phdYearTo",
  "minAge",
  "maxAge",
  "page",
  "limit",
]);

export const UG_COURSES = [
  "B.Tech/B.E.",
  "B.Sc",
  "BCA",
  "B.Com",
  "BBA/BBM",
  "B.A.",
  "MBBS",
  "B.Pharm",
  "B.Arch",
  "B.Des",
  "Other Graduation",
];

export const PG_COURSES = [
  "M.Tech/M.E.",
  "MCA",
  "MBA/PGDM",
  "M.Sc",
  "M.Com",
  "M.A.",
  "MS",
  "MD",
  "M.Pharm",
  "Other Post Graduation",
];

export const PHD_COURSES = [
  "Ph.D. / Doctorate",
  "Ph.D. in Engineering",
  "Ph.D. in Computer Science",
  "Ph.D. in Science",
  "Ph.D. in Management",
  "Other Doctorate",
];

export const PASSING_YEARS = Array.from(
  { length: 55 },
  (_, i) => new Date().getFullYear() + 4 - i,
);

export const AGE_OPTIONS = Array.from({ length: 48 }, (_, i) => 18 + i);

export const POPULAR_LANGUAGES = [
  "Afrikaans",
  "Albanian",
  "Amharic",
  "Arabic",
  "Armenian",
  "Assamese",
  "Bengali",
  "Bodo",
  "Bulgarian",
  "Czech",
  "Danish",
  "Dogri",
  "Dutch",
  "English",
  "Finnish",
  "French",
  "German",
  "Greek",
  "Gujarati",
  "Hebrew",
  "Hindi",
  "Hungarian",
  "Indonesian",
  "Italian",
  "Japanese",
  "Kannada",
  "Kashmiri",
  "Konkani",
  "Korean",
  "Maithili",
  "Malay",
  "Malayalam",
  "Mandarin",
  "Manipuri",
  "Marathi",
  "Nepali",
  "Norwegian",
  "Odia",
  "Persian",
  "Polish",
  "Portuguese",
  "Punjabi",
  "Romanian",
  "Russian",
  "Sanskrit",
  "Santali",
  "Sindhi",
  "Spanish",
  "Swedish",
  "Tamil",
  "Telugu",
  "Thai",
  "Turkish",
  "Ukrainian",
  "Urdu",
  "Vietnamese",
];
export function cleanSearch(values: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([k, v]) => searchFields.includes(k) && v !== "" && v != null)
      .map(([k, v]) => [k, String(v)]),
  );
}
export function searchBody(values: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(cleanSearch(values)).map(([k, v]) => [
      k,
      numeric.has(k) ? Number(v) : v,
    ]),
  );
}
export function searchUrl(values: Record<string, unknown>) {
  return `/org/candidates?${new URLSearchParams({ ...cleanSearch(values), results: "1", run: crypto.randomUUID(), page: "1" })}`;
}
export function searchLabel(values: Record<string, unknown>) {
  const v = cleanSearch(values);
  return [
    v.search || "All candidates",
    v.location,
    v.minExperience ? `${v.minExperience}y+` : null,
    v.maxExperience ? `up to ${v.maxExperience}y` : null,
    v.noticeDays === "0"
      ? "Immediate joiner"
      : v.noticeDays
        ? `Notice ≤ ${v.noticeDays} days`
        : null,
    v.company,
    v.education,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function skillsFromDescription(description: string): string[] {
  if (!description || !description.trim()) return [];

  // Combine POPULAR_SKILLS with standard technical keywords
  const combinedSkills = Array.from(
    new Set([
      ...POPULAR_SKILLS,
      "JavaScript",
      "TypeScript",
      "React",
      "Angular",
      "Vue",
      "Node.js",
      "Python",
      "Java",
      "Spring Boot",
      "AWS",
      "Azure",
      "GCP",
      "SQL",
      "PostgreSQL",
      "MongoDB",
      "Docker",
      "Kubernetes",
      "Machine Learning",
      "TensorFlow",
      "PyTorch",
      "Salesforce",
      "Excel",
      "Figma",
      "Power BI",
      "Tableau",
      "C++",
      "C#",
      ".NET",
      "Go",
      "Rust",
      "PHP",
      "Ruby",
      "Flutter",
      "Swift",
      "Kotlin",
      "Full Stack",
      "Frontend",
      "Backend",
      "DevOps",
      "Data Science",
      "QA",
      "Automation Testing",
      "Manual Testing",
    ]),
  );

  // Sort candidate skills by length descending so compound skills (e.g. "SAP ABAP") match first
  combinedSkills.sort((a, b) => b.length - a.length);

  const matchedSkills: { term: string; start: number; end: number }[] = [];
  const text = description;

  for (const term of combinedSkills) {
    const trimmed = term.trim();
    if (!trimmed) continue;

    // Avoid single-letter matches (e.g., 'C' or 'R') unless clearly programming context
    if (trimmed.length <= 1) {
      const singleLetterPattern = new RegExp(
        `(^|[^a-zA-Z0-9])(${trimmed})\\s+(?:programming|developer|language|engineer|development)(?=$|[^a-zA-Z0-9])`,
        "i",
      );
      const match = singleLetterPattern.exec(text);
      if (match) {
        matchedSkills.push({
          term: trimmed,
          start: match.index + match[1].length,
          end: match.index + match[1].length + trimmed.length,
        });
      }
      continue;
    }

    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let prefix = "(^|[^a-zA-Z0-9])";
    if (trimmed.startsWith(".")) {
      prefix = "(^|[^a-zA-Z0-9.])";
    }

    let suffix = "(?=[^a-zA-Z0-9]|$)";
    if (trimmed.endsWith("+")) {
      suffix = "(?=[^+]|$)";
    } else if (trimmed.endsWith("#")) {
      suffix = "(?=[^#]|$)";
    }

    const pattern = new RegExp(`${prefix}${escaped}${suffix}`, "gi");

    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      const matchStart = m.index + m[1].length;
      const matchEnd = matchStart + trimmed.length;

      // Check if this match is already covered by an existing longer matched skill
      const alreadyCovered = matchedSkills.some(
        (existing) =>
          matchStart >= existing.start && matchEnd <= existing.end,
      );

      if (!alreadyCovered) {
        matchedSkills.push({
          term: trimmed,
          start: matchStart,
          end: matchEnd,
        });
        // One match instance per skill is sufficient to include it
        break;
      }
    }
  }

  // Deduplicate and maintain distinct skills
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of matchedSkills) {
    const lower = item.term.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(item.term);
    }
  }

  return result;
}

export interface ExtractedQueryCriteria {
  search: string;
  skills: string[];
  location?: string;
  minExperience?: string;
  maxExperience?: string;
  minSalary?: string;
  maxSalary?: string;
  noticeDays?: string;
  workMode?: string;
  explanation: string;
}

const CANONICAL_CITY_MAP: Record<string, string> = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  gurgaon: "Gurugram",
  gurugram: "Gurugram",
  bombay: "Mumbai",
  mumbai: "Mumbai",
  "navi mumbai": "Navi Mumbai",
  calcutta: "Kolkata",
  kolkata: "Kolkata",
  madras: "Chennai",
  chennai: "Chennai",
  "new delhi": "Delhi",
  delhi: "Delhi",
  "delhi ncr": "Delhi NCR",
  ncr: "Delhi NCR",
  noida: "Noida",
  "greater noida": "Greater Noida",
  hyderabad: "Hyderabad",
  secunderabad: "Hyderabad",
  pune: "Pune",
  poona: "Pune",
  ahmedabad: "Ahmedabad",
  jaipur: "Jaipur",
  chandigarh: "Chandigarh",
  kochi: "Kochi",
  cochin: "Kochi",
  indore: "Indore",
  lucknow: "Lucknow",
  coimbatore: "Coimbatore",
  surat: "Surat",
  vadodara: "Vadodara",
  baroda: "Vadodara",
  nagpur: "Nagpur",
  visakhapatnam: "Visakhapatnam",
  vizag: "Visakhapatnam",
  bhubaneswar: "Bhubaneswar",
  bhopal: "Bhopal",
  thiruvananthapuram: "Thiruvananthapuram",
  trivandrum: "Thiruvananthapuram",
  patna: "Patna",
  guwahati: "Guwahati",
  dehradun: "Dehradun",
  ranchi: "Ranchi",
  mysore: "Mysore",
  mysuru: "Mysore",
  raipur: "Raipur",
  ludhiana: "Ludhiana",
  agra: "Agra",
  nashik: "Nashik",
  rajkot: "Rajkot",
  varanasi: "Varanasi",
  madurai: "Madurai",
  jamshedpur: "Jamshedpur",
  amritsar: "Amritsar",
  mangalore: "Mangalore",
  mangaluru: "Mangalore",
  faridabad: "Faridabad",
  ghaziabad: "Ghaziabad",
  thane: "Thane",
  trichy: "Trichy",
  tirupati: "Tirupati",
  vijayawada: "Vijayawada",
  warangal: "Warangal",
  gwalior: "Gwalior",
  jabalpur: "Jabalpur",
  jodhpur: "Jodhpur",
  udaipur: "Udaipur",
  salem: "Salem",
  hubli: "Hubli-Dharwad",
  "hubli-dharwad": "Hubli-Dharwad",
  belgaum: "Belgaum (Belagavi)",
};

// Supplement with all locations from ALL_LOCATIONS
for (const loc of ALL_LOCATIONS) {
  const cleanName = loc.replace(/\s*\([^)]*\)/g, "").trim();
  const lower = cleanName.toLowerCase();
  if (
    lower &&
    !CANONICAL_CITY_MAP[lower] &&
    lower !== "remote" &&
    lower !== "pan india" &&
    lower !== "worldwide"
  ) {
    CANONICAL_CITY_MAP[lower] = cleanName;
  }
}

const SORTED_LOCATION_NAMES = Object.keys(CANONICAL_CITY_MAP).sort(
  (a, b) => b.length - a.length,
);

export function interpretNaturalQuery(text: string): ExtractedQueryCriteria {
  const clean = text.trim();
  if (!clean) {
    return {
      search: "",
      skills: [],
      explanation: "No input provided.",
    };
  }

  const skills = skillsFromDescription(clean);
  const detected: string[] = [];

  // 1. Experience extraction
  let minExp: string | undefined;
  let maxExp: string | undefined;

  // Match range: e.g. "2-4 years", "2 to 4 yrs", "2–4 Years", "Experience: 2–4 Years" (supports -, –, —, to)
  const expRangeMatch =
    clean.match(
      /(?:experience|exp\b)[*:\s=\-–—]*(\d{1,2})\s*(?:to|[-–—])\s*(\d{1,2})/i,
    ) ||
    clean.match(
      /(\d{1,2})\s*(?:to|[-–—])\s*(\d{1,2})\s*(?:years?|yrs?|\+?\s*(?:years?|yrs?)\s*exp(?:erience)?)/i,
    );

  if (expRangeMatch && expRangeMatch[1] && expRangeMatch[2]) {
    minExp = expRangeMatch[1];
    maxExp = expRangeMatch[2];
    detected.push(`Experience: ${minExp} to ${maxExp} years`);
  } else {
    const prefixExpMatch = clean.match(
      /(?:experience|exp\b)\s*[:=\-]\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)?/i,
    );
    const minExpMatch = clean.match(
      /(?:(?:over|more than|at least|min|minimum|\+)\s*)?(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:\s+(?:of\s+)?exp(?:erience)?)?/i,
    );

    const matched = prefixExpMatch || minExpMatch;
    if (matched && matched[1]) {
      minExp = matched[1];
      detected.push(`Experience: ${minExp}+ years`);
    } else if (/\bfresher(?:s)?\b|\b0\s*(?:years?|yrs?)\b/i.test(clean)) {
      minExp = "0";
      maxExp = "0";
      detected.push("Fresher");
    }
  }

  // 2. Location extraction
  let location: string | undefined;

  // Check explicit location label first: e.g. "Location: Pune" or "Job Location - Hyderabad"
  const explicitLocMatch = clean.match(
    /(?:(?:job|work|candidate)\s+)?location\s*[:=\-]?\s*([a-zA-Z\s]+?)(?:[,.\n\r;*#|]|$|\s+(?:with|having|and|salary|experience|exp|skills|notice|package|employment))/i,
  );
  if (explicitLocMatch && explicitLocMatch[1]) {
    const rawVal = explicitLocMatch[1].trim().toLowerCase();
    for (const key of SORTED_LOCATION_NAMES) {
      if (rawVal === key || rawVal.includes(key)) {
        location = CANONICAL_CITY_MAP[key];
        break;
      }
    }
  }

  // If not found from explicit label, search full text for known locations
  if (!location) {
    // First try prepositional context: e.g. "in Pune", "at Bengaluru", "based in Mumbai"
    for (const key of SORTED_LOCATION_NAMES) {
      const prepRegex = new RegExp(
        `(?:\\b(?:in|from|at|near|based in|located in|location)\\s+)\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        "i",
      );
      if (prepRegex.test(clean)) {
        location = CANONICAL_CITY_MAP[key];
        break;
      }
    }
  }

  // If still not found, check word-boundary match for any known city
  if (!location) {
    for (const key of SORTED_LOCATION_NAMES) {
      const cityRegex = new RegExp(
        `\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        "i",
      );
      if (cityRegex.test(clean)) {
        location = CANONICAL_CITY_MAP[key];
        break;
      }
    }
  }

  if (location) {
    detected.push(`Location: ${location}`);
  }

  // 3. Notice period extraction
  let noticeDays: string | undefined;
  if (/immediate\s*(?:joiner)?/i.test(clean)) {
    noticeDays = "0";
    detected.push("Notice: Immediate joiner");
  } else {
    const noticeMatch = clean.match(
      /(?:within|upto|up to|notice\s*(?:period|of)?)\s*(?:is|of|under|<=)?\s*(\d{1,3})\s*days?/i,
    );
    if (noticeMatch) {
      noticeDays = noticeMatch[1];
      detected.push(`Notice: ≤ ${noticeDays} days`);
    }
  }

  // 4. Salary extraction
  let minSal: string | undefined;
  let maxSal: string | undefined;
  const salRangeMatch = clean.match(
    /(?:salary|ctc|package)?\s*[:=\-*# ]*₹?\s*(\d{1,3})\s*(?:to|[-–—])\s*(\d{1,3})\s*(?:lakhs?|lacs?|lpa)/i,
  );
  if (salRangeMatch) {
    const s1 = salRangeMatch[1];
    const s2 = salRangeMatch[2];
    minSal = String(Number(s1) * 100000);
    maxSal = String(Number(s2) * 100000);
    detected.push(`Salary: ${s1} - ${s2} Lacs`);
  } else {
    const singleSalMatch = clean.match(
      /(?:salary|ctc|package)?\s*[:=\-*# ]*₹?\s*(\d{1,3})\s*(?:lakhs?|lacs?|lpa)/i,
    );
    if (singleSalMatch) {
      minSal = String(Number(singleSalMatch[1]) * 100000);
      detected.push(`Salary: from ${singleSalMatch[1]} Lacs`);
    }
  }

  // 5. Work mode extraction
  let workMode: string | undefined;
  if (/\b(?:remote|work\s+from\s+home|wfh)\b/i.test(clean)) {
    workMode = "REMOTE";
    detected.push("Work mode: Remote");
  } else if (/\bhybrid\b/i.test(clean)) {
    workMode = "HYBRID";
    detected.push("Work mode: Hybrid");
  } else if (/\b(?:on-?site|in-?office)\b/i.test(clean)) {
    workMode = "ONSITE";
    detected.push("Work mode: On-site");
  }

  // 6. Search keywords / boolean query construction
  let booleanQuery = "";

  // A. Check if the Job Title / Headline contains a specific primary skill
  const titleMatch = clean.match(
    /(?:#+\s*(?:job\s+description(?::|\s*-)?\s*)?|(?:job\s+)?title\s*[:=\-]?\s*|\brole\s*[:=\-]?\s*|\bposition\s*[:=\-]?\s*)([^\n\r*#|]+)/i,
  );
  let titleSkill: string | undefined;
  if (titleMatch && titleMatch[1]) {
    const cleanTitle = titleMatch[1].trim();
    const titleSkillCandidates: { skill: string; index: number }[] = [];
    for (const s of skills) {
      const reg = new RegExp(
        `(^|[^a-zA-Z0-9+#.])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-zA-Z0-9+#.])`,
        "i",
      );
      const m = reg.exec(cleanTitle);
      if (m) {
        titleSkillCandidates.push({ skill: s, index: m.index + m[1].length });
      }
    }
    if (titleSkillCandidates.length > 0) {
      titleSkillCandidates.sort(
        (a, b) => a.index - b.index || b.skill.length - a.skill.length,
      );
      titleSkill = titleSkillCandidates[0].skill;
    }
  }

  // B. Check for a "Required Skills" section in the JD to prioritize over "Preferred Skills"
  const reqMatch = clean.match(
    /(?:required\s+skills?|must\s+have|mandatory\s+skills?|key\s+skills?|technical\s+skills?)[:\s\n\r*#-]+([\s\S]+?)(?=(?:###|\*\*|education|preferred|nice\s+to\s+have|responsibilities|benefits|salary|job\s+type|$))/i,
  );
  let requiredSectionSkills: string[] = [];
  if (reqMatch && reqMatch[1]) {
    requiredSectionSkills = skillsFromDescription(reqMatch[1]);
  }

  if (titleSkill) {
    // If Job Title explicitly specifies a primary skill (e.g., "SAP ABAP Developer"), that is the core search target
    booleanQuery = titleSkill.includes(" ") ? `"${titleSkill}"` : titleSkill;
  } else if (requiredSectionSkills.length > 0) {
    // Use the top 1 or 2 required skills (never more than 2 with AND to keep recall high)
    const core = requiredSectionSkills.slice(0, 2);
    booleanQuery = core
      .map((s) => (s.includes(" ") ? `"${s}"` : s))
      .join(" AND ");
  } else if (skills.length > 0) {
    // If no title/required section, pick the top 1 or 2 primary skills
    const coreSkills = skills.slice(0, 2);
    booleanQuery = coreSkills
      .map((s) => (s.includes(" ") ? `"${s}"` : s))
      .join(" AND ");
  } else {
    // Fallback if no known skills found: extract key title or technical words (excluding stop words and the detected location)
    const locLower = (location || "").toLowerCase();
    const words = clean
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 2 &&
          !/^(the|and|for|with|from|years?|yrs?|year|yr|lakhs?|lacs?|lpa|experience|exp|candidates?|looking|need|want|find|show|having|required|requirement|urgent|opening|job|position|role|hire|hiring|based|in|at|of|to|is|are|a|an|we|our|company)$/i.test(
            w,
          ) &&
          w.toLowerCase() !== locLower &&
          !/^\d+$/.test(w),
      );
    if (words.length > 0) {
      booleanQuery = words.slice(0, 2).join(" AND ");
    }
  }

  if (skills.length > 0) {
    detected.unshift(`Skills: ${skills.join(", ")}`);
  }

  const explanation =
    detected.length > 0
      ? `Extracted criteria: ${detected.join("; ")}.`
      : "No recognized skills, experience, location, or salary terms found in query.";

  return {
    search: booleanQuery,
    skills,
    location,
    minExperience: minExp,
    maxExperience: maxExp,
    minSalary: minSal,
    maxSalary: maxSal,
    noticeDays,
    workMode,
    explanation,
  };
}
