// ============================================================
// Clyptus Landing Page - Section: Why Clyptus
// "One profile. Endless opportunities." + 4 numbered feature cards
// joined by orange arrow connectors + "Build your profile" CTA.
// Pure inline SVG/CSS: no images, no network, no entrance animations.
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Folder, Award, Link2 } from 'lucide-react';

const NAVY = '#0B1437';
const ORANGE = '#FF5314';
const MUTED = '#66738A';

// ---------- Avatars (simple flat illustrations) ----------
const Avatar: React.FC<{
    skin?: string;
    hair?: string;
    shirt?: string;
    bg?: string;
    glasses?: boolean;
    female?: boolean;
    className?: string;
}> = ({ skin = '#F2B88F', hair = '#2A1A12', shirt = '#2F6BFF', bg = '#DCE8FF', glasses = false, female = false, className = '' }) => (
    <svg viewBox="0 0 60 60" className={className} aria-hidden="true">
        <circle cx="30" cy="30" r="30" fill={bg} />
        <path d="M8 60 C 8 46, 18 42, 30 42 C 42 42, 52 46, 52 60 Z" fill={shirt} />
        <path d="M25 40 h10 v6 q-5 4 -10 0 z" fill={skin} />
        {female && <path d="M12 34 C 8 14, 24 6, 34 8 C 48 10, 52 24, 48 36 C 46 28, 42 24, 38 22 C 28 24, 20 22, 16 28 Z" fill={hair} />}
        <ellipse cx="30" cy="27" rx="12" ry="14" fill={skin} />
        {!female && <path d="M17 26 C 14 10, 30 6, 40 10 C 46 14, 46 22, 43 26 C 40 18, 34 16, 28 17 C 22 18, 19 22, 17 26 Z" fill={hair} />}
        {female && <path d="M18 26 C 20 16, 30 12, 42 22 C 38 18, 28 18, 22 24 Z" fill={hair} />}
        <circle cx="25.5" cy="28" r="1.5" fill="#1F2937" />
        <circle cx="34.5" cy="28" r="1.5" fill="#1F2937" />
        {glasses && (
            <g stroke="#1F2937" strokeWidth="1.2" fill="none">
                <circle cx="25.5" cy="28" r="4" />
                <circle cx="34.5" cy="28" r="4" />
                <path d="M29.5 28 h1" />
            </g>
        )}
        <path d="M26 34 q4 3 8 0" stroke="#B45309" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
);

const Strokes: React.FC<{ className?: string; rotate?: number }> = ({ className = '', rotate = 0 }) => (
    <svg viewBox="0 0 30 30" fill="none" className={className} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden="true">
        <path d="M6 24 L2 12" stroke={ORANGE} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M14 20 L16 4" stroke={ORANGE} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M22 22 L28 12" stroke={ORANGE} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
);

const GoogleG: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.55 21.3 7.27 24 12 24z" />
        <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.27 0 3.55 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
);

const MsLogo: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="1" y="1" width="10.4" height="10.4" fill="#F25022" />
        <rect x="12.6" y="1" width="10.4" height="10.4" fill="#7FBA00" />
        <rect x="1" y="12.6" width="10.4" height="10.4" fill="#00A4EF" />
        <rect x="12.6" y="12.6" width="10.4" height="10.4" fill="#FFB900" />
    </svg>
);

const Github: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg viewBox="0 0 24 24" className={className} fill={NAVY} aria-hidden="true">
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
);

// ---------- Shared bits ----------
const Chip: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
    <span className={`inline-flex items-center h-[16px] px-[7px] rounded-[5px] bg-[#F1F4F9] text-[9px] text-[#5B6785] whitespace-nowrap ${className}`}>
        {children}
    </span>
);

const Bar: React.FC<{ w: number; className?: string }> = ({ w, className = '' }) => (
    <div className={`h-[6px] rounded-full bg-[#E3E8F1] ${className}`} style={{ width: w }} />
);

// ---------- Card visuals ----------
const VisualInterview: React.FC = () => (
    <>
        <div className="absolute left-[4px] top-[22px] w-[206px] h-[114px] rounded-[14px] bg-white shadow-[0_8px_22px_rgba(15,23,42,0.07)]">
            <GoogleG className="absolute left-[14px] top-[18px] w-[26px] h-[26px]" />
            <div className="absolute left-[48px] top-[14px] right-2">
                <div className="text-[12px] font-bold leading-tight" style={{ color: NAVY }}>Interview Invitation</div>
                <div className="mt-[3px] text-[9.5px] leading-[1.3] text-[#66738A]">Senior Software Engineer<br />at Google</div>
            </div>
            <span className="absolute left-[36px] top-[68px] w-[64px] h-[25px] rounded-[6px] text-white text-[10.5px] font-semibold inline-flex items-center justify-center" style={{ background: ORANGE }}>
                Accept
            </span>
            <span className="absolute left-[108px] top-[68px] w-[60px] h-[25px] rounded-[6px] bg-[#EDF0F7] text-[10.5px] font-medium inline-flex items-center justify-center" style={{ color: NAVY }}>
                Decline
            </span>
        </div>
        {/* envelope */}
        <svg viewBox="0 0 60 56" className="absolute left-[184px] top-[10px] w-[48px] h-[44px]" aria-hidden="true">
            <defs>
                <linearGradient id="whyEnv" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#FF9A4F" />
                    <stop offset="1" stopColor="#FF6A1F" />
                </linearGradient>
            </defs>
            <rect x="2" y="10" width="54" height="40" rx="7" fill="url(#whyEnv)" />
            <path d="M4 14 L29 34 L54 14" stroke="#FFD0A8" strokeWidth="3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx="52" cy="10" r="8" fill="#F04E0C" stroke="#fff" strokeWidth="2" />
            <text x="52" y="13.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff" fontFamily="Inter, Arial, sans-serif">1</text>
        </svg>
        <Strokes className="absolute left-[174px] top-[2px] w-[18px] h-[18px] -scale-x-100" />
    </>
);

const VisualVisibility: React.FC = () => (
    <>
        {/* connector lines */}
        <svg className="absolute left-[26px] top-[20px] w-[70px] h-[106px] pointer-events-none" viewBox="0 0 70 106" fill="none" aria-hidden="true">
            <path d="M12 6 H34 V54 H68" stroke="#D5DCEA" strokeWidth="1" />
            <path d="M0 42 H34" stroke="#D5DCEA" strokeWidth="1" />
            <path d="M12 90 H34" stroke="#D5DCEA" strokeWidth="1" />
        </svg>

        {[
            { left: 30, top: 4, h: 40, props: { skin: '#F2B88F', hair: '#7A3E12', shirt: '#F59E0B', bg: '#FFE7C7', female: true } },
            { left: 2, top: 48, h: 40, props: { skin: '#F2B88F', hair: '#1F2937', shirt: '#1F3A8A', bg: '#DCE8FF', glasses: true } },
            { left: 30, top: 96, h: 42, props: { skin: '#F2B88F', hair: '#7A3E12', shirt: '#EF6C5B', bg: '#FFE0DA', female: true } },
        ].map((r, i) => (
            <div
                key={i}
                className="absolute w-[44px] rounded-[10px] bg-white shadow-[0_6px_16px_rgba(15,23,42,0.07)] flex flex-col items-center justify-center gap-[2px]"
                style={{ left: r.left, top: r.top, height: r.h }}
            >
                <Avatar {...r.props} className="w-[23px] h-[23px]" />
                <span className="text-[6.5px] text-[#7A869B]">Recruiter</span>
            </div>
        ))}

        {/* profile card */}
        <div className="absolute left-[82px] top-[4px] w-[124px] h-[144px] rounded-[14px] bg-white shadow-[0_8px_22px_rgba(15,23,42,0.08)]">
            <Avatar className="absolute left-[8px] top-[8px] w-[42px] h-[42px]" skin="#F2B88F" hair="#111827" shirt="#2563EB" bg="#D5E6FF" />
            <Bar w={42} className="absolute left-[56px] top-[18px]" />
            <Bar w={32} className="absolute left-[56px] top-[30px]" />
            <Bar w={76} className="absolute left-[8px] top-[60px] !bg-[#DCE6FA]" />
            <span className="absolute left-[8px] top-[80px] h-[17px] px-[7px] rounded-[5px] bg-[#EEF2F9] text-[9px] text-[#334155] inline-flex items-center">Python</span>
            <span className="absolute left-[56px] top-[80px] h-[17px] px-[7px] rounded-[5px] bg-[#EEF2F9] text-[9px] text-[#334155] inline-flex items-center">React</span>
            <span className="absolute left-[8px] top-[104px] h-[17px] px-[7px] rounded-[5px] bg-[#EEF2F9] text-[9px] text-[#334155] inline-flex items-center">Machine Learning</span>
        </div>

        {/* magnifier */}
        <svg viewBox="0 0 60 60" className="absolute left-[162px] top-[78px] w-[46px] h-[46px]" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="17" fill="#EAF2FF" fillOpacity=".7" stroke="#1F6BFF" strokeWidth="5" />
            <path d="M37 37 L53 53" stroke="#1F4FE0" strokeWidth="7" strokeLinecap="round" />
        </svg>
        <Strokes className="absolute left-[182px] top-[4px] w-[18px] h-[18px]" rotate={20} />
    </>
);

const VisualMatched: React.FC = () => {
    const Row: React.FC<{ top: number; logo: React.ReactNode; title: string; sub: string; chips: string[] }> = ({ top, logo, title, sub, chips }) => (
        <div className="absolute left-0 right-0" style={{ top }}>
            <div className="absolute left-[8px] top-[2px] w-[22px] h-[22px] inline-flex items-center justify-center">{logo}</div>
            <div className="absolute left-[36px] top-0">
                <div className="text-[10px] font-bold leading-tight" style={{ color: NAVY }}>{title}</div>
                <div className="mt-[1px] text-[8px] text-[#7A869B] whitespace-nowrap">{sub}</div>
                <div className="mt-[3px] flex gap-[3px]">
                    {chips.map((c) => (
                        <Chip key={c}>{c}</Chip>
                    ))}
                </div>
            </div>
            <span className="absolute right-[8px] top-[6px] w-[22px] h-[22px] rounded-[7px] border border-[#DDE3EE] bg-white inline-flex items-center justify-center">
                <ArrowRight className="w-[11px] h-[11px]" style={{ color: NAVY }} strokeWidth={2.2} />
            </span>
        </div>
    );

    return (
        <div className="absolute left-[4px] top-[4px] w-[238px] h-[148px] rounded-[14px] bg-white shadow-[0_8px_22px_rgba(15,23,42,0.07)]">
            {/* header */}
            <div className="absolute left-[10px] top-[8px] flex items-center gap-[4px]">
                <svg viewBox="0 0 16 16" className="w-[12px] h-[12px]" aria-hidden="true">
                    <path d="M8 0 L9.8 6.2 L16 8 L9.8 9.8 L8 16 L6.2 9.8 L0 8 L6.2 6.2 Z" fill="#FFB020" />
                </svg>
                <span className="text-[9px] font-bold" style={{ color: NAVY }}>Recommended for You</span>
            </div>

            {/* donut */}
            <svg viewBox="0 0 44 44" className="absolute right-[70px] top-[4px] w-[32px] h-[32px]" aria-hidden="true">
                <circle cx="22" cy="22" r="17" fill="#fff" stroke="#DFF3E7" strokeWidth="4.5" />
                <circle cx="22" cy="22" r="17" fill="none" stroke="#22B573" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="90.8 106.8" transform="rotate(-90 22 22)" />
                <text x="22" y="25" textAnchor="middle" fontSize="9" fontWeight="700" fill="#16A34A" fontFamily="Inter, Arial, sans-serif">85%</text>
            </svg>
            <div className="absolute right-[8px] top-[12px] text-[8px] font-bold text-[#16A34A] whitespace-nowrap">Great Match!</div>

            <div className="absolute left-[6px] right-[6px] top-[34px] h-px bg-[#EEF1F7]" />
            <Row top={38} logo={<GoogleG className="w-[18px] h-[18px]" />} title="Software Engineer" sub="Google · Bengaluru, India" chips={['Python', 'AI/ML', 'Full-time']} />
            <div className="absolute left-[6px] right-[6px] top-[90px] h-px bg-[#EEF1F7]" />
            <Row top={94} logo={<MsLogo className="w-[18px] h-[18px]" />} title="Data Scientist" sub="Microsoft · Hyderabad, India" chips={['Python', 'Data', 'Full-time']} />
        </div>
    );
};

const VisualProfile: React.FC = () => {
    const tiles = [
        { label: 'Projects', icon: <Folder className="w-[20px] h-[20px]" style={{ color: '#1F6BFF' }} fill="#2F7BFF" fillOpacity={0.9} strokeWidth={1.5} /> },
        {
            label: 'Certificates',
            icon: (
                <span className="w-[20px] h-[20px] rounded-[5px] bg-[#FF8A3D] inline-flex items-center justify-center">
                    <Award className="w-[13px] h-[13px] text-white" strokeWidth={2} />
                </span>
            ),
        },
        { label: 'GitHub', icon: <Github className="w-[22px] h-[22px]" /> },
        {
            label: 'Portfolio',
            icon: (
                <span className="w-[20px] h-[20px] rounded-[5px] bg-[#7C5CFF] inline-flex items-center justify-center">
                    <Link2 className="w-[13px] h-[13px] text-white" strokeWidth={2.2} />
                </span>
            ),
        },
    ];
    return (
        <div className="absolute left-[4px] top-[4px] w-[238px] h-[148px] rounded-[14px] bg-white shadow-[0_8px_22px_rgba(15,23,42,0.07)]">
            <Avatar className="absolute left-[10px] top-[8px] w-[46px] h-[46px]" skin="#F2B88F" hair="#111827" shirt="#2563EB" bg="#D5E6FF" />
            <div className="absolute left-[66px] top-[10px] text-[12px] font-bold" style={{ color: NAVY }}>My Profile</div>
            <Bar w={110} className="absolute left-[66px] top-[28px]" />
            <Bar w={78} className="absolute left-[66px] top-[40px]" />
            <div className="absolute left-[6px] right-[6px] top-[64px] flex gap-[4px]">
                {tiles.map((t) => (
                    <div key={t.label} className="flex-1 h-[64px] rounded-[8px] bg-[#FAFBFE] border border-[#F0F2F8] flex flex-col items-center justify-center gap-[2px] px-1">
                        {t.icon}
                        <span className="text-[8px] text-[#66738A]">{t.label}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};

// ---------- Cards ----------
interface Feature {
    n: string;
    tone: { bg: string; border: string; badgeBg: string; badge: string };
    lead: string;
    accent: string;
    desc: string;
    Visual: React.FC;
}

const FEATURES: Feature[] = [
    {
        n: '01',
        tone: { bg: 'linear-gradient(160deg,#FFF1E6 0%,#FFF8F3 70%,#FFFBF8 100%)', border: '#FCE6D8', badgeBg: '#FFE3D1', badge: ORANGE },
        lead: 'Get interview',
        accent: 'invitations directly',
        desc: 'Get noticed by recruiters and receive interview invitations when your skills match.',
        Visual: VisualInterview,
    },
    {
        n: '02',
        tone: { bg: 'linear-gradient(160deg,#EAF1FF 0%,#F3F7FF 70%,#F9FBFF 100%)', border: '#DCE7FA', badgeBg: '#DAE7FF', badge: '#1F6BFF' },
        lead: 'Get more profile',
        accent: 'visibility',
        desc: 'Help recruiters find you through searchable skills, experience, projects and more.',
        Visual: VisualVisibility,
    },
    {
        n: '03',
        tone: { bg: 'linear-gradient(160deg,#E8F8EF 0%,#F2FBF6 70%,#F9FDFB 100%)', border: '#D6EFE0', badgeBg: '#D2F1DF', badge: '#1E9A55' },
        lead: 'Get matched with',
        accent: 'relevant jobs',
        desc: 'Discover opportunities based on your skills, resume, experience, location and desired roles.',
        Visual: VisualMatched,
    },
    {
        n: '04',
        tone: { bg: 'linear-gradient(160deg,#F0EDFF 0%,#F6F4FF 70%,#FAF9FF 100%)', border: '#E3DEFA', badgeBg: '#E4DEFF', badge: '#6C4BFF' },
        lead: 'Showcase your skills',
        accent: 'beyond your resume',
        desc: 'Highlight projects, certifications, skills and assessment results in one profile.',
        Visual: VisualProfile,
    },
];

const Connector: React.FC = () => (
    <div className="hidden lg:flex shrink-0 w-[39px] items-start pt-[123px] justify-center" aria-hidden="true">
        <div className="flex items-center gap-[2px]">
            <span className="w-[6px] border-t border-dashed" style={{ borderColor: ORANGE }} />
            <span className="w-[22px] h-[22px] rounded-full inline-flex items-center justify-center" style={{ background: ORANGE }}>
                <ChevronRight className="w-[14px] h-[14px] text-white" strokeWidth={3} />
            </span>
            <span className="w-[6px] border-t border-dashed" style={{ borderColor: ORANGE }} />
        </div>
    </div>
);

export const WhyClyptusSection: React.FC = () => {
    return (
        <section id="why-clyptus" className="relative overflow-hidden bg-white pt-[28px] pb-[28px]">
            {/* background decoration */}
            <div className="absolute -left-[160px] -top-[170px] w-[520px] h-[420px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(255,230,212,0.8) 0%, rgba(255,242,234,0.5) 60%, transparent 100%)' }} />
            <div className="absolute -right-[120px] -top-[160px] w-[520px] h-[420px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(222,234,255,0.9) 0%, rgba(238,244,255,0.5) 60%, transparent 100%)' }} />
            <div className="absolute -right-[160px] -bottom-[140px] w-[560px] h-[340px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(222,234,255,0.8) 0%, rgba(238,244,255,0.4) 60%, transparent 100%)' }} />
            <svg className="hidden lg:block absolute left-[44px] top-[50px] pointer-events-none" width="80" height="80" viewBox="0 0 80 80" aria-hidden="true">
                {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}-${c}`} cx={3 + c * 22} cy={3 + r * 22} r="1.6" fill="#FF8A4D" opacity=".4" />))}
            </svg>
            <svg className="hidden lg:block absolute right-[24px] bottom-[16px] pointer-events-none" width="90" height="56" viewBox="0 0 90 56" aria-hidden="true">
                {[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => <circle key={`${r}-${c}`} cx={3 + c * 21} cy={3 + r * 22} r="1.6" fill="#FF6A2B" opacity=".5" />))}
            </svg>

            <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Header */}
                <div className="text-center">


                    <h2
                        className="relative inline-block mt-[10px] mb-0 text-[28px] sm:text-[34px] lg:text-[41px] leading-[1.12]"
                        style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
                    >
                        One profile. <span style={{ color: ORANGE }}>Endless opportunities.</span>
                        <Strokes className="hidden md:block absolute -right-[34px] -top-[22px] w-[34px] h-[34px]" rotate={62} />
                    </h2>

                    <p className="mt-[6px] mb-0 text-[16px] sm:text-[17px] text-[#5B6785]">
                        Get noticed, get matched and get ahead with AI-powered career tools.
                    </p>
                </div>

                {/* Cards + connectors */}
                <div className="mt-[28px] flex flex-col lg:flex-row lg:items-stretch gap-4 lg:gap-0">
                    {FEATURES.map((f, i) => (
                        <React.Fragment key={f.n}>
                            <div
                                className="relative flex-1 min-w-0 rounded-[20px] overflow-hidden border text-left flex flex-col justify-between p-5 sm:p-6 transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)]"
                                style={{ background: f.tone.bg, borderColor: f.tone.border }}
                            >
                                {/* Card Top: Number badge */}
                                <div className="flex items-center justify-between z-10">
                                    <span
                                        className="w-[38px] h-[36px] rounded-[11px] inline-flex items-center justify-center text-[17px] font-bold select-none"
                                        style={{ background: f.tone.badgeBg, color: f.tone.badge }}
                                    >
                                        {f.n}
                                    </span>
                                </div>

                                {/* Card Middle: Centered responsive visual canvas */}
                                <div className="relative w-full h-[165px] flex items-center justify-center my-1.5 overflow-visible">
                                    <div className="relative w-[246px] h-[154px] shrink-0 scale-[0.84] sm:scale-90 lg:scale-[0.82] xl:scale-[0.90] origin-center pointer-events-none">
                                        <f.Visual />
                                    </div>
                                </div>

                                {/* Card Bottom: Content flows naturally with zero overlapping */}
                                <div className="mt-auto pt-2 z-10">
                                    <h3 className="m-0 text-[18px] sm:text-[19px] xl:text-[20px] leading-[1.2] font-bold text-[#0B1437]">
                                        {f.lead}
                                        <br />
                                        <span style={{ color: ORANGE }}>{f.accent}</span>
                                    </h3>
                                    <p className="mt-2 mb-0 text-[13px] sm:text-[13.5px] leading-[1.42] font-normal text-[#5B6785]">
                                        {f.desc}
                                    </p>
                                </div>
                            </div>
                            {i < FEATURES.length - 1 && <Connector />}
                        </React.Fragment>
                    ))}
                </div>

                {/* CTA */}
                <div className="mt-[10px] flex justify-center">
                    <Link
                        to="/register"
                        className="inline-flex items-center justify-center gap-3 w-full sm:w-[255px] h-[46px] rounded-[11px] bg-gradient-to-r from-[#FF6A2B] to-[#FF4E12] hover:from-[#F25A1A] hover:to-[#E8450D] text-white text-[17px] font-semibold shadow-[0_10px_24px_rgba(255,83,20,0.3)] transition-all duration-150 text-decoration-none"
                    >
                        Build your profile <ArrowRight className="w-[18px] h-[18px]" strokeWidth={2.4} />
                    </Link>
                </div>
            </div>
        </section>
    );
};

export default WhyClyptusSection;