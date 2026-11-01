import React, { useState, useEffect, useRef, useContext } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, ChevronDown, User, LogOut } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import { useCandidateAuth } from '@/portals/candidate/lib/session';

import clyptusLogoImg from '@/assets/clyptuslogo1.png';
import {
  JobsMegaMenu,
  POPULAR_CATEGORIES,
  JOBS_BY_LOCATION,
} from '@/features/landing/components/shared/JobsMegaMenu';
import {
  CompaniesMegaMenu,
  POPULAR_COMPANIES,
  COMPANIES_BY_INDUSTRY,
} from '@/features/landing/components/shared/CompaniesMegaMenu';

interface NavbarProps {
  onOpenSignInModal?: (title?: string) => void;
  onOpenComingSoonModal?: (featureName?: string) => void;
  onFocusSearch?: () => void;
  className?: string;
}

const BrandLogo: React.FC = () => {
  const location = useLocation();

  const handleLogoClick = (e: React.MouseEvent) => {
    if (location.pathname === '/' || window.location.pathname === '/') {
      e.preventDefault();
      window.location.reload();
    }
  };

  return (
    <Link
      to="/"
      onClick={handleLogoClick}
      className="inline-flex items-center select-none text-decoration-none cursor-pointer"
      aria-label="Clyptus Home"
    >
      <img
        src={clyptusLogoImg}
        alt="Clyptus Software Solutions"
        className="h-[36px] sm:h-[42px] w-auto object-contain shrink-0"
      />
    </Link>
  );
};

const DefaultDesktopActions: React.FC = () => (
  <div className="flex items-center gap-3">
    <Link
      to="/login"
      className="px-6 h-[42px] inline-flex items-center rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-[#0F172A] font-semibold text-[14px] transition-all text-decoration-none"
    >
      Sign In
    </Link>
    <Link
      to="/register"
      className="px-6 h-[42px] inline-flex items-center rounded-xl bg-gradient-to-r from-[#FF6A2B] to-[#FF4E12] hover:from-[#F05514] hover:to-[#E04D0D] text-white font-semibold text-[14px] shadow-[0_3px_10px_rgba(250,90,22,0.28)] hover:shadow-[0_5px_14px_rgba(250,90,22,0.35)] transition-all text-decoration-none"
    >
      Register
    </Link>
  </div>
);

const CandidateAuthDesktopActions: React.FC = () => {
  const { user, isAuthenticated, logout } = useCandidateAuth();

  if (isAuthenticated && user) {
    return (
      <div className="flex items-center gap-3">
        <Link
          to="/candidate/dashboard"
          className="px-4 h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-[#0F172A] font-semibold text-[14px] transition-all text-decoration-none"
        >
          <User className="w-4 h-4 text-[#FF5314]" />
          <span>{user.firstName || 'Dashboard'}</span>
        </Link>
        <button
          type="button"
          onClick={() => logout?.()}
          className="px-3.5 h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 text-sm font-medium transition-all cursor-pointer"
          title="Sign out"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden lg:inline">Logout</span>
        </button>
      </div>
    );
  }

  return <DefaultDesktopActions />;
};

const DefaultMobileActions: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="border-t border-slate-100 pt-3 flex flex-col gap-2">
    <Link
      to="/login"
      onClick={onClose}
      className="w-full text-center py-2.5 text-sm font-semibold text-[#0F172A] border border-slate-200 rounded-xl text-decoration-none hover:bg-slate-50"
    >
      Sign In
    </Link>
    <Link
      to="/register"
      onClick={onClose}
      className="w-full text-center py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#FF6422] to-[#FA5A16] rounded-xl text-decoration-none shadow-xs"
    >
      Register
    </Link>
  </div>
);

const CandidateAuthMobileActions: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, isAuthenticated, logout } = useCandidateAuth();

  if (isAuthenticated && user) {
    return (
      <div className="border-t border-slate-100 pt-3 flex flex-col gap-2">
        <Link
          to="/candidate/dashboard"
          onClick={onClose}
          className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-[#0F172A] border border-slate-200 rounded-xl text-decoration-none hover:bg-slate-50"
        >
          <User className="w-4 h-4 text-[#FF5314]" />
          <span>Dashboard ({user.firstName || 'Candidate'})</span>
        </Link>
        <button
          type="button"
          onClick={() => {
            onClose();
            logout?.();
          }}
          className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-red-600 border border-red-200 bg-red-50/50 rounded-xl cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>
    );
  }

  return <DefaultMobileActions onClose={onClose} />;
};

export const Navbar: React.FC<NavbarProps> = ({
  onOpenSignInModal,
  onOpenComingSoonModal,
  onFocusSearch,
  className = '',
}) => {
  const hasQueryClient = !!useContext(QueryClientContext);
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [jobsMenuOpen, setJobsMenuOpen] = useState(false);
  const [companiesMenuOpen, setCompaniesMenuOpen] = useState(false);
  const [mobileJobsExpanded, setMobileJobsExpanded] = useState(false);
  const [mobileCompaniesExpanded, setMobileCompaniesExpanded] = useState(false);
  const closeJobsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const closeCompaniesTimerRef = useRef<NodeJS.Timeout | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const handleMouseEnterJobs = () => {
    if (closeJobsTimerRef.current) {
      clearTimeout(closeJobsTimerRef.current);
      closeJobsTimerRef.current = null;
    }
    if (closeCompaniesTimerRef.current) {
      clearTimeout(closeCompaniesTimerRef.current);
      closeCompaniesTimerRef.current = null;
    }
    setCompaniesMenuOpen(false);
    setJobsMenuOpen(true);
  };

  const handleMouseLeaveJobs = () => {
    closeJobsTimerRef.current = setTimeout(() => {
      setJobsMenuOpen(false);
    }, 180);
  };

  const handleMouseEnterCompanies = () => {
    if (closeJobsTimerRef.current) {
      clearTimeout(closeJobsTimerRef.current);
      closeJobsTimerRef.current = null;
    }
    if (closeCompaniesTimerRef.current) {
      clearTimeout(closeCompaniesTimerRef.current);
      closeCompaniesTimerRef.current = null;
    }
    setJobsMenuOpen(false);
    setCompaniesMenuOpen(true);
  };

  const handleMouseLeaveCompanies = () => {
    closeCompaniesTimerRef.current = setTimeout(() => {
      setCompaniesMenuOpen(false);
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (closeJobsTimerRef.current) clearTimeout(closeJobsTimerRef.current);
      if (closeCompaniesTimerRef.current) clearTimeout(closeCompaniesTimerRef.current);
    };
  }, []);

  // Close menus on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
    setJobsMenuOpen(false);
    setCompaniesMenuOpen(false);
  }, [location.pathname, location.search]);

  // Monitor scroll for shadow & blur
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 15);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <header
      className={`${
        className || 'relative z-40'
      } w-full pt-3 px-3 sm:px-6 lg:px-8 transition-all duration-200 bg-transparent`}
    >
      <div className="max-w-6xl mx-auto bg-white/95 backdrop-blur-md rounded-2xl border border-slate-100/80 shadow-[0_6px_28px_rgba(15,23,42,0.07)] px-4 sm:px-5 py-0">
        <div className="flex items-center justify-between h-[58px] sm:h-[62px]">
          {/* Brand Logo & Navigation Links */}
          <div className="flex items-center gap-8 lg:gap-14">
            <BrandLogo />

            {/* Desktop Navigation Links */}
            <nav className="hidden md:flex items-center gap-8 lg:gap-11" aria-label="Main Navigation">
              {/* Jobs with Mega Menu (Naukri-style hover, no arrow icon, underline when active) */}
              <div
                className="relative py-2"
                onMouseEnter={handleMouseEnterJobs}
                onMouseLeave={handleMouseLeaveJobs}
              >
                <button
                  type="button"
                  onClick={() => setJobsMenuOpen((prev) => !prev)}
                  className={`text-[15px] font-medium transition-colors py-1 relative cursor-pointer focus:outline-none select-none inline-flex items-center justify-center ${
                    jobsMenuOpen ? 'text-[#FF5314]' : 'text-[#1E293B] hover:text-[#FA5A16]'
                  }`}
                  aria-expanded={jobsMenuOpen}
                  aria-haspopup="true"
                >
                  Jobs
                  {jobsMenuOpen && (
                    <span className="absolute -bottom-1 left-0 right-0 h-[2.5px] bg-[#FF5314] rounded-full" />
                  )}
                </button>

                <JobsMegaMenu
                  isOpen={jobsMenuOpen}
                  onClose={() => setJobsMenuOpen(false)}
                  onMouseEnter={handleMouseEnterJobs}
                  onMouseLeave={handleMouseLeaveJobs}
                />
              </div>

              {/* Companies with Mega Menu (identical to Jobs with orange underline when active) */}
              <div
                className="relative py-2"
                onMouseEnter={handleMouseEnterCompanies}
                onMouseLeave={handleMouseLeaveCompanies}
              >
                <button
                  type="button"
                  onClick={() => setCompaniesMenuOpen((prev) => !prev)}
                  className={`text-[15px] font-medium transition-colors py-1 relative cursor-pointer focus:outline-none select-none inline-flex items-center justify-center ${
                    companiesMenuOpen ? 'text-[#FF5314]' : 'text-[#1E293B] hover:text-[#FA5A16]'
                  }`}
                  aria-expanded={companiesMenuOpen}
                  aria-haspopup="true"
                >
                  Companies
                  {companiesMenuOpen && (
                    <span className="absolute -bottom-1 left-0 right-0 h-[2.5px] bg-[#FF5314] rounded-full" />
                  )}
                </button>

                <CompaniesMegaMenu
                  isOpen={companiesMenuOpen}
                  onClose={() => setCompaniesMenuOpen(false)}
                  onMouseEnter={handleMouseEnterCompanies}
                  onMouseLeave={handleMouseLeaveCompanies}
                />
              </div>

              {/* Services */}
              <Link
                to="/#why-clyptus"
                onClick={(e) => {
                  const el = document.getElementById('why-clyptus') || document.getElementById('categories');
                  if (el && window.location.pathname === '/') {
                    e.preventDefault();
                    el.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="text-[15px] font-medium text-[#1E293B] hover:text-[#FA5A16] transition-colors py-1 relative text-decoration-none select-none"
              >
                Services
              </Link>
            </nav>
          </div>

          {/* Right Action CTAs */}
          <div className="hidden sm:flex items-center gap-3">
            {hasQueryClient ? <CandidateAuthDesktopActions /> : <DefaultDesktopActions />}
          </div>

          {/* Mobile Menu Button */}
          <div className="flex sm:hidden items-center gap-2">
            {location.pathname === '/register' ? (
              <Link
                to="/login"
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-[#0F172A] font-semibold text-xs text-decoration-none transition-colors"
              >
                Sign In
              </Link>
            ) : (
              <Link
                to="/register"
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#FF6422] to-[#FA5A16] text-white font-semibold text-xs text-decoration-none"
              >
                Register
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 text-[#1E293B] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Toggle mobile menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="sm:hidden border-t border-slate-100 pt-3 pb-2 space-y-2.5 animate-in fade-in slide-in-from-top-2 duration-150">
            {/* Mobile Jobs Section */}
            <div>
              <button
                type="button"
                onClick={() => setMobileJobsExpanded(!mobileJobsExpanded)}
                className="w-full flex items-center justify-between text-base font-medium text-[#334155] hover:text-[#FA5A16] py-1.5 text-decoration-none cursor-pointer"
              >
                <span>Jobs</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    mobileJobsExpanded ? 'rotate-180 text-[#FF5314]' : 'text-slate-400'
                  }`}
                />
              </button>

              {mobileJobsExpanded && (
                <div className="pl-3 pr-1 py-2 space-y-3 bg-slate-50/70 rounded-xl my-1 border border-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Popular Categories
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {POPULAR_CATEGORIES.map((cat) => (
                        <button
                          key={cat.name}
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(`/jobs?search=${encodeURIComponent(cat.search)}`);
                          }}
                          className="text-left text-xs text-slate-700 hover:text-[#FF5314] py-1 cursor-pointer"
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Jobs by Location
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {JOBS_BY_LOCATION.map((loc) => (
                        <button
                          key={loc.label}
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(`/jobs?location=${encodeURIComponent(loc.city)}`);
                          }}
                          className="text-left text-xs text-slate-700 hover:text-[#FF5314] py-1 cursor-pointer truncate"
                        >
                          {loc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-200">
                    <Link
                      to="/jobs"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-bold text-[#FF5314] hover:underline"
                    >
                      View All Jobs →
                    </Link>
                  </div>
                </div>
              )}
            </div>
            {/* Mobile Companies Section */}
            <div>
              <button
                type="button"
                onClick={() => setMobileCompaniesExpanded(!mobileCompaniesExpanded)}
                className="w-full flex items-center justify-between text-base font-medium text-[#334155] hover:text-[#FA5A16] py-1.5 text-decoration-none cursor-pointer"
              >
                <span>Companies</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    mobileCompaniesExpanded ? 'rotate-180 text-[#FF5314]' : 'text-slate-400'
                  }`}
                />
              </button>

              {mobileCompaniesExpanded && (
                <div className="pl-3 pr-1 py-2 space-y-3 bg-slate-50/70 rounded-xl my-1 border border-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Popular Companies
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {POPULAR_COMPANIES.map((item) => (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            if (!item.search || item.search.toLowerCase() === 'top companies') {
                              navigate('/companies');
                            } else {
                              navigate(`/companies?search=${encodeURIComponent(item.search)}`);
                            }
                          }}
                          className="text-left text-xs text-slate-700 hover:text-[#FF5314] py-1 cursor-pointer"
                        >
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Companies by Industry
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {COMPANIES_BY_INDUSTRY.map((item) => (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(`/companies?industry=${encodeURIComponent(item.search)}`);
                          }}
                          className="text-left text-xs text-slate-700 hover:text-[#FF5314] py-1 cursor-pointer truncate"
                        >
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigate('/companies');
                      }}
                      className="text-xs font-bold text-[#FF5314] hover:underline"
                    >
                      Explore All Companies →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Services Link */}
            <div>
              <Link
                to="/#why-clyptus"
                onClick={(e) => {
                  setMobileMenuOpen(false);
                  const el = document.getElementById('why-clyptus') || document.getElementById('categories');
                  if (el && window.location.pathname === '/') {
                    e.preventDefault();
                    el.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="block text-base font-medium text-[#334155] hover:text-[#FA5A16] py-1.5 text-decoration-none"
              >
                Services
              </Link>
            </div>

            {hasQueryClient ? (
              <CandidateAuthMobileActions onClose={() => setMobileMenuOpen(false)} />
            ) : (
              <DefaultMobileActions onClose={() => setMobileMenuOpen(false)} />
            )}
          </div>
        )}
      </div>
    </header>
  );
};