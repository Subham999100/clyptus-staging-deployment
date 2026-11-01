// ============================================================
// Candidate Dashboard base UI: buttons, pills, progress ring, company
// logo fallback and the local-asset placeholder.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DashButton, TextLink } from './DashButton';
import { SectionHeader } from './DashCard';
import { MatchPill, StatusPill } from './Pills';
import { ProgressRing } from './ProgressRing';
import { CompanyLogo } from './CompanyLogo';
import { DashboardImage } from './DashboardImage';

afterEach(cleanup);

const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('DashButton', () => {
  it('renders a router link with a decorative arrow when given `to`', () => {
    inRouter(<DashButton to="/jobs">Search Jobs</DashButton>);
    const link = screen.getByRole('link', { name: 'Search Jobs' });
    expect(link.getAttribute('href')).toBe('/jobs');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders a type="button" by default and forwards clicks', () => {
    const onClick = vi.fn();
    inRouter(
      <DashButton variant="secondary" onClick={onClick}>
        View Job
      </DashButton>,
    );
    const button = screen.getByRole('button', { name: 'View Job' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('TextLink and SectionHeader render the "View All" link', () => {
    inRouter(<SectionHeader id="jobs-h" title="Recommended Jobs for You" action={{ label: 'View All Jobs', to: '/jobs' }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Recommended Jobs for You' }).id).toBe('jobs-h');
    expect(screen.getByRole('link', { name: 'View All Jobs' }).getAttribute('href')).toBe('/jobs');
    cleanup();
    inRouter(<TextLink to="/candidate/applications/1" aria-label="View Software Engineer application">View</TextLink>);
    expect(screen.getByRole('link', { name: 'View Software Engineer application' })).toBeTruthy();
  });
});

describe('Pills', () => {
  it('maps application stages to the dashboard wording and colours', () => {
    render(
      <>
        <StatusPill status="APPLIED" />
        <StatusPill status="SCREENING" />
        <StatusPill status="SHORTLISTED" />
        <StatusPill status="REJECTED" />
        <StatusPill status="INTERVIEW" />
      </>,
    );
    expect(screen.getByText('Applied').className).toContain('text-info');
    expect(screen.getByText('Under Review').className).toContain('text-amber');
    expect(screen.getByText('Shortlisted').className).toContain('text-success');
    expect(screen.getByText('Rejected').className).toContain('text-red');
    expect(screen.getByText('Interview').className).toContain('text-violet');
  });

  it('falls back to the raw status and clamps match scores', () => {
    render(
      <>
        <StatusPill status="ON_HOLD" />
        <MatchPill score={95.4} />
        <MatchPill score={140} />
      </>,
    );
    expect(screen.getByText('ON_HOLD')).toBeTruthy();
    expect(screen.getByText('95% Match')).toBeTruthy();
    expect(screen.getByText('100% Match')).toBeTruthy();
  });
});

describe('ProgressRing', () => {
  it('exposes the value and a "Profile N% complete" label', () => {
    render(<ProgressRing value={92} />);
    const ring = screen.getByRole('progressbar', { name: 'Profile 92% complete' });
    expect(ring.getAttribute('aria-valuenow')).toBe('92');
    expect(screen.getByText('92%')).toBeTruthy();
  });

  it('clamps out-of-range values', () => {
    render(<ProgressRing value={-5} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });
});

describe('CompanyLogo', () => {
  it('shows the logo image when a URL is given', () => {
    render(<CompanyLogo name="Google" logoUrl="https://cdn.example.com/google.png" />);
    expect(screen.getByRole('img', { name: 'Google logo' })).toBeTruthy();
  });

  it('falls back to the initial when there is no URL or the image fails', () => {
    const { container, rerender } = render(<CompanyLogo name="microsoft" logoUrl="" />);
    expect(container.textContent).toBe('M');

    rerender(<CompanyLogo name="Amazon" logoUrl="https://cdn.example.com/broken.png" />);
    fireEvent.error(screen.getByRole('img'));
    expect(container.textContent).toBe('A');
  });
});

describe('DashboardImage', () => {
  it('shows a neutral placeholder until the asset file exists', () => {
    const { container } = render(<DashboardImage fileName="does-not-exist.png" alt="Illustration" className="w-20 h-20" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('[data-placeholder="does-not-exist.png"]')).toBeTruthy();
  });
});
