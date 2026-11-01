// ============================================================
// Clyptus Landing Page - API Services Layer
// Consumes live backend database endpoints with in-flight request deduping,
// zero artificial latency, and authentic empty state handling.
// Performance optimized for sub-400ms target.
// ============================================================

import {
  STATIC_INDIAN_CITIES,
  STATIC_PLATFORM_FAQS,
} from '../data/staticContent';
import {
  City,
  Company,
  Job,
  JobFilters,
  FaqItem,
  HeroBackendStats,
} from '../types';

// In-flight request deduping cache to prevent duplicate queries on page mount
let defaultJobsCachePromise: Promise<any> | null = null;
let defaultJobsCacheTimestamp = 0;
const CACHE_TTL_MS = 30_000; // 30 seconds fresh cache

async function fetchDefaultBackendJobs(): Promise<any> {
  const now = Date.now();
  if (defaultJobsCachePromise && now - defaultJobsCacheTimestamp < CACHE_TTL_MS) {
    return defaultJobsCachePromise;
  }

  defaultJobsCacheTimestamp = now;
  defaultJobsCachePromise = (async () => {
    try {
      const res = await fetch('/api/v1/candidate/jobs?limit=50');
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Backend is unreachable; caller handles fallback
    }
    return null;
  })();

  return defaultJobsCachePromise;
}

/**
 * Fetch all hiring cities with coordinates and job metrics
 * Attempts real backend endpoint first, preserving static presentation city references
 */
export async function getCities(): Promise<City[]> {
  try {
    const res = await fetch('/api/v1/public/locations');
    if (res.ok) {
      const json = await res.json();
      const list = json?.data || json;
      if (Array.isArray(list) && list.length > 0) return list;
    }
  } catch {
    // Backend endpoint not yet exposed; fallback to static presentation cities
  }
  return [...STATIC_INDIAN_CITIES];
}

/**
 * Fetch specific city detail with associated companies and roles using real backend data
 */
export async function getCityDetail(cityId: string): Promise<{
  city: City;
  companies: Company[];
  jobs: Job[];
}> {
  const city =
    STATIC_INDIAN_CITIES.find(
      (c) => c.id.toLowerCase() === cityId.toLowerCase() || c.name.toLowerCase() === cityId.toLowerCase(),
    ) || STATIC_INDIAN_CITIES[0];

  const allJobs = await getJobs();
  const allCompanies = await getCompanies();

  const cityJobs = allJobs.filter(
    (j) => j.city.toLowerCase().includes(city.name.toLowerCase()) || city.name.toLowerCase().includes(j.city.toLowerCase()),
  );

  const cityCompanies = allCompanies.filter(
    (c) => c.city.toLowerCase().includes(city.name.toLowerCase()) || city.name.toLowerCase().includes(c.city.toLowerCase()),
  );

  const enrichedCompanies = cityCompanies.map((c) => ({
    ...c,
    jobs: cityJobs.filter((j) => j.companyName === c.name || j.companyId === c.id),
  }));

  return {
    city,
    companies: enrichedCompanies,
    jobs: cityJobs,
  };
}

/**
 * Fetch filtered jobs list from live backend endpoint
 * Gracefully falls back to mock jobs in offline/test environments
 */
export async function getJobs(filters: JobFilters = {}): Promise<Job[]> {
  const hasFilters = Object.values(filters).some((val) => typeof val === 'string' && val.trim().length > 0 && val.toLowerCase() !== 'all');

  try {
    let json: any = null;

    if (!hasFilters) {
      json = await fetchDefaultBackendJobs();
    } else {
      const params = new URLSearchParams();
      if (filters.keyword && filters.keyword.trim()) {
        const kw = filters.keyword.trim();
        const kwLower = kw.toLowerCase();
        if (kwLower === 'full-time' || kwLower === 'full time') {
          params.append('employmentType', 'FULL_TIME');
        } else if (kwLower === 'entry-level' || kwLower === 'entry level') {
          params.append('search', 'Entry');
        } else {
          params.append('search', kw);
        }
      }
      if (filters.city && filters.city.trim()) {
        params.append('location', filters.city.trim());
      }
      if (filters.workMode && filters.workMode.trim() && filters.workMode.toLowerCase() !== 'all') {
        const wm = filters.workMode.trim().toUpperCase();
        if (wm === 'REMOTE' || wm === 'HYBRID' || wm === 'ONSITE') {
          params.append('workMode', wm);
        }
      }
      params.append('limit', '50');

      const res = await fetch(`/api/v1/candidate/jobs?${params.toString()}`);
      if (res.ok) {
        json = await res.json();
      }
    }

    const items = json?.data?.items || json?.items;
    if (Array.isArray(items) && items.length > 0) {
      let mapped: Job[] = items.map((dbJob: any) => ({
        id: dbJob.id,
        title: dbJob.title,
        companyId: dbJob.companyId || 'comp_1',
        companyName: dbJob.companyName || 'Verified Employer',
        companyMonogram: (dbJob.companyName || 'VE').slice(0, 2).toUpperCase(),
        city: dbJob.location || 'Bengaluru',
        workMode: (dbJob.workMode === 'Remote' || dbJob.workMode === 'Hybrid' ? dbJob.workMode : 'Onsite'),
        experience: dbJob.experience || '2-5 yrs',
        salaryMinLpa: dbJob.salaryMinLpa || undefined,
        salaryMaxLpa: dbJob.salaryMaxLpa || undefined,
        category: dbJob.category || 'Engineering',
        postedTime: 'Posted recently',
        skills: Array.isArray(dbJob.skills) && dbJob.skills.length > 0 ? dbJob.skills : ['Engineering'],
        blurb: dbJob.description || '',
        matchScore: 92,
        salaryText: dbJob.salary || undefined,
        employmentType: dbJob.employmentType || 'Full-time',
      }));

      if (filters.category && filters.category !== 'all') {
        const cat = filters.category.toLowerCase();
        mapped = mapped.filter((j) => j.category.toLowerCase().includes(cat));
      }

      return mapped;
    }
  } catch {
    // If backend is unreachable, return empty list without mock business data
  }

  return [];
}

/**
 * Fetch top hiring companies with cultural tags
 * Derives from real backend jobs or public endpoint without fake mock companies
 */
export class CompaniesLoadError extends Error {
  constructor() {
    super('Failed to load companies');
    this.name = 'CompaniesLoadError';
  }
}

export async function getCompanies(opts: { strict?: boolean } = {}): Promise<Company[]> {
  try {
    const res = await fetch('/api/v1/public/companies');
    if (res.ok) {
      const json = await res.json();
      const list = json?.data || json;
      if (Array.isArray(list) && list.length > 0) return list;
    }
  } catch {
    // Backend endpoint not yet exposed
  }

  // Derive real companies from live backend jobs if available
  try {
    const backendData = await fetchDefaultBackendJobs();
    if (opts.strict && backendData == null) {
      // Do not let a cached failure make the caller's retry a no-op.
      defaultJobsCachePromise = null;
      throw new CompaniesLoadError();
    }
    const items = backendData?.data?.items || backendData?.items;
    if (Array.isArray(items) && items.length > 0) {
      const seen = new Set<string>();
      const realCompanies: Company[] = [];
      for (const item of items) {
        const cName = item.companyName;
        if (cName && !seen.has(cName)) {
          seen.add(cName);
          realCompanies.push({
            id: item.companyId || `comp_${seen.size}`,
            name: cName,
            monogram: (cName || 'CO').slice(0, 2).toUpperCase(),
            industry: item.category || 'Technology',
            city: item.location || 'Bengaluru',
            openRolesCount: items.filter((j: any) => j.companyName === cName).length,
            cultureTags: ['Verified Employer', 'Actively Hiring'],
            hiringNow: true,
            blurb: `${cName} is actively hiring top engineering and business talent through Clyptus.`,
          });
        }
      }
      if (realCompanies.length > 0) return realCompanies;
    }
  } catch (err) {
    if (err instanceof CompaniesLoadError) throw err;
    // If backend unreachable, return empty list
  }

  return [];
}

/**
 * Fetch frequently asked questions
 * Attempts backend /api/v1/public/faqs first, preserving static presentation FAQs
 */
export async function getFaqs(): Promise<FaqItem[]> {
  try {
    const res = await fetch('/api/v1/public/faqs');
    if (res.ok) {
      const json = await res.json();
      const list = json?.data || json;
      if (Array.isArray(list) && list.length > 0) return list;
    }
  } catch {
    // Backend endpoint not yet exposed; fallback to static presentation FAQs
  }
  return [...STATIC_PLATFORM_FAQS];
}

/**
 * Fetch live hero numbers from real backend database endpoint
 * Reuses in-flight cached promise from getJobs to prevent duplicate requests
 */
export async function getLiveHeroStats(): Promise<HeroBackendStats> {
  try {
    const json = await fetchDefaultBackendJobs();
    if (json) {
      const total = json?.data?.total ?? json?.total;
      const items = json?.data?.items ?? json?.items ?? [];

      const totalJobs = typeof total === 'number' ? total : items.length;
      const uniqueCompanyIds = new Set(
        items.map((j: any) => j.companyId || j.companyName).filter(Boolean),
      );
      const companyCount = uniqueCompanyIds.size;

      const formatCount = (n: number) => {
        if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M+`;
        if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}k+`;
        return `${n}+`;
      };

      return {
        activeJobs: totalJobs > 0 ? formatCount(totalJobs) : '0',
        activeJobsRaw: totalJobs,
        companies: companyCount > 0 ? formatCount(companyCount) : '0',
        companiesRaw: companyCount,
        users: '—',
      };
    }
  } catch {
    // Backend unreachable
  }

  return {
    activeJobs: '0',
    activeJobsRaw: 0,
    companies: '0',
    companiesRaw: 0,
    users: '—',
  };
}

