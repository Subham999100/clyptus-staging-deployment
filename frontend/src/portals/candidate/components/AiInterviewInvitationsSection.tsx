// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: AiInterviewInvitationsSection
// Recruiter AI interview invitations bound to this candidate: invitations
// sent from a job application and campaign links the candidate claimed.
// Pending ones can be accepted (starts the interview) or declined here.
// ============================================================

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Sparkles } from 'lucide-react';
import { candidateApi } from '../lib/api';
import { candidateQueryKeys } from '../lib/queryKeys';
import { formatDate } from '../lib/format';
import { CandidateAiInterviewInvitation } from '../lib/types';
import { ConfirmDialog } from './ConfirmDialog';
import { Badge, Button, Tone } from '@/portals/org/ui/ui';

const MAX_PAST_INVITATIONS = 5;

interface InvitationState {
  label: string;
  tone: Tone;
  actionable: boolean;
  link?: { to: string; label: string };
}

export function invitationState(inv: CandidateAiInterviewInvitation, now = new Date()): InvitationState {
  const sessionLink = (label: string) =>
    inv.aiInterviewSessionId ? { to: `/candidate/interview/${inv.aiInterviewSessionId}`, label } : undefined;

  switch (inv.status) {
    case 'PENDING':
      return new Date(inv.expiresAt) > now
        ? { label: 'Awaiting your response', tone: 'amber', actionable: true }
        : { label: 'Expired', tone: 'gray', actionable: false };
    case 'ACCEPTED':
      if (inv.interviewStatus === 'COMPLETED' || inv.interviewStatus === 'COMPLETION_PENDING') {
        return { label: 'Completed', tone: 'green', actionable: false, link: sessionLink('View status') };
      }
      if (inv.interviewStatus === 'EXPIRED' || inv.interviewStatus === 'ABANDONED') {
        return { label: 'Interview ended', tone: 'gray', actionable: false, link: sessionLink('View status') };
      }
      return { label: 'Accepted', tone: 'blue', actionable: false, link: sessionLink('Continue interview') };
    case 'DECLINED':
      return { label: 'Declined', tone: 'gray', actionable: false };
    case 'EXPIRED':
      return { label: 'Expired', tone: 'gray', actionable: false };
    case 'CANCELLED':
      return { label: 'Withdrawn by recruiter', tone: 'red', actionable: false };
    default:
      return { label: inv.status, tone: 'gray', actionable: false };
  }
}

export const AiInterviewInvitationsSection: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [declining, setDeclining] = useState<CandidateAiInterviewInvitation | null>(null);

  const { data: invitations = [] } = useQuery({
    queryKey: candidateQueryKeys.aiInterviewInvitations,
    queryFn: () => candidateApi.listAiInterviewInvitations(),
    refetchInterval: 30000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.aiInterviewInvitations });
    void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.aiInterviewReports });
  };

  const accept = useMutation({
    mutationFn: (id: string) => candidateApi.acceptAiInterviewInvitation(id),
    onSuccess: (res, id) => {
      refresh();
      const sessionId = res.aiInterviewSessionId || res.session?.id;
      if (sessionId) navigate(`/candidate/interview/${sessionId}`);
      else setError({ id, message: 'The interview was accepted but no session was returned. Please refresh and try again.' });
    },
    onError: (err: any, id) => {
      refresh();
      setError({ id, message: err?.message || 'The interview could not be accepted.' });
    },
  });

  const decline = useMutation({
    mutationFn: (id: string) => candidateApi.declineAiInterviewInvitation(id),
    onSuccess: () => {
      setDeclining(null);
      refresh();
    },
    onError: (err: any, id) => {
      setDeclining(null);
      refresh();
      setError({ id, message: err?.message || 'The interview could not be declined.' });
    },
  });

  if (invitations.length === 0) return null;

  const now = new Date();
  const rows = invitations.map((inv) => ({ inv, state: invitationState(inv, now) }));
  const visible = [
    ...rows.filter((r) => r.state.actionable),
    ...rows.filter((r) => !r.state.actionable).slice(0, MAX_PAST_INVITATIONS),
  ];
  const busy = accept.isPending || decline.isPending;

  return (
    <section className="bg-white border border-[#E8DFD4] rounded-2xl overflow-hidden shadow-xs">
      <div className="p-5 sm:px-6 border-b border-[#FAF6F1]">
        <h2 className="text-base font-bold text-[#1B1A17] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C2410C]" />
          AI Interview Invitations
        </h2>
        <p className="text-xs text-[#5C564E] mt-0.5">Timed voice interviews recruiters have invited you to</p>
      </div>
      <ul className="divide-y divide-[#FAF6F1]">
        {visible.map(({ inv, state }) => (
          <li key={inv.id} className="px-5 sm:px-6 py-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#1B1A17]">{inv.jobTitle}</p>
                <p className="text-xs text-[#5C564E] mt-0.5">
                  {inv.organisationName ?? 'Organisation not disclosed'} &bull; {Math.round(inv.selectedDurationSeconds / 60)} minutes
                </p>
                {state.actionable && <p className="text-[11px] text-[#8C827A] mt-1">Respond by {formatDate(inv.expiresAt)}</p>}
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <Badge tone={state.tone}>{state.label}</Badge>
                {state.actionable && (
                  <>
                    <Button
                      size="sm"
                      className="bg-[#C2410C] hover:bg-[#9A3412] text-white"
                      loading={accept.isPending && accept.variables === inv.id}
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        accept.mutate(inv.id);
                      }}
                    >
                      Accept and start
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDeclining(inv)}>
                      Decline
                    </Button>
                  </>
                )}
                {state.link && (
                  <Link to={state.link.to} className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] whitespace-nowrap">
                    {state.link.label} <ArrowRight className="inline w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
            {error?.id === inv.id && (
              <p role="alert" className="mt-3 text-xs text-red-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                {error.message}
              </p>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        isOpen={!!declining}
        title="Decline this interview?"
        message={`The recruiter will be told you declined "${declining?.jobTitle ?? ''}". You will not be able to take it later.`}
        confirmLabel="Decline interview"
        variant="danger"
        isLoading={decline.isPending}
        onConfirm={() => {
          if (!declining) return;
          setError(null);
          decline.mutate(declining.id);
        }}
        onCancel={() => setDeclining(null)}
      />
    </section>
  );
};
