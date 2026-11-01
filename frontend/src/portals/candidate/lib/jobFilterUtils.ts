// ============================================================
// Clyptus Job Portal - Candidate Portal
// Utility: Job Matching & Filter Computations for Real Data
// ============================================================

import { CandidateJob } from './types';
import { FILTER_GROUPS } from '../components/JobFilters';

export function parseExperienceYears(expStr: string): { min: number; max: number } {
  if (!expStr) return { min: 0, max: 99 };
  const matches = expStr.match(/\d+/g);
  if (!matches || matches.length === 0) return { min: 0, max: 99 };
  const nums = matches.map(Number);
  if (nums.length === 1) {
    return { min: nums[0], max: expStr.includes('+') ? 99 : nums[0] };
  }
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

export function parseSalaryLPA(salStr: string): { min: number; max: number } {
  if (!salStr || salStr.toLowerCase().includes('competitive')) {
    return { min: 0, max: 999 };
  }
  const low = salStr.toLowerCase();
  // Check for monthly rate (e.g., ₹25,000 / mo)
  if (low.includes('mo') || low.includes('month')) {
    const rawDigits = salStr.replace(/,/g, '').match(/\d+/g);
    if (rawDigits && rawDigits.length > 0) {
      const monthly = Number(rawDigits[0]);
      const annualLPA = (monthly * 12) / 100000;
      return { min: annualLPA, max: annualLPA };
    }
  }

  // Look for LPA numbers
  const nums = salStr.match(/(\d+(?:\.\d+)?)/g);
  if (nums && nums.length > 0) {
    const parsed = nums.map(Number).filter((n) => !isNaN(n));
    if (parsed.length === 1) return { min: parsed[0], max: parsed[0] };
    if (parsed.length >= 2) return { min: Math.min(...parsed), max: Math.max(...parsed) };
  }

  return { min: 0, max: 999 };
}

export function getAgeHours(postedAt: string): number {
  if (!postedAt) return 9999;
  const posted = new Date(postedAt).getTime();
  const now = Date.now();
  return (now - posted) / (1000 * 60 * 60);
}

export function matchesSubfilter(job: CandidateJob, groupId: string, optionId: string): boolean {
  const title = (job.title || '').toLowerCase();
  const desc = (job.description || '').toLowerCase();
  const comp = (job.companyName || '').toLowerCase();
  const loc = (job.location || '').toLowerCase();
  const cat = (job.category || '').toLowerCase();
  const skills = (job.skills || []).map((s) => s.toLowerCase());
  const exp = parseExperienceYears(job.experience);
  const sal = parseSalaryLPA(job.salary);
  const ageHours = getAgeHours(job.postedAt);

  switch (groupId) {
    case 'experienceLevel':
      switch (optionId) {
        case 'fresher':
          return exp.min === 0 || title.includes('fresher') || title.includes('entry');
        case 'internship':
          return job.employmentType === 'Internship' || title.includes('intern');
        case 'entry-level':
          return exp.min <= 1 || title.includes('entry') || title.includes('junior');
        case '0-1-years':
          return exp.min <= 1;
        case '1-3-years':
          return exp.min <= 3 && exp.max >= 1;
        case '3-5-years':
          return exp.min <= 5 && exp.max >= 3;
        case '5-plus-years':
          return exp.max >= 5 || exp.min >= 5;
        default:
          return true;
      }

    case 'salaryRange':
      switch (optionId) {
        case 'below-2-lpa':
          return sal.min < 2 || sal.max < 2;
        case '2-4-lpa':
          return sal.min <= 4 && sal.max >= 2;
        case '4-6-lpa':
          return sal.min <= 6 && sal.max >= 4;
        case '6-10-lpa':
          return sal.min <= 10 && sal.max >= 6;
        case '10-plus-lpa':
          return sal.max >= 10 || sal.min >= 10;
        default:
          return true;
      }

    case 'workMode':
      switch (optionId) {
        case 'office':
          return job.workMode === 'On-site';
        case 'hybrid':
          return job.workMode === 'Hybrid';
        case 'remote':
          return job.workMode === 'Remote';
        default:
          return true;
      }

    case 'datePosted':
      switch (optionId) {
        case 'last-24h':
          return ageHours <= 24;
        case 'last-3d':
          return ageHours <= 72;
        case 'last-7d':
          return ageHours <= 168;
        case 'last-15d':
          return ageHours <= 360;
        case 'last-30d':
          return ageHours <= 720;
        default:
          return true;
      }

    case 'location':
      switch (optionId) {
        case 'bengaluru':
          return loc.includes('bengaluru') || loc.includes('bangalore');
        case 'hyderabad':
          return loc.includes('hyderabad');
        case 'chennai':
          return loc.includes('chennai');
        case 'multiple':
          return loc.includes('multiple') || loc.includes('flexible');
        case 'remote-anywhere':
          return job.workMode === 'Remote' || loc.includes('remote');
        default:
          return true;
      }

    case 'jobType':
      switch (optionId) {
        case 'full-time':
          return job.employmentType === 'Full-time';
        case 'part-time':
          return job.employmentType === 'Part-time';
        case 'internship':
          return job.employmentType === 'Internship';
        case 'contract':
          return job.employmentType === 'Contract';
        case 'apprenticeship':
          return job.employmentType === 'Internship' || title.includes('apprentice');
        case 'graduate-trainee':
          return title.includes('trainee') || title.includes('graduate') || (job.employmentType === 'Internship' && exp.min <= 1);
        default:
          return true;
      }

    case 'department':
      switch (optionId) {
        case 'software-dev':
          return (
            cat.includes('software') ||
            cat.includes('engineering') ||
            title.includes('developer') ||
            title.includes('engineer') ||
            skills.some((s) => ['java', 'python', 'go', 'react', 'node'].includes(s))
          );
        case 'frontend-dev':
          return (
            title.includes('frontend') ||
            title.includes('react') ||
            skills.some((s) => ['react', 'vue', 'angular', 'frontend', 'typescript'].includes(s))
          );
        case 'backend-dev':
          return (
            title.includes('backend') ||
            title.includes('java') ||
            skills.some((s) => ['node', 'java', 'spring', 'go', 'python', 'sql'].includes(s))
          );
        case 'fullstack-dev':
          return title.includes('full stack') || title.includes('fullstack');
        case 'data-ai':
          return (
            cat.includes('data') ||
            title.includes('data') ||
            title.includes('ai') ||
            title.includes('machine learning') ||
            skills.some((s) => ['python', 'pytorch', 'langchain', 'ai', 'sql'].includes(s))
          );
        case 'testing-qa':
          return (
            cat.includes('qa') ||
            cat.includes('security') ||
            title.includes('qa') ||
            title.includes('security') ||
            title.includes('testing') ||
            skills.some((s) => ['security', 'penetration testing', 'owasp', 'testing', 'qa'].includes(s))
          );
        case 'design':
          return (
            cat.includes('design') ||
            title.includes('designer') ||
            title.includes('ux') ||
            title.includes('ui') ||
            skills.some((s) => ['figma', 'design', 'ui', 'ux'].includes(s))
          );
        case 'sales':
          return cat.includes('sales') || title.includes('sales') || skills.some((s) => s.includes('sales'));
        case 'marketing':
          return cat.includes('marketing') || title.includes('marketing');
        default:
          return true;
      }

    case 'companyType':
      switch (optionId) {
        case 'startup':
          return comp.includes('zenith') || comp.includes('startup');
        case 'product-based':
          return true; // Tech employers on Clyptus build verified software products
        case 'service-based':
          return comp.includes('consulting') || comp.includes('services') || comp.includes('solutions');
        case 'mnc':
          return (
            comp.includes('corporation') ||
            comp.includes('acme') ||
            comp.includes('google') ||
            comp.includes('microsoft') ||
            comp.includes('stripe')
          );
        case 'small-mid':
          return comp.includes('zenith');
        case 'government-psu':
          return comp.includes('gov') || comp.includes('public');
        default:
          return true;
      }

    case 'freshersCampus':
      switch (optionId) {
        case 'freshers-only':
          return exp.min === 0 || title.includes('fresher') || title.includes('entry');
        case '2026-graduates':
          return exp.min <= 1 || job.employmentType === 'Internship' || title.includes('intern');
        case 'off-campus':
          return exp.min <= 2 || job.employmentType === 'Full-time';
        case 'no-experience':
          return exp.min === 0 || job.employmentType === 'Internship' || title.includes('entry');
        default:
          return true;
      }

    default:
      return true;
  }
}

/**
 * Calculates exact real count of jobs matching each subfilter in the database
 */
export function computeRealJobCounts(jobs: CandidateJob[]): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const group of FILTER_GROUPS) {
    for (const option of group.options) {
      const matchingCount = jobs.filter((j) => matchesSubfilter(j, group.id, option.id)).length;
      counts[option.id] = matchingCount;
    }
  }

  return counts;
}

/**
 * Filters a list of jobs based on active search, location, and checked subfilters
 */
export function filterJobs(
  jobs: CandidateJob[],
  searchQuery: string,
  locationQuery: string,
  selectedFilters: Record<string, string[]>,
): CandidateJob[] {
  const sTerm = searchQuery.trim().toLowerCase();
  const lTerm = locationQuery.trim().toLowerCase();

  return jobs.filter((job) => {
    // 1. Keyword search filter
    if (sTerm) {
      const matchTitle = (job.title || '').toLowerCase().includes(sTerm);
      const matchComp = (job.companyName || '').toLowerCase().includes(sTerm);
      const matchDesc = (job.description || '').toLowerCase().includes(sTerm);
      const matchCat = (job.category || '').toLowerCase().includes(sTerm);
      const matchSkills = (job.skills || []).some((s) => s.toLowerCase().includes(sTerm));
      if (!matchTitle && !matchComp && !matchDesc && !matchCat && !matchSkills) {
        return false;
      }
    }

    // 2. Location text search filter
    if (lTerm) {
      const jobLoc = (job.location || '').toLowerCase();
      const jobMode = (job.workMode || '').toLowerCase();
      if (!jobLoc.includes(lTerm) && !jobMode.includes(lTerm)) {
        return false;
      }
    }

    // 3. Faceted subfilters: AND between groups, OR within each group
    for (const [groupId, optionIds] of Object.entries(selectedFilters)) {
      if (!optionIds || optionIds.length === 0) continue;
      // Job must match at least ONE option in this group
      const matchesAnyInGroup = optionIds.some((optId) => matchesSubfilter(job, groupId, optId));
      if (!matchesAnyInGroup) {
        return false;
      }
    }

    return true;
  });
}
