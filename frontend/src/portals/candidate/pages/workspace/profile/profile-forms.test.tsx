// ============================================================
// Candidate Profile edit forms: validation rules and the exact
// payloads sent to PATCH /candidate/profile.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ExperienceSection } from './sections/ExperienceSection';
import { JobPreferencesSection } from './sections/JobPreferencesSection';
import { LinksSection } from './sections/LinksSection';
import { LanguagesSection } from './sections/LanguagesSection';
import { SkillsSection } from './sections/SkillsSection';
import { ProjectsSection } from './sections/ProjectsSection';
import { CandidateFullProfile } from '../../../lib/types';
import * as candidateApiModule from '../../../lib/api';

vi.mock('../../../lib/api', () => ({
  candidateApi: { updateProfile: vi.fn() },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

vi.mock('@/portals/org/ui/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const updateProfile = () => vi.mocked(candidateApiModule.candidateApi.updateProfile);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const profile = (overrides: Partial<CandidateFullProfile> = {}) =>
  ({ id: 'p1', skills: [], education: [], experience: [], ...overrides }) as unknown as CandidateFullProfile;

const save = () => fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
const dialog = () => screen.getByRole('dialog');

describe('ExperienceSection form', () => {
  const openAdd = () => fireEvent.click(screen.getAllByRole('button', { name: 'Add experience' })[0]);
  const fill = (label: RegExp, value: string, index = 0) =>
    fireEvent.change(within(dialog()).getAllByLabelText(label)[index], { target: { value } });

  it('rejects an end date before the start date', async () => {
    renderWithClient(<ExperienceSection profile={profile()} />);
    openAdd();
    fill(/job title/i, 'UX Designer');
    fill(/company/i, 'Zomato');
    fill(/^month$/i, '5', 0); // Jun
    fill(/^year$/i, '2022', 0);
    fill(/^month$/i, '0', 1); // Jan
    fill(/^year$/i, '2021', 1);
    save();

    expect(await screen.findByText(/end date must be after the start date/i)).toBeTruthy();
    expect(updateProfile()).not.toHaveBeenCalled();
  });

  it('saves a current role as "Present" (no end date) and keeps existing ids', async () => {
    updateProfile().mockResolvedValue({ id: 'p1' } as any);
    const existing = { id: 'exp_old', jobTitle: 'Intern', company: 'Acme', startDate: 'January 2020', endDate: 'June 2020' };
    renderWithClient(<ExperienceSection profile={profile({ experience: [existing] })} />);
    openAdd();
    fill(/job title/i, 'Product Designer');
    fill(/company/i, 'Google');
    fill(/^month$/i, '0', 0);
    fill(/^year$/i, '2023', 0);
    fireEvent.click(within(dialog()).getByLabelText(/i currently work here/i));
    save();

    await waitFor(() => expect(updateProfile()).toHaveBeenCalled());
    const sent = updateProfile().mock.calls[0][0].experience;
    expect(sent[0]).toEqual(
      expect.objectContaining({ jobTitle: 'Product Designer', startDate: 'January 2023', endDate: undefined, currentJob: true }),
    );
    expect(sent[1].id).toBe('exp_old');
  });
});

describe('JobPreferencesSection form', () => {
  const open = () => fireEvent.click(screen.getAllByRole('button', { name: /set preferences|edit job preferences/i })[0]);

  it('requires max salary ≥ min', async () => {
    renderWithClient(<JobPreferencesSection profile={profile({ preferredJobTypes: ['Full-time'], preferredWorkModes: ['Remote'] })} />);
    open();
    fireEvent.change(within(dialog()).getByLabelText(/minimum/i), { target: { value: '24' } });
    fireEvent.change(within(dialog()).getByLabelText(/maximum/i), { target: { value: '18' } });
    save();
    expect(await screen.findByText(/maximum must be at least the minimum/i)).toBeTruthy();
    expect(updateProfile()).not.toHaveBeenCalled();
  });

  it('converts LPA to rupees, splits lists and maps legacy "Onsite"', async () => {
    updateProfile().mockResolvedValue({ id: 'p1' } as any);
    renderWithClient(
      <JobPreferencesSection profile={profile({ preferredJobTypes: ['Full-time'], preferredWorkModes: ['Onsite'] })} />,
    );
    open();
    fireEvent.change(within(dialog()).getByLabelText(/preferred roles/i), {
      target: { value: 'Product Designer, Senior UX Designer, Product Designer' },
    });
    fireEvent.click(within(dialog()).getByLabelText(/willing to relocate/i));
    fireEvent.change(within(dialog()).getByLabelText(/cities you'd move to/i), { target: { value: 'Pune, Mumbai' } });
    fireEvent.change(within(dialog()).getByLabelText(/minimum/i), { target: { value: '18' } });
    fireEvent.change(within(dialog()).getByLabelText(/maximum/i), { target: { value: '24' } });
    save();

    await waitFor(() =>
      expect(updateProfile()).toHaveBeenCalledWith(
        expect.objectContaining({
          targetRoles: ['Product Designer', 'Senior UX Designer'],
          willingToRelocate: true,
          relocationCities: ['Pune', 'Mumbai'],
          preferredWorkModes: ['On-site'],
          expectedSalary: 1800000,
          expectedSalaryMax: 2400000,
        }),
      ),
    );
  });
});

describe('LinksSection form', () => {
  it('rejects a LinkedIn link on another site and saves normalised URLs', async () => {
    updateProfile().mockResolvedValue({ id: 'p1' } as any);
    renderWithClient(<LinksSection profile={profile({ socialLinks: {} })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /add links|edit links/i })[0]);

    fireEvent.change(within(dialog()).getByLabelText('LinkedIn'), { target: { value: 'evil.com/?linkedin.com' } });
    save();
    expect(await screen.findByText(/linkedin link must be on linkedin.com/i)).toBeTruthy();

    fireEvent.change(within(dialog()).getByLabelText('LinkedIn'), { target: { value: 'linkedin.com/in/sarahk' } });
    fireEvent.change(within(dialog()).getByLabelText('GitHub'), { target: { value: 'github.com/sarahk' } });
    save();
    await waitFor(() =>
      expect(updateProfile()).toHaveBeenCalledWith({
        socialLinks: { linkedin: 'https://linkedin.com/in/sarahk', github: 'https://github.com/sarahk', portfolio: '' },
      }),
    );
  });
});

describe('LanguagesSection list editor', () => {
  it('flags duplicate languages', async () => {
    renderWithClient(<LanguagesSection profile={profile({ languages: [{ name: 'English', proficiency: 'Fluent' }] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit languages' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: /add language/i }));
    fireEvent.change(within(dialog()).getByLabelText('Language 2'), { target: { value: 'english' } });
    save();
    expect(await screen.findByText(/english is already listed/i)).toBeTruthy();
    expect(updateProfile()).not.toHaveBeenCalled();
  });

  it('maps legacy "Fluent" to Professional', () => {
    renderWithClient(<LanguagesSection profile={profile({ languages: [{ name: 'English', proficiency: 'Fluent' }] })} />);
    expect(screen.getByText('Professional')).toBeTruthy();
  });
});

describe('SkillsSection editor', () => {
  it('requires at least 3 skills and saves plain strings', async () => {
    updateProfile().mockResolvedValue({ id: 'p1' } as any);
    renderWithClient(<SkillsSection profile={profile({ skills: ['Figma'] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit skills' }));

    const input = within(dialog()).getByLabelText(/add a skill/i);
    fireEvent.change(input, { target: { value: 'figma' } }); // duplicate, ignored
    fireEvent.keyDown(input, { key: 'Enter' });
    save();
    expect(await screen.findByText(/add at least 3 skills/i)).toBeTruthy();

    fireEvent.change(input, { target: { value: 'User Research, Prototyping' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    save();
    await waitFor(() =>
      expect(updateProfile()).toHaveBeenCalledWith({ skills: ['Figma', 'User Research', 'Prototyping'] }),
    );
  });
});

describe('ProjectsSection form', () => {
  it('keeps id and thumbnail when editing, and rejects unsafe links', async () => {
    updateProfile().mockResolvedValue({ id: 'p1' } as any);
    const existing = { id: 'proj_1', title: 'Fintech App', thumbnailUrl: 'https://cdn.example.com/a.png' };
    renderWithClient(<ProjectsSection profile={profile({ projects: [existing] })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Fintech App' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    fireEvent.change(within(dialog()).getByLabelText(/project link/i), { target: { value: 'javascript:alert(1)' } });
    save();
    expect(await screen.findByText(/enter a valid project link/i)).toBeTruthy();

    fireEvent.change(within(dialog()).getByLabelText(/project link/i), { target: { value: 'behance.net/me/fintech' } });
    save();
    await waitFor(() => expect(updateProfile()).toHaveBeenCalled());
    expect(updateProfile().mock.calls[0][0].projects[0]).toEqual(
      expect.objectContaining({
        id: 'proj_1',
        thumbnailUrl: 'https://cdn.example.com/a.png',
        url: 'https://behance.net/me/fintech',
      }),
    );
  });
});
