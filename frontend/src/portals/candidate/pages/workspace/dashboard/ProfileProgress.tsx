// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// ProfileProgress — completeness ring and checklist. Percentage and items
// come from the backend breakdown via calculateProfileCompleteness (same
// as the profile page); nothing is hardcoded.
// ============================================================

import React from 'react';
import { Circle, CircleCheck } from 'lucide-react';
import { Skeleton } from '../../../components/CardStates';
import { useCandidateProfile } from '../../../lib/session';
import { TextLink } from './ui/DashButton';
import { DashCard, SectionHeader } from './ui/DashCard';
import { ProgressRing } from './ui/ProgressRing';
import { SectionError } from './ui/SectionStates';
import { getProfileProgress, progressMessage } from './profileChecklist';

export const ProfileProgress: React.FC = () => {
  const { data: profile, isLoading, isError, isFetching, refetch } = useCandidateProfile();

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <div aria-busy="true">
        <span className="sr-only">Loading profile progress…</span>
        <div className="flex items-center gap-4" aria-hidden="true">
          <Skeleton className="w-24 h-24 rounded-full shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        </div>
        <div className="mt-5 space-y-3" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-4 w-2/3" />
          ))}
        </div>
      </div>
    );
  } else if (isError && !profile) {
    body = <SectionError message="We couldn't load your profile progress." onRetry={() => void refetch()} isRetrying={isFetching} />;
  } else {
    const { percent, items } = getProfileProgress(profile);
    const message = progressMessage(percent);
    body = (
      <>
        <div className="flex items-center gap-4">
          <ProgressRing value={percent} size={96} strokeWidth={9} />
          <div className="min-w-0">
            <p className="text-[17px] font-bold text-ink">{message.title}</p>
            <p className="mt-1 text-[13px] leading-5 text-muted">{message.description}</p>
          </div>
        </div>

        {items.length > 0 && (
          <ul className="mt-5 space-y-3" aria-label="Profile checklist">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 min-h-[24px]">
                {item.complete ? (
                  <CircleCheck className="w-5 h-5 shrink-0 fill-success text-surface" aria-hidden="true" />
                ) : (
                  <Circle className="w-5 h-5 shrink-0 text-line-strong" aria-hidden="true" />
                )}
                <span className="flex-1 text-sm text-body">
                  {item.label}
                  <span className="sr-only">{item.complete ? ' (done)' : ' (to do)'}</span>
                </span>
                {item.href && (
                  <TextLink to={item.href} aria-label={`Add now: ${item.label}`} className="text-[13px]">
                    Add now
                  </TextLink>
                )}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <DashCard aria-labelledby="profile-progress-heading">
      <SectionHeader
        id="profile-progress-heading"
        title="Profile Progress"
        action={{ label: 'View Profile', to: '/candidate/profile' }}
        className="mb-5"
      />
      {body}
    </DashCard>
  );
};

export default ProfileProgress;
