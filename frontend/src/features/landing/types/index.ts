// ============================================================
// Clyptus Landing Page - Type Definitions
// ============================================================

export type WorkMode = 'Remote' | 'Hybrid' | 'Onsite';

export interface City {
  id: string;
  name: string;
  state: string;
  x?: number;
  y?: number;
  jobCount?: number;
  companyCount?: number;
  topSectors?: string[];
  description?: string;
}

export interface Company {
  id: string;
  name: string;
  monogram: string;
  industry: string;
  city: string;
  openRolesCount: number;
  cultureTags: string[];
  hiringNow: boolean;
  blurb: string;
  jobs?: Job[];
}

export interface Job {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  companyMonogram: string;
  city: string;
  workMode: WorkMode;
  experience: string;
  salaryMinLpa: number;
  salaryMaxLpa: number;
  category: string;
  postedTime: string;
  skills: string[];
  blurb: string;
  matchScore?: number;
  salaryText?: string;
  employmentType?: string;
}

export interface JobFilters {
  category?: string;
  workMode?: string;
  experience?: string;
  city?: string;
  keyword?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface HeroBackendStats {
  activeJobs: string;
  activeJobsRaw: number;
  companies: string;
  companiesRaw: number;
  users: string;
}

