// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: JobFilters
// Compact vertical collapsible filter groups with checkboxes matching reference image
// ============================================================

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Check } from 'lucide-react';

export interface FilterOptionDef {
  id: string;
  label: string;
}

export interface FilterGroupDef {
  id: string;
  name: string;
  options: FilterOptionDef[];
}

export const FILTER_GROUPS: FilterGroupDef[] = [
  {
    id: 'experienceLevel',
    name: 'Experience Level',
    options: [
      { id: 'fresher', label: 'Fresher' },
      { id: 'internship', label: 'Internship' },
      { id: 'entry-level', label: 'Entry Level' },
      { id: '0-1-years', label: '0 – 1 years' },
      { id: '1-3-years', label: '1 – 3 years' },
      { id: '3-5-years', label: '3 – 5 years' },
      { id: '5-plus-years', label: '5+ years' },
    ],
  },
  {
    id: 'salaryRange',
    name: 'Salary Range (₹ LPA)',
    options: [
      { id: 'below-2-lpa', label: 'Below ₹2 LPA' },
      { id: '2-4-lpa', label: '₹2 – 4 LPA' },
      { id: '4-6-lpa', label: '₹4 – 6 LPA' },
      { id: '6-10-lpa', label: '₹6 – 10 LPA' },
      { id: '10-plus-lpa', label: '₹10+ LPA' },
    ],
  },
  {
    id: 'workMode',
    name: 'Work Mode',
    options: [
      { id: 'office', label: 'Work from Office' },
      { id: 'hybrid', label: 'Hybrid' },
      { id: 'remote', label: 'Remote' },
    ],
  },
  {
    id: 'datePosted',
    name: 'Date Posted',
    options: [
      { id: 'last-24h', label: 'Last 24 hours' },
      { id: 'last-3d', label: 'Last 3 days' },
      { id: 'last-7d', label: 'Last 7 days' },
      { id: 'last-15d', label: 'Last 15 days' },
      { id: 'last-30d', label: 'Last 30 days' },
    ],
  },
  {
    id: 'location',
    name: 'Location',
    options: [
      { id: 'bengaluru', label: 'Bengaluru, India' },
      { id: 'hyderabad', label: 'Hyderabad, India' },
      { id: 'chennai', label: 'Chennai, India' },
      { id: 'multiple', label: 'Multiple locations' },
      { id: 'remote-anywhere', label: 'Remote / Anywhere' },
    ],
  },
  {
    id: 'jobType',
    name: 'Job Type',
    options: [
      { id: 'full-time', label: 'Full-time' },
      { id: 'part-time', label: 'Part-time' },
      { id: 'internship', label: 'Internship' },
      { id: 'contract', label: 'Contract' },
      { id: 'apprenticeship', label: 'Apprenticeship' },
      { id: 'graduate-trainee', label: 'Graduate Trainee' },
    ],
  },
  {
    id: 'department',
    name: 'Department / Job Role',
    options: [
      { id: 'software-dev', label: 'Software Development' },
      { id: 'frontend-dev', label: 'Frontend Development' },
      { id: 'backend-dev', label: 'Backend Development' },
      { id: 'fullstack-dev', label: 'Full Stack Development' },
      { id: 'data-ai', label: 'Data & AI' },
      { id: 'testing-qa', label: 'Testing / QA' },
      { id: 'design', label: 'Design' },
      { id: 'sales', label: 'Sales' },
      { id: 'marketing', label: 'Marketing' },
    ],
  },
  {
    id: 'companyType',
    name: 'Company Type',
    options: [
      { id: 'startup', label: 'Startup' },
      { id: 'product-based', label: 'Product-based' },
      { id: 'service-based', label: 'Service-based' },
      { id: 'mnc', label: 'MNC' },
      { id: 'small-mid', label: 'Small / Mid-size Company' },
      { id: 'government-psu', label: 'Government / PSU' },
    ],
  },
  {
    id: 'freshersCampus',
    name: 'Freshers & Campus Hiring',
    options: [
      { id: 'freshers-only', label: 'Freshers Only' },
      { id: '2026-graduates', label: '2026 Graduates' },
      { id: 'off-campus', label: 'Off-campus Hiring' },
      { id: 'no-experience', label: 'No Experience Required' },
    ],
  },
];

interface JobFiltersProps {
  selectedFilters: Record<string, string[]>;
  onToggleFilter: (groupId: string, optionId: string) => void;
  onClearAll: () => void;
  jobCounts?: Record<string, number>;
  hasActiveFilters: boolean;
  className?: string;
}

export const JobFilters: React.FC<JobFiltersProps> = ({
  selectedFilters,
  onToggleFilter,
  onClearAll,
  jobCounts = {},
  hasActiveFilters,
  className = '',
}) => {
  // All groups open by default to match reference layout
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    experienceLevel: true,
    salaryRange: true,
    workMode: true,
    datePosted: true,
    location: true,
    jobType: true,
    department: true,
    companyType: true,
    freshersCampus: true,
  });

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  return (
    <aside
      className={`bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs select-none ${className}`}
    >
      {/* Header: Filters + Clear all */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <h2 className="text-lg font-bold text-slate-900 tracking-tight">Filters</h2>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-semibold text-[#FF5314] hover:underline hover:text-[#EA4407] transition-colors cursor-pointer"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Filter Groups stacked vertically */}
      <div className="divide-y divide-slate-100">
        {FILTER_GROUPS.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          const selectedInGroup = selectedFilters[group.id] || [];

          return (
            <div key={group.id} className="py-3">
              {/* Collapsible Header */}
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className="w-full flex items-center justify-between text-left group cursor-pointer focus:outline-none"
                aria-expanded={isOpen}
              >
                <span className="text-[13px] font-bold text-slate-900 group-hover:text-slate-700 transition-colors">
                  {group.name}
                </span>
                <span className="text-slate-400 group-hover:text-slate-600 transition-colors ml-1.5 shrink-0">
                  {isOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-blue-900" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-blue-900" />
                  )}
                </span>
              </button>

              {/* Subfilters list arranged strictly vertically from top to bottom */}
              {isOpen && (
                <div className="mt-2.5 space-y-1.5">
                  {group.options.map((option) => {
                    const isChecked = selectedInGroup.includes(option.id);
                    const count = jobCounts[option.id];

                    return (
                      <label
                        key={option.id}
                        className="flex items-center gap-2 cursor-pointer group/item py-0.5"
                      >
                        {/* Custom square checkbox */}
                        <div
                          className={`w-3.5 h-3.5 rounded shrink-0 flex items-center justify-center transition-colors border ${
                            isChecked
                              ? 'bg-[#FF5314] border-[#FF5314] text-white shadow-2xs'
                              : 'bg-white border-slate-300 group-hover/item:border-slate-400'
                          }`}
                        >
                          {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>

                        {/* Hidden native checkbox for accessibility and state */}
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={isChecked}
                          onChange={() => onToggleFilter(group.id, option.id)}
                        />

                        {/* Option label & real database count */}
                        <span className="text-xs text-slate-700 group-hover/item:text-slate-900 transition-colors flex items-center leading-snug">
                          <span>{option.label}</span>
                          {count !== undefined && (
                            <span className="text-[11px] text-slate-400 ml-1 font-normal">
                              ({count.toLocaleString()})
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
