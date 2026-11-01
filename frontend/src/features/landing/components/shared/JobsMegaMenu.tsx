// ============================================================
// Clyptus Job Portal - Jobs Mega Menu Component
// Displays clean 2-column dropdown with Popular Categories
// and Jobs by Location matching Naukri-style clean typography.
// ============================================================

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export interface NavCategoryItem {
  name: string;
  search: string;
}

export interface NavLocationItem {
  label: string;
  city: string;
}

export const POPULAR_CATEGORIES: NavCategoryItem[] = [
  { name: 'IT & Software', search: 'IT' },
  { name: 'Sales & Business Development', search: 'Sales' },
  { name: 'Marketing & Communications', search: 'Marketing' },
  { name: 'Data Science & Analytics', search: 'Data Science' },
  { name: 'Design & Creative', search: 'Design' },
  { name: 'Finance & Accounting', search: 'Finance' },
  { name: 'HR & People Operations', search: 'HR' },
  { name: 'Engineering & Manufacturing', search: 'Engineering' },
];

export const JOBS_BY_LOCATION: NavLocationItem[] = [
  { label: 'Jobs in Delhi', city: 'Delhi' },
  { label: 'Jobs in Mumbai', city: 'Mumbai' },
  { label: 'Jobs in Bangalore', city: 'Bengaluru' },
  { label: 'Jobs in Hyderabad', city: 'Hyderabad' },
  { label: 'Jobs in Chennai', city: 'Chennai' },
  { label: 'Jobs in Pune', city: 'Pune' },
  { label: 'Jobs in Kolkata', city: 'Kolkata' },
  { label: 'Jobs in Noida', city: 'Noida' },
];

interface JobsMegaMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const JobsMegaMenu: React.FC<JobsMegaMenuProps> = ({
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

  const handleCategoryClick = (search: string) => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/jobs?search=${encodeURIComponent(search)}`);
  };

  const handleLocationClick = (city: string) => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate(`/jobs?location=${encodeURIComponent(city)}`);
  };

  const handleViewAllJobs = () => {
    onClose();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate('/jobs');
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Jobs menu"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="absolute left-0 sm:-left-12 lg:-left-20 top-full mt-2 before:absolute before:-top-3 before:left-0 before:right-0 before:h-3 before:content-[''] w-[540px] sm:w-[580px] max-w-[94vw] bg-white rounded-2xl border border-slate-100 shadow-[0_20px_50px_rgba(15,23,42,0.14)] p-6 z-50 animate-in fade-in slide-in-from-top-1 duration-150"
    >
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-6 sm:gap-0">
          {/* Column 1: Popular Categories (clean bold heading) */}
          <div className="sm:pr-6 lg:pr-7">
            <h3 className="text-[14px] sm:text-[14.5px] font-bold text-[#0B1437] tracking-tight mb-3 select-none">
              Popular Categories
            </h3>
            <div className="space-y-0.5">
              {POPULAR_CATEGORIES.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => handleCategoryClick(cat.search)}
                  className="w-full flex items-center px-2.5 py-1.5 rounded-lg text-left text-[13.5px] font-medium text-slate-700 hover:text-[#FF5314] hover:bg-orange-50/70 transition-colors cursor-pointer"
                >
                  <span className="truncate">{cat.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Vertical divider line in between the two columns */}
          <div className="hidden sm:block w-px bg-slate-200/90 my-0.5 self-stretch" aria-hidden="true" />

          {/* Column 2: Jobs by Location (clean bold heading) */}
          <div className="sm:pl-6 lg:pl-7">
            <h3 className="text-[14px] sm:text-[14.5px] font-bold text-[#0B1437] tracking-tight mb-3 select-none">
              Jobs by Location
            </h3>
            <div className="space-y-0.5">
              {JOBS_BY_LOCATION.map((loc) => (
                <button
                  key={loc.label}
                  type="button"
                  onClick={() => handleLocationClick(loc.city)}
                  className="w-full flex items-center px-2.5 py-1.5 rounded-lg text-left text-[13.5px] font-medium text-slate-700 hover:text-[#FF5314] hover:bg-orange-50/70 transition-colors cursor-pointer"
                >
                  <span className="truncate">{loc.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer bottom bar */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-500 font-normal">
            Looking for something specific?
          </span>
          <button
            type="button"
            onClick={handleViewAllJobs}
            className="text-[13px] font-semibold text-[#FF5314] hover:text-[#E0440A] cursor-pointer transition-colors"
          >
            Explore All Jobs →
          </button>
        </div>
      </div>
  );
};
