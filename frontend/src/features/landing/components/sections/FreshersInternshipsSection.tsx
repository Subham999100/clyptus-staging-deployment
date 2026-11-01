// ============================================================
// Clyptus Landing Page - Section: Freshers & Internships
// Left: heading + copy + CTAs. Right: two cards (Freshers Jobs / Internships)
// each with a count chip and a "Top Hiring Companies" logo row.
// No network requests: all logos are inline SVG; no entrance animations.
// ============================================================

import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, GraduationCap, Briefcase } from 'lucide-react';
import { Job } from '../../types';

const NAVY = '#0B1437';
const ORANGE = '#FF5314';

// ---------- Inline company logos ----------
const sv = 'w-[30px] h-[30px]';

const Google = () => (
    <svg viewBox="0 0 24 24" className={sv} aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.55 21.3 7.27 24 12 24z" />
        <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.27 0 3.55 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
);
const Microsoft = () => (
    <svg viewBox="0 0 24 24" className={sv} aria-hidden="true">
        <rect x="1" y="1" width="10.4" height="10.4" fill="#F25022" />
        <rect x="12.6" y="1" width="10.4" height="10.4" fill="#7FBA00" />
        <rect x="1" y="12.6" width="10.4" height="10.4" fill="#00A4EF" />
        <rect x="12.6" y="12.6" width="10.4" height="10.4" fill="#FFB900" />
    </svg>
);
const Amazon = () => (
    <svg viewBox="0 0 60 60" className="w-[36px] h-[36px]" aria-hidden="true">
        <text x="30" y="38" textAnchor="middle" fontSize="42" fontWeight="800" fontFamily="Inter, Arial, sans-serif" fill="#111827">a</text>
        <path d="M12 44 Q 30 54 48 42" stroke="#FF9900" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <path d="M42 39 L49 41.5 L45.5 48" stroke="#FF9900" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);
const Tcs = () => (
    <svg viewBox="0 0 80 50" className="w-[40px] h-[26px]" aria-hidden="true">
        <defs>
            <linearGradient id="fiTcs" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#E8458B" />
                <stop offset=".55" stopColor="#F26B3A" />
                <stop offset="1" stopColor="#6C3FC5" />
            </linearGradient>
        </defs>
        <text x="40" y="38" textAnchor="middle" fontSize="40" fontWeight="700" fontFamily="Poppins, Inter, Arial, sans-serif" fill="url(#fiTcs)" letterSpacing="-3">tcs</text>
    </svg>
);
const Infosys = () => (
    <svg viewBox="0 0 64 24" className="w-[42px] h-[16px]" aria-hidden="true">
        <text x="32" y="17" textAnchor="middle" fontSize="16" fontWeight="500" fontFamily="Inter, Arial, sans-serif" fill="#0A6EBD" letterSpacing="-0.4">Infosys</text>
    </svg>
);
const Accenture = () => (
    <svg viewBox="0 0 70 28" className="w-[44px] h-[18px]" aria-hidden="true">
        <path d="M52 4 L57 8 L52 12" stroke="#A100FF" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <text x="35" y="22" textAnchor="middle" fontSize="14" fontWeight="600" fontFamily="Inter, Arial, sans-serif" fill="#111827" letterSpacing="-0.5">accenture</text>
    </svg>
);
const Adobe = () => (
    <svg viewBox="0 0 24 24" className={sv} aria-hidden="true">
        <path d="M14.2 3 H24 V21 Z" fill="#FA0F00" />
        <path d="M9.8 3 H0 V21 Z" fill="#FA0F00" />
        <path d="M12 9.2 L17.6 21 H14 L12.4 17.2 H8.6 Z" fill="#FA0F00" />
    </svg>
);
const Deloitte = () => (
    <svg viewBox="0 0 64 24" className="w-[44px] h-[17px]" aria-hidden="true">
        <text x="30" y="18" textAnchor="middle" fontSize="17" fontWeight="800" fontFamily="Inter, Arial, sans-serif" fill="#111827" letterSpacing="-0.8">Deloitte</text>
        <circle cx="58.5" cy="17" r="2.6" fill="#86BC25" />
    </svg>
);
const Salesforce = () => (
    <svg viewBox="0 0 48 32" className="w-[38px] h-[26px]" aria-hidden="true">
        <path d="M14 26 a8 8 0 0 1 -1 -15.9 a9 9 0 0 1 16.5 -2 a8 8 0 0 1 8.5 7.6 a7.2 7.2 0 0 1 -2 10.3 z" fill="#00A1E0" />
        <text x="24" y="21" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="Inter, Arial, sans-serif" fill="#fff">salesforce</text>
    </svg>
);
const Nvidia = () => (
    <svg viewBox="0 0 48 40" className="w-[36px] h-[30px]" aria-hidden="true">
        <path d="M6 14 C 12 5, 28 3, 40 12 C 28 8, 16 10, 10 17 Z" fill="#76B900" />
        <path d="M6 14 C 14 22, 30 22, 40 12" stroke="#76B900" strokeWidth="3" fill="none" strokeLinecap="round" />
        <text x="24" y="35" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="Inter, Arial, sans-serif" fill="#111827">NVIDIA</text>
    </svg>
);

interface Company {
    name: string;
    Logo: React.FC;
}

const freshersCompanies: Company[] = [
    { name: 'Google', Logo: Google },
    { name: 'Microsoft', Logo: Microsoft },
    { name: 'Amazon', Logo: Amazon },
    { name: 'TCS', Logo: Tcs },
    { name: 'Infosys', Logo: Infosys },
    { name: 'Accenture', Logo: Accenture },
];

const internCompanies: Company[] = [
    { name: 'Microsoft', Logo: Microsoft },
    { name: 'Google', Logo: Google },
    { name: 'Adobe', Logo: Adobe },
    { name: 'Deloitte', Logo: Deloitte },
    { name: 'Salesforce', Logo: Salesforce },
    { name: 'NVIDIA', Logo: Nvidia },
];

// ---------- Card ----------
interface PanelProps {
    tone: 'orange' | 'blue';
    title: string;
    desc: string;
    count: string;
    countLabel: string;
    search: string;
    companies: Company[];
}

const Panel: React.FC<PanelProps> = ({ tone, title, desc, count, countLabel, search, companies }) => {
    const navigate = useNavigate();
    const isOrange = tone === 'orange';
    const accent = isOrange ? ORANGE : '#1F6BFF';

    const goCompany = (companyName: string) => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        navigate(`/companies?search=${encodeURIComponent(companyName)}`);
    };

    const goAllCompanies = () => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        navigate('/companies');
    };

    return (
        <div
            className="relative rounded-[18px] p-[21px] text-left border"
            style={{
                background: isOrange
                    ? 'linear-gradient(135deg, #FFF1E6 0%, #FFF8F2 60%, #FFFBF8 100%)'
                    : 'linear-gradient(135deg, #EAF2FF 0%, #F3F8FF 60%, #F8FBFF 100%)',
                borderColor: isOrange ? '#FCE3D1' : '#DCE8FA',
            }}
        >
            {/* header */}
            <div className="flex items-center gap-[15px]">
                <div
                    className="w-[57px] h-[57px] shrink-0 rounded-[14px] inline-flex items-center justify-center"
                    style={{ background: isOrange ? '#FFE3CF' : '#D9E8FF' }}
                >
                    {isOrange ? (
                        <GraduationCap className="w-[31px] h-[31px]" style={{ color: accent }} strokeWidth={2} fill={accent} fillOpacity={0.15} />
                    ) : (
                        <Briefcase className="w-[29px] h-[29px]" style={{ color: accent }} strokeWidth={2} fill={accent} fillOpacity={0.9} />
                    )}
                </div>

                <div className="flex-1 min-w-0">
                    <h3 className="m-0 text-[17px] font-bold leading-tight" style={{ color: NAVY }}>
                        {title}
                    </h3>
                    <p className="m-0 mt-1 text-[12.5px] leading-[1.4] text-[#5B6785] max-w-[225px]">{desc}</p>
                </div>

                <div
                    className="shrink-0 w-[106px] h-[66px] rounded-[14px] bg-white/90 border inline-flex flex-col items-center justify-center"
                    style={{ borderColor: isOrange ? '#FCE3D1' : '#D5E3F8' }}
                >
                    <span className="text-[16px] font-bold leading-tight" style={{ color: accent }}>
                        {count}
                    </span>
                    <span className="text-[12.5px] text-[#5B6785] leading-tight mt-0.5">{countLabel}</span>
                </div>
            </div>

            {/* Top Hiring Companies Header with Arrow Mark INSIDE the card */}
            <div className="mt-[24px] flex items-center justify-between">
                <div className="text-[13.5px] font-semibold text-[#0B1437]">
                    Top Hiring Companies
                </div>
                <button
                    type="button"
                    onClick={goAllCompanies}
                    aria-label={`View all hiring companies`}
                    className="group/arrow inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF5314] hover:text-[#E0440A] transition-colors cursor-pointer"
                >
                    <span>View all</span>
                    <span className="w-[28px] h-[28px] rounded-full bg-white shadow-xs border border-slate-200/80 inline-flex items-center justify-center group-hover/arrow:translate-x-0.5 transition-transform">
                        <ArrowRight className="w-3.5 h-3.5 text-[#FF5314]" strokeWidth={2.6} />
                    </span>
                </button>
            </div>

            {/* Logos neatly fitted inside the card */}
            <div className="mt-[10px] grid grid-cols-6 gap-[8px] sm:gap-[10px]">
                {companies.map(({ name, Logo }) => (
                    <button
                        key={name}
                        type="button"
                        onClick={() => goCompany(name)}
                        aria-label={`${name} company profile`}
                        className="w-full aspect-square rounded-[12px] bg-white border border-white shadow-[0_3px_10px_rgba(15,23,42,0.06)] inline-flex items-center justify-center cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_6px_14px_rgba(15,23,42,0.1)] transition-[transform,box-shadow] duration-150 p-1"
                    >
                        <span className="inline-flex items-center justify-center -scale-x-100" style={{ transform: 'scaleX(-1)' }}>
                            <Logo />
                        </span>
                    </button>
                ))}
            </div>
        </div>
    );
};

export interface FreshersInternshipsSectionProps {
    jobs?: Job[];
    isLoading?: boolean;
}

export const FreshersInternshipsSection: React.FC<FreshersInternshipsSectionProps> = ({ jobs, isLoading }) => {
    const freshersCount = useMemo(() => {
        if (isLoading && (!jobs || jobs.length === 0)) return '—';
        if (!jobs || jobs.length === 0) return '0';
        const count = jobs.filter((j) => {
            const exp = (j.experience || '').toLowerCase();
            const title = (j.title || '').toLowerCase();
            return exp.includes('0') || exp.includes('fresher') || title.includes('junior') || title.includes('entry');
        }).length;
        return `${count}`;
    }, [jobs, isLoading]);

    const internshipsCount = useMemo(() => {
        if (isLoading && (!jobs || jobs.length === 0)) return '—';
        if (!jobs || jobs.length === 0) return '0';
        const count = jobs.filter((j) => {
            const mode = (j.workMode || '').toLowerCase();
            const emp = (j.employmentType || '').toLowerCase();
            const title = (j.title || '').toLowerCase();
            const exp = (j.experience || '').toLowerCase();
            return mode.includes('intern') || emp.includes('intern') || title.includes('intern') || exp.includes('intern');
        }).length;
        return `${count}`;
    }, [jobs, isLoading]);

    return (
        <section id="freshers-internships" className="relative overflow-hidden bg-gradient-to-b from-white to-[#FBFAFF] py-[40px] lg:py-[48px]">
            <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)_minmax(0,1fr)] gap-6 lg:gap-5 items-stretch">
                    {/* Left copy */}
                    <div className="flex flex-col justify-between text-left lg:pr-3 gap-6">
                        <div>
                            <h2
                                className="m-0 text-[34px] sm:text-[38px] leading-[1.12]"
                                style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
                            >
                                Freshers &amp;
                                <br />
                                <span style={{ color: ORANGE }}>Internships</span>
                            </h2>
                            <p className="mt-[14px] mb-0 text-[14px] leading-[1.5] text-[#4B5A73] max-w-[275px]">
                                Kickstart your career with the right opportunities. Explore entry-level jobs and internships from top
                                companies.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                            <Link
                                to="/jobs?search=Fresher"
                                className="inline-flex items-center justify-center gap-1.5 h-[42px] px-4 rounded-[10px] bg-gradient-to-r from-[#FF6A2B] to-[#FF4E12] hover:from-[#F25A1A] hover:to-[#E8450D] text-white text-[13px] font-semibold shadow-[0_6px_16px_rgba(255,83,20,0.26)] transition-all duration-150 text-decoration-none whitespace-nowrap shrink-0"
                            >
                                Explore Opportunities <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.4} />
                            </Link>
                            <Link
                                to="/jobs"
                                className="inline-flex items-center justify-center h-[42px] px-4 rounded-[10px] bg-white border border-[#E2E8F0] shadow-[0_2px_8px_rgba(15,23,42,0.04)] text-[13px] font-semibold hover:border-[#FF5314] hover:text-[#FF5314] transition-colors duration-150 text-decoration-none whitespace-nowrap shrink-0"
                                style={{ color: NAVY }}
                            >
                                View All
                            </Link>
                        </div>
                    </div>

                    <Panel
                        tone="orange"
                        title="Freshers Jobs"
                        desc="Start your career with top companies hiring fresh talent."
                        count={freshersCount}
                        countLabel={freshersCount === '1' ? 'Job' : 'Jobs'}
                        search="Fresher"
                        companies={freshersCompanies}
                    />
                    <Panel
                        tone="blue"
                        title="Internships"
                        desc="Gain real-world experience with exciting internship opportunities."
                        count={internshipsCount}
                        countLabel={internshipsCount === '1' ? 'Internship' : 'Internships'}
                        search="Internship"
                        companies={internCompanies}
                    />
                </div>
            </div>
        </section>
    );
};

export default FreshersInternshipsSection;