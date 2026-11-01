// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: VisibilityToggle — compact "Visible to recruiters" switch for
// the profile header, with the explanation in an info tooltip. Saves to
// PATCH /candidate/profile { visibleToRecruiters } (optimistic + rollback).
// ============================================================

import React, { useId } from 'react';
import { Switch } from '../../../components/Switch';
import { InfoTooltip } from '../../../components/InfoTooltip';
import { CandidateFullProfile } from '../../../lib/types';
import { useProfileSectionUpdate } from './hooks/useProfileSectionUpdate';
import { toast } from '@/portals/org/ui/toast';

export interface VisibilityToggleProps {
  profile: CandidateFullProfile;
}

export const VisibilityToggle: React.FC<VisibilityToggleProps> = ({ profile }) => {
  const labelId = useId();
  const updateMutation = useProfileSectionUpdate({ successMessage: null });
  const isVisible = Boolean(profile.visibleToRecruiters);

  const handleChange = (next: boolean) => {
    updateMutation.mutate(
      { visibleToRecruiters: next },
      {
        onSuccess: () =>
          toast.success(next ? 'You are now visible to recruiters.' : 'Your profile is hidden from recruiters.'),
      },
    );
  };

  return (
    <div className="inline-flex items-center gap-2 h-9 pl-3 pr-2 rounded-lg border border-line bg-white shadow-card">
      <span id={labelId} className="text-xs font-semibold text-ink whitespace-nowrap">
        Visible to recruiters
      </span>
      <InfoTooltip
        label="About recruiter visibility"
        text={
          isVisible
            ? 'Your profile can be discovered by recruiters on Clyptus.'
            : 'Recruiters can only see your profile when you apply to their jobs.'
        }
      />
      <Switch
        size="sm"
        checked={isVisible}
        onChange={handleChange}
        labelledBy={labelId}
        disabled={updateMutation.isPending}
      />
    </div>
  );
};

export default VisibilityToggle;
