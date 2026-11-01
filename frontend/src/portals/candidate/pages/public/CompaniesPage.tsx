// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: CompaniesPage (Search, Industry & Location Filters, Company Cards)
// Production-quality directory of top hiring employers and MNCs
// ============================================================

import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Search,
  MapPin,
  Briefcase,
  SlidersHorizontal,
  X,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { getCompanies } from '@/features/landing/services/landingApi';
import { Company } from '@/features/landing/types';
import { Button, PageSkeleton } from '@/portals/org/ui/ui';

export const CompaniesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Reset window scroll on mount and searchParams change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [searchParams]);

  // Extract query filters from URL
  const search = searchParams.get('search') || searchParams.get('q') || '';
  const industry = searchParams.get('industry') || '';
  const location = searchParams.get('location') || '';
  const sort = searchParams.get('sort') || 'roles';

  // Helper to sync params to URL
  const updateParams = (newParams: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([k, v]) => {
      if (!v || v.trim() === '' || v.toLowerCase() === 'all') {
        next.delete(k);
      } else {
        next.set(k, v.trim());
      }
    });
    setSearchParams(next, { replace: true });
  };

  const handleClearFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  // Real data only: failures surface as an error state with retry, never mock data
  const { data: companiesData, isLoading, isError, refetch } = useQuery({
    queryKey: ['candidate', 'companies', 'directory', 'live'],
    queryFn: () => getCompanies({ strict: true }),
    staleTime: 60_000,
    retry: 1,
  });

  const allCompanies: Company[] = useMemo(() => companiesData ?? [], [companiesData]);

  // Extract distinct industries & locations for filter dropdowns
  const availableIndustries = useMemo(() => {
    const set = new Set<string>();
    allCompanies.forEach((c) => {
      if (c.industry) set.add(c.industry);
    });
    return Array.from(set).sort();
  }, [allCompanies]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>();
    allCompanies.forEach((c) => {
      if (c.city) set.add(c.city);
    });
    return Array.from(set).sort();
  }, [allCompanies]);

  // Filter and sort companies
  const filteredCompanies = useMemo(() => {
    let result = [...allCompanies];

    // Search query filter (matches company name, blurb, or industry)
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter((c) => {
        const name = (c.name || '').toLowerCase();
        const blurb = (c.blurb || '').toLowerCase();
        const ind = (c.industry || '').toLowerCase();
        const city = (c.city || '').toLowerCase();
        return name.includes(q) || blurb.includes(q) || ind.includes(q) || city.includes(q);
      });
    }

    // Industry filter
    if (industry.trim() && industry.toLowerCase() !== 'all') {
      const ind = industry.toLowerCase().trim();
      result = result.filter((c) => (c.industry || '').toLowerCase().includes(ind));
    }

    // Location filter
    if (location.trim() && location.toLowerCase() !== 'all') {
      const loc = location.toLowerCase().trim();
      result = result.filter((c) => (c.city || '').toLowerCase().includes(loc));
    }

    // Sorting
    result.sort((a, b) => {
      if (sort === 'name') {
        return (a.name || '').localeCompare(b.name || '');
      }
      // Default: sort by openRolesCount desc
      return (b.openRolesCount || 0) - (a.openRolesCount || 0);
    });

    return result;
  }, [allCompanies, search, industry, location, sort]);

  const hasActiveFilters = Boolean(search || (industry && industry !== 'all') || (location && location !== 'all') || sort !== 'roles');

  const getCompanySlug = (company: Company) => {
    return encodeURIComponent(company.id || company.name.toLowerCase().replace(/\s+/g, '-'));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-1 flex flex-col text-left">
      {/* Page Header (Clean, professional, without the 'Verified Hiring Employers' banner) */}
      <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1437] tracking-tight">
            Explore Companies
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isLoading
              ? 'Loading active employer directory...'
              : isError
              ? 'The employer directory is temporarily unavailable'
              : `Browse ${filteredCompanies.length} of ${allCompanies.length} companies actively hiring through Clyptus`}
          </p>
        </div>

        {/* Mobile Filter Toggle */}
        <div className="md:hidden flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="flex items-center gap-1.5 text-xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600" />
            <span>Filters {hasActiveFilters && '(Active)'}</span>
          </Button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 items-center">
          {/* Search bar */}
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => updateParams({ search: e.target.value })}
              placeholder="Search companies by name or keyword..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FF5314]/30 focus:border-[#FF5314] transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => updateParams({ search: null })}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Industry Filter */}
          <div className="lg:col-span-3">
            <select
              value={industry}
              onChange={(e) => updateParams({ industry: e.target.value })}
              aria-label="Filter by industry"
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#FF5314]/30 focus:border-[#FF5314] transition-all cursor-pointer"
            >
              <option value="">All Industries</option>
              {availableIndustries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
          </div>

          {/* Location Filter */}
          <div className="lg:col-span-2">
            <select
              value={location}
              onChange={(e) => updateParams({ location: e.target.value })}
              aria-label="Filter by location"
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#FF5314]/30 focus:border-[#FF5314] transition-all cursor-pointer"
            >
              <option value="">All Locations</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div className="lg:col-span-2">
            <select
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              aria-label="Sort companies"
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#FF5314]/30 focus:border-[#FF5314] transition-all cursor-pointer"
            >
              <option value="roles">Most Open Roles</option>
              <option value="name">Alphabetical (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Active Filter Chips Strip */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3.5 border-t border-slate-100 text-xs">
            <span className="font-semibold text-slate-500 mr-1">Active filters:</span>
            {search && (
              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-800 px-2.5 py-1 rounded-full border border-slate-200">
                Search: "{search}"
                <X
                  className="w-3 h-3 cursor-pointer text-slate-500 hover:text-slate-800"
                  onClick={() => updateParams({ search: null })}
                />
              </span>
            )}
            {industry && (
              <span className="inline-flex items-center gap-1 bg-orange-50 text-orange-800 px-2.5 py-1 rounded-full border border-orange-200">
                Industry: {industry}
                <X
                  className="w-3 h-3 cursor-pointer text-orange-500 hover:text-orange-800"
                  onClick={() => updateParams({ industry: null })}
                />
              </span>
            )}
            {location && (
              <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-800 px-2.5 py-1 rounded-full border border-blue-200">
                Location: {location}
                <X
                  className="w-3 h-3 cursor-pointer text-blue-500 hover:text-blue-800"
                  onClick={() => updateParams({ location: null })}
                />
              </span>
            )}
            {sort !== 'roles' && (
              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full border border-slate-200">
                Sorted: {sort === 'name' ? 'A-Z' : 'Default'}
                <X
                  className="w-3 h-3 cursor-pointer text-slate-500 hover:text-slate-800"
                  onClick={() => updateParams({ sort: null })}
                />
              </span>
            )}
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-[#FF5314] hover:text-[#E0440A] font-semibold underline ml-2 cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Company Cards Grid Content */}
      {isLoading ? (
        <div className="space-y-4">
          <PageSkeleton />
        </div>
      ) : isError ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
          <h3 className="font-bold text-base text-red-900">Failed to load companies</h3>
          <p className="text-xs text-red-600">Please check your network connection and try again.</p>
          <Button variant="secondary" onClick={() => refetch()} className="text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry
          </Button>
        </div>
      ) : allCompanies.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400">
            <Building2 className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-800">No companies are hiring right now</h3>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            Check back soon, new employers join Clyptus regularly.
          </p>
        </div>
      ) : filteredCompanies.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400">
            <Building2 className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-800">No companies match your filters</h3>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            Try adjusting your search keywords, clearing industry restrictions, or resetting all filters.
          </p>
          {hasActiveFilters && (
            <Button
              variant="primary"
              onClick={handleClearFilters}
              className="text-xs bg-[#FF5314] hover:bg-[#E0440A] text-white"
            >
              Reset Filters
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {filteredCompanies.map((c) => {
            const companySlug = getCompanySlug(c);
            const targetUrl = `/companies/${companySlug}`;

            return (
              <div
                key={c.id || c.name}
                className="group bg-white rounded-2xl border border-slate-200/90 hover:border-orange-200 shadow-xs hover:shadow-lg transition-all duration-200 flex flex-col justify-between p-5 text-left"
              >
                {/* Card Top: Monogram Logo, Name, Badge */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={targetUrl}
                      className="flex items-center gap-3 text-decoration-none group-hover:opacity-95"
                    >
                      {/* Monogram circle with Clyptus styling */}
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#0B1437] to-[#1E293B] text-white font-extrabold text-base flex items-center justify-center shadow-xs shrink-0 select-none">
                        {c.monogram || (c.name || 'CO').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-base font-bold text-[#0B1437] group-hover:text-[#FF5314] transition-colors leading-tight line-clamp-1">
                            {c.name}
                          </h2>
                          <CheckCircle2
                            className="w-4 h-4 text-emerald-500 shrink-0"
                            aria-label="Verified employer"
                          />
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {c.city || 'India'}
                          </span>
                          <span>•</span>
                          <span className="text-slate-600 truncate max-w-[120px]">
                            {c.industry || 'Technology'}
                          </span>
                        </div>
                      </div>
                    </Link>

                    {/* Open roles badge linking to dedicated company page */}
                    <Link
                      to={targetUrl}
                      className="shrink-0 text-xs font-bold text-[#FF5314] bg-[#FFF3EC] hover:bg-[#FFE8DC] border border-[#FFDCC8] px-2.5 py-1 rounded-full whitespace-nowrap transition-colors"
                      title="View all jobs at this company"
                    >
                      {c.openRolesCount ?? 1} {c.openRolesCount === 1 ? 'Job' : 'Jobs'}
                    </Link>
                  </div>

                  {/* Company Blurb */}
                  <p className="mt-3.5 text-xs sm:text-[13px] text-slate-600 line-clamp-2 leading-relaxed">
                    {c.blurb || `${c.name} is actively hiring talented professionals through Clyptus.`}
                  </p>

                  {/* Culture Tags */}
                  {c.cultureTags && c.cultureTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {c.cultureTags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="text-[11px] font-medium text-slate-600 bg-slate-100/90 px-2.5 py-0.5 rounded-md"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Footer: "View Open Positions" Link Opening New Dedicated Company Page */}
                <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-400 font-medium">
                    {c.hiringNow !== false ? 'Actively Hiring' : 'Verified'}
                  </span>
                  <Link
                    to={targetUrl}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF5314] hover:text-[#E0440A] py-1 px-2.5 rounded-lg hover:bg-orange-50 transition-colors"
                  >
                    <span>View Open Positions</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
