// ============================================================
// Clyptus Landing Page - Section: Hero Section
// Matches the reference design: big headline, student on a peach circle
// that tucks behind the search card, 3 tilted floating cards, tabbed
// search card with bordered inputs + pill tags, and the 6-item stats bar.
// ============================================================

import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  MapPin,
  ArrowRight,
  Briefcase,
  Building2,
  GraduationCap,
  Users,
  Zap,
  FileText,
  TrendingUp,
} from 'lucide-react';
import heroStudentImg from '@/assets/hero-student.webp';
import { HeroBackendStats } from '../../types';

interface HeroProps {
  onSearch: (keyword: string, location: string, workMode?: string) => void;
  availableCities?: string[];
  activeFilter?: string;
  onSelectTag?: (tag: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement>;
  heroStats?: HeroBackendStats;
}

const ORANGE = '#FF5314';
const NAVY = '#0B1437';

// ---------- Decorative graphics ----------

// Teal leaves, bottom-left (peeks out from behind the search card)
const LeavesLeft: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 160 170" fill="none" className={className} aria-hidden="true">
    <path d="M45 170 C 10 130, 20 70, 120 40 C 130 100, 100 150, 45 170 Z" fill="#1C8A7A" />
    <path d="M45 170 C 70 120, 95 80, 120 40" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" />
    <path d="M45 170 C 20 150, 0 130, 2 95 C 30 105, 50 135, 45 170 Z" fill="#35B7A3" />
    <path d="M60 150 C 40 100, 45 50, 75 8 C 90 55, 85 105, 60 150 Z" fill="#7ED6C6" />
    <path d="M60 150 C 62 110, 66 60, 75 8" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" />
    <path d="M70 155 C 95 120, 125 105, 158 110 C 140 140, 110 158, 70 155 Z" fill="#2AA391" />
  </svg>
);

// Green + peach leaves, bottom-right
const LeavesRight: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 90 110" fill="none" className={className} aria-hidden="true">
    <path d="M30 110 C 5 80, 15 30, 55 5 C 70 50, 60 90, 30 110 Z" fill="#2E8F6B" />
    <path d="M30 110 C 38 75, 45 40, 55 5" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" />
    <path d="M40 110 C 40 70, 60 45, 88 40 C 85 75, 70 100, 40 110 Z" fill="#F6B48A" />
  </svg>
);

// Dotted flight path + paper plane / rocket
const PaperPlaneTrail: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 210 100"
    fill="none"
    className={className}
    aria-hidden="true"
    style={{ overflow: 'visible' }}
  >
    <path
      d="M2 92 C 28 84, 48 58, 78 46 C 100 38, 118 62, 140 66 C 158 64, 170 46, 178 37"
      stroke={ORANGE}
      strokeWidth="1.8"
      strokeDasharray="4 4"
      strokeLinecap="round"
    />
    <g id="hero-paper-plane">
      {/* Keel / underside flap */}
      <polygon
        points="181.4,24.4 178.2,37.2 184.6,31.6"
        fill="#CE531C"
        stroke={NAVY}
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Top wing (warm light orange) */}
      <polygon
        points="199.8,6.0 170.2,17.2 181.4,24.4"
        fill="#FFA666"
        stroke={NAVY}
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Lower / main wing (brand orange) */}
      <polygon
        points="199.8,6.0 181.4,24.4 184.6,31.6 191.0,39.6"
        fill={ORANGE}
        stroke={NAVY}
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

// Three short radiating strokes (sparkle burst)
const Burst: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 34 34" fill="none" className={className} aria-hidden="true">
    <path d="M26 26 L7 8" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
    <path d="M30 19 L26 3" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
    <path d="M19 30 L3 25" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const SparkleDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <path d="M16 16 C 12 10, 4 8, 6 16 C 8 22, 14 18, 16 16 Z" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 16 C 20 10, 28 8, 26 16 C 24 22, 18 18, 16 16 Z" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 13 L 16 18" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// ---------- Data ----------

const popularPills = [
  'Software Engineer',
  'Data Analyst',
  'Frontend Developer',
  'AI/ML',
  'DevOps',
  'Product Manager',
  'Marketing',
];


// Floating info card (tilted)
const FloatCard: React.FC<{
  Icon: React.ElementType;
  title: string;
  desc: string;
  className: string;
  onClick?: () => void;
}> = ({ Icon, title, desc, className, onClick }) => (
  <div
    onClick={onClick}
    className={`hidden md:flex absolute z-20 items-center gap-2.5 w-[182px] xl:w-[195px] rounded-xl bg-white/90 backdrop-blur-md border border-white/80 px-3 py-2 xl:px-3.5 xl:py-2.5 shadow-[0_10px_26px_rgba(15,23,42,0.07)] select-none ${onClick ? 'cursor-pointer hover:shadow-[0_14px_30px_rgba(15,23,42,0.12)] pointer-events-auto' : 'pointer-events-none'
      } ${className}`}
  >
    <Icon className="w-5 h-5 xl:w-5.5 xl:h-5.5 shrink-0 text-[#1F6BFF]" strokeWidth={1.8} />
    <div className="text-left min-w-0">
      <h4 className="text-[12px] xl:text-[12.5px] font-bold leading-tight" style={{ color: NAVY }}>
        {title}
      </h4>
      <p className="text-[10px] xl:text-[10.5px] leading-[1.3] text-[#52607A] mt-0.5 font-normal">{desc}</p>
    </div>
  </div>
);

export const Hero: React.FC<HeroProps> = ({
  onSearch,
  activeFilter = '',
  onSelectTag,
  searchInputRef,
  heroStats,
}) => {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');
  const [isKeywordFocused, setIsKeywordFocused] = useState(false);
  const [isLocationFocused, setIsLocationFocused] = useState(false);
  const locationInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedLocation = location.trim();
    const effectiveLocation = trimmedLocation;
    const effectiveWorkMode =
      keyword.toLowerCase().includes('remote') || trimmedLocation.toLowerCase() === 'remote'
        ? 'Remote'
        : undefined;

    onSearch(keyword, effectiveLocation, effectiveWorkMode);

    const params = new URLSearchParams();
    if (keyword.trim()) params.set('search', keyword.trim());
    if (effectiveLocation) params.set('location', effectiveLocation);
    if (effectiveWorkMode) params.set('workMode', effectiveWorkMode.toUpperCase());

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/jobs?${params.toString()}`);
  };

  const handlePillClick = (pill: string) => {
    if (onSelectTag) onSelectTag(pill);
    const params = new URLSearchParams();
    params.set('search', pill);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/jobs?${params.toString()}`);
  };

  const stat = 'hero-stat-card flex items-center gap-2.5 xl:gap-3 cursor-pointer group select-none lg:px-2 xl:px-3 lg:border-r lg:border-slate-200/70 last:lg:border-r-0 focus:outline-none';
  const statIcon = 'w-9 h-9 shrink-0 text-[#FF5314] pointer-events-none select-none';
  const statTitle = 'font-bold text-[14px] xl:text-[14.5px] leading-tight text-[#0B1437] whitespace-nowrap group-hover:text-[#FF5314] transition-colors';

  return (
    <section className="relative flex-1 flex flex-col justify-between z-10">
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 relative z-20 flex-1 flex flex-col justify-center pt-3 lg:pt-4">
        {/* ============ TOP: headline (left) + student visual (right) ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,590px)_minmax(0,1fr)] gap-2 lg:gap-4 items-center">
          {/* Left copy with generous bottom space so tabs never touch or clip the text */}
          <div className="text-left pb-6 lg:pb-14 xl:pb-16">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 border border-slate-200/70 text-[13px] font-medium text-[#1E293B] select-none">
              <GraduationCap className="w-4 h-4 shrink-0 pointer-events-none" />
              <span>For Students, Freshers &amp; Professionals</span>
            </div>

            <h1
              className="mt-5 text-[34px] sm:text-[40px] lg:text-[42px] xl:text-[47px] leading-[1.1] tracking-tight"
              style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
            >
              Find the Right Job
              <br />
              for a <span style={{ color: ORANGE }}>Brighter Tomorrow</span>
            </h1>

            <p className="mt-4 text-[15px] sm:text-[15.5px] leading-[1.6] text-[#475569] max-w-[620px] font-normal">
              Explore thousands of opportunities, connect with top companies, and get personalized career guidance
              — all in one place.
            </p>
          </div>

          {/* Right visual. --hh drives the whole cluster so it scales with viewport height */}
          <div
            className="relative w-full lg:-mr-8 h-[var(--hh)]"
            style={{ ['--hh' as string]: 'clamp(250px, 38vh, 380px)' }}
          >
            {/* Peach circle (clipped so it tucks behind the search card) */}
            <div className="absolute inset-x-0 top-0 -bottom-6 overflow-hidden pointer-events-none">
              <div
                className="absolute left-[45.6%] -translate-x-1/2 top-[calc(var(--hh)*0.16)] w-[calc(var(--hh)*1.4)] aspect-square rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 50% 25%, rgba(253,186,145,0.85) 0%, rgba(254,208,178,0.6) 55%, rgba(255,232,215,0.35) 100%)',
                }}
              />
            </div>

            {/* Decorations */}
            <PaperPlaneTrail className="hidden lg:block absolute z-10 left-[-8%] top-[62%] w-[210px] h-auto pointer-events-none" />
            <Burst className="hidden md:block absolute z-10 left-[26%] top-[2%] w-8 h-8 pointer-events-none" />
            <SparkleDoodle className="hidden md:block absolute z-10 left-[62%] top-[2%] w-6 h-6 pointer-events-none" />
            <Burst className="hidden md:block absolute z-10 right-[3%] top-[47%] w-7 h-7 rotate-[60deg] pointer-events-none" />

            {/* Student: bottom tucks behind the search card */}
            <img
              src={heroStudentImg}
              alt="Smiling Young Professional"
              className="absolute z-10 left-[45.6%] -translate-x-[55%] bottom-[-24px] h-[calc(var(--hh)+24px)] w-auto object-contain pointer-events-none select-none"
            />

            {/* Floating cards */}
            <FloatCard
              Icon={Briefcase}
              title="Get Hired Faster"
              desc="Jobs, skills and guidance for your dream career"
              className="left-[-2%] lg:left-[0%] xl:left-[2%] top-[38%] -rotate-[7deg]"
            />
            <FloatCard
              Icon={Building2}
              title="Explore Top Companies"
              desc="Discover trusted companies and open positions"
              className="left-[63%] xl:left-[65%] top-[16%] xl:top-[17%] -rotate-[4deg]"
              onClick={() => navigate('/companies')}
            />
            <FloatCard
              Icon={GraduationCap}
              title="Find Internships"
              desc="Gain real-world experience and kickstart your career"
              className="left-[65%] xl:left-[67%] top-[60%] xl:top-[61%] rotate-[4deg]"
            />
          </div>
        </div>

        {/* ============ MIDDLE: search card (overlaps student's bottom) ============ */}
        <div className="relative z-30 w-full -mt-6">
          {/* Leaves peeking from behind the card */}
          <LeavesLeft className="hidden lg:block absolute z-0 right-full -mr-3 bottom-2 w-[120px] xl:w-[140px] h-auto pointer-events-none" />
          <LeavesRight className="hidden lg:block absolute z-0 left-full -ml-3 bottom-2 w-[56px] xl:w-[68px] h-auto pointer-events-none" />

          {/* Card */}
          <form
            id="hero-search"
            onSubmit={handleSubmit}
            className="relative z-30 bg-white rounded-[22px] border border-white/70 shadow-[0_14px_44px_rgba(15,23,42,0.08)] px-4 sm:px-5 pt-3.5 pb-3.5"
          >
            <div className="flex flex-col md:flex-row items-stretch gap-3">
              {/* Keyword */}
              <div
                className={`w-full md:flex-1 h-[46px] min-h-[46px] shrink-0 flex items-center gap-3 px-4 min-w-0 rounded-xl border bg-white transition-all cursor-text box-border ${isKeywordFocused
                  ? 'border-[#FF5314] ring-2 ring-[#FF5314]/15'
                  : 'border-[#E3EAF4] hover:border-slate-300'
                  }`}
                onClick={() => searchInputRef?.current?.focus?.()}
              >
                <Search
                  className={`w-5 h-5 shrink-0 pointer-events-none transition-colors ${isKeywordFocused ? 'text-[#FF5314]' : ''
                    }`}
                  style={isKeywordFocused ? undefined : { color: NAVY }}
                  strokeWidth={2}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={keyword}
                  onFocus={() => setIsKeywordFocused(true)}
                  onBlur={() => setIsKeywordFocused(false)}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Search for job titles, skills, or companies"
                  autoComplete="off"
                  spellCheck="false"
                  className="w-full h-full bg-transparent text-[14px] text-[#0F172A] placeholder-[#7A879C] focus:outline-none border-none min-w-0 font-normal p-0 m-0"
                />
              </div>

              {/* Location */}
              <div
                className={`w-full md:w-[30%] lg:w-[29%] h-[46px] min-h-[46px] shrink-0 flex items-center gap-2.5 px-4 min-w-0 rounded-xl border bg-white transition-all cursor-text box-border ${isLocationFocused
                  ? 'border-[#FF5314] ring-2 ring-[#FF5314]/15'
                  : 'border-[#E3EAF4] hover:border-slate-300'
                  }`}
                onClick={() => locationInputRef.current?.focus()}
              >
                <MapPin
                  className={`w-5 h-5 shrink-0 pointer-events-none transition-colors ${isLocationFocused ? 'text-[#FF5314]' : ''
                    }`}
                  style={isLocationFocused ? undefined : { color: NAVY }}
                  strokeWidth={2}
                />
                <input
                  ref={locationInputRef}
                  type="text"
                  value={location}
                  onFocus={() => setIsLocationFocused(true)}
                  onBlur={() => setIsLocationFocused(false)}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Enter location"
                  autoComplete="off"
                  spellCheck="false"
                  className="w-full h-full bg-transparent text-[14px] text-[#0F172A] placeholder-[#7A879C] focus:outline-none border-none min-w-0 font-normal p-0 m-0"
                />
              </div>

              {/* CTA */}
              <button
                type="submit"
                className="w-full md:w-[205px] h-[46px] min-h-[46px] shrink-0 px-5 rounded-xl bg-gradient-to-r from-[#FF6A2B] to-[#FF4E12] hover:from-[#F25A1A] hover:to-[#E8450D] text-white font-semibold text-[15px] flex items-center justify-center gap-2 transition-all shadow-[0_6px_16px_rgba(255,83,20,0.28)] cursor-pointer box-border active:scale-[0.99]"
              >
                <span>Search Jobs</span>
                <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>

            {/* Popular row */}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-[13px] font-bold mr-1 select-none" style={{ color: NAVY }}>
                Popular:
              </span>
              {popularPills.map((pill) => {
                const isActive =
                  activeFilter.toLowerCase() === pill.toLowerCase() || keyword.toLowerCase() === pill.toLowerCase();
                return (
                  <button
                    key={pill}
                    type="button"
                    onClick={() => handlePillClick(pill)}
                    className={`px-4 h-[30px] rounded-full border text-[13px] font-medium transition-all cursor-pointer ${isActive
                      ? 'bg-[#FF5314] border-[#FF5314] text-white font-semibold'
                      : 'bg-[#F4F8FD] border-[#E3EAF4] text-[#1E293B] hover:bg-[#E9F0F9]'
                      }`}
                  >
                    {pill}
                  </button>
                );
              })}
            </div>
          </form>
        </div>
      </div>

      {/* ============ BOTTOM: stats & value bar ============ */}
      <div className="w-full bg-white relative z-10 py-4 sm:py-5 mt-4 lg:mt-5 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_0.95fr_1.25fr_1.35fr] gap-4 lg:gap-0 items-center">
            <div onClick={() => navigate('/jobs')} className={stat}>
              <Briefcase className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className="font-bold text-[17px] leading-tight text-[#0B1437] whitespace-nowrap group-hover:text-[#FF5314] transition-colors">
                  {heroStats?.activeJobs || '0'}
                </div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">Active Jobs</div>
              </div>
            </div>

            <div
              onClick={() => navigate('/companies')}
              className={stat}
            >
              <Building2 className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className="font-bold text-[17px] leading-tight text-[#0B1437] whitespace-nowrap group-hover:text-[#FF5314] transition-colors">
                  {heroStats?.companies || '0'}
                </div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">Top Companies</div>
              </div>
            </div>

            <div onClick={() => navigate('/register')} className={stat}>
              <Users className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className="font-bold text-[17px] leading-tight text-[#0B1437] whitespace-nowrap group-hover:text-[#FF5314] transition-colors">
                  {heroStats?.users || '—'}
                </div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">Registered Users</div>
              </div>
            </div>

            <div onClick={() => navigate('/jobs?search=Fresher')} className={stat}>
              <Zap className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className={statTitle}>Jobs for Freshers</div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">Entry Level Roles</div>
              </div>
            </div>

            <div onClick={() => navigate('/candidate/resume')} className={stat}>
              <FileText className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className={statTitle}>Resume Building</div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">ATS Check &amp; Improve</div>
              </div>
            </div>

            <div onClick={() => navigate('/jobs')} className={stat}>
              <TrendingUp className={statIcon} strokeWidth={1.7} />
              <div className="text-left min-w-0">
                <div className={statTitle}>Career Guidance</div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5 leading-tight whitespace-nowrap">Articles, Courses &amp; More</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};