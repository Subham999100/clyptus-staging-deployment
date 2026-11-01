// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: InterviewInvitePage (public)
// A recruiter's shareable AI interview link: preview (works logged
// out) -> log in / sign up -> claim -> accept -> interview runner.
// ============================================================

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Building2, CalendarClock, CheckCircle2, Clock, Sparkles, XCircle } from 'lucide-react';
import { candidateApi } from '../../lib/api';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { useCandidateAuth } from '../../lib/session';
import { formatDate } from '../../lib/format';
import { AiInterviewLinkUnavailableReason, CandidateLinkClaimResponse, OnboardingStatusResponse } from '../../lib/types';
import { clearPendingInterviewInvite, interviewInvitePath, setPendingInterviewInvite } from '../../lib/pendingInvite';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Button, PageSkeleton } from '@/portals/org/ui/ui';

export const UNAVAILABLE_MESSAGES: Record<Exclude<AiInterviewLinkUnavailableReason, 'ALREADY_CLAIMED'>, { title: string; text: string }> = {
  EXPIRED: { title: 'This interview link has expired', text: 'Ask the recruiter who shared it to send you a new link.' },
  REVOKED: { title: 'This interview link has been revoked', text: 'The recruiter has withdrawn this link. Contact them if you think this is a mistake.' },
  CLOSED: { title: 'This interview is closed', text: 'The recruiter has closed this interview campaign and is no longer accepting candidates.' },
  ALREADY_USED: { title: 'This interview link has already been used', text: 'Each link can only be used once. Ask the recruiter for a new link if you need one.' },
};

const primaryBtn = 'justify-center bg-orange-600 hover:bg-orange-700 text-white font-semibold';

export const InterviewInvitePage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated, isLoading: isAuthLoading } = useCandidateAuth();
  const [invitation, setInvitation] = useState<CandidateLinkClaimResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const nextParam = encodeURIComponent(interviewInvitePath(token));

  const preview = useQuery({
    queryKey: ['candidate', 'aiInterviewLink', token],
    queryFn: () => candidateApi.getAiInterviewLinkPreview(token),
    enabled: !!token,
    retry: false,
    staleTime: 30 * 1000,
  });

  // Same onboarding gate as ProtectedCandidateRoute: the interview runner needs a completed profile.
  const onboarding = useQuery({
    queryKey: candidateQueryKeys.onboarding,
    queryFn: () => candidateApi.get<OnboardingStatusResponse>('/candidate/onboarding/status'),
    enabled: isAuthenticated,
    staleTime: 5000,
  });
  const onboardingIncomplete = !!onboarding.data && onboarding.data.onboardingStatus !== 'COMPLETE';

  const link = preview.data;
  const reason = link?.availability === 'UNAVAILABLE' ? link.reason : null;
  const blocked = !!reason && reason !== 'ALREADY_CLAIMED';
  const notFound = (preview.error as any)?.status === 404;

  // Remember the link across login / registration / onboarding; forget it once it can no longer be used.
  useEffect(() => {
    if (!token) return;
    if (notFound || blocked) clearPendingInterviewInvite(token);
    else if (link && !invitation && (!isAuthenticated || onboardingIncomplete)) setPendingInterviewInvite(token);
  }, [token, link, notFound, blocked, isAuthenticated, onboardingIncomplete, invitation]);

  const claim = useMutation({
    mutationFn: () => candidateApi.claimAiInterviewLink(token),
    onSuccess: (res) => {
      setActionError(null);
      setInvitation(res);
      // Once claimed the invitation is bound to the account and listed on the dashboard,
      // so the device-local link reminder is no longer needed.
      clearPendingInterviewInvite(token);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.aiInterviewInvitations });
    },
    onError: (err: any) => setActionError(err?.message || 'This interview link could not be claimed.'),
  });

  const accept = useMutation({
    mutationFn: (invitationId: string) => candidateApi.acceptAiInterviewInvitation(invitationId),
    onSuccess: (res) => {
      clearPendingInterviewInvite(token);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.aiInterviewInvitations });
      const sessionId = res.aiInterviewSessionId || res.session?.id;
      if (sessionId) navigate(`/candidate/interview/${sessionId}`);
      else setActionError('The interview was accepted but no session was returned. Please refresh and try again.');
    },
    onError: (err: any) => setActionError(err?.message || 'The interview could not be accepted.'),
  });

  const decline = useMutation({
    mutationFn: (invitationId: string) => candidateApi.declineAiInterviewInvitation(invitationId),
    onSuccess: (res) => {
      clearPendingInterviewInvite(token);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.aiInterviewInvitations });
      setConfirmDecline(false);
      setInvitation((prev) => (prev ? { ...prev, status: res?.status ?? 'DECLINED', respondedAt: res?.respondedAt ?? prev.respondedAt } : prev));
    },
    onError: (err: any) => {
      setConfirmDecline(false);
      setActionError(err?.message || 'The interview could not be declined.');
    },
  });

  if (preview.isLoading) {
    return (
      <div className="flex-1 max-w-2xl w-full mx-auto py-12 px-4">
        <PageSkeleton />
      </div>
    );
  }

  if (!link) {
    return (
      <Shell>
        <Notice
          icon={XCircle}
          tone="red"
          title={notFound ? 'This interview link is invalid.' : 'We could not load this interview link'}
          text={notFound ? 'Check that you copied the full link, or ask the recruiter to send it again.' : (preview.error as any)?.message || 'Please try again in a moment.'}
        />
        {!notFound && (
          <Button variant="secondary" className="mt-4" onClick={() => void preview.refetch()}>
            Try again
          </Button>
        )}
      </Shell>
    );
  }

  const minutes = Math.round((invitation?.selectedDurationSeconds ?? link.durationSeconds) / 60);

  const renderActions = () => {
    if (blocked) {
      const m = UNAVAILABLE_MESSAGES[reason as keyof typeof UNAVAILABLE_MESSAGES];
      return (
        <>
          <Notice icon={XCircle} tone="red" title={m?.title ?? 'This interview link is no longer available'} text={m?.text ?? 'Ask the recruiter for a new link.'} />
          <div className="mt-4">
            <Link to="/jobs" className="text-sm font-semibold text-orange-600 hover:text-orange-700">
              Browse open jobs instead
            </Link>
          </div>
        </>
      );
    }

    if (isAuthLoading) return <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />;

    if (!isAuthenticated) {
      return (
        <>
          {reason === 'ALREADY_CLAIMED' && (
            <Notice icon={AlertCircle} tone="amber" title="This link is already linked to an account" text="If it is your account, log in with it to continue." />
          )}
          <p className="text-sm text-slate-600 mt-4">Log in or create a candidate account to take this interview.</p>
          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            <Link to={`/login?next=${nextParam}`} className="flex-1">
              <Button className={`w-full ${primaryBtn}`}>Log in to continue</Button>
            </Link>
            <Link to={`/register?next=${nextParam}`} className="flex-1">
              <Button variant="secondary" className="w-full justify-center">
                Create an account
              </Button>
            </Link>
          </div>
          <p className="text-xs text-slate-500 mt-3">New here? After you create your account and finish your profile, we will remind you to come back to this interview.</p>
        </>
      );
    }

    if (onboarding.isLoading) return <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />;

    if (onboardingIncomplete) {
      return (
        <>
          <Notice icon={AlertCircle} tone="amber" title="Finish your profile first" text="Complete your candidate profile, then come back to this link to start the interview." />
          <Link to="/onboarding" className="inline-block mt-4">
            <Button className={primaryBtn}>Complete my profile</Button>
          </Link>
        </>
      );
    }

    if (!invitation) {
      return (
        <>
          {reason === 'ALREADY_CLAIMED' && (
            <Notice
              icon={AlertCircle}
              tone="amber"
              title="This link is already linked to an account"
              text="If you claimed it earlier with this account, continue below. Otherwise ask the recruiter for your own link."
            />
          )}
          <Button className={`mt-4 w-full sm:w-auto ${primaryBtn}`} loading={claim.isPending} onClick={() => claim.mutate()}>
            {reason === 'ALREADY_CLAIMED' ? 'Continue' : 'Claim this interview'}
          </Button>
        </>
      );
    }

    if (invitation.aiInterviewSessionId) {
      return (
        <>
          <Notice icon={CheckCircle2} tone="green" title="You have already accepted this interview" text="Pick up where you left off." />
          <Button className={`mt-4 ${primaryBtn}`} onClick={() => navigate(`/candidate/interview/${invitation.aiInterviewSessionId}`)}>
            Go to interview
          </Button>
        </>
      );
    }

    if (invitation.status === 'PENDING') {
      return (
        <>
          <Notice
            icon={CheckCircle2}
            tone="green"
            title="This interview is now linked to your account"
            text={`It is a timed ${minutes}-minute voice interview. Make sure you are in a quiet place with a working microphone before you start.`}
          />
          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            <Button className={primaryBtn} loading={accept.isPending} disabled={decline.isPending} onClick={() => accept.mutate(invitation.id)}>
              Accept and start interview
            </Button>
            <Button variant="secondary" disabled={accept.isPending} onClick={() => setConfirmDecline(true)}>
              Decline
            </Button>
          </div>
        </>
      );
    }

    if (invitation.status === 'DECLINED') {
      return <Notice icon={XCircle} tone="gray" title="You declined this interview" text="The recruiter has been told you will not take it." />;
    }

    return <Notice icon={XCircle} tone="gray" title="This interview is no longer available" text={`Invitation status: ${invitation.status.toLowerCase()}.`} />;
  };

  return (
    <Shell>
      <p className="text-xs font-semibold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
        <Sparkles className="w-3.5 h-3.5" />
        AI interview invitation
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">{invitation?.jobTitle ?? link.title}</h1>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3 text-sm">
        <div className="flex items-center gap-2 text-slate-600">
          <Building2 className="w-4 h-4 text-slate-400" />
          <dt className="sr-only">Organisation</dt>
          <dd>{invitation?.organisationName ?? link.organisationName ?? 'Organisation not disclosed'}</dd>
        </div>
        <div className="flex items-center gap-2 text-slate-600">
          <Clock className="w-4 h-4 text-slate-400" />
          <dt className="sr-only">Duration</dt>
          <dd>{minutes} minutes</dd>
        </div>
        <div className="flex items-center gap-2 text-slate-600">
          <CalendarClock className="w-4 h-4 text-slate-400" />
          <dt className="sr-only">Expires</dt>
          <dd>Expires {formatDate(invitation?.expiresAt ?? link.expiresAt)}</dd>
        </div>
      </dl>

      <div className="mt-6 pt-6 border-t border-slate-100">
        {renderActions()}
        {actionError && (
          <div role="alert" className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmDecline}
        title="Decline this interview?"
        message="The recruiter will be told you declined. You will not be able to use this link again."
        confirmLabel="Decline interview"
        variant="danger"
        isLoading={decline.isPending}
        onConfirm={() => invitation && decline.mutate(invitation.id)}
        onCancel={() => setConfirmDecline(false)}
      />
    </Shell>
  );
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 flex items-start justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm">{children}</div>
    </div>
  );
}

const NOTICE_TONES = {
  red: 'bg-red-50 border-red-200 text-red-800',
  amber: 'bg-amber-50 border-amber-200 text-amber-800',
  green: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  gray: 'bg-slate-50 border-slate-200 text-slate-700',
};

function Notice({ icon: Icon, tone, title, text }: { icon: React.ElementType; tone: keyof typeof NOTICE_TONES; title: string; text?: string }) {
  return (
    <div className={`p-4 rounded-xl border flex items-start gap-3 ${NOTICE_TONES[tone]}`}>
      <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-semibold">{title}</p>
        {text && <p className="text-sm mt-0.5 opacity-90">{text}</p>}
      </div>
    </div>
  );
}
