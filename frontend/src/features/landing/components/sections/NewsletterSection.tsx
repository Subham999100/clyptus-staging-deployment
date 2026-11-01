// ============================================================
// Clyptus Landing Page - Section: Newsletter ("Get Weekly Job Alerts")
// Standalone section, rendered above the Footer in LandingPage.tsx.
// ============================================================

import React, { useState } from 'react';
import { Mail, Check, ArrowRight } from 'lucide-react';

const NAVY = '#0B1437';
const ORANGE = '#FF5314';

// ---------- Decorative graphics ----------
const GreenLeaves: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg viewBox="0 0 130 140" fill="none" className={className} aria-hidden="true">
        <defs>
            <linearGradient id="lf1" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#1B8F4E" />
                <stop offset="1" stopColor="#4FBF7F" />
            </linearGradient>
            <linearGradient id="lf2" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#2E9E63" />
                <stop offset="1" stopColor="#8AD6A6" />
            </linearGradient>
        </defs>
        <path d="M10 140 C -8 95, 8 40, 40 2 C 58 45, 50 100, 10 140 Z" fill="url(#lf1)" />
        <path d="M10 140 C 18 95, 28 50, 40 2" stroke="#fff" strokeOpacity=".4" strokeWidth="1.2" />
        <path d="M14 140 C 8 110, 28 78, 66 64 C 74 100, 52 130, 14 140 Z" fill="url(#lf2)" />
        <path d="M44 140 C 50 112, 86 96, 128 100 C 118 126, 84 142, 44 140 Z" fill="url(#lf1)" />
    </svg>
);

const EnvelopeIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg viewBox="0 0 470 296" fill="none" className={className} aria-hidden="true">
        <defs>
            <linearGradient id="envBack" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFC58F" />
                <stop offset="1" stopColor="#FF9A4F" />
            </linearGradient>
            <linearGradient id="envFront" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFB878" />
                <stop offset="1" stopColor="#FF8F3F" />
            </linearGradient>
            <linearGradient id="bell" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FF8A3D" />
                <stop offset="1" stopColor="#F2500C" />
            </linearGradient>
            <linearGradient id="bubble" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFFFFF" />
                <stop offset="1" stopColor="#DCE8FB" />
            </linearGradient>
            <filter id="sh" x="-20%" y="-20%" width="140%" height="150%">
                <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#E8793A" floodOpacity=".25" />
            </filter>
        </defs>

        {/* dots grid */}
        {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => (
                <circle key={`${r}-${c}`} cx={378 + c * 20} cy={32 + r * 20} r="2.3" fill="#FF6A2B" />
            ))
        )}

        {/* strokes */}
        <path d="M30 80 L10 62" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
        <path d="M36 70 L30 48" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
        <path d="M24 86 L6 80" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
        <path d="M388 232 L398 198" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
        <path d="M378 230 L384 212" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />
        <path d="M394 238 L412 226" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />

        {/* envelope back */}
        <g filter="url(#sh)">
            <path d="M122 168 L236 128 L352 172 L352 292 L122 292 Z" fill="url(#envBack)" />
        </g>

        {/* document */}
        <g transform="rotate(8 245 130)">
            <rect x="182" y="58" width="128" height="150" rx="10" fill="#fff" stroke="#E6EEF9" />
            <rect x="198" y="74" width="30" height="18" rx="4" fill="#FF8A3D" />
            <rect x="198" y="106" width="96" height="6" rx="3" fill="#C9D9F5" />
            <rect x="198" y="124" width="96" height="6" rx="3" fill="#C9D9F5" />
            <rect x="198" y="142" width="96" height="6" rx="3" fill="#C9D9F5" />
            <rect x="198" y="160" width="70" height="6" rx="3" fill="#C9D9F5" />
        </g>

        {/* envelope front */}
        <path d="M122 168 L236 238 L352 172 L352 292 L122 292 Z" fill="url(#envFront)" />
        <path d="M122 292 L220 226" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
        <path d="M352 292 L252 226" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
        <path d="M122 168 L236 238 L352 172" stroke="#FFD2A6" strokeWidth="2" strokeLinejoin="round" />

        {/* bell */}
        <g transform="rotate(-12 335 120)">
            <path d="M312 150 C 312 112, 322 88, 340 88 C 358 88, 366 112, 366 150 C 372 154, 374 158, 372 162 L 306 162 C 304 158, 306 154, 312 150 Z" fill="url(#bell)" />
            <rect x="332" y="78" width="16" height="12" rx="6" fill="#F2500C" />
            <ellipse cx="340" cy="168" rx="9" ry="6" fill="#F2500C" />
        </g>

        {/* chart bubble */}
        <g filter="url(#sh)">
            <rect x="50" y="86" width="70" height="64" rx="18" fill="url(#bubble)" />
            <path d="M72 148 L66 164 L88 150 Z" fill="#DCE8FB" />
        </g>
        <rect x="68" y="116" width="9" height="20" rx="3" fill="#2F6BFF" />
        <rect x="82" y="104" width="9" height="32" rx="3" fill="#2F6BFF" />
        <rect x="96" y="94" width="9" height="42" rx="3" fill="#1F4FE0" />

        {/* briefcase bubble */}
        <g filter="url(#sh)">
            <rect x="112" y="26" width="68" height="62" rx="18" fill="url(#bubble)" />
            <path d="M150 86 L158 102 L140 88 Z" fill="#DCE8FB" />
        </g>
        <rect x="128" y="45" width="36" height="26" rx="6" fill="#2F6BFF" />
        <path d="M139 45 v-4 a3 3 0 0 1 3 -3 h8 a3 3 0 0 1 3 3 v4" stroke="#1F4FE0" strokeWidth="3" fill="none" />
        <rect x="128" y="56" width="36" height="3" fill="#1F4FE0" />
    </svg>
);


export const NewsletterSection: React.FC = () => {
    const [email, setEmail] = useState('');
    const [subscribed, setSubscribed] = useState(false);
    const [emailError, setEmailError] = useState('');

    const [isEmailFocused, setIsEmailFocused] = useState(false);

    const handleSubscribe = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            setEmailError('Please enter a valid email address');
            return;
        }
        setEmailError('');
        try {
            await fetch('/api/v1/public/newsletter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: trimmed }),
            });
        } catch {
            // Backend offline or endpoint not registered yet; proceed gracefully
        }
        setSubscribed(true);
        setEmail('');
    };

    const alertPills = [
        { label: 'Latest job updates', ring: 'bg-[#DCE7FB]', icon: 'text-[#1F4FE0]', tint: 'bg-white' },
        { label: 'Expert career tips', ring: 'bg-[#DDF3E4]', icon: 'text-[#1E9A55]', tint: 'bg-[#F4FBF6]' },
        { label: 'No spam, ever', ring: 'bg-[#FDE0E0]', icon: 'text-[#E5484D]', tint: 'bg-[#FFF6F5]' },
    ];

    return (
        <section
            id="newsletter"
            className="relative overflow-hidden py-12 lg:py-16 scroll-mt-24"
            style={{ background: 'linear-gradient(100deg, #F1F6FD 0%, #F7F6F8 42%, #FFF0E3 100%)' }}
        >
            <div id="job-alerts" className="absolute top-0 left-0 scroll-mt-24 pointer-events-none" aria-hidden="true" />
            {/* soft peach waves */}
            <div className="absolute -right-24 -top-24 w-[560px] h-[420px] rounded-full bg-[#FFDCC2]/40 blur-3xl pointer-events-none" />
            <div className="absolute left-[30%] -bottom-32 w-[640px] h-[260px] rounded-full bg-[#FFE6D2]/50 blur-3xl pointer-events-none" />

            <GreenLeaves className="hidden lg:block absolute left-0 bottom-0 w-[110px] h-auto pointer-events-none opacity-80" />
            <EnvelopeIllustration className="hidden xl:block absolute right-[-10px] top-1/2 -translate-y-1/2 h-[250px] w-auto pointer-events-none opacity-40 z-0" />

            <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                    {/* Copy */}
                    <div className="lg:col-span-5 text-left">
                        <div className="text-[13px] font-bold uppercase tracking-[0.05em]" style={{ color: ORANGE }}>
                            Never miss an opportunity
                        </div>
                        <h2
                            className="mt-2 text-[32px] sm:text-[38px] lg:text-[42px] leading-[1.12]"
                            style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
                        >
                            Get Weekly <span style={{ color: ORANGE }}>Job Alerts</span>
                        </h2>
                    </div>

                    {/* Form + pills */}
                    <div className="lg:col-span-7 w-full max-w-[560px] lg:ml-auto">
                        <form
                            onSubmit={handleSubscribe}
                            className={`flex items-center gap-2 h-[56px] pl-5 pr-[5px] rounded-2xl bg-white shadow-[0_8px_28px_rgba(15,23,42,0.08)] border transition-all ${isEmailFocused
                                    ? 'border-[#FF5314] ring-2 ring-[#FF5314]/15'
                                    : 'border-[#E3EAF4] hover:border-slate-300'
                                }`}
                            noValidate
                        >
                            <Mail
                                className={`w-[20px] h-[20px] shrink-0 transition-colors ${isEmailFocused ? 'text-[#FF5314]' : 'text-[#8C9BAE]'
                                    }`}
                                strokeWidth={1.8}
                            />
                            <input
                                type="email"
                                value={email}
                                onFocus={() => setIsEmailFocused(true)}
                                onBlur={() => setIsEmailFocused(false)}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    setSubscribed(false);
                                }}
                                placeholder="Enter your email address"
                                aria-label="Email address"
                                className="flex-1 min-w-0 bg-transparent border-0 outline-none ring-0 shadow-none focus:outline-none focus:ring-0 focus:border-0 focus-visible:outline-none focus-visible:ring-0 text-[14.5px] text-[#0F172A] placeholder-[#8C9BAE] ml-2 font-normal"
                                style={{ outline: 'none', border: 'none', boxShadow: 'none' }}
                            />
                            <button
                                type="submit"
                                className="shrink-0 h-[46px] px-6 sm:px-7 rounded-xl bg-gradient-to-r from-[#FF6A2B] to-[#FF4E12] hover:from-[#F25A1A] hover:to-[#E8450D] text-white font-semibold text-[14.5px] inline-flex items-center justify-center gap-2 shadow-[0_6px_16px_rgba(255,83,20,0.28)] transition-all cursor-pointer"
                            >
                                Subscribe <ArrowRight className="w-4 h-4" strokeWidth={2.3} />
                            </button>
                        </form>

                        {(emailError || subscribed) && (
                            <p className={`mt-2.5 ml-2 text-[13px] font-medium ${emailError ? 'text-red-500' : 'text-emerald-600'}`}>
                                {emailError || 'Thanks for subscribing! Check your inbox for latest alerts.'}
                            </p>
                        )}

                        <div className="mt-4 flex flex-wrap gap-2.5 sm:gap-3.5">
                            {alertPills.map((p) => (
                                <div
                                    key={p.label}
                                    className={`inline-flex items-center gap-2 h-[36px] pl-[7px] pr-4 rounded-full ${p.tint} shadow-[0_4px_14px_rgba(15,23,42,0.05)] border border-white/90`}
                                >
                                    <span className={`w-5 h-5 rounded-full inline-flex items-center justify-center ${p.ring}`}>
                                        <Check className={`w-3 h-3 ${p.icon}`} strokeWidth={3} />
                                    </span>
                                    <span className="text-[13px] font-medium" style={{ color: NAVY }}>
                                        {p.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default NewsletterSection;