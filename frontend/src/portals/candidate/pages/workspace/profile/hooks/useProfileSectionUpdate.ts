// ============================================================
// Clyptus Job Portal - Candidate Portal (Design B)
// Hook: useProfileSectionUpdate
// Handles per-section PATCH /candidate/profile with optimistic updates,
// cache rollback on failure, and server score recalculation
// ============================================================

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { profileApi } from '../../../../lib/profileApi';
import { candidateQueryKeys } from '../../../../lib/queryKeys';
import { CandidateFullProfile, UpdateCandidateProfileRequest } from '../../../../lib/types';
import { toast } from '@/portals/org/ui/toast';

export interface ProfileSectionUpdateOptions {
  /** Toast shown on success; pass null to stay silent. */
  successMessage?: string | null;
}

export function useProfileSectionUpdate(options: ProfileSectionUpdateOptions = {}) {
  const queryClient = useQueryClient();
  const successMessage =
    options.successMessage === undefined ? 'Section updated successfully' : options.successMessage;

  return useMutation({
    mutationFn: (payload: Partial<UpdateCandidateProfileRequest>) => profileApi.updateProfile(payload),
    onMutate: async (newSectionData) => {
      // Cancel outgoing refetches so they don't overwrite the optimistic update
      await queryClient.cancelQueries({ queryKey: candidateQueryKeys.profile });

      const previousProfile = queryClient.getQueryData<CandidateFullProfile>(
        candidateQueryKeys.profile,
      );

      if (previousProfile) {
        queryClient.setQueryData<CandidateFullProfile>(candidateQueryKeys.profile, {
          ...previousProfile,
          ...newSectionData,
        } as CandidateFullProfile);
      }

      return { previousProfile };
    },
    onError: (err: any, _variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(candidateQueryKeys.profile, context.previousProfile);
      }
      toast.error(err?.message || 'Failed to update section. Please try again.');
    },
    onSuccess: (updatedProfile) => {
      // The server response carries the recalculated completeness score
      if (updatedProfile) {
        queryClient.setQueryData(candidateQueryKeys.profile, updatedProfile);
      }
      if (successMessage) toast.success(successMessage);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.me });
    },
  });
}
