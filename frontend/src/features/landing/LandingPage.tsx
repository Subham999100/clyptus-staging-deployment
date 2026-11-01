// ============================================================
// Clyptus Landing Page - Main Container
// Production-grade recruitment platform landing page inspired by Naukri & foundit.
// Scoped under .landing-root. Clean hierarchy, high scannability, sub-400ms speed.
// ============================================================

import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import './styles/landing.css';
import { Navbar } from './components/sections/Navbar';
import { Hero } from './components/sections/Hero';
import { CategoriesSection } from './components/sections/CategoriesSection';
import { WhyClyptusSection } from './components/sections/WhyClyptusSection';
import { FreshersInternshipsSection } from './components/sections/FreshersInternshipsSection';
import { JobsSection } from './components/sections/JobsSection';
import { NewsletterSection } from './components/sections/NewsletterSection';
import { FaqSection } from './components/sections/FaqSection';
import { Footer } from './components/sections/Footer';
import { SignInPromptModal } from './components/shared/SignInPromptModal';
import { ComingSoonModal } from './components/shared/ComingSoonModal';

import {
  getCities,
  getJobs,
  getFaqs,
  getLiveHeroStats,
} from './services/landingApi';
import {
  STATIC_INDIAN_CITIES,
  STATIC_PLATFORM_FAQS,
} from './data/staticContent';
import {
  City,
  Job,
  FaqItem,
  JobFilters,
  HeroBackendStats,
} from './types';

export const LandingPage: React.FC = () => {
  // Live backend data state initialized cleanly with real loading lifecycle
  const [cities, setCities] = useState<City[]>(STATIC_INDIAN_CITIES);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [filteredJobs, setFilteredJobs] = useState<Job[]>([]);
  const [isLoadingJobs, setIsLoadingJobs] = useState<boolean>(true);
  const [faqs, setFaqs] = useState<FaqItem[]>(STATIC_PLATFORM_FAQS);
  const [heroStats, setHeroStats] = useState<HeroBackendStats>({
    activeJobs: '—',
    activeJobsRaw: 0,
    companies: '—',
    companiesRaw: 0,
    users: '—',
  });

  // Search & filter state
  const [activeFilterSummary, setActiveFilterSummary] = useState<string>('');
  const [activeFilterTag, setActiveFilterTag] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();

  // Scroll to hash target on navigation (e.g. #newsletter, #job-alerts, #why-clyptus)
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth' });
          if (id === 'newsletter' || id === 'job-alerts') {
            const input = el.querySelector<HTMLInputElement>('input[type="email"]');
            if (input) input.focus();
          }
        }, 150);
      }
    }
  }, [location.hash]);

  // Modals state
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInModalTitle, setSignInModalTitle] = useState('Create a free profile to continue');
  const [comingSoonModalOpen, setComingSoonModalOpen] = useState(false);
  const [comingSoonFeatureName, setComingSoonFeatureName] = useState('This feature');

  // Asynchronously synchronize live jobs and metrics in the background
  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const [c, j, f, hs] = await Promise.all([
          getCities(),
          getJobs(),
          getFaqs(),
          getLiveHeroStats(),
        ]);

        if (mounted) {
          if (c && c.length) setCities(c);
          setJobs(j || []);
          setFilteredJobs(j || []);
          setIsLoadingJobs(false);
          if (f && f.length) setFaqs(f);
          if (hs) setHeroStats(hs);
        }
      } catch (err) {
        if (mounted) {
          setIsLoadingJobs(false);
        }
      }
    }

    void loadData();
    return () => {
      mounted = false;
    };
  }, []);

  const handleHeroSearch = async (keyword: string, location: string, workMode?: string) => {
    const filters: JobFilters = {};
    if (keyword.trim()) filters.keyword = keyword.trim();
    if (location.trim()) filters.city = location.trim();
    if (workMode && workMode.trim()) filters.workMode = workMode.trim();

    setIsLoadingJobs(true);
    const results = await getJobs(filters);
    setFilteredJobs(results);
    setIsLoadingJobs(false);

    const parts = [];
    if (keyword.trim()) parts.push(`"${keyword.trim()}"`);
    if (location.trim()) parts.push(`in ${location.trim()}`);
    if (workMode && workMode.trim()) parts.push(`(${workMode.trim()})`);

    setActiveFilterSummary(parts.join(' '));
  };

  const handleSelectTag = async (tag: string) => {
    setActiveFilterTag(tag);
    const tagLower = tag.toLowerCase();
    let filters: JobFilters = {};

    if (tagLower === 'remote') {
      filters = { workMode: 'Remote' };
      setActiveFilterSummary('Remote');
    } else if (tagLower === 'full-time') {
      filters = { keyword: 'Full-time' };
      setActiveFilterSummary('Full-time');
    } else if (tagLower === 'entry-level') {
      filters = { keyword: 'Entry-level' };
      setActiveFilterSummary('Entry-level');
    } else {
      filters = { keyword: tag };
      setActiveFilterSummary(`"${tag}"`);
    }

    setIsLoadingJobs(true);
    const results = await getJobs(filters);
    setFilteredJobs(results);
    setIsLoadingJobs(false);
  };

  const handleClearFilter = () => {
    setFilteredJobs(jobs);
    setActiveFilterSummary('');
    setActiveFilterTag('');
  };

  const handleFocusSearch = () => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
    const elem = document.getElementById('hero-search');
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenSignInModal = (title?: string) => {
    if (title) setSignInModalTitle(title);
    setSignInModalOpen(true);
  };

  const handleOpenComingSoonModal = (featureName?: string) => {
    if (featureName) setComingSoonFeatureName(featureName);
    setComingSoonModalOpen(true);
  };

  const availableCityNames = cities.map((c) => c.name);

  return (
    <div className="landing-root min-h-screen flex flex-col bg-white">
      {/* Unified Header & Hero Canvas: Full-viewport hero matching reference image so only hero section is visible on load */}
      <div className="relative w-full overflow-x-hidden bg-gradient-to-b from-[#F5FAFF] via-[#FFFFFF] to-[#FFFFFF] min-h-screen flex flex-col justify-between">
        {/* Continuous Soft Pastel Background Washes matching reference image */}
        <div
          className="absolute top-0 left-0 w-[55%] h-full pointer-events-none z-0"
          style={{
            background:
              'radial-gradient(ellipse at 8% 22%, rgba(200, 235, 255, 0.85) 0%, rgba(220, 240, 253, 0.5) 45%, transparent 75%)',
          }}
          aria-hidden="true"
        />
        <div
          className="absolute top-0 right-0 w-[55%] h-full pointer-events-none z-0"
          style={{
            background:
              'radial-gradient(ellipse at 92% 26%, rgba(254, 215, 170, 0.75) 0%, rgba(254, 243, 199, 0.4) 45%, transparent 75%)',
          }}
          aria-hidden="true"
        />

        {/* 1. Sticky Navigation Header */}
        <Navbar
          onOpenSignInModal={handleOpenSignInModal}
          onOpenComingSoonModal={handleOpenComingSoonModal}
          onFocusSearch={handleFocusSearch}
        />

        {/* 2. Hero Section: Unified Recruitment Search + Student Widget */}
        <Hero
          onSearch={handleHeroSearch}
          availableCities={availableCityNames.length ? availableCityNames : undefined}
          activeFilter={activeFilterTag}
          onSelectTag={handleSelectTag}
          searchInputRef={searchInputRef}
          heroStats={heroStats}
        />
      </div>

      {/* Main Content Sections */}
      <main className="flex-1 flex flex-col">
        {/* 3. Explore by Categories */}
        <CategoriesSection jobs={jobs} isLoading={isLoadingJobs} />

        {/* 4. Why Clyptus - One profile. Endless opportunities. */}
        <WhyClyptusSection />

        {/* 5. Freshers & Internships */}
        <FreshersInternshipsSection jobs={jobs} isLoading={isLoadingJobs} />

        {/* 6. Featured Jobs Carousel */}
        <JobsSection
          jobs={filteredJobs}
          isLoading={isLoadingJobs}
          onOpenSignInModal={handleOpenSignInModal}
          activeFilterSummary={activeFilterSummary}
          onClearFilter={handleClearFilter}
        />

        {/* 8. Trusted by Job Seekers & Growing Teams */}


        {/* 9. Newsletter & Alerts */}
        <NewsletterSection />

        {/* 10. Frequently Asked Questions */}
        <FaqSection faqs={faqs} />
      </main>

      {/* 11. Footer: Clean Light Footer Matching Reference Image */}
      <Footer onOpenComingSoonModal={handleOpenComingSoonModal} />

      {/* Shared Accessible Modals */}
      <SignInPromptModal
        isOpen={signInModalOpen}
        onClose={() => setSignInModalOpen(false)}
        title={signInModalTitle}
      />

      <ComingSoonModal
        isOpen={comingSoonModalOpen}
        onClose={() => setComingSoonModalOpen(false)}
        featureName={comingSoonFeatureName}
      />
    </div>
  );
};

export default LandingPage;
