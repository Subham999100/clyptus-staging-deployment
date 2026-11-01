// ============================================================
// Clyptus Landing Page - Section: Latest Job Opportunities
// Matches reference design:
// Left: Top pill badge + orange eyebrow + heading + description + pill CTA.
// Right: 4 paged job-card carousel with company logo, bookmark, role,
// location, experience, and salary.
// Centered pagination controls below cards with prev/next arrows and pill indicators.
// ============================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowLeft, Bookmark, MapPin, Briefcase, Banknote } from 'lucide-react';
import { Job } from '../../types';

interface JobsSectionProps {
  jobs: Job[];
  isLoading?: boolean;
  onOpenSignInModal?: (title?: string) => void;
  activeFilterSummary?: string;
  onClearFilter?: () => void;
}

const NAVY = '#0B1437';
const ORANGE = '#FF5314';
const GAP = 18; // px between cards
const SLIDE_MS = 280; // sub-400ms smooth transition

interface CardData {
  id: string;
  title: string;
  company: string;
  location: string;
  expType: string;
  salary: string;
}

// ---------- Company logos (crisp inline SVGs, zero network lag) ----------
const LogoGoogle = () => (
  <svg viewBox="0 0 24 24" className="w-[28px] h-[28px]" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.55 21.3 7.27 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.27 0 3.55 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
  </svg>
);

const LogoAmazon = () => (
  <svg viewBox="0 0 60 60" className="w-[32px] h-[32px]" aria-hidden="true">
    <text x="30" y="38" textAnchor="middle" fontSize="40" fontWeight="800" fontFamily="Inter, Arial, sans-serif" fill="#111827">a</text>
    <path d="M12 44 Q 30 54 48 42" stroke="#FF9900" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    <path d="M42 39 L49 41.5 L45.5 48" stroke="#FF9900" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LogoTcs = () => (
  <svg viewBox="0 0 80 50" className="w-[42px] h-[26px]" aria-hidden="true">
    <defs>
      <linearGradient id="tcsGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#E8458B" />
        <stop offset=".55" stopColor="#F26B3A" />
        <stop offset="1" stopColor="#6C3FC5" />
      </linearGradient>
    </defs>
    <text x="40" y="38" textAnchor="middle" fontSize="38" fontWeight="700" fontFamily="Poppins, Inter, Arial, sans-serif" fill="url(#tcsGrad)" letterSpacing="-2">
      tcs
    </text>
  </svg>
);

const LogoMicrosoft = () => (
  <svg viewBox="0 0 24 24" className="w-[24px] h-[24px]" aria-hidden="true">
    <rect x="1" y="1" width="10.4" height="10.4" fill="#F25022" />
    <rect x="12.6" y="1" width="10.4" height="10.4" fill="#7FBA00" />
    <rect x="1" y="12.6" width="10.4" height="10.4" fill="#00A4EF" />
    <rect x="12.6" y="12.6" width="10.4" height="10.4" fill="#FFB900" />
  </svg>
);

const CompanyLogo: React.FC<{ name: string; monogram?: string }> = ({ name, monogram }) => {
  const key = name.toLowerCase();
  if (key.includes('google')) {
    return (
      <div className="w-[52px] h-[52px] rounded-full bg-[#EEF4FE] inline-flex items-center justify-center select-none" aria-label="Google">
        <LogoGoogle />
      </div>
    );
  }
  if (key.includes('amazon')) {
    return (
      <div className="w-[52px] h-[52px] rounded-full bg-[#FFF4EB] inline-flex items-center justify-center select-none" aria-label="Amazon">
        <LogoAmazon />
      </div>
    );
  }
  if (key.includes('tcs') || key.includes('tata consultancy')) {
    return (
      <div className="w-[52px] h-[52px] rounded-full bg-[#FDF0F4] inline-flex items-center justify-center select-none" aria-label="TCS">
        <LogoTcs />
      </div>
    );
  }
  if (key.includes('microsoft')) {
    return (
      <div className="w-[52px] h-[52px] rounded-[14px] bg-[#EEF2F6] inline-flex items-center justify-center select-none" aria-label="Microsoft">
        <LogoMicrosoft />
      </div>
    );
  }
  return (
    <div
      className="w-[52px] h-[52px] rounded-full bg-[#FFF1E6] inline-flex items-center justify-center select-none"
      aria-label={`${name} logo`}
    >
      <span className="text-[17px] font-bold" style={{ color: ORANGE }}>
        {(monogram || name.slice(0, 2)).toUpperCase()}
      </span>
    </div>
  );
};

// ---------- Card data helper ----------
const toCard = (j: any): CardData => {
  const exp = (j.experience || '').toString().replace(/\s*-\s*/g, '–').trim();
  const type = j.employmentType || 'Full-time';
  let salary = j.salaryText as string | undefined;
  if (j.salaryMinLpa && j.salaryMaxLpa) salary = `₹${j.salaryMinLpa}L – ₹${j.salaryMaxLpa}L PA`;
  else if (j.salaryMinLpa) salary = `₹${j.salaryMinLpa}L+ PA`;
  return {
    id: j.id,
    title: j.title,
    company: j.companyName,
    location: j.workMode === 'Remote' ? 'Remote' : j.city || j.location || 'Bengaluru',
    expType: exp ? `${exp} · ${type}` : type,
    salary: salary || 'Competitive Compensation',
  };
};


export const JobsSection: React.FC<JobsSectionProps> = ({
  jobs,
  isLoading,
  onOpenSignInModal,
  activeFilterSummary,
  onClearFilter,
}) => {
  const navigate = useNavigate();
  const [isPaused, setIsPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = isPaused;
  const scrollRef = useRef<HTMLDivElement>(null);

  const cards = useMemo<CardData[]>(
    () => (jobs && jobs.length > 0 ? jobs.slice(0, 20).map(toCard) : []),
    [jobs]
  );
  const monograms = useMemo(() => {
    const m: Record<string, string> = {};
    (jobs || []).forEach((j) => {
      if (j.companyName) m[j.companyName] = j.companyMonogram;
    });
    return m;
  }, [jobs]);

  // Duplicate cards so second half is an identical clone for an infinite loop with zero visual jumps
  const infiniteCards = useMemo(() => {
    if (cards.length === 0) return [];
    let base = [...cards];
    while (base.length < 8) {
      base = [...base, ...cards];
    }
    return [...base, ...base];
  }, [cards]);

  // Continuous seamless sliding to the left (never rewinds or flashes back)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || infiniteCards.length === 0) return;

    let rafId: number;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (!pausedRef.current && el) {
        // Continuous smooth glide to the left at 36px/sec
        el.scrollLeft += 36 * dt;

        // When scroll reaches half the scrollable content (end of first clone)
        // seamlessly reset to the first clone. Since both halves are identical,
        // this is completely imperceptible to the human eye (0ms, 0 visual jump).
        const half = el.scrollWidth / 2;
        if (half > 0 && el.scrollLeft >= half) {
          el.scrollLeft -= half;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [infiniteCards.length]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const half = el.scrollWidth / 2;
    if (half > 0) {
      if (el.scrollLeft >= half) {
        el.scrollLeft -= half;
      } else if (el.scrollLeft <= 0) {
        el.scrollLeft += half;
      }
    }
  };

  const handleNext = () => {
    const el = scrollRef.current;
    if (!el) return;
    const half = el.scrollWidth / 2;
    if (half > 0 && el.scrollLeft + 310 >= half) {
      el.scrollLeft -= half;
    }
    el.scrollBy({ left: 310, behavior: 'smooth' });
  };

  const handlePrev = () => {
    const el = scrollRef.current;
    if (!el) return;
    const half = el.scrollWidth / 2;
    if (half > 0 && el.scrollLeft <= 50) {
      el.scrollLeft += half;
    }
    el.scrollBy({ left: -310, behavior: 'smooth' });
  };

  const openJob = (id: string) => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/jobs/${id}`);
  };

  return (
    <section
      id="featured-jobs"
      className="relative overflow-hidden bg-white scroll-mt-16 pt-[54px] lg:pt-[72px] pb-[68px] lg:pb-[90px]"
    >
      {/* Background ambient gradient glow shapes matching design */}
      <div
        className="absolute -left-[100px] -bottom-[100px] w-[500px] h-[500px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(235,244,255,0.75) 0%, rgba(243,248,255,0.35) 60%, transparent 80%)' }}
      />
      <div
        className="absolute -right-[80px] -top-[80px] w-[540px] h-[540px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(255,235,220,0.85) 0%, rgba(255,244,236,0.45) 55%, transparent 75%)' }}
      />

      {/* Decorative dot matrix pattern on bottom-right */}
      <svg
        className="hidden lg:block absolute right-8 bottom-5 pointer-events-none"
        width="130"
        height="46"
        viewBox="0 0 130 46"
        aria-hidden="true"
      >
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3, 4, 5, 6].map((c) => (
            <circle
              key={`${r}-${c}`}
              cx={6 + c * 18}
              cy={6 + r * 16}
              r="1.6"
              fill="#FF7733"
              opacity=".65"
            />
          ))
        )}
      </svg>

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-6 lg:gap-[24px] items-start">
          {/* Left copy & CTA */}
          <div className="text-left">
            <div className="text-[12.5px] font-bold uppercase tracking-[0.05em] text-[#FF5314]">
              Latest Job Opportunities
            </div>
            <h2
              className="mt-2 text-[38px] sm:text-[44px] lg:text-[45px] leading-[1.08] font-black"
              style={{ color: NAVY, letterSpacing: '-0.02em' }}
            >
              Find Your Next
              <br />
              <span style={{ color: ORANGE }}>Big Opportunity</span>
            </h2>
            <p className="mt-3.5 text-[15.5px] sm:text-[16.5px] leading-[1.5] text-[#5B6785] font-normal max-w-[320px]">
              Handpicked jobs from top companies, just for you.
            </p>

            <Link
              to="/jobs"
              className="mt-6 inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-full bg-[#FF5314] hover:bg-[#E64608] text-white text-[15.5px] font-semibold shadow-[0_8px_20px_rgba(255,83,20,0.3)] transition-all duration-200 text-decoration-none"
            >
              View all jobs <ArrowRight className="w-4 h-4" strokeWidth={2.6} />
            </Link>

            {activeFilterSummary && (
              <button
                type="button"
                onClick={onClearFilter}
                className="mt-4 block text-[13px] text-[#5B6785] hover:text-[#FF5314] underline cursor-pointer bg-transparent border-0 p-0"
              >
                Clear filter ({activeFilterSummary})
              </button>
            )}
          </div>

          {/* Right: job cards continuous sliding carousel */}
          <div
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onTouchStart={() => setIsPaused(true)}
            onTouchEnd={() => setIsPaused(false)}
            className="min-w-0"
          >
            {isLoading && cards.length === 0 ? (
              <div className="overflow-hidden -mx-2 px-2 -my-3 py-3" aria-label="Loading featured jobs...">
                <div className="flex items-stretch gap-[18px] overflow-hidden py-2 select-none">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={`skeleton-job-${n}`}
                      className="shrink-0 w-[275px] sm:w-[290px] rounded-[20px] bg-white border border-[#EAF0F8] p-[20px] sm:p-[22px] flex flex-col justify-between animate-pulse"
                      style={{ minHeight: 285 }}
                    >
                      <div>
                        <div className="flex items-start justify-between">
                          <div className="w-[52px] h-[52px] rounded-full bg-slate-100" />
                          <div className="w-5 h-5 rounded bg-slate-100" />
                        </div>
                        <div className="mt-[14px] space-y-2">
                          <div className="h-3.5 bg-slate-100 rounded w-1/3" />
                          <div className="h-5 bg-slate-200 rounded w-4/5" />
                        </div>
                      </div>
                      <div className="mt-[18px] pt-[14px] border-t border-[#F1F5F9] space-y-[11px]">
                        <div className="h-3.5 bg-slate-100 rounded w-2/3" />
                        <div className="h-3.5 bg-slate-100 rounded w-1/2" />
                        <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : cards.length === 0 ? (
              <div className="p-8 text-center bg-white/80 rounded-[18px] border border-[#E6ECF6]">
                <p className="text-sm text-[#5B6785] m-0">No jobs found matching your active filter.</p>
                {onClearFilter && (
                  <button
                    type="button"
                    onClick={onClearFilter}
                    className="mt-3 px-4 py-1.5 rounded-lg text-white text-xs font-medium cursor-pointer border-0"
                    style={{ background: ORANGE }}
                  >
                    Reset to Featured Jobs
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-hidden -mx-2 px-2 -my-3 py-3">
                  <div
                    ref={scrollRef}
                    onScroll={handleScroll}
                    className="flex items-stretch gap-[18px] overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-2 cursor-grab active:cursor-grabbing select-none"
                  >
                    {infiniteCards.map((c, idx) => (
                      <article
                        key={`${c.id}-${idx}`}
                        onClick={() => openJob(c.id)}
                        className="relative shrink-0 w-[275px] sm:w-[290px] rounded-[20px] bg-white border border-[#EAF0F8] shadow-[0_4px_16px_rgba(15,23,42,0.03)] hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)] transition-[transform,box-shadow] duration-200 cursor-pointer text-left select-none p-[20px] sm:p-[22px] flex flex-col justify-between"
                        style={{ minHeight: 285 }}
                      >
                        {/* Top: Logo & Bookmark */}
                        <div>
                          <div className="flex items-start justify-between">
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                                navigate(`/companies?search=${encodeURIComponent(c.company)}`);
                              }}
                              className="cursor-pointer hover:opacity-85 transition-opacity"
                              title={`View ${c.company} company profile`}
                            >
                              <CompanyLogo name={c.company} monogram={monograms[c.company]} />
                            </div>
                            <button
                              type="button"
                              aria-label="Save job"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenSignInModal?.('Save jobs');
                              }}
                              className="p-1 text-[#64748B] hover:text-[#0B1437] hover:scale-110 transition-transform bg-transparent border-0 cursor-pointer"
                            >
                              <Bookmark className="w-[19px] h-[19px]" strokeWidth={1.8} />
                            </button>
                          </div>

                          {/* Company name & Job title */}
                          <div className="mt-[14px]">
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                                navigate(`/companies?search=${encodeURIComponent(c.company)}`);
                              }}
                              className="text-[13.5px] font-medium text-[#64748B] hover:text-[#FF5314] transition-colors leading-tight truncate cursor-pointer"
                              title={`View ${c.company} company profile`}
                            >
                              {c.company}
                            </div>
                            <h3 className="m-0 mt-1 text-[16px] sm:text-[17px] font-bold text-[#0B1437] leading-snug truncate">
                              {c.title}
                            </h3>
                          </div>
                        </div>

                        {/* Bottom: Details list with icons */}
                        <div className="mt-[18px] pt-[14px] border-t border-[#F1F5F9] space-y-[11px] text-[13.5px] text-[#475569]">
                          <div className="flex items-center gap-2.5">
                            <MapPin className="w-[15px] h-[15px] text-[#8C9BAE] shrink-0" strokeWidth={1.8} />
                            <span className="truncate">{c.location}</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <Briefcase className="w-[15px] h-[15px] text-[#8C9BAE] shrink-0" strokeWidth={1.8} />
                            <span className="truncate">{c.expType}</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <Banknote className="w-[15px] h-[15px] text-[#8C9BAE] shrink-0" strokeWidth={1.8} />
                            <span className="truncate font-medium">{c.salary}</span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>

                {/* Continuous sliding controls */}
                <div className="mt-8 flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous jobs"
                    className="w-[42px] h-[42px] rounded-full bg-white border border-[#E5ECF6] shadow-[0_4px_12px_rgba(15,23,42,0.06)] flex items-center justify-center text-[#0B1437] hover:bg-slate-50 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
                  </button>

                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next jobs"
                    className="w-[42px] h-[42px] rounded-full bg-white border border-[#E5ECF6] shadow-[0_4px_12px_rgba(15,23,42,0.06)] flex items-center justify-center text-[#0B1437] hover:bg-slate-50 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default JobsSection;