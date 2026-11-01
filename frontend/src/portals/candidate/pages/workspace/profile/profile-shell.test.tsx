// ============================================================
// Candidate Profile page shell: Switch semantics, completeness
// suggestions mapping, completeness ring + popover, SectionTabs.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Switch } from '../../../components/Switch';
import { AvatarCompletenessRing } from './AvatarCompletenessRing';
import { calculateProfileCompleteness } from './profileCompleteness';
import { SectionTabs } from './SectionTabs';
import { getCompletenessSuggestions } from './profileSections';
import { CandidateFullProfile } from '../../../lib/types';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const profileWithBreakdown = {
  completionScore: 82,
  completionBreakdown: {
    about: { score: 10, max: 10, complete: true, pending: [], hint: '+10% About' },
    socialLinks: { score: 0, max: 5, complete: false, pending: ['Add LinkedIn or GitHub link (+5%)'], hint: '+5% Social links' },
    resume: { score: 0, max: 15, complete: false, pending: [], hint: '+15% Resume' },
    basicDetails: {
      score: 7,
      max: 15,
      complete: false,
      pending: ['Verify your email address (+4%)', 'Add valid 10-digit mobile number (+4%)'],
      hint: '+15% Basic info',
    },
    photo: { score: 0, max: 5, complete: false, pending: ['Upload a professional profile photo'], hint: '+5% Profile photo' },
  },
} as unknown as CandidateFullProfile;

function ringElement(profile: CandidateFullProfile, onOpenSection: (key: any) => void) {
  return (
    <AvatarCompletenessRing completeness={calculateProfileCompleteness(profile)} onOpenSection={onOpenSection}>
      <span>AV</span>
    </AvatarCompletenessRing>
  );
}
const renderRing = (profile: CandidateFullProfile, onOpenSection: (key: any) => void) =>
  render(ringElement(profile, onOpenSection));

describe('Switch', () => {
  it('exposes switch semantics and toggles', () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} label="Visible to recruiters" />);
    const sw = screen.getByRole('switch', { name: 'Visible to recruiters' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('does not fire when disabled', () => {
    const onChange = vi.fn();
    render(<Switch checked onChange={onChange} label="Toggle" disabled />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('getCompletenessSuggestions', () => {
  it('lists only incomplete entries, routed per item, unfixable ones last', () => {
    const items = getCompletenessSuggestions(profileWithBreakdown);
    expect(items).toEqual([
      { id: 'socialLinks-0', label: 'Add LinkedIn or GitHub link (+5%)', section: 'links' },
      { id: 'resume-0', label: '+15% Resume', section: 'resume' },
      { id: 'basicDetails-1', label: 'Add valid 10-digit mobile number (+4%)', section: 'personalDetails' },
      { id: 'photo-0', label: 'Upload a professional profile photo', section: 'photo' },
      {
        id: 'basicDetails-0',
        label: 'Verify your email address (+4%)',
        section: null,
        note: 'Email verification is coming soon.',
      },
    ]);
  });

  it('renders unfixable suggestions as plain text', () => {
    renderRing(profileWithBreakdown, vi.fn());
    fireEvent.click(screen.getByRole('button', { name: /show missing items/i }));
    expect(screen.queryByRole('button', { name: /verify your email/i })).toBeNull();
    expect(screen.getByText(/email verification is coming soon/i)).toBeTruthy();
  });
});

describe('calculateProfileCompleteness', () => {
  it('sums the server breakdown and lists what is missing', () => {
    const result = calculateProfileCompleteness(profileWithBreakdown);
    // 10 + 0 + 0 + 7 + 0 from the breakdown above
    expect(result.percent).toBe(17);
    expect(result.isComplete).toBe(false);
    expect(result.missing.map((m) => m.id)).toContain('photo-0');
  });

  it('falls back to completionScore when there is no breakdown, and handles no profile', () => {
    expect(calculateProfileCompleteness({ completionScore: 64 } as unknown as CandidateFullProfile).percent).toBe(64);
    expect(calculateProfileCompleteness(null).percent).toBe(0);
  });
});

describe('AvatarCompletenessRing', () => {
  it('labels the ring with the percentage and opens the matching section from the popover', () => {
    const onOpenSection = vi.fn();
    renderRing(profileWithBreakdown, onOpenSection);

    const ring = screen.getByRole('progressbar', { name: 'Profile 17% complete' });
    expect(ring.getAttribute('aria-valuenow')).toBe('17');

    const badge = screen.getByRole('button', { name: /profile 17% complete. show missing items/i });
    fireEvent.click(badge);
    expect(badge.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /add linkedin or github link/i }));
    expect(onOpenSection).toHaveBeenCalledWith('links');
  });

  it('goes up and down with the profile data', () => {
    const { rerender } = renderRing(profileWithBreakdown, vi.fn());
    const withPhoto = {
      ...profileWithBreakdown,
      completionBreakdown: {
        ...profileWithBreakdown.completionBreakdown,
        photo: { score: 5, max: 5, complete: true, pending: [], hint: '+5% Profile photo' },
      },
    } as CandidateFullProfile;
    rerender(ringElement(withPhoto, vi.fn()));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('22');

    rerender(ringElement(profileWithBreakdown, vi.fn()));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('17');
  });

  it('closes on Escape and returns focus to the badge', () => {
    renderRing(profileWithBreakdown, vi.fn());
    const badge = screen.getByRole('button', { name: /show missing items/i });
    fireEvent.click(badge);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(badge.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(badge);
  });
});

describe('SectionTabs', () => {
  it('marks the active tab and reports selection', () => {
    const onSelect = vi.fn();
    render(<SectionTabs activeKey="experience" onSelect={onSelect} />);

    expect(screen.getByRole('button', { name: 'Experience' }).getAttribute('aria-current')).toBe('location');
    expect(screen.getByRole('button', { name: 'About' }).getAttribute('aria-current')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
    expect(onSelect).toHaveBeenCalledWith('projects');
  });
});
