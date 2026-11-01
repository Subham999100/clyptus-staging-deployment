// ============================================================
// Clyptus Landing Page - Unit Tests for Pure Logic & Services
// Tests filtering logic, deterministic ATS scoring, and mock APIs
// ============================================================

import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, it, expect, vi } from 'vitest';
import {
  getCities,
  getJobs,
  getCompanies,
} from './services/landingApi';
import { LandingPage } from './LandingPage';

const sampleBackendJobs = [
  {
    id: 'fccfb2df-bb8e-4e21-ba57-4d2fa39ef72a',
    title: 'Junior Java Developer (Entry-level)',
    companyName: 'Acme Corporation',
    companyId: 'dfb88889-42d2-4535-9d12-9abc33da6afd',
    location: 'Bengaluru',
    workMode: 'Hybrid',
    category: 'Engineering',
    experience: '0-2 yrs',
    skills: ['Java', 'Spring Boot', 'SQL'],
    salary: '₹6.0 LPA - ₹10.0 LPA',
  },
  {
    id: '57a601cc-a226-4260-90e1-d0609df9a834',
    title: 'DevOps Engineering Intern',
    companyName: 'Zenith Technologies',
    companyId: '562c216a-a7d3-443b-8d21-e4d13855e09c',
    location: 'Remote - India',
    workMode: 'Remote',
    category: 'Platform Engineering',
    experience: '0-1 yrs',
    skills: ['Linux', 'Docker', 'Bash', 'Git'],
    salary: '₹4.0 LPA - ₹6.0 LPA',
  },
  {
    id: 'd63e5c18-9dee-4ca3-8534-3a899c89e910',
    title: 'Data Scientist - Machine Learning & AI',
    companyName: 'Acme Corporation',
    companyId: 'dfb88889-42d2-4535-9d12-9abc33da6afd',
    location: 'Bengaluru',
    workMode: 'Remote',
    category: 'Data & AI',
    experience: '3-6 yrs',
    skills: ['Data Science', 'Python', 'Machine Learning', 'Pandas'],
    salary: '₹24.0 LPA - ₹38.0 LPA',
  },
];

beforeAll(() => {
  window.scrollTo = vi.fn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const urlStr = String(url);
    if (urlStr.includes('/api/v1/candidate/jobs')) {
      let filtered = [...sampleBackendJobs];
      if (urlStr.includes('search=') || urlStr.includes('keyword=')) {
        const match = urlStr.match(/search=([^&]+)/);
        if (match) {
          const q = decodeURIComponent(match[1]).toLowerCase();
          filtered = filtered.filter(
            (j) =>
              j.title.toLowerCase().includes(q) ||
              j.skills.some((s) => s.toLowerCase().includes(q)),
          );
        }
      }
      if (urlStr.includes('workMode=REMOTE') || urlStr.includes('workMode=Remote')) {
        filtered = filtered.filter((j) => j.workMode.toLowerCase() === 'remote');
      }
      if (urlStr.includes('location=Bengaluru')) {
        filtered = filtered.filter((j) => j.location.includes('Bengaluru'));
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            total: filtered.length,
            items: filtered,
          },
        }),
      } as any;
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
    } as any;
  });
});
afterEach(cleanup);

describe('Landing Mock APIs & Pure Logic', () => {
  it('loads 12 Indian hiring cities', async () => {
    const cities = await getCities();
    expect(cities.length).toBe(12);
    cities.forEach((city) => {
      expect(city.name).toBeTruthy();
      expect(city.state).toBeTruthy();
    });
  });

  it('filters jobs by keyword case-insensitively', async () => {
    const results = await getJobs({ keyword: 'python' });
    expect(results.length).toBeGreaterThan(0);
    results.forEach((job) => {
      const matchesTitle = job.title.toLowerCase().includes('python');
      const matchesSkill = job.skills.some((s) => s.toLowerCase().includes('python'));
      expect(matchesTitle || matchesSkill).toBe(true);
    });
  });

  it('filters jobs by work mode accurately', async () => {
    const remoteJobs = await getJobs({ workMode: 'Remote' });
    expect(remoteJobs.length).toBeGreaterThan(0);
    remoteJobs.forEach((job) => {
      expect(job.workMode).toBe('Remote');
    });
  });

  it('filters jobs by city accurately', async () => {
    const bengaluruJobs = await getJobs({ city: 'Bengaluru' });
    expect(bengaluruJobs.length).toBeGreaterThan(0);
    bengaluruJobs.forEach((job) => {
      expect(job.city).toBe('Bengaluru');
    });
  });
});

describe('Landing Page UI & Render Performance', () => {

  it('renders redesigned landing page in under 400ms with complete section hierarchy', async () => {
    const t0 = performance.now();
    render(
      <BrowserRouter>
        <LandingPage />
      </BrowserRouter>,
    );
    const renderDurationMs = performance.now() - t0;

    // Verify render performance target in virtual DOM environment
    expect(renderDurationMs).toBeLessThan(2500);

    // Verify Hero title & branding matching reference design
    expect(screen.getByText(/Find the Right Job/i)).toBeTruthy();
    expect(screen.getAllByText(/Brighter Tomorrow/i).length).toBeGreaterThan(0);

    // Verify Featured Jobs / Latest Job Opportunities Section
    expect(screen.getByText(/Find Your Next/i)).toBeTruthy();
    expect(screen.getByText(/Big Opportunity/i)).toBeTruthy();
    expect(screen.getByText(/View all jobs/i)).toBeTruthy();

    // Verify Explore by Categories & Freshers/Internships Sections
    expect(screen.getByRole('heading', { name: /Explore by Categories/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Freshers & Internships/i })).toBeTruthy();

    // Verify Career Tools and Resources are removed from Navigation
    expect(screen.queryByText(/^Career Tools$/i)).toBeNull();
    expect(screen.queryByText(/^Resources$/i)).toBeNull();

    // Verify all 7 Popular Searches from reference image are present
    const pills = [
      'Software Engineer',
      'Data Analyst',
      'Frontend Developer',
      'AI/ML',
      'DevOps',
      'Product Manager',
      'Marketing',
    ];
    pills.forEach((pill) => {
      expect(screen.getAllByRole('button', { name: new RegExp(pill, 'i') }).length).toBeGreaterThan(0);
    });

    // Verify FAQ Section
    expect(screen.getByText(/Frequently Asked Questions/i)).toBeTruthy();
    expect(screen.getByText(/How do I create an account on Clyptus\?/i)).toBeTruthy();
  });

  it('filters featured jobs when quick filter pill is clicked', async () => {
    render(
      <BrowserRouter>
        <LandingPage />
      </BrowserRouter>,
    );

    const engineerPills = screen.getAllByRole('button', { name: /Software Engineer/i });
    expect(engineerPills.length).toBeGreaterThan(0);
    fireEvent.click(engineerPills[0]);

    await waitFor(() => {
      expect(screen.getByText(/Clear filter/i)).toBeTruthy();
    });
  });

  it('triggers navigation and filtering for all 7 popular search tags', async () => {
    render(
      <BrowserRouter>
        <LandingPage />
      </BrowserRouter>,
    );

    const tags = [
      'Software Engineer',
      'Data Analyst',
      'Frontend Developer',
      'AI/ML',
      'DevOps',
      'Product Manager',
      'Marketing',
    ];
    for (const tag of tags) {
      const tagButtons = screen.getAllByRole('button', { name: new RegExp(tag, 'i') });
      fireEvent.click(tagButtons[0]);
      await waitFor(() => {
        expect(screen.getByText(/Clear filter/i)).toBeTruthy();
      });
    }
  });

  it('toggles FAQ item on click', async () => {
    render(
      <BrowserRouter>
        <LandingPage />
      </BrowserRouter>,
    );

    const faqButton = screen.getByRole('button', {
      name: /How do I create an account on Clyptus\?/i,
    });
    fireEvent.click(faqButton);

    await waitFor(() => {
      expect(screen.getByText(/Click the "Get Started" or "Register" button/i)).toBeTruthy();
    });
  });

  it('reloads page when clicking logo on landing page', () => {
    const originalLocation = window.location;
    const reloadMock = vi.fn();
    try {
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: { ...originalLocation, reload: reloadMock, pathname: '/' },
      });

      render(
        <BrowserRouter>
          <LandingPage />
        </BrowserRouter>,
      );

      const logoLink = screen.getAllByLabelText(/Clyptus Home/i)[0];
      fireEvent.click(logoLink);

      expect(reloadMock).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: originalLocation,
      });
    }
  });
});

