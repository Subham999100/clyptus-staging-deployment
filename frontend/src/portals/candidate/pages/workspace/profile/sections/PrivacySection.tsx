// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Blocked companies — organisations whose recruiters can never
// find or view the profile. (Recruiter visibility itself is the switch in
// the profile header — VisibilityCard.)
// ============================================================

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { Chip } from '../../../../components/Chip';
import { InlineError, Skeleton } from '../../../../components/CardStates';
import { profileApi } from '../../../../lib/profileApi';
import { candidateQueryKeys } from '../../../../lib/queryKeys';
import { CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { Tag } from '../shared/ProfileItemParts';
import { SelectField } from '../shared/FormFields';

export interface PrivacySectionProps {
  profile: CandidateFullProfile;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

export const PrivacySection: React.FC<PrivacySectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState('');

  const savedBlocked = profile.blockedOrganisations || [];

  // Needed both for the picker and to show names (not ids) on the card
  const {
    data: orgList = [],
    isLoading: isLoadingOrgs,
    isError: isOrgsError,
    isFetching: isFetchingOrgs,
    refetch: refetchOrgs,
  } = useQuery({
    queryKey: candidateQueryKeys.organisations,
    queryFn: async () => {
      const res = await profileApi.getOrganisations();
      return Array.isArray(res) ? res : [];
    },
    enabled: isOpen || savedBlocked.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  const orgName = (id: string) => orgList.find((o) => o.id === id)?.name ?? 'Unknown company';

  const handleOpen = () => {
    setBlocked(savedBlocked);
    setSelectedOrgId('');
    setIsOpen(true);
  };

  const handleAdd = () => {
    if (selectedOrgId && !blocked.includes(selectedOrgId)) setBlocked([...blocked, selectedOrgId]);
    setSelectedOrgId('');
  };

  const handleSave = async () => {
    try {
      await updateMutation.mutateAsync({ blockedOrganisations: blocked });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  return (
    <>
      <SectionCard title="Blocked companies" onEdit={handleOpen} editAriaLabel="Edit blocked companies">
        <p className="text-sm text-muted">
          Recruiters from these companies can't find or view your profile, even when you're visible to recruiters.
        </p>
        {savedBlocked.length > 0 ? (
          isLoadingOrgs ? (
            <div className="flex flex-wrap gap-2 mt-3" aria-busy="true">
              <span className="sr-only">Loading blocked companies…</span>
              {savedBlocked.map((orgId) => (
                <Skeleton key={orgId} className="h-6 w-24 rounded-full" />
              ))}
            </div>
          ) : isOrgsError ? (
            <InlineError
              className="mt-2"
              message={`You're blocking ${savedBlocked.length} ${
                savedBlocked.length === 1 ? 'company' : 'companies'
              }, but we couldn't load their names.`}
              onRetry={() => void refetchOrgs()}
              isRetrying={isFetchingOrgs}
            />
          ) : (
            <ul className="flex flex-wrap gap-2 mt-3" aria-label="Blocked companies">
              {savedBlocked.map((orgId) => (
                <li key={orgId}>
                  <Tag label={orgName(orgId)} />
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="text-sm text-ink mt-3">You haven't blocked any companies.</p>
        )}
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Blocked companies"
        subtitle="Hide your profile from your current employer or other companies."
        isDirty={!sameSet(blocked, savedBlocked)}
        isSubmitting={updateMutation.isPending}
        onSubmit={() => void handleSave()}
        maxWidth="lg"
      >
        {isLoadingOrgs ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Loading companies…
          </p>
        ) : isOrgsError ? (
          <InlineError
            message="Couldn't load the list of companies."
            onRetry={() => void refetchOrgs()}
            isRetrying={isFetchingOrgs}
          />
        ) : (
          <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
            <SelectField
              label="Company"
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              options={[
                { value: '', label: 'Select a company to block' },
                ...orgList.filter((o) => !blocked.includes(o.id)).map((o) => ({ value: o.id, label: o.name })),
              ]}
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={!selectedOrgId}
              className="px-4 py-2.5 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-soft disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              Block
            </button>
          </div>
        )}

        {blocked.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Companies you are blocking">
            {blocked.map((orgId) => (
              <li key={orgId}>
                <Chip
                  label={orgName(orgId)}
                  onRemove={() => setBlocked(blocked.filter((id) => id !== orgId))}
                  removeAriaLabel={`Unblock ${orgName(orgId)}`}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No companies blocked.</p>
        )}
      </Modal>
    </>
  );
};

export default PrivacySection;
