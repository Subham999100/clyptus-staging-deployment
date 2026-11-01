// ============================================================
// Clyptus Landing Page - Section: Footer
// 1) 5-column light footer (brand + 4 link columns)
// 2) Bottom bar (copyright, SOC 2, Privacy / Terms / Sitemap)
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

interface FooterProps {
  onOpenComingSoonModal?: (featureName?: string) => void;
}

import clyptusLogoImg from '@/assets/clyptuslogo1.png';

const NAVY = '#0B1437';
const ORANGE = '#FF5314';

// ---------- Brand ----------
const BrandLogo: React.FC = () => (
  <Link to="/" className="inline-flex items-center select-none text-decoration-none" aria-label="Clyptus Home">
    <img
      src={clyptusLogoImg}
      alt="Clyptus Software Solutions"
      className="h-[44px] sm:h-[48px] w-auto object-contain shrink-0"
    />
  </Link>
);

// ---------- Decorative graphics ----------
// ---------- Social icons ----------
const SocialLinkedIn = () => (
  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill={NAVY} aria-hidden="true">
    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
  </svg>
);
const SocialYoutube = () => (
  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill={NAVY} aria-hidden="true">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);
const SocialInstagram = () => (
  <svg viewBox="0 0 24 24" className="w-[21px] h-[21px]" fill="none" stroke={NAVY} strokeWidth="2" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.3" cy="6.7" r="1" fill={NAVY} stroke="none" />
  </svg>
);

const socials = [
  {
    label: 'LinkedIn',
    Icon: SocialLinkedIn,
    href: 'https://www.linkedin.com/company/clyptus/home/',
  },
  { label: 'YouTube', Icon: SocialYoutube },
  {
    label: 'Instagram',
    Icon: SocialInstagram,
    href: 'https://www.instagram.com/clyptussoftwaresolutions/',
  },
];

// ---------- Link data ----------
type FooterLink = { label: string; to?: string; soon?: boolean };

const jobSeekers: FooterLink[] = [
  { label: 'Browse Jobs', to: '/jobs' },
  { label: 'Explore Companies', to: '/companies' },
  { label: 'Salaries', soon: true },
  { label: 'Resume Builder', to: '/candidate/resume' },
  { label: 'Interview Preparation', soon: true },
  { label: 'Career Advice', soon: true },
  { label: 'Job Alerts', to: '/#newsletter' },
];

const employers: FooterLink[] = [
  { label: 'Post a Job', to: '/org/login' },
  { label: 'Find Candidates', to: '/org/login' },
  { label: 'Recruitment Solutions', to: '/apply' },
  { label: 'Talent Analytics', soon: true },
  { label: 'Pricing', soon: true },
  { label: 'Employer Resources', soon: true },
  { label: 'Contact Sales', soon: true },
];

const popularRoles = [
  'Software Engineer',
  'Data Analyst',
  'Product Manager',
  'AI/ML Engineer',
  'DevOps Engineer',
  'UI/UX Designer',
];

const company: FooterLink[] = [
  { label: 'About Us', soon: true },
  { label: 'Careers', soon: true },
  { label: 'Blog', soon: true },
  { label: 'Help Center', soon: true },
  { label: 'Privacy Policy', soon: true },
  { label: 'Terms of Service', soon: true },
];

const linkClass = 'text-[15px] leading-[23px] text-[#6B7A90] hover:text-[#FF5314] transition-colors text-decoration-none cursor-pointer';
const headingClass = 'text-[16px] font-bold leading-tight mb-[11px]';
const colClass = 'lg:border-l lg:border-slate-200/70 lg:pl-[24px] xl:lg:pl-[30px]';

export const Footer: React.FC<FooterProps> = ({ onOpenComingSoonModal }) => {
  const renderLink = (l: FooterLink) => {
    if (l.label === 'Job Alerts') {
      return (
        <Link
          to="/#newsletter"
          onClick={(e) => {
            const el = document.getElementById('newsletter') || document.getElementById('job-alerts');
            if (el && window.location.pathname === '/') {
              e.preventDefault();
              el.scrollIntoView({ behavior: 'smooth' });
              const input = el.querySelector<HTMLInputElement>('input[type="email"]');
              if (input) {
                setTimeout(() => input.focus(), 350);
              }
            }
          }}
          className={linkClass}
        >
          {l.label}
        </Link>
      );
    }

    return l.to ? (
      <Link to={l.to} className={linkClass}>
        {l.label}
      </Link>
    ) : (
      <button
        type="button"
        onClick={() => onOpenComingSoonModal?.(l.label)}
        className={`${linkClass} bg-transparent border-0 p-0 text-left`}
      >
        {l.label}
      </button>
    );
  };

  return (
    <footer className="mt-auto text-left bg-white border-t border-slate-200/70">
      {/* ================= Link columns ================= */}
      <div>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-[26px] pb-[28px]">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:gap-0 lg:grid-cols-[291fr_254fr_248fr_271fr_390fr]">
            {/* Brand */}
            <div className="col-span-2 lg:col-span-1">
              <BrandLogo />
              <p className="mt-3 text-[17px] leading-[24px] text-[#55637B]">
                Explore. Apply. Grow.
                <br />
                Your next opportunity is here.
              </p>

              <div className="mt-[22px] flex items-center gap-[11px]">
                {socials.map(({ label, Icon, href }) => (
                  <a
                    key={label}
                    href={href || '#'}
                    target={href ? '_blank' : undefined}
                    rel={href ? 'noopener noreferrer' : undefined}
                    aria-label={label}
                    onClick={(e) => {
                      if (!href) {
                        e.preventDefault();
                        onOpenComingSoonModal?.(label);
                      }
                    }}
                    className="w-[39px] h-[39px] rounded-xl bg-[#F1F4F9] hover:bg-[#E6ECF5] inline-flex items-center justify-center transition-colors text-decoration-none"
                  >
                    <Icon />
                  </a>
                ))}
              </div>


            </div>

            {/* For Job Seekers */}
            <div className={colClass}>
              <h4 className={headingClass} style={{ color: NAVY }}>For Job Seekers</h4>
              <ul className="list-none p-0 m-0">
                {jobSeekers.map((l) => (
                  <li key={l.label}>{renderLink(l)}</li>
                ))}
              </ul>
            </div>

            {/* For Employers */}
            <div className={colClass}>
              <h4 className={headingClass} style={{ color: NAVY }}>For Employers</h4>
              <ul className="list-none p-0 m-0">
                {employers.map((l) => (
                  <li key={l.label}>{renderLink(l)}</li>
                ))}
              </ul>
            </div>

            {/* Popular Roles */}
            <div className={colClass}>
              <h4 className={headingClass} style={{ color: NAVY }}>Popular Roles</h4>
              <ul className="list-none p-0 m-0">
                {popularRoles.map((r) => (
                  <li key={r}>
                    <Link to={`/jobs?search=${encodeURIComponent(r)}`} className={linkClass}>
                      {r}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                to="/jobs"
                className="mt-[14px] inline-flex items-center gap-2 text-[15px] font-semibold text-decoration-none hover:opacity-80 transition-opacity"
                style={{ color: NAVY }}
              >
                View All Roles <ArrowRight className="w-[18px] h-[18px]" style={{ color: ORANGE }} strokeWidth={2.4} />
              </Link>
            </div>

            {/* Company */}
            <div className={`col-span-2 lg:col-span-1 ${colClass}`}>
              <h4 className={headingClass} style={{ color: NAVY }}>Company</h4>
              <ul className="list-none p-0 m-0">
                {company.map((l) => (
                  <li key={l.label} className="lg:mb-[1.5px]">
                    {renderLink(l)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* ================= Bottom bar ================= */}
      <div className="border-t border-slate-200/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-auto lg:h-[49px] py-3 lg:py-0 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13.5px] text-[#6B7A90]">
          <p className="m-0">© {new Date().getFullYear()} Clyptus. All rights reserved.</p>

          <div className="flex items-center gap-4 sm:gap-5">
            <span className="inline-flex items-center gap-2 font-semibold text-[13px]" style={{ color: NAVY }}>
              <svg viewBox="0 0 24 28" className="w-[22px] h-[26px]" aria-hidden="true">
                <path d="M12 1 L22 5 V13 C22 19.5 17.6 24.6 12 27 C6.4 24.6 2 19.5 2 13 V5 Z" fill="#2B4A8F" />
                <path d="M7.5 13.5 L10.8 16.8 L16.8 10.2" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              SOC 2 Compliant
            </span>
            <span className="text-slate-300 select-none">|</span>
            <button type="button" onClick={() => onOpenComingSoonModal?.('Privacy')} className="bg-transparent border-0 p-0 text-[#6B7A90] hover:text-[#FF5314] cursor-pointer">Privacy</button>
            <span className="text-slate-300 select-none">|</span>
            <button type="button" onClick={() => onOpenComingSoonModal?.('Terms')} className="bg-transparent border-0 p-0 text-[#6B7A90] hover:text-[#FF5314] cursor-pointer">Terms</button>
            <span className="text-slate-300 select-none">|</span>
            <button type="button" onClick={() => onOpenComingSoonModal?.('Sitemap')} className="bg-transparent border-0 p-0 text-[#6B7A90] hover:text-[#FF5314] cursor-pointer">Sitemap</button>
            {/* Keeps the existing route to the Super Admin portal reachable */}
            <Link to="/platform/login" title="Platform Administration" aria-label="Platform Administration" className="text-[#CBD5E1] hover:text-[#6B7A90] text-decoration-none transition-colors">
              ·
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;