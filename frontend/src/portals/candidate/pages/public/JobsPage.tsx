// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: JobsPage (Search, 9 Vertical Faceted Filters, Pagination)
// Matches reference image layout, typography, borders, badges, buttons, colors & spacing
// ============================================================

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { candidateApi } from '../../lib/api';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { CandidateJob, CandidateJobListResult } from '../../lib/types';
import { JobCard } from '../../components/JobCard';
import { JobFilters, FILTER_GROUPS } from '../../components/JobFilters';
import {
  computeRealJobCounts,
  filterJobs,
  parseSalaryLPA,
} from '../../lib/jobFilterUtils';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
  AlertTriangle,
  MapPin,
} from 'lucide-react';
import { SignInPromptModal } from '@/features/landing/components/shared/SignInPromptModal';

export const JobsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [authPromptTargetJob, setAuthPromptTargetJob] = useState<CandidateJob | null>(null);

  // Read URL search params
  const rawSearchParam = searchParams.get('search') || searchParams.get('keyword') || searchParams.get('q') || '';
  const rawLocationParam = searchParams.get('location') || '';
  const sort = searchParams.get('sort') || 'relevance';
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = 10;

  // Custom Design 1 Sort Dropdown State
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const sortDropdownRef = useRef<HTMLDivElement>(null);

  const SORT_OPTIONS = [
    { value: 'relevance', label: 'Most relevant' },
    { value: 'newest', label: 'Newest' },
    { value: 'salary', label: 'Highest salary' },
  ];

  const currentSort = SORT_OPTIONS.find((o) => o.value === sort) || SORT_OPTIONS[0];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target as Node)) {
        setSortDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Local state for search bar inputs
  const [searchQuery, setSearchQuery] = useState(rawSearchParam);
  const [locationQuery, setLocationQuery] = useState(rawLocationParam);

  // Sync inputs with URL when URL changes
  useEffect(() => {
    setSearchQuery(rawSearchParam);
  }, [rawSearchParam]);

  useEffect(() => {
    setLocationQuery(rawLocationParam);
  }, [rawLocationParam]);

  // Parse multi-faceted subfilters from URL params
  const selectedFilters = useMemo<Record<string, string[]>>(() => {
    const filters: Record<string, string[]> = {};
    for (const group of FILTER_GROUPS) {
      const val = searchParams.get(group.id);
      if (val) {
        filters[group.id] = val.split(',').filter(Boolean);
      }
    }

    // Backward compatibility for legacy query params:
    // workMode
    const legacyWorkMode = searchParams.get('workMode');
    if (legacyWorkMode && !filters.workMode) {
      const upper = legacyWorkMode.toUpperCase();
      if (upper === 'REMOTE') filters.workMode = ['remote'];
      else if (upper === 'HYBRID') filters.workMode = ['hybrid'];
      else if (upper === 'ONSITE') filters.workMode = ['office'];
    }

    // employmentType
    const legacyEmp = searchParams.get('employmentType');
    if (legacyEmp && !filters.jobType) {
      const lower = legacyEmp.toLowerCase();
      if (lower.includes('full')) filters.jobType = ['full-time'];
      else if (lower.includes('part')) filters.jobType = ['part-time'];
      else if (lower.includes('intern')) filters.jobType = ['internship'];
      else if (lower.includes('contract')) filters.jobType = ['contract'];
    }

    return filters;
  }, [searchParams]);

  // Scroll to top on query change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [page, rawSearchParam, rawLocationParam]);

  // Helper to update search params
  const updateParams = (newParams: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([k, v]) => {
      if (v === null || v === '' || v === undefined) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });

    if (!('page' in newParams)) {
      next.delete('page');
    }

    setSearchParams(next, { replace: true });
  };

  const handleToggleFilter = (groupId: string, optionId: string) => {
    const currentList = selectedFilters[groupId] || [];
    let updatedList: string[];
    if (currentList.includes(optionId)) {
      updatedList = currentList.filter((id) => id !== optionId);
    } else {
      updatedList = [...currentList, optionId];
    }

    updateParams({
      [groupId]: updatedList.length > 0 ? updatedList.join(',') : null,
    });
  };

  const handleClearAll = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
    setSearchQuery('');
    setLocationQuery('');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({
      search: searchQuery.trim() || null,
      location: locationQuery.trim() || null,
    });
  };

  // Fetch real jobs from backend API
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: candidateQueryKeys.jobs.list({ limit: 100 }),
    queryFn: () =>
      candidateApi.get<CandidateJobListResult>('/candidate/jobs', {
        limit: 100,
      }),
  });

  const rawResult = data as any;
  const allRealJobs: CandidateJob[] = rawResult?.items || rawResult?.data?.items || [];

  // Compute real counts for each subfilter from the database jobs
  const jobCounts = useMemo(() => {
    return computeRealJobCounts(allRealJobs);
  }, [allRealJobs]);

  // Filter jobs based on active search, location, and 9 subfilters
  const filteredJobs = useMemo(() => {
    const filtered = filterJobs(allRealJobs, rawSearchParam, rawLocationParam, selectedFilters);

    // Sort jobs
    return filtered.sort((a, b) => {
      if (sort === 'salary') {
        const salA = parseSalaryLPA(a.salary).max;
        const salB = parseSalaryLPA(b.salary).max;
        return salB - salA;
      }
      if (sort === 'newest') {
        return new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime();
      }
      // 'relevance' (default)
      if (rawSearchParam) {
        const aTitleMatch = a.title.toLowerCase().includes(rawSearchParam.toLowerCase()) ? 1 : 0;
        const bTitleMatch = b.title.toLowerCase().includes(rawSearchParam.toLowerCase()) ? 1 : 0;
        if (aTitleMatch !== bTitleMatch) return bTitleMatch - aTitleMatch;
      }
      return new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime();
    });
  }, [allRealJobs, rawSearchParam, rawLocationParam, selectedFilters, sort]);

  // Pagination calculations
  const totalFiltered = filteredJobs.length;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const paginatedJobs = filteredJobs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Active filter badges
  const activeFilterBadges = useMemo(() => {
    const badges: Array<{ key: string; label: string; onRemove: () => void }> = [];

    // Search query badge
    if (rawSearchParam) {
      badges.push({
        key: `search-${rawSearchParam}`,
        label: `"${rawSearchParam}"`,
        onRemove: () => {
          setSearchQuery('');
          updateParams({ search: null, keyword: null, q: null });
        },
      });
    }

    // Location query badge
    if (rawLocationParam) {
      badges.push({
        key: `location-${rawLocationParam}`,
        label: rawLocationParam,
        onRemove: () => {
          setLocationQuery('');
          updateParams({ location: null });
        },
      });
    }

    // Subfilter badges from the 9 groups
    for (const group of FILTER_GROUPS) {
      const activeInGroup = selectedFilters[group.id] || [];
      for (const optId of activeInGroup) {
        const optionDef = group.options.find((o) => o.id === optId);
        if (optionDef) {
          badges.push({
            key: `${group.id}-${optId}`,
            label: optionDef.label,
            onRemove: () => handleToggleFilter(group.id, optId),
          });
        }
      }
    }

    return badges;
  }, [rawSearchParam, rawLocationParam, selectedFilters]);

  const hasActiveFilters = activeFilterBadges.length > 0;

  return (
    <div className="bg-[#F8FAFC] min-h-screen py-6 sm:py-8 px-3 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Mobile filter toggle bar */}
        <div className="lg:hidden mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 shadow-xs cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#FF5314]" />
            <span>Filters {hasActiveFilters && `(${activeFilterBadges.length})`}</span>
          </button>
        </div>

        {/* Mobile filter slide drawer */}
        {mobileFiltersOpen && (
          <div className="lg:hidden mb-6">
            <JobFilters
              selectedFilters={selectedFilters}
              onToggleFilter={handleToggleFilter}
              onClearAll={handleClearAll}
              jobCounts={jobCounts}
              hasActiveFilters={hasActiveFilters}
            />
          </div>
        )}

        {/* 2-Column Layout: Left Filter Sidebar + Right Main Discovery Content */}
        <div className="flex flex-col lg:flex-row items-start gap-6">
          {/* Left: Filter Sidebar arranged vertically top to bottom, compact and constant */}
          <div className="hidden lg:block w-[240px] xl:w-[250px] shrink-0 sticky top-4 self-start">
            <JobFilters
              selectedFilters={selectedFilters}
              onToggleFilter={handleToggleFilter}
              onClearAll={handleClearAll}
              jobCounts={jobCounts}
              hasActiveFilters={hasActiveFilters}
              className="max-h-[calc(100vh-2rem)] overflow-y-auto custom-scrollbar"
            />
          </div>

          {/* Right: Job search bar and job cards matching reference image */}
          <div className="flex-1 min-w-0 w-full space-y-4 sm:space-y-5">
            {/* Header Title & Subtitle */}
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1437] tracking-tight leading-tight">
                Find your next <span className="text-[#FF5314]">opportunity</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 font-normal">
                Search thousands of jobs from top companies around the world.
              </p>
            </div>

            {/* Job Search Bar (Title/Skill + Location + Search Jobs Button) */}
            <form
              onSubmit={handleSearchSubmit}
              className="bg-white border border-slate-200/90 rounded-xl shadow-xs p-1 sm:p-1.5 flex flex-col md:flex-row items-stretch md:items-center gap-1.5"
            >
              {/* Keyword / Role input */}
              <div className="flex items-center flex-1 min-w-0 px-2 py-0.5">
                <Search className="w-4 h-4 text-[#FF5314] shrink-0 ml-1" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Product Designer"
                  className="w-full pl-2.5 pr-2 py-1.5 text-xs sm:text-sm text-slate-800 placeholder-slate-400 bg-transparent focus:outline-none font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      updateParams({ search: null, keyword: null, q: null });
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Subtle vertical divider between search inputs */}
              <div className="hidden md:block w-px h-6 bg-slate-200 shrink-0 my-auto" />

              {/* Location input */}
              <div className="flex items-center flex-1 min-w-0 px-2 py-0.5">
                <MapPin className="w-4 h-4 text-[#FF5314] shrink-0 ml-1" />
                <input
                  type="text"
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                  placeholder="Bengaluru, India"
                  className="w-full pl-2.5 pr-2 py-1.5 text-xs sm:text-sm text-slate-800 placeholder-slate-400 bg-transparent focus:outline-none font-medium"
                />
                {locationQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocationQuery('');
                      updateParams({ location: null });
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Orange Search Jobs button */}
              <button
                type="submit"
                className="bg-[#FF5314] hover:bg-[#EA4407] text-white font-semibold text-xs sm:text-sm px-5 py-2 sm:px-6 sm:py-2.5 rounded-lg transition-all shadow-xs shrink-0 flex items-center justify-center cursor-pointer"
              >
                Search Jobs
              </button>
            </form>

            {/* Active filter badges strip & Result counts / Sorting */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-0.5">
              {/* Active Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {activeFilterBadges.map((badge) => (
                  <button
                    key={badge.key}
                    type="button"
                    onClick={badge.onRemove}
                    className="bg-[#FFF5ED] text-[#EA580C] border border-[#FED7AA] text-xs font-semibold px-2.5 py-1 rounded-md flex items-center gap-1.5 hover:bg-[#FFEDD5] transition-colors cursor-pointer group"
                  >
                    <span>{badge.label}</span>
                    <X className="w-3.5 h-3.5 text-[#EA580C] group-hover:scale-110 transition-transform" />
                  </button>
                ))}
              </div>

              {/* Result Count and Sort by dropdown */}
              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 ml-auto">
                <div className="text-xs sm:text-sm text-slate-600">
                  <strong className="text-slate-900 font-bold">{totalFiltered.toLocaleString()}</strong> jobs found
                </div>

                <div className="flex items-center gap-2.5 shrink-0" ref={sortDropdownRef}>
                  <span className="text-xs sm:text-sm text-slate-500 font-medium select-none">Sort by</span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSortDropdownOpen((prev) => !prev)}
                      className="inline-flex items-center justify-between gap-2.5 px-3 py-1.5 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition-all cursor-pointer focus:outline-none select-none min-w-[135px]"
                      aria-expanded={sortDropdownOpen}
                      aria-haspopup="listbox"
                    >
                      <span>{currentSort.label}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                          sortDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {sortDropdownOpen && (
                      <div
                        role="listbox"
                        className="absolute right-0 top-full mt-1.5 w-48 bg-white rounded-xl shadow-lg border border-slate-200/90 py-1 z-50 animate-in fade-in zoom-in-95 duration-150 overflow-hidden"
                      >
                        {SORT_OPTIONS.map((option) => {
                          const isSelected = sort === option.value || (sort === '' && option.value === 'relevance');
                          return (
                            <button
                              key={option.value}
                              role="option"
                              aria-selected={isSelected}
                              type="button"
                              onClick={() => {
                                updateParams({ sort: option.value });
                                setSortDropdownOpen(false);
                              }}
                              className={`w-full px-3.5 py-2 text-left text-xs sm:text-sm flex items-center justify-between transition-colors cursor-pointer select-none ${
                                isSelected
                                  ? 'bg-[#FFF5ED] text-[#FF5314] font-semibold'
                                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50 font-normal'
                              }`}
                            >
                              <span>{option.label}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-[#FF5314] stroke-[2.5]" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Main Job Listings Container */}
            {isLoading ? (
              <div className="space-y-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-5 animate-pulse"
                  >
                    <div className="flex items-start gap-4 flex-1">
                      <div className="w-14 h-14 bg-slate-200 rounded-2xl shrink-0" />
                      <div className="space-y-2.5 flex-1">
                        <div className="h-5 bg-slate-200 rounded w-1/3" />
                        <div className="h-4 bg-slate-100 rounded w-1/4" />
                        <div className="h-3 bg-slate-100 rounded w-1/2" />
                      </div>
                    </div>
                    <div className="space-y-3 w-32">
                      <div className="h-7 bg-slate-200 rounded-lg" />
                      <div className="h-5 bg-slate-100 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : isError ? (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center space-y-3">
                <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
                <h3 className="font-bold text-base text-red-900">Failed to load real jobs</h3>
                <p className="text-xs text-red-600">Please check your backend connection and try again.</p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
              </div>
            ) : totalFiltered === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4 shadow-xs">
                <div className="w-14 h-14 bg-orange-50 text-[#FF5314] rounded-full flex items-center justify-center mx-auto">
                  <Search className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-slate-900">No positions match your criteria</h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Try loosening your search filters, checking for spelling variations, or clearing active filter tags.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex items-center px-5 py-2.5 bg-[#FF5314] hover:bg-[#EA4407] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-sm"
                  >
                    Reset All Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Job Cards */}
                {paginatedJobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    onRequireAuth={(target) => setAuthPromptTargetJob(target)}
                  />
                ))}

                {/* Pagination Controls matching reference image style */}
                {totalPages > 1 && (
                  <div className="pt-8 flex items-center justify-center gap-2 select-none">
                    {/* Previous page arrow */}
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => updateParams({ page: Math.max(1, currentPage - 1) })}
                      className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    {/* Page Numbers */}
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                      const isActive = pageNum === currentPage;
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => updateParams({ page: pageNum })}
                          className={`w-9 h-9 rounded-lg text-sm font-semibold flex items-center justify-center transition-all ${
                            isActive
                              ? 'bg-[#FF5314] text-white shadow-xs'
                              : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}

                    {/* Next page arrow */}
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => updateParams({ page: Math.min(totalPages, currentPage + 1) })}
                      className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Candidate Auth Prompt Modal for unauthenticated Easy Apply & Bookmark */}
      <SignInPromptModal
        isOpen={!!authPromptTargetJob}
        onClose={() => setAuthPromptTargetJob(null)}
        title={authPromptTargetJob ? `Sign in to Apply` : 'Sign in to Continue'}
        subtitle={
          authPromptTargetJob
            ? `To apply for "${authPromptTargetJob.title}" at ${authPromptTargetJob.companyName}, please log in to your candidate account or register for free.`
            : 'Please log in or create a candidate account to continue.'
        }
        nextUrl={authPromptTargetJob ? `/jobs/${authPromptTargetJob.id}?apply=true` : '/jobs'}
      />
    </div>
  );
};
