// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// DashboardHero — greeting, job search (keyword + location) and recent
// searches on the peach gradient, with the illustration on the right.
// Illustration: src/assets/dashboard/hero-illustration.png (placeholder
// until the file is added).
// ============================================================

import React, { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Search, X } from 'lucide-react';
import { useCandidateAuth } from '../../../lib/session';
import { DashButton } from './ui/DashButton';
import { DashboardImage } from './ui/DashboardImage';
import { greetingName, useGreeting } from './greeting';
import { RecentSearch, jobsSearchHref, recentSearchLabel, useRecentSearches } from './useRecentSearches';

interface SearchFieldProps {
  label: string;
  placeholder: string;
  icon: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** White field with the small label above the input, as in the design. */
const SearchField: React.FC<SearchFieldProps> = ({ label, placeholder, icon, value, onChange, className = '' }) => {
  const id = useId();
  return (
    <div
      className={`flex items-center gap-3 h-14 px-4 rounded-[10px] bg-surface border border-line transition-[border-color,box-shadow] focus-within:border-action focus-within:shadow-[0_0_0_3px_var(--color-accent-soft)] ${className}`}
    >
      <span className="shrink-0" aria-hidden="true">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <label htmlFor={id} className="block text-xs leading-4 text-body">
          {label}
        </label>
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full bg-transparent text-sm leading-5 text-ink placeholder:text-muted"
        />
      </div>
    </div>
  );
};

const SpeechBubble: React.FC = () => (
  <div className="relative bg-surface rounded-[12px] shadow-card px-4 py-3 max-w-[168px]">
    <p className="text-[13px] leading-[18px] font-medium text-link">“A new opportunity is just one step away.”</p>
    {/* Tail pointing at the illustration */}
    <span aria-hidden="true" className="absolute -right-1.5 bottom-4 w-3 h-3 rotate-45 bg-surface" />
  </div>
);

export const DashboardHero: React.FC = () => {
  const { user } = useCandidateAuth();
  const navigate = useNavigate();
  const greeting = useGreeting();
  const firstName = greetingName(user?.firstName);
  const { searches, add, remove } = useRecentSearches(user?.id);
  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');

  const runSearch = (search: RecentSearch) => {
    add(search);
    navigate(jobsSearchHref(search));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch({ keyword, location });
  };

  return (
    <section
      aria-labelledby="dashboard-greeting"
      className="relative overflow-hidden rounded-[16px] bg-gradient-to-r from-hero-from to-hero-to px-5 py-6 sm:px-8 sm:py-8 lg:px-10"
    >
      <div className="relative z-10 lg:max-w-[650px]">
        <h1 id="dashboard-greeting" className="text-[28px] sm:text-[34px] lg:text-[38px] leading-tight font-bold text-ink">
          {greeting}
          {firstName ? (
            <>
              , <span className="text-action">{firstName}!</span>
            </>
          ) : (
            '!'
          )}{' '}
          <span aria-hidden="true">👋</span>
        </h1>
        <p className="mt-2 text-lg sm:text-[22px] leading-snug font-medium text-ink">Let&apos;s find your next big opportunity</p>
        <p className="mt-2 text-sm sm:text-[15px] text-body">Search jobs that match your skills, experience and career goals.</p>

        <form role="search" aria-label="Search jobs" onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-3">
          <SearchField
            label="Job title, skills or keywords"
            placeholder="e.g. Software Engineer, React, AWS"
            icon={<Search className="w-5 h-5 text-action" />}
            value={keyword}
            onChange={setKeyword}
            className="sm:flex-[1.25]"
          />
          <SearchField
            label="Location"
            placeholder="e.g. Bengaluru, Hyderabad"
            icon={<MapPin className="w-5 h-5 text-ink" />}
            value={location}
            onChange={setLocation}
            className="sm:flex-1"
          />
          <DashButton type="submit" size="xl" className="w-full sm:w-auto shadow-card">
            Search Jobs
          </DashButton>
        </form>

        {searches.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span id="recent-searches-label" className="text-[13px] text-body">
              Recent searches:
            </span>
            <ul aria-labelledby="recent-searches-label" className="flex flex-wrap items-center gap-2">
              {searches.map((search) => {
                const label = recentSearchLabel(search);
                return (
                  <li
                    key={label}
                    className="inline-flex items-center h-8 rounded-[8px] bg-surface border border-line text-[13px] text-ink"
                  >
                    <button
                      type="button"
                      onClick={() => runSearch(search)}
                      aria-label={`Search again: ${label}`}
                      className="h-full pl-3 pr-1.5 rounded-l-[8px] hover:text-link transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                    >
                      {label}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(search)}
                      aria-label={`Remove recent search: ${label}`}
                      className="h-full pl-1 pr-2.5 rounded-r-[8px] text-muted hover:text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Illustration + speech bubble, desktop only */}
      <div className="hidden lg:block absolute inset-y-0 right-0 w-[38%]">
        <DashboardImage
          fileName="hero-illustration.png"
          alt="Smiling job seeker working on a laptop"
          className="absolute bottom-0 right-6 h-full w-auto max-w-full object-contain object-bottom"
          placeholderClassName="absolute top-6 bottom-6 right-8 w-[58%]"
        />
        <div className="absolute top-[22%] left-0">
          <SpeechBubble />
        </div>
      </div>
    </section>
  );
};

export default DashboardHero;
