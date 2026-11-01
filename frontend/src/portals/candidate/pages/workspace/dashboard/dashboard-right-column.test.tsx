// ============================================================
// Candidate Dashboard right column: Profile Progress (same completeness
// source as the profile page), Quick Actions and AI Interview Practice.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProfileProgress } from './ProfileProgress';
import { QuickActions } from './QuickActions';
import { AIPracticeCard } from './AIPracticeCard';
import { getProfileProgress, progressMessage } from './profileChecklist';
import { calculateProfileCompleteness } from '../profile/profileCompleteness';
import { CandidateFullProfile, CompletionSectionScore } from '../../../lib/types';

type ProfileQuery = { data?: CandidateFullProfile; isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => void };
let profileQuery: ProfileQuery;
const refetch = vi.fn();

vi.mock('../../../lib/session', () => ({
  useCandidateProfile: () => profileQuery,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const entry = (score: number, max: number, pending: string[] = []): CompletionSectionScore => ({
  score,
  max,
  complete: score >= max,
  pending,
  hint: pending[0] ?? '',
});

/** Mirrors the backend weights: everything done except experience, job preferences and about. */
function profileWith(overrides: Record<string, CompletionSectionScore> = {}): CandidateFullProfile {
  return {
    id: 'p1',
    completionScore: 0,
    completionBreakdown: {
      basicDetails: entry(12, 12),
      photo: entry(5, 5),
      headline: entry(5, 5),
      about: entry(0, 5, ['Write a short summary about yourself']),
      education: entry(13, 13),
      experience: entry(0, 15, ['Add your work experience']),
      skills: entry(10, 10),
      resume: entry(10, 10),
      jobPreferences: entry(3, 5, ['Add a preferred job type or work mode']),
      ...overrides,
    },
  } as unknown as CandidateFullProfile;
}

const ready = (profile: CandidateFullProfile): ProfileQuery => ({ data: profile, isLoading: false, isError: false, isFetching: false, refetch });

describe('getProfileProgress', () => {
  it('uses the same percentage as the profile page and groups the breakdown into rows', () => {
    const profile = profileWith();
    const progress = getProfileProgress(profile);
    expect(progress.percent).toBe(calculateProfileCompleteness(profile).percent);
    expect(progress.percent).toBe(58);
    expect(progress.items.map((i) => [i.label, i.complete])).toEqual([
      ['Personal details', true],
      ['Work experience', false],
      ['Education', true],
      ['Skills', true],
      ['Resume', true],
      ['Job preferences', false],
      ['Complete profile summary', false],
    ]);
    expect(progress.items.find((i) => i.id === 'summary')?.href).toBe('/candidate/profile?section=about&edit=1');
    expect(progress.items.find((i) => i.id === 'experience')?.href).toBe('/candidate/profile?section=experience&edit=1');
    expect(progress.items.find((i) => i.id === 'skills')?.href).toBeNull();
    expect(progress.nextStepHref).toMatch(/^\/candidate\/profile\?section=\w+&edit=1$/);
  });

  it('gives no "Add now" link for items the profile page cannot fix yet (email verification)', () => {
    const progress = getProfileProgress(profileWith({ basicDetails: entry(9, 12, ['Verify your email address']) }));
    const personal = progress.items.find((i) => i.id === 'personal')!;
    expect(personal.complete).toBe(false);
    expect(personal.href).toBeNull();
  });

  it('skips rows the response has no data for', () => {
    const profile = { id: 'p1', completionScore: 40, completionBreakdown: { skills: entry(10, 10) } } as unknown as CandidateFullProfile;
    expect(getProfileProgress(profile).items.map((i) => i.id)).toEqual(['skills']);
  });

  it('picks the message by percentage', () => {
    expect(progressMessage(100).title).toBe('All done!');
    expect(progressMessage(92).title).toBe('Almost there!');
    expect(progressMessage(40).title).toBe("Let's build your profile");
  });
});

const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('ProfileProgress', () => {
  it('shows the ring with an accessible label and the checklist with Add now links', () => {
    profileQuery = ready(profileWith());
    inRouter(<ProfileProgress />);
    expect(screen.getByRole('progressbar', { name: 'Profile 58% complete' })).toBeTruthy();
    expect(screen.getByText("Let's build your profile")).toBeTruthy();

    const list = screen.getByRole('list', { name: 'Profile checklist' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    expect(within(list).getAllByText('(done)', { exact: false })).toHaveLength(4);
    const addSummary = within(list).getByRole('link', { name: 'Add now: Complete profile summary' });
    expect(addSummary.getAttribute('href')).toBe('/candidate/profile?section=about&edit=1');
    expect(within(list).getAllByRole('link', { name: /^Add now/ })).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'View Profile' }).getAttribute('href')).toBe('/candidate/profile');
  });

  it('shows a skeleton while loading and an error with Retry when the profile fails', () => {
    profileQuery = { isLoading: true, isError: false, isFetching: true, refetch };
    inRouter(<ProfileProgress />);
    expect(screen.getByText('Loading profile progress…')).toBeTruthy();
    cleanup();

    profileQuery = { isLoading: false, isError: true, isFetching: false, refetch };
    inRouter(<ProfileProgress />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your profile progress.");
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('QuickActions', () => {
  it('links each action to the right profile section', () => {
    profileQuery = ready(profileWith());
    inRouter(<QuickActions />);
    expect(screen.getByRole('link', { name: /Complete profile/ }).getAttribute('href')).toMatch(/section=\w+&edit=1$/);
    expect(screen.getByRole('link', { name: /Update job preferences/ }).getAttribute('href')).toBe(
      '/candidate/profile?section=jobPreferences&edit=1',
    );
    expect(screen.getByRole('link', { name: /Practice AI interview/ }).getAttribute('href')).toBe('/candidate/interview');
  });

  it('hides "Complete profile" when the profile is 100% complete', () => {
    profileQuery = ready(
      profileWith({
        about: entry(5, 5),
        experience: entry(15, 15),
        jobPreferences: entry(5, 5),
        projects: entry(5, 5),
        certifications: entry(3, 3),
        languages: entry(2, 2),
        socialLinks: entry(5, 5),
        video: entry(5, 5),
      }),
    );
    expect(getProfileProgress(profileQuery.data).percent).toBe(100);
    inRouter(<QuickActions />);
    expect(screen.queryByRole('link', { name: /Complete profile/ })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});

describe('AIPracticeCard', () => {
  it('shows the New badge, a placeholder illustration and Start Practice', () => {
    const { container } = inRouter(<AIPracticeCard />);
    expect(screen.getByRole('heading', { level: 2, name: 'AI Interview Practice' })).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
    expect(container.querySelector('[data-placeholder="ai-practice.png"]')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start Practice' }).getAttribute('href')).toBe('/candidate/interview');
  });
});
