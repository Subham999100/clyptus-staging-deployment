// ============================================================
// Clyptus Job Portal - Companies Mega Menu Component
// Displays clean 2-column dropdown with Popular Companies
// and Companies by Industry matching the exact reference UI.
// ============================================================

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export interface NavCompanyItem {
  name: string;
  search: string;
}

export const POPULAR_COMPANIES: NavCompanyItem[] = [
  { name: 'Top Companies', search: 'Top Companies' },
  { name: 'IT Companies', search: 'IT' },
  { name: 'MNCs', search: 'MNC' },
  { name: 'Product-Based Companies', search: 'Product' },
  { name: 'Startups', search: 'Startup' },
  { name: 'Unicorn Companies', search: 'Unicorn' },
  { name: 'Remote-Friendly Companies', search: 'Remote' },
  { name: 'Companies Hiring Freshers', search: 'Fresher' },
];

export const COMPANIES_BY_INDUSTRY: NavCompanyItem[] = [
  { name: 'Technology Companies', search: 'Technology' },
  { name: 'Finance & Fintech', search: 'Fintech' },
  { name: 'Healthcare Companies', search: 'Healthcare' },
  { name: 'E-commerce Companies', search: 'E-commerce' },
  { name: 'Consulting Firms', search: 'Consulting' },
  { name: 'EdTech Companies', search: 'EdTech' },
  { name: 'Automotive Companies', search: 'Automotive' },
  { name: 'Design & Media Companies', search: 'Media' },
];

interface CompaniesMegaMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const CompaniesMegaMenu: React.FC<CompaniesMegaMenuProps> = ({
  isOpen,
  onClose,
  onMouseEnter,
  onMouseLeave,
}) => {
  const navigate = useNavigate();
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleScroll = () => onClose();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleClickOutside);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePopularCompanyClick = (search: string) => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (!search || search.toLowerCase() === 'top companies') {
      navigate('/companies');
    } else {
      navigate(`/companies?search=${encodeURIComponent(search)}`);
    }
  };

  const handleIndustryClick = (industrySearch: string) => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/companies?industry=${encodeURIComponent(industrySearch)}`);
  };

  const handleExploreAll = () => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate('/companies');
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Companies menu"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="absolute left-0 sm:-left-24 lg:-left-32 top-full mt-2 before:absolute before:-top-3 before:left-0 before:right-0 before:h-3 before:content-[''] w-[540px] sm:w-[600px] max-w-[94vw] bg-white rounded-2xl border border-slate-100 shadow-[0_20px_50px_rgba(15,23,42,0.14)] p-6 z-50 animate-in fade-in slide-in-from-top-1 duration-150"
    >
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-6 sm:gap-0">
        {/* Column 1: Popular Companies */}
        <div className="sm:pr-6 lg:pr-7">
          <h3 className="text-[14px] sm:text-[14.5px] font-bold text-[#0B1437] tracking-tight mb-3 select-none">
            Popular Companies
          </h3>
          <div className="space-y-0.5">
            {POPULAR_COMPANIES.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => handlePopularCompanyClick(item.search)}
                className="w-full flex items-center px-2.5 py-1.5 rounded-lg text-left text-[13.5px] font-medium text-slate-700 hover:text-[#FF5314] hover:bg-orange-50/70 transition-colors cursor-pointer"
              >
                <span className="truncate">{item.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Vertical divider line in between columns */}
        <div className="hidden sm:block w-px bg-slate-200/90 my-0.5 self-stretch" aria-hidden="true" />

        {/* Column 2: Companies by Industry */}
        <div className="sm:pl-6 lg:pl-7">
          <h3 className="text-[14px] sm:text-[14.5px] font-bold text-[#0B1437] tracking-tight mb-3 select-none">
            Companies by Industry
          </h3>
          <div className="space-y-0.5">
            {COMPANIES_BY_INDUSTRY.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => handleIndustryClick(item.search)}
                className="w-full flex items-center px-2.5 py-1.5 rounded-lg text-left text-[13.5px] font-medium text-slate-700 hover:text-[#FF5314] hover:bg-orange-50/70 transition-colors cursor-pointer"
              >
                <span className="truncate">{item.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer bottom bar */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="text-slate-500 font-normal">
          Looking for a specific company?
        </span>
        <button
          type="button"
          onClick={handleExploreAll}
          className="text-[13px] font-semibold text-[#FF5314] hover:text-[#E0440A] cursor-pointer transition-colors"
        >
          Explore All Companies →
        </button>
      </div>
    </div>
  );
};
