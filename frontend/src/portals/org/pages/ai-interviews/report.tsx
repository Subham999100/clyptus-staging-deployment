// ============================================================
// Organisation portal — full AI interview report for one candidate
// of a campaign. Shows only what the server returns: answer
// transcripts are deleted after assessment, so the page shows the
// verified evidence excerpts instead and never reconstructs answers.
// ============================================================

import { useQuery } from '@tanstack/react-query';
import { FileText, Info } from 'lucide-react';
import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { AiInterviewAskedQuestion, AiInterviewAssessment, AiInterviewDimensionEvidence, AiInterviewQuestionAssessment, api, errorMessage } from '../../lib/api';
import { fmtDateTime, label } from '../../lib/format';
import { qk, STALE } from '../../lib/queryKeys';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, PageSkeleton, Stat } from '../../ui/ui';
import { InterviewStatusBadge, LinkStatusBadge, assessmentLabel, fmtScore, isScore } from './shared';

const DIMENSION_LABEL: Record<string, string> = {
  technicalCorrectness: 'Technical correctness',
  relevance: 'Relevance',
  depthOfUnderstanding: 'Depth of understanding',
  problemSolving: 'Problem solving',
  communicationClarity: 'Communication clarity',
};
const DIMENSION_ORDER = Object.keys(DIMENSION_LABEL);

/** Rubric keys → readable labels; legacy keys fall back to "camelCase" → "Camel case". */
const dimensionLabel = (key: string) =>
  DIMENSION_LABEL[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const sortDimensions = (keys: string[]) =>
  [...keys].sort((a, b) => {
    const ia = DIMENSION_ORDER.indexOf(a);
    const ib = DIMENSION_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

/** Weights are percentages totalling 100 (tolerates fractions just in case). */
const fmtWeight = (w?: number | null) => (isScore(w) ? `${Math.round(w <= 1 ? w * 100 : w)}%` : '—');

export function AiInterviewReportPage() {
  const { campaignId, invitationId } = useParams();
  const { data: r, isLoading, error } = useQuery({
    queryKey: qk.aiInterviews.report(campaignId, invitationId),
    queryFn: () => api.aiInterviewCandidateReport(campaignId, invitationId),
    enabled: !!campaignId && !!invitationId,
    staleTime: STALE.detail,
    retry: false,
  });
  const back = { to: `/org/ai-interviews/campaigns/${campaignId}?tab=candidates`, label: 'Candidates & results' };

  if (isLoading) return <PageSkeleton />;
  if (!r) {
    return (
      <EmptyState
        icon={FileText}
        title="Report not available"
        text={errorMessage(error, 'This candidate is not part of the campaign.')}
        action={
          <Link to={back.to}>
            <Button variant="secondary">Back to candidates</Button>
          </Link>
        }
      />
    );
  }

  const a = r.assessment;
  const name = r.candidate?.name ?? 'Unknown candidate';

  return (
    <>
      <PageHeader back={{ ...back, label: `${r.campaignTitle} · candidates` }} title={name} subtitle={`AI interview report · ${r.campaignTitle}`} />

      <Card className="mb-6 p-5">
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Email" value={r.candidate?.email ?? '—'} />
          <Stat label="Link status" value={<LinkStatusBadge status={r.linkStatus} />} />
          <Stat label="Interview status" value={<InterviewStatusBadge status={r.interviewStatus} />} />
          <Stat label="Assessment" value={assessmentLabel(r.assessmentStatus, r.interviewStatus)} />
          <Stat label="Started" value={fmtDateTime(r.startedAt)} />
          <Stat label="Completed" value={fmtDateTime(r.completedAt)} />
        </dl>
      </Card>

      {!r.answersRetained && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800" data-testid="answers-not-retained">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Answer transcripts are not retained after assessment, so candidates' full answers cannot be shown. Where available, the short evidence excerpts
            the assessment recorded are shown instead.
          </span>
        </div>
      )}

      {a ? <AssessmentSummary a={a} /> : <NoAssessment text={assessmentLabel(r.assessmentStatus, r.interviewStatus)} />}

      <QuestionBreakdown questions={r.questions ?? []} assessments={a?.questionAssessments ?? []} />
    </>
  );
}

function NoAssessment({ text }: { text: string }) {
  const detail =
    text === 'Assessment failed'
      ? 'The AI assessment could not be completed for this interview, so there is no score.'
      : text === 'Interview not completed'
        ? 'The candidate has not completed this interview, so there is nothing to assess yet.'
        : 'The interview is being assessed. Scores appear here once the assessment completes.';
  return (
    <Card className="mb-6 p-5" data-testid="no-assessment">
      <p className="text-sm font-semibold text-slate-800">{text}</p>
      <p className="mt-1 text-sm text-slate-500">{detail}</p>
    </Card>
  );
}

function List({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <Card>
      <CardHeader title={title} />
      {items.length ? (
        <ul className="list-disc space-y-1.5 py-4 pl-9 pr-5 text-sm text-slate-700">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-slate-400">{empty}</p>
      )}
    </Card>
  );
}

function AssessmentSummary({ a }: { a: AiInterviewAssessment }) {
  const keys = sortDimensions(Object.keys(a.dimensions ?? {}));
  return (
    <div className="mb-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Overall AI score</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900" data-testid="overall-score">
            {isScore(a.overallScore) ? fmtScore(a.overallScore) : '—'}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Evaluated {fmtDateTime(a.evaluatedAt)}
            {a.rubricVersion ? ` · rubric ${a.rubricVersion}` : ''}
          </p>
        </Card>
        <Card className="p-5 lg:col-span-2">
          <p className="text-xs font-medium text-slate-500">Summary</p>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{a.summary || '—'}</p>
        </Card>
      </div>

      {keys.length > 0 && (
        <Card>
          <CardHeader title="Dimension scores" subtitle={a.dimensionWeights ? 'Weighted into each question score.' : undefined} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Dimension</th>
                  <th className="px-5 py-2.5 font-medium">Weight</th>
                  <th className="px-5 py-2.5 font-medium">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {keys.map((k) => {
                  const v = a.dimensions[k];
                  return (
                    <tr key={k}>
                      <td className="px-5 py-2.5 text-slate-700">{dimensionLabel(k)}</td>
                      <td className="px-5 py-2.5 text-slate-500">{fmtWeight(a.dimensionWeights?.[k])}</td>
                      <td className="px-5 py-2.5">
                        {isScore(v) ? (
                          <div className="flex items-center gap-3">
                            <span className="w-16 font-medium text-slate-800">{fmtScore(v)}</span>
                            <div className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-slate-100 sm:block">
                              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <List title="Strengths" items={a.strengths ?? []} empty="None recorded." />
        <List title="Weaknesses / gaps" items={a.gaps ?? []} empty="None recorded." />
        <List title="Areas for improvement / follow-up" items={a.recommendations ?? []} empty="None recorded." />
      </div>
    </div>
  );
}

function Evidence({ e }: { e: AiInterviewDimensionEvidence }) {
  if (e.evidenceStatus === 'NO_SUPPORTING_EVIDENCE') return <p className="text-xs italic text-slate-400">No supporting evidence</p>;
  const excerpts = e.evidenceExcerpts?.length ? e.evidenceExcerpts : e.evidenceQuote ? [e.evidenceQuote] : [];
  if (!excerpts.length) return null;
  return (
    <div className="space-y-1">
      {excerpts.map((x, i) => (
        <blockquote key={i} className="border-l-2 border-indigo-200 pl-2 text-xs text-slate-600">
          “{x}”
        </blockquote>
      ))}
    </div>
  );
}

function QuestionBreakdown({ questions, assessments }: { questions: AiInterviewAskedQuestion[]; assessments: AiInterviewQuestionAssessment[] }) {
  const byId = new Map(assessments.map((q) => [q.questionId, q]));
  // Questions actually asked come from the session; fall back to the assessed list (without prompts) for legacy rows.
  const items = questions.length
    ? [...questions].sort((x, y) => x.order - y.order).map((q) => ({ q, qa: byId.get(q.questionId) }))
    : [...assessments].sort((x, y) => x.order - y.order).map((qa) => ({ q: { questionId: qa.questionId, order: qa.order, category: qa.category, competency: qa.competency, prompt: '' }, qa }));

  return (
    <Card>
      <CardHeader title="Question by question" subtitle="The questions this candidate was actually asked." />
      {items.length ? (
        <ol className="divide-y divide-slate-100">
          {items.map(({ q, qa }, i) => (
            <li key={q.questionId} className="space-y-3 px-5 py-4" data-testid="question-item">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-400">Question {i + 1}</p>
                  <p className="mt-0.5 text-sm font-medium text-slate-800">{q.prompt || <span className="italic text-slate-400">Question text not available</span>}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {q.category && <Badge tone="indigo">{label(q.category)}</Badge>}
                    {q.competency && <Badge>{q.competency}</Badge>}
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold text-slate-800">{qa && isScore(qa.score) ? fmtScore(qa.score) : <span className="font-normal text-slate-400">Not scored</span>}</span>
              </div>
              {qa?.feedback && <p className="text-sm text-slate-600">{qa.feedback}</p>}
              {qa?.dimensions && Object.keys(qa.dimensions).length > 0 && (
                <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
                  {sortDimensions(Object.keys(qa.dimensions)).map((k) => {
                    const d = qa.dimensions[k];
                    return (
                      <div key={k} className="space-y-1">
                        <p className="text-xs font-medium text-slate-600">
                          {dimensionLabel(k)} · {isScore(d.score) ? fmtScore(d.score) : '—'}
                        </p>
                        <Evidence e={d} />
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-5 py-4 text-sm text-slate-400">No questions were asked in this interview.</p>
      )}
    </Card>
  );
}
