// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Education — logo, degree, institute, "2017 – 2021 • City",
// description, ⋮ Edit/Delete. Form validates end year ≥ start year
// (end year may be in the future for an expected graduation).
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { GraduationCap } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { POPULAR_INSTITUTIONS } from '../../../../lib/constants';
import { CandidateEducationItem, CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { DividedList, DividedListItem, EntityLogo, ItemActions } from '../shared/ProfileItemParts';
import { SelectField, TextAreaField, TextField } from '../shared/FormFields';

const CURRENT_YEAR = new Date().getFullYear();
// Backend accepts 1950–2100; offer up to 6 years ahead for expected graduation.
const YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR + 6 - 1950 + 1 }, (_, i) => String(CURRENT_YEAR + 6 - i)).map(
  (y) => ({ value: y, label: y }),
);

const educationItemSchema = z
  .object({
    degree: z.string().trim().min(2, 'Degree is required').max(150, 'Degree cannot exceed 150 characters'),
    fieldOfStudy: z.string().trim().max(150, 'Field of study cannot exceed 150 characters').optional(),
    institution: z.string().trim().min(2, 'Institution is required').max(200, 'Institution cannot exceed 200 characters'),
    location: z.string().trim().max(100, 'Location cannot exceed 100 characters').optional(),
    startYear: z.string().min(1, 'Select a start year'),
    endYear: z.string().min(1, 'Select an end (or expected) year'),
    grade: z.string().trim().max(50, 'Grade cannot exceed 50 characters').optional(),
    description: z.string().max(1000, 'Description cannot exceed 1000 characters').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.startYear && v.endYear && Number(v.endYear) < Number(v.startYear)) {
      ctx.addIssue({ code: 'custom', path: ['endYear'], message: 'End year must be the same as or after the start year' });
    }
    if (v.startYear && Number(v.startYear) > CURRENT_YEAR) {
      ctx.addIssue({ code: 'custom', path: ['startYear'], message: 'Start year cannot be in the future' });
    }
  });

type EducationFormValues = z.infer<typeof educationItemSchema>;

const EMPTY_FORM: EducationFormValues = {
  degree: '',
  fieldOfStudy: '',
  institution: '',
  location: '',
  startYear: '',
  endYear: '',
  grade: '',
  description: '',
};

export interface EducationSectionProps {
  profile: CandidateFullProfile;
}

export const EducationSection: React.FC<EducationSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const educationList = profile.education || [];
  const isFromResume = Boolean(profile.fromResumeSections?.includes('education'));

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<EducationFormValues>({
    resolver: zodResolver(educationItemSchema),
    defaultValues: EMPTY_FORM,
  });

  const handleOpenAdd = () => {
    setEditingIndex(null);
    reset(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    const edu = educationList[index];
    if (!edu) return;
    setEditingIndex(index);
    reset({
      degree: edu.degree || '',
      fieldOfStudy: edu.fieldOfStudy || '',
      institution: edu.institution || '',
      location: edu.location || '',
      startYear: edu.startYear ? String(edu.startYear) : '',
      endYear: edu.endYear ? String(edu.endYear) : '',
      grade: edu.grade || '',
      description: edu.description || '',
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (values: EducationFormValues) => {
    const existing = editingIndex !== null ? educationList[editingIndex] : undefined;
    const nextItem: CandidateEducationItem = {
      ...existing,
      degree: values.degree.trim(),
      fieldOfStudy: values.fieldOfStudy?.trim() || undefined,
      institution: values.institution.trim(),
      location: values.location?.trim() || undefined,
      startYear: Number(values.startYear),
      endYear: Number(values.endYear),
      grade: values.grade?.trim() || undefined,
      description: values.description?.trim() || undefined,
    };
    const nextList = [...educationList];
    if (editingIndex !== null) nextList[editingIndex] = nextItem;
    else nextList.unshift(nextItem);

    try {
      await updateMutation.mutateAsync({ education: nextList });
      setIsModalOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleteIndex === null) return;
    try {
      await updateMutation.mutateAsync({ education: educationList.filter((_, i) => i !== deleteIndex) });
      setDeleteIndex(null);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  const deleteTarget = deleteIndex !== null ? educationList[deleteIndex] : undefined;

  return (
    <>
      <SectionCard
        title="Education"
        fromResume={isFromResume}
        onAdd={handleOpenAdd}
        addAriaLabel="Add education"
      >
        {educationList.length > 0 ? (
          <DividedList label="Education">
            {educationList.map((edu, index) => {
              const degree = [edu.degree, edu.fieldOfStudy].filter(Boolean).join(' in ') || 'Education';
              const years = [edu.startYear, edu.endYear].filter(Boolean).join(' – ');
              const meta = [years, edu.location].filter(Boolean).join(' • ');
              return (
                <DividedListItem key={edu.id || index}>
                  <div className="flex items-start gap-4">
                    <EntityLogo name={edu.institution} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-semibold text-ink">{degree}</h3>
                      {edu.institution && <p className="text-sm text-ink">{edu.institution}</p>}
                      {meta && <p className="text-xs text-muted mt-0.5">{meta}</p>}
                      {edu.grade && <p className="text-xs text-muted mt-0.5">Grade: {edu.grade}</p>}
                      {edu.description && (
                        <p className="mt-2 text-sm text-ink whitespace-pre-line">{edu.description}</p>
                      )}
                    </div>
                    <ItemActions
                      itemName={`${degree}${edu.institution ? ` at ${edu.institution}` : ''}`}
                      onEdit={() => handleOpenEdit(index)}
                      onDelete={() => setDeleteIndex(index)}
                    />
                  </div>
                </DividedListItem>
              );
            })}
          </DividedList>
        ) : (
          <EmptyState
            icon={<GraduationCap className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No education added yet"
            description="Add your degrees, colleges and academic achievements."
            actionLabel="Add education"
            onAction={handleOpenAdd}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndex !== null ? 'Edit education' : 'Add education'}
        subtitle="Degree, institute, years and highlights."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField
            label="Degree"
            required
            placeholder="e.g. B.Des"
            maxLength={150}
            error={errors.degree?.message}
            {...register('degree')}
          />
          <TextField
            label="Field of study"
            placeholder="e.g. Interaction Design"
            maxLength={150}
            error={errors.fieldOfStudy?.message}
            {...register('fieldOfStudy')}
          />
        </div>
        <TextField
          label="Institution"
          required
          list="education-institutions"
          placeholder="e.g. National Institute of Design (NID)"
          maxLength={200}
          error={errors.institution?.message}
          {...register('institution')}
        />
        <datalist id="education-institutions">
          {POPULAR_INSTITUTIONS.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectField
            label="Start year"
            required
            options={[{ value: '', label: 'Year' }, ...YEAR_OPTIONS]}
            error={errors.startYear?.message}
            {...register('startYear')}
          />
          <SelectField
            label="End year (or expected)"
            required
            options={[{ value: '', label: 'Year' }, ...YEAR_OPTIONS]}
            error={errors.endYear?.message}
            {...register('endYear')}
          />
          <TextField
            label="Grade"
            placeholder="e.g. 8.6 CGPA"
            maxLength={50}
            error={errors.grade?.message}
            {...register('grade')}
          />
        </div>
        <TextField
          label="Location"
          placeholder="e.g. Ahmedabad, India"
          maxLength={100}
          error={errors.location?.message}
          {...register('location')}
        />
        <TextAreaField
          label="Description"
          rows={3}
          maxLength={1000}
          placeholder="e.g. Focused on human-centred design. Graduated with Distinction."
          error={errors.description?.message}
          {...register('description')}
        />
      </Modal>

      <ConfirmDialog
        isOpen={deleteIndex !== null}
        title="Delete education?"
        message={`Remove ${deleteTarget?.degree || 'this entry'}${deleteTarget?.institution ? ` at ${deleteTarget.institution}` : ''} from your profile?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={updateMutation.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteIndex(null)}
      />
    </>
  );
};

export default EducationSection;
