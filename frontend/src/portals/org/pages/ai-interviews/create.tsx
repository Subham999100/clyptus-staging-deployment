// ============================================================
// Organisation portal — create a standalone AI interview campaign:
// title + pasted job description (never truncated, max 20,000
// characters), duration, link count and expiry → review → generate.
// ============================================================

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AiInterviewCampaignDetail, AiInterviewGeneratedLink, api, errorMessage } from '../../lib/api';
import { fmtNum } from '../../lib/format';
import { qk } from '../../lib/queryKeys';
import { toast } from '../../ui/toast';
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Stat, Textarea, cn } from '../../ui/ui';
import {
  DEFAULT_DURATION,
  DEFAULT_EXPIRY_DAYS,
  DURATION_OPTIONS,
  EXPIRY_DAYS_MAX,
  GeneratedLinksPanel,
  JD_MAX,
  JD_MIN,
  LINK_COUNT_MAX,
  fmtDuration,
} from './shared';

interface Form {
  title: string;
  jobDescription: string;
  durationSeconds: number;
  linkCount: string;
  linkExpiresInDays: string;
}

type Errors = Partial<Record<keyof Form, string>>;

const isIntIn = (raw: string, min: number, max: number) => /^\d+$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max;

/** The server measures the JD after trimming, so the counter does too. */
export const jdLength = (jd: string) => jd.trim().length;

export function jdTooLongMessage(length: number) {
  return `Job description is too long: ${fmtNum(length)} characters (maximum ${fmtNum(JD_MAX)}). Shorten it before generating links — it is never cut off automatically.`;
}

function validate(f: Form): Errors {
  const e: Errors = {};
  const title = f.title.trim();
  if (title.length < 3 || title.length > 200) e.title = 'Enter a title between 3 and 200 characters.';
  const jd = jdLength(f.jobDescription);
  if (jd > JD_MAX) e.jobDescription = jdTooLongMessage(jd);
  else if (jd < JD_MIN) e.jobDescription = `Paste the full job description (at least ${JD_MIN} characters).`;
  if (!DURATION_OPTIONS.some((o) => o.value === f.durationSeconds)) e.durationSeconds = 'Choose an interview duration.';
  if (!isIntIn(f.linkCount, 1, LINK_COUNT_MAX)) e.linkCount = `Enter a whole number from 1 to ${LINK_COUNT_MAX}.`;
  if (!isIntIn(f.linkExpiresInDays, 1, EXPIRY_DAYS_MAX)) e.linkExpiresInDays = `Enter a whole number of days from 1 to ${EXPIRY_DAYS_MAX}.`;
  return e;
}

export function CreateAiInterviewPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>({ title: '', jobDescription: '', durationSeconds: DEFAULT_DURATION, linkCount: '1', linkExpiresInDays: String(DEFAULT_EXPIRY_DAYS) });
  const [step, setStep] = useState<'form' | 'preview' | 'done'>('form');
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [result, setResult] = useState<{ campaign: AiInterviewCampaignDetail; links: AiInterviewGeneratedLink[] } | null>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const errors = validate(form);
  const valid = Object.keys(errors).length === 0;
  const jdLen = jdLength(form.jobDescription);
  const jdTooLong = jdLen > JD_MAX;
  const linkCount = Number(form.linkCount);
  // The over-limit error is always live; the others appear once the member tries to continue.
  const shown: Errors = showErrors ? errors : jdTooLong ? { jobDescription: errors.jobDescription } : {};

  const create = useMutation({
    mutationFn: () =>
      api.createAiInterviewCampaign({
        title: form.title.trim(),
        jobDescription: form.jobDescription,
        durationSeconds: form.durationSeconds,
        linkCount,
        linkExpiresInDays: Number(form.linkExpiresInDays),
      }),
    onSuccess: (res) => {
      setResult(res);
      setStep('done');
      qc.invalidateQueries({ queryKey: qk.aiInterviews.all });
      toast.success(`Generated ${res.links.length} interview link${res.links.length === 1 ? '' : 's'}`);
    },
    onError: (e) => setServerError(errorMessage(e, 'Could not generate interview links.')),
  });

  const review = (e: React.FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    setServerError(null);
    if (valid) setStep('preview');
  };

  if (step === 'done' && result) {
    return (
      <>
        <PageHeader back={{ to: '/org/ai-interviews', label: 'AI Interviews' }} title={result.campaign.title} subtitle="Your interview links are ready to share." />
        <GeneratedLinksPanel
          links={result.links}
          title={result.campaign.title}
          actions={
            <Button onClick={() => navigate(`/org/ai-interviews/campaigns/${result.campaign.id}`)}>Open campaign</Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        back={{ to: '/org/ai-interviews', label: 'AI Interviews' }}
        title="Create AI interview"
        subtitle="Paste a job description and generate unique interview links — no job posting required."
      />

      {step === 'form' ? (
        <form onSubmit={review} noValidate>
          <Card className="space-y-5 p-5">
            <Field label="Interview title" error={shown.title} hint="Candidates see this title on their invitation.">
              <Input value={form.title} maxLength={200} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Senior Backend Engineer — first round" />
            </Field>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="ai-jd" className="text-xs font-medium text-slate-600">
                  Job description
                </label>
                <span data-testid="jd-counter" className={cn('text-xs tabular-nums', jdTooLong ? 'font-semibold text-rose-600' : 'text-slate-400')}>
                  {fmtNum(jdLen)} / {fmtNum(JD_MAX)}
                </span>
              </div>
              <Textarea
                id="ai-jd"
                value={form.jobDescription}
                onChange={(e) => set('jobDescription', e.target.value)}
                aria-invalid={!!shown.jobDescription}
                className={cn('min-h-[260px] font-[inherit]', jdTooLong && 'border-rose-400 focus:border-rose-500 focus:ring-rose-100')}
                placeholder="Paste the full job description: responsibilities, required skills, seniority…"
              />
              {shown.jobDescription ? (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-600">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {shown.jobDescription}
                </p>
              ) : (
                <p className="text-xs text-slate-400">Questions are generated from this text. It is stored exactly as entered.</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Interview duration" error={shown.durationSeconds}>
                <Select value={form.durationSeconds} onChange={(e) => set('durationSeconds', Number(e.target.value))}>
                  {DURATION_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Number of links" error={shown.linkCount} hint={`One link per candidate (1–${LINK_COUNT_MAX}).`}>
                <Input type="number" min={1} max={LINK_COUNT_MAX} step={1} value={form.linkCount} onChange={(e) => set('linkCount', e.target.value)} />
              </Field>
              <Field label="Link expiry (days)" error={shown.linkExpiresInDays} hint={`1–${EXPIRY_DAYS_MAX} days.`}>
                <Input type="number" min={1} max={EXPIRY_DAYS_MAX} step={1} value={form.linkExpiresInDays} onChange={(e) => set('linkExpiresInDays', e.target.value)} />
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="button" variant="secondary" onClick={() => navigate('/org/ai-interviews')}>
                Cancel
              </Button>
              <Button type="submit" disabled={jdTooLong}>
                Review
              </Button>
            </div>
          </Card>
        </form>
      ) : (
        <Card>
          <CardHeader title="Review before generating" subtitle="Links cannot be edited after they are generated." />
          <div className="space-y-5 p-5">
            <dl className="grid gap-4 sm:grid-cols-4">
              <Stat label="Title" value={form.title.trim()} />
              <Stat label="Duration" value={fmtDuration(form.durationSeconds)} />
              <Stat label="Interview links" value={fmtNum(linkCount)} />
              <Stat label="Links expire after" value={`${form.linkExpiresInDays} days`} />
            </dl>
            <div>
              <p className="mb-1.5 text-xs text-slate-500">Job description · {fmtNum(jdLen)} characters</p>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700">{form.jobDescription}</pre>
            </div>
            {serverError && (
              <div role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {serverError}
              </div>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">
            <Button variant="secondary" icon={ArrowLeft} disabled={create.isPending} onClick={() => setStep('form')}>
              Back to edit
            </Button>
            <Button icon={Sparkles} loading={create.isPending} onClick={() => create.mutate()}>
              Generate {fmtNum(linkCount)} interview link{linkCount === 1 ? '' : 's'}
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}
