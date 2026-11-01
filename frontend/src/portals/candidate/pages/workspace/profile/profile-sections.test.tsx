// ============================================================
// Candidate Profile sections: formatting helpers, KebabMenu keyboard
// behaviour, Accomplishments add flow, resume file validation.
// ============================================================

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { KebabMenu } from '../../../components/KebabMenu';
import { AccomplishmentsSection } from './sections/AccomplishmentsSection';
import { formatDateRange, formatMonthYear, parsePhone, formatPhone, safeExternalUrl, displayUrl } from '../../../lib/format';
import { validateResumeFile } from '../../../lib/profileApi';
import { CandidateFullProfile } from '../../../lib/types';
import * as candidateApiModule from '../../../lib/api';

vi.mock('../../../lib/api', () => ({
  candidateApi: {
    updateProfile: vi.fn(),
  },
  candidateAxios: {},
  getCandidateToken: () => 'mock-token',
}));

vi.mock('@/portals/org/ui/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('format helpers', () => {
  it('normalises stored month/year strings', () => {
    expect(formatMonthYear('January 2023')).toBe('Jan 2023');
    expect(formatMonthYear('2021-06')).toBe('Jun 2021');
    expect(formatMonthYear('2021-06-15')).toBe('Jun 2021');
    expect(formatMonthYear('2020')).toBe('2020');
    expect(formatMonthYear('')).toBe('');
  });

  it('builds date ranges with Present', () => {
    expect(formatDateRange('January 2023', undefined, true)).toBe('Jan 2023 – Present');
    expect(formatDateRange('June 2021', 'December 2022', false)).toBe('Jun 2021 – Dec 2022');
    expect(formatDateRange('June 2021', '', false)).toBe('Jun 2021');
  });

  it('only allows http(s) external links', () => {
    expect(safeExternalUrl('github.com/sarahk')).toBe('https://github.com/sarahk');
    expect(safeExternalUrl('https://sarahk.design')).toBe('https://sarahk.design/');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,hi')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(displayUrl('https://www.linkedin.com/in/sarahk/')).toBe('linkedin.com/in/sarahk');
  });

  it('parses both stored phone formats', () => {
    const codes = ['+91', '+1', '+353'];
    expect(parsePhone('9876543210', '+91', codes)).toEqual({ code: '+91', number: '9876543210' });
    expect(parsePhone('+919876543210', null, codes)).toEqual({ code: '+91', number: '9876543210' });
    expect(parsePhone('+353861234567', '+91', codes)).toEqual({ code: '+353', number: '861234567' });
    expect(formatPhone('+91', '9876543210')).toBe('+91 98765 43210');
  });
});

describe('validateResumeFile', () => {
  const file = (name: string, type: string, size: number) => {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: size });
    return f;
  };

  it('accepts a PDF under the limit and rejects other files', () => {
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 1024))).toBeNull();
    expect(validateResumeFile(file('cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 1024))).toMatch(/only pdf/i);
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 11 * 1024 * 1024))).toMatch(/too large/i);
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 0))).toMatch(/empty/i);
  });
});

describe('KebabMenu', () => {
  it('opens, moves with arrow keys, and selects an item', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <KebabMenu
        label="Actions for Fintech App"
        items={[
          { label: 'Edit', onSelect: onEdit },
          { label: 'Delete', onSelect: onDelete, danger: true },
        ]}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Actions for Fintech App' });
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Delete' }));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and returns focus to the trigger', () => {
    render(<KebabMenu label="Actions" items={[{ label: 'Edit', onSelect: vi.fn() }]} />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('AccomplishmentsSection', () => {
  const baseProfile = { id: 'p1', accomplishments: [] } as unknown as CandidateFullProfile;

  it('shows an empty state and saves a new accomplishment', async () => {
    vi.mocked(candidateApiModule.candidateApi.updateProfile).mockResolvedValue({ id: 'p1' } as any);
    renderWithClient(<AccomplishmentsSection profile={baseProfile} />);

    expect(screen.getByText(/no accomplishments added yet/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add accomplishment' })[0]);

    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'Design Excellence Award' } });
    fireEvent.change(screen.getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(candidateApiModule.candidateApi.updateProfile).toHaveBeenCalledWith({
        accomplishments: [
          { id: undefined, title: 'Design Excellence Award', description: undefined, year: 2025, type: 'award' },
        ],
      }),
    );
  });

  it('rejects an invalid year', async () => {
    renderWithClient(<AccomplishmentsSection profile={baseProfile} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add accomplishment' })[0]);
    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'Finalist' } });
    fireEvent.change(screen.getByLabelText(/year/i), { target: { value: '1800' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText(/enter a year between 1950/i)).toBeTruthy();
    expect(candidateApiModule.candidateApi.updateProfile).not.toHaveBeenCalled();
  });
});
