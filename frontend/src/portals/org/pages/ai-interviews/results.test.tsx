import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CandidatesTab } from './campaign-detail';
import { AiInterviewReportPage } from './report';
import { api } from '../../lib/api';

vi.mock('../../lib/api', () => ({
  api: { aiInterviewCandidates: vi.fn(), aiInterviewCandidateReport: vi.fn() },
  errorMessage: (error: Error, fallback?: string) => error?.message || fallback,
}));
vi.mock('../../lib/session', () => ({ usePermissions: () => ({ can: () => true }) }));

const wrap = (ui: React.ReactNode, path: string, route: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}>
    <Routes><Route path={route} element={ui} /></Routes>
  </MemoryRouter></QueryClientProvider>);
};

const row = (over: Record<string, unknown>) => ({
  invitationId: 'inv', linkNumber: 1, candidate: { name: 'Someone', email: null }, linkStatus: 'ACCEPTED', interviewStatus: 'COMPLETED',
  claimedAt: '2026-10-01T00:00:00.000Z', completedAt: null, assessmentStatus: null, overallScore: null, applicationId: null, hasReport: false, ...over,
});

describe('AI interview candidates & results table', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('shows "NN / 100" only when overallScore is a number, otherwise "—" with the assessment status', async () => {
    vi.mocked(api.aiInterviewCandidates).mockResolvedValue({
      data: [
        row({ invitationId: 'a', candidate: { name: 'Asha Scored', email: 'asha@example.com' }, assessmentStatus: 'COMPLETED', overallScore: 88, hasReport: true, completedAt: '2026-10-02T10:00:00.000Z' }),
        row({ invitationId: 'b', candidate: { name: 'Ben Pending', email: null }, assessmentStatus: 'PROCESSING' }),
        row({ invitationId: 'c', candidate: { name: 'Cara Failed', email: null }, assessmentStatus: 'FAILED' }),
        row({ invitationId: 'd', candidate: { name: 'Dev Midway', email: null }, interviewStatus: 'IN_PROGRESS' }),
      ] as any,
      meta: { page: 1, limit: 25, total: 4, totalPages: 1 },
    });
    wrap(<CandidatesTab campaignId="camp-1" />, '/x', '/x');

    const table = await screen.findByRole('table');
    await within(table).findByText('Asha Scored');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByText('88 / 100')).toBeTruthy();
    expect(within(rows[1]).getByText('Assessment pending')).toBeTruthy();
    expect(within(rows[2]).getByText('Assessment failed')).toBeTruthy();
    expect(within(rows[3]).getByText('Interview not completed')).toBeTruthy();
    for (const r of rows.slice(1)) {
      expect(r.textContent).toContain('—');
      expect(r.textContent).not.toMatch(/\/ 100/);
    }
    expect(within(table).getAllByText(/\/ 100/)).toHaveLength(1);

    const reports = within(table).getAllByRole('link', { name: /View full report/ });
    expect(reports).toHaveLength(1);
    expect(reports[0].getAttribute('href')).toBe('/org/ai-interviews/campaigns/camp-1/candidates/a');
    expect(api.aiInterviewCandidates).toHaveBeenCalledWith('camp-1', expect.objectContaining({ page: 1, limit: 25 }));
  });
});

const baseReport = {
  invitationId: 'inv-1', campaignId: 'camp-1', campaignTitle: 'Backend Engineer',
  candidate: { name: 'Asha Rao', email: 'asha@example.com' }, linkStatus: 'ACCEPTED', interviewStatus: 'COMPLETED',
  startedAt: '2026-10-02T09:40:00.000Z', completedAt: '2026-10-02T10:00:00.000Z',
  questions: [
    { questionId: 'q_1', order: 1, category: 'TECHNICAL_CORE', competency: 'PostgreSQL indexing', prompt: 'How would you speed up a slow join?' },
    { questionId: 'q_2', order: 2, category: 'PROBLEM_SOLVING', competency: 'Incident response', prompt: 'Walk me through a production outage you handled.' },
  ],
  answersRetained: false,
};

const renderReport = () => wrap(<AiInterviewReportPage />, '/org/ai-interviews/campaigns/camp-1/candidates/inv-1', '/org/ai-interviews/campaigns/:campaignId/candidates/:invitationId');

describe('AI interview candidate report', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['PENDING', 'COMPLETED', 'Assessment pending'],
    ['FAILED', 'COMPLETED', 'Assessment failed'],
    [null, 'IN_PROGRESS', 'Interview not completed'],
  ])('never renders a score when assessment is null (assessmentStatus %s)', async (assessmentStatus, interviewStatus, text) => {
    vi.mocked(api.aiInterviewCandidateReport).mockResolvedValue({ ...baseReport, interviewStatus, assessmentStatus, assessment: null } as any);
    renderReport();

    expect(await screen.findByText('Asha Rao')).toBeTruthy();
    expect(screen.getByTestId('answers-not-retained').textContent).toMatch(/Answer transcripts are not retained after assessment/);
    expect(within(screen.getByTestId('no-assessment')).getByText(text)).toBeTruthy();
    expect(screen.queryByTestId('overall-score')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+ \/ 100/);
    // Questions actually asked are still listed, without scores.
    expect(screen.getByText('How would you speed up a slow join?')).toBeTruthy();
    expect(screen.getAllByText('Not scored')).toHaveLength(2);
    expect(api.aiInterviewCandidateReport).toHaveBeenCalledWith('camp-1', 'inv-1');
  });

  it('renders the completed assessment joined to the questions asked, with evidence instead of answers', async () => {
    vi.mocked(api.aiInterviewCandidateReport).mockResolvedValue({
      ...baseReport,
      assessmentStatus: 'COMPLETED',
      assessment: {
        id: 'as-1', mode: 'RECRUITER_L1', status: 'COMPLETED', overallScore: 88, summary: 'Strong database fundamentals.', rubricVersion: 'v2-anchored-weighted',
        dimensionWeights: { technicalCorrectness: 30, relevance: 20, depthOfUnderstanding: 20, problemSolving: 15, communicationClarity: 15 },
        dimensions: { technicalCorrectness: 90, relevance: 85, depthOfUnderstanding: 80, problemSolving: null, communicationClarity: 92 },
        strengths: ['Indexing strategy'], gaps: ['Limited incident follow-up'], recommendations: ['Probe on-call experience'],
        questionAssessments: [
          { questionId: 'q_2', order: 2, category: 'PROBLEM_SOLVING', competency: 'Incident response', score: 70, feedback: 'Reasonable triage.',
            dimensions: { relevance: { score: 70, evidenceQuote: null, evidenceStatus: 'NO_SUPPORTING_EVIDENCE' } } },
          { questionId: 'q_1', order: 1, category: 'TECHNICAL_CORE', competency: 'PostgreSQL indexing', score: 92, feedback: 'Clear EXPLAIN usage.',
            dimensions: { technicalCorrectness: { score: 95, evidenceQuote: 'first quote', evidenceExcerpts: ['I would run EXPLAIN ANALYZE', 'add a composite index'], evidenceStatus: 'SUPPORTED' } } },
        ],
        evaluatedAt: '2026-10-02T10:05:00.000Z', createdAt: '2026-10-02T10:05:00.000Z',
      },
    } as any);
    renderReport();

    expect((await screen.findByTestId('overall-score')).textContent).toBe('88 / 100');
    expect(screen.getByTestId('answers-not-retained')).toBeTruthy();
    expect(screen.getByText('Strong database fundamentals.')).toBeTruthy();
    expect(screen.getByText('Weaknesses / gaps')).toBeTruthy();
    expect(screen.getByText('Areas for improvement / follow-up')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();

    const items = screen.getAllByTestId('question-item');
    expect(items[0].textContent).toContain('How would you speed up a slow join?');
    expect(items[0].textContent).toContain('92 / 100');
    expect(within(items[0]).getByText('“I would run EXPLAIN ANALYZE”')).toBeTruthy();
    expect(within(items[0]).getByText('“add a composite index”')).toBeTruthy();
    expect(within(items[0]).queryByText('“first quote”')).toBeNull();
    expect(within(items[1]).getByText('No supporting evidence')).toBeTruthy();
  });
});
