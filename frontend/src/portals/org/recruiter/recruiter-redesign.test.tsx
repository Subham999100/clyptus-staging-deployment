import React from 'react';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecruiterProfileView } from './RecruiterProfileView';
import { FoldersPage } from './FoldersPage';
import { ApplicationsPage, ApplicationDetailPage } from '../pages/applications';
import { api } from '../lib/api';
import { usePermissions } from '../lib/session';

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn(),
    page: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  errorMessage: (err: any) => err?.message || 'Error occurred',
}));

vi.mock('../lib/session', () => ({
  usePermissions: vi.fn(() => ({ can: () => true })),
}));

vi.mock('../pages/candidates', () => ({
  MatchExplanationView: () => <div data-testid="match-explanation-view">Match View</div>,
}));

vi.mock('../pages/interviews', () => ({
  ScheduleInterviewSheet: () => null,
}));

vi.mock('../pages/offers', () => ({
  CreateOfferSheet: () => null,
}));

vi.mock('../ui/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

function renderWithClient(ui: React.ReactElement, initialEntries = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Recruiter Redesigned Screens', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('Screen 1: Recruiter Profile View', () => {
    const mockProfile = {
      id: 'rec-1',
      firstName: 'Sarah',
      lastName: 'Connor',
      email: 'sarah.connor@cyberdyne.io',
      role: 'RECRUITER',
      title: 'Lead Technical Recruiter',
      timezone: 'UTC',
      joinedAt: '2023-01-15T10:00:00.000Z',
    };

    beforeEach(() => {
      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path.includes('profile')) return mockProfile as any;
        return null as any;
      });
    });

    it('renders profile summary card and personal details form with initial values', async () => {
      renderWithClient(<RecruiterProfileView />);

      expect(await screen.findByRole('heading', { level: 1, name: 'Profile information' })).toBeTruthy();
      expect(await screen.findByText('sarah.connor@cyberdyne.io')).toBeTruthy();
      expect(await screen.findByText('Personal details')).toBeTruthy();
      expect(await screen.findByDisplayValue('Sarah')).toBeTruthy();
      expect(screen.getByDisplayValue('Connor')).toBeTruthy();
      expect(screen.getByDisplayValue('Lead Technical Recruiter')).toBeTruthy();
    });

    it('submits updated profile data on save changes', async () => {
      vi.mocked(api.patch).mockResolvedValueOnce({
        ...mockProfile,
        lastName: 'Reese',
        title: 'Head of Talent',
      });

      renderWithClient(<RecruiterProfileView />);

      expect(await screen.findByDisplayValue('Sarah')).toBeTruthy();

      const lastNameInput = screen.getByLabelText(/last name/i);
      const titleInput = screen.getByLabelText(/job title/i);

      fireEvent.change(lastNameInput, { target: { value: 'Reese' } });
      fireEvent.change(titleInput, { target: { value: 'Head of Talent' } });

      const saveBtn = screen.getByRole('button', { name: /save changes/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(api.patch).toHaveBeenCalledWith('/org/profile', {
          firstName: 'Sarah',
          lastName: 'Reese',
          title: 'Head of Talent',
        });
      });
    });
  });

  describe('Screen 2: Folders Page', () => {
    const mockFolders = [
      {
        id: 'folder-1',
        name: 'Senior Frontend Engineers',
        createdAt: '2024-02-01T12:00:00.000Z',
        updatedAt: '2024-02-10T12:00:00.000Z',
        _count: { candidates: 12 },
      },
      {
        id: 'folder-2',
        name: 'DevOps & SRE',
        createdAt: '2024-01-15T12:00:00.000Z',
        updatedAt: '2024-01-20T12:00:00.000Z',
        _count: { candidates: 5 },
      },
    ];

    beforeEach(() => {
      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path.includes('folders')) return mockFolders as any;
        return [] as any;
      });
    });

    it('renders header, folder cards with unfilled icons, search and sort controls', async () => {
      renderWithClient(<FoldersPage />);

      expect(await screen.findByText('YOUR SHORTLISTS')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1, name: 'Folders' })).toBeTruthy();
      expect(await screen.findByText('Senior Frontend Engineers')).toBeTruthy();
      expect(screen.getByText('12 candidates')).toBeTruthy();
      expect(screen.getByText('DevOps & SRE')).toBeTruthy();
      expect(screen.getByText('5 candidates')).toBeTruthy();

      // Search filtering
      const searchInput = screen.getByPlaceholderText(/search folders/i);
      fireEvent.change(searchInput, { target: { value: 'DevOps' } });

      expect(screen.queryByText('Senior Frontend Engineers')).toBeNull();
      expect(screen.getByText('DevOps & SRE')).toBeTruthy();
    });

    it('opens create folder dialog and submits new folder', async () => {
      vi.mocked(api.post).mockResolvedValueOnce({
        id: 'folder-3',
        name: 'Product Managers',
        createdAt: '2024-03-01T12:00:00.000Z',
        _count: { candidates: 0 },
      });

      renderWithClient(<FoldersPage />);

      const createBtn = await screen.findByRole('button', { name: /create folder/i });
      fireEvent.click(createBtn);

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Create new folder')).toBeTruthy();

      const nameInput = within(dialog).getByPlaceholderText(/e\.g\. senior frontend engineers/i);
      fireEvent.change(nameInput, { target: { value: 'Product Managers' } });

      const submitBtn = within(dialog).getByRole('button', { name: /create folder/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('/org/recruiter/folders', {
          name: 'Product Managers',
        });
      });
    });
  });

  describe('Screen 4: Applications List', () => {
    const mockPageResult = {
      data: [
        {
          id: 'app-101',
          stage: 'SCREENING',
          updatedAt: '2024-02-15T10:00:00.000Z',
          createdAt: '2024-02-15T10:00:00.000Z',
          matchScore: 92,
          candidate: {
            id: 'cand-1',
            name: 'Alex Mercer',
            headline: 'Staff Full-Stack Architect',
          },
          job: {
            id: 'job-1',
            title: 'Lead Platform Engineer',
          },
          assignedTo: {
            id: 'rec-1',
            name: 'Sarah Recruiter',
          },
        },
      ],
      meta: {
        page: 1,
        limit: 25,
        total: 1,
        totalPages: 1,
      },
    };

    it('renders compact header, filter toolbar with peach background and applicant rows', async () => {
      vi.mocked(api.page).mockResolvedValueOnce(mockPageResult as any);
      vi.mocked(api.get).mockImplementation(async (url: string) => {
        if (url.startsWith('/org/jobs')) return [] as any;
        if (url.startsWith('/org/team')) return [] as any;
        return [] as any;
      });

      renderWithClient(<ApplicationsPage />);

      expect(await screen.findByRole('heading', { level: 1, name: 'Applications' })).toBeTruthy();
      expect(screen.getByText('All stages')).toBeTruthy();
      expect(screen.getByText('Assigned to me')).toBeTruthy();
      expect(await screen.findByText('Alex Mercer')).toBeTruthy();
      expect(screen.getByText('Lead Platform Engineer')).toBeTruthy();
      expect(screen.getAllByText('Screening').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('92%')).toBeTruthy();
    });
  });

  describe('Screen 3: Application Detail View', () => {
    const mockAppDetail = {
      id: 'app-201',
      stage: 'INTERVIEW',
      allowedMoves: ['OFFER', 'REJECTED'],
      rejectReason: null,
      createdAt: '2024-02-01T10:00:00.000Z',
      candidate: {
        id: 'cand-2',
        name: 'Jordan Belfort',
        headline: 'VP of Sales & Growth',
        location: 'New York, NY',
        experienceYears: 12,
        resumeUrl: 'https://example.com/resumes/jordan.pdf',
      },
      job: {
        id: 'job-2',
        title: 'Director of Business Development',
      },
      matchScore: 88,
      match: {
        summary: 'Excellent leadership pedigree and quota attainment record.',
      },
      history: [
        {
          id: 'h-1',
          fromStage: 'APPLIED',
          toStage: 'SCREENING',
          actor: 'Sarah Connor',
          createdAt: '2024-02-02T10:00:00.000Z',
        },
        {
          id: 'h-2',
          fromStage: 'SCREENING',
          toStage: 'INTERVIEW',
          actor: 'Sarah Connor',
          createdAt: '2024-02-05T14:30:00.000Z',
        },
      ],
      interviews: [],
      offers: [],
      notes: [],
    };

    it('renders candidate header, 4-field summary, move to section, AI match and timeline', async () => {
      vi.mocked(api.get).mockImplementation(async (url: string) => {
        if (url.startsWith('/org/applications/app-201/ai-interview/assessment')) return null as any;
        if (url.startsWith('/org/applications/app-201')) return mockAppDetail as any;
        if (url.startsWith('/org/members/options')) return [] as any;
        return null as any;
      });

      renderWithClient(
        <Routes>
          <Route path="/org/applications/:id" element={<ApplicationDetailPage />} />
        </Routes>,
        ['/org/applications/app-201']
      );

      expect(await screen.findByRole('heading', { level: 1, name: 'Jordan Belfort' })).toBeTruthy();
      expect(screen.getByText('Back to applications')).toBeTruthy();
      expect(screen.getByText(/Director of Business Development/)).toBeTruthy();

      // 4-field text summary
      expect(screen.getByText('Experience')).toBeTruthy();
      expect(screen.getByText('12 years')).toBeTruthy();
      expect(screen.getByText('Location')).toBeTruthy();
      expect(screen.getByText('New York, NY')).toBeTruthy();
      expect(screen.getByText('Education')).toBeTruthy();
      expect(screen.getByText('Notice period')).toBeTruthy();

      // Single "Move to" section
      expect(screen.getByText('Move to')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Offer$/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Rejected$/i })).toBeTruthy();

      // AI Match card
      expect(screen.getByText('AI Match')).toBeTruthy();
      expect(screen.getByText('88% Match')).toBeTruthy();

      // Resume card
      expect(screen.getByText('Resume')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^view$/i })).toBeTruthy();

      // Activity timeline
      expect(screen.getByText('Activity timeline')).toBeTruthy();
    });
  });
});
