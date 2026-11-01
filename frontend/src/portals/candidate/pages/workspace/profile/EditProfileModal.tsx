// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: EditProfileModal — header identity: full name, current title,
// headline and "Open to opportunities". (Phone & location are edited in
// PersonalDetailsSection.) Names are title-cased; headlines are kept as typed
// so acronyms like "iOS" or "UX" survive.
// ============================================================

import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '../../../components/Modal';
import { splitFullName } from '../../../lib/name.util';
import { CandidateFullProfile } from '../../../lib/types';
import { useProfileSectionUpdate } from './hooks/useProfileSectionUpdate';
import { TextField } from './shared/FormFields';

function toTitleCase(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

// Limits mirror the onboarding + profile DTOs on the backend.
const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must not exceed 100 characters')
    .regex(/^[a-zA-ZÀ-ɏḀ-ỿ\s.'-]+$/, 'Use letters, spaces, dots, hyphens and apostrophes only'),
  currentJobTitle: z.string().trim().max(150, 'Title must not exceed 150 characters').optional(),
  headline: z
    .string()
    .trim()
    .min(10, 'Headline must be at least 10 characters')
    .max(120, 'Headline must not exceed 120 characters'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: CandidateFullProfile;
}

const toFormValues = (profile: CandidateFullProfile): ProfileFormValues => ({
  fullName: profile.fullName || `${profile.firstName || ''} ${profile.lastName || ''}`.trim(),
  currentJobTitle: profile.currentJobTitle || '',
  headline: profile.headline || '',
});

export const EditProfileModal: React.FC<EditProfileModalProps> = ({ isOpen, onClose, profile }) => {
  const updateMutation = useProfileSectionUpdate();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: toFormValues(profile),
  });

  // Re-seed from the latest profile every time the modal opens
  useEffect(() => {
    if (isOpen) reset(toFormValues(profile));
  }, [isOpen]); // only on open — don't clobber edits when a background refetch lands

  const headlineLength = watch('headline')?.length ?? 0;

  const onSubmit = async (values: ProfileFormValues) => {
    const fullName = toTitleCase(values.fullName);
    const { firstName, lastName } = splitFullName(fullName);
    try {
      await updateMutation.mutateAsync({
        firstName,
        lastName: lastName ?? undefined,
        fullName,
        currentJobTitle: values.currentJobTitle?.trim() || '',
        headline: values.headline.trim().replace(/\s+/g, ' '),
      });
      onClose();
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit profile"
      subtitle="Your name, title and headline appear at the top of your profile."
      isDirty={isDirty}
      isSubmitting={isSubmitting || updateMutation.isPending}
      onSubmit={handleSubmit(onSubmit)}
      maxWidth="lg"
    >
      <TextField
        label="Full name"
        required
        autoComplete="name"
        placeholder="e.g. Sarah Khan"
        maxLength={100}
        error={errors.fullName?.message}
        {...register('fullName')}
      />
      <TextField
        label="Current title"
        placeholder="e.g. Product Designer"
        maxLength={150}
        autoComplete="organization-title"
        error={errors.currentJobTitle?.message}
        {...register('currentJobTitle')}
      />
      <TextField
        label="Headline"
        required
        placeholder="e.g. Product Designer | UX Research, Figma & Design Systems"
        maxLength={120}
        hint={`${headlineLength}/120 characters · at least 10`}
        error={errors.headline?.message}
        {...register('headline')}
      />
      <p className="text-xs text-muted">Change your job-seeking status from the status pill next to your location.</p>
    </Modal>
  );
};

export default EditProfileModal;
