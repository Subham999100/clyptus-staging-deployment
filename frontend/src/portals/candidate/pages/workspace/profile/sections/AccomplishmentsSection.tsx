// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Accomplishments — awards and recognitions
// (title, description, year, award/medal icon). Add / Edit / Delete.
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Medal, Trophy } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { CandidateAccomplishmentItem, CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { DividedList, DividedListItem, ItemActions } from '../shared/ProfileItemParts';
import { SelectField, TextAreaField, TextField } from '../shared/FormFields';

const CURRENT_YEAR = new Date().getFullYear();

const accomplishmentSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(200, 'Title cannot exceed 200 characters'),
  description: z.string().trim().max(1000, 'Description cannot exceed 1000 characters').optional(),
  year: z
    .string()
    .optional()
    .refine((v) => !v || (/^\d{4}$/.test(v) && Number(v) >= 1950 && Number(v) <= CURRENT_YEAR + 1), {
      message: `Enter a year between 1950 and ${CURRENT_YEAR + 1}`,
    }),
  type: z.enum(['award', 'medal']),
});

type AccomplishmentFormValues = z.infer<typeof accomplishmentSchema>;

const EMPTY_FORM: AccomplishmentFormValues = { title: '', description: '', year: '', type: 'award' };

export interface AccomplishmentsSectionProps {
  profile: CandidateFullProfile;
}

export const AccomplishmentsSection: React.FC<AccomplishmentsSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const items: CandidateAccomplishmentItem[] = (profile.accomplishments || []).filter((a) => a?.title);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<AccomplishmentFormValues>({
    resolver: zodResolver(accomplishmentSchema),
    defaultValues: EMPTY_FORM,
  });

  const handleOpenAdd = () => {
    setEditingIndex(null);
    reset(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    const item = items[index];
    if (!item) return;
    setEditingIndex(index);
    reset({
      title: item.title,
      description: item.description || '',
      year: item.year ? String(item.year) : '',
      type: item.type === 'medal' ? 'medal' : 'award',
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (values: AccomplishmentFormValues) => {
    const nextItem: CandidateAccomplishmentItem = {
      id: editingIndex !== null ? items[editingIndex]?.id : undefined,
      title: values.title.trim(),
      description: values.description?.trim() || undefined,
      year: values.year ? Number(values.year) : undefined,
      type: values.type,
    };
    const nextList = [...items];
    if (editingIndex !== null) nextList[editingIndex] = nextItem;
    else nextList.push(nextItem);

    try {
      await updateMutation.mutateAsync({ accomplishments: nextList });
      setIsModalOpen(false);
    } catch {
      // The mutation hook shows the error toast and rolls back; keep the modal open.
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleteIndex === null) return;
    try {
      await updateMutation.mutateAsync({ accomplishments: items.filter((_, i) => i !== deleteIndex) });
      setDeleteIndex(null);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  return (
    <>
      <SectionCard title="Accomplishments" onAdd={handleOpenAdd} addAriaLabel="Add accomplishment">
        {items.length > 0 ? (
          <DividedList label="Accomplishments">
            {items.map((item, index) => {
              const Icon = item.type === 'medal' ? Medal : Trophy;
              const meta = [item.description, item.year].filter(Boolean).join(' • ');
              return (
                <DividedListItem key={item.id || index}>
                  <div className="flex items-start gap-4">
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        item.type === 'medal' ? 'bg-brand-soft text-link' : 'bg-warning-soft text-warning'
                      }`}
                      aria-hidden="true"
                    >
                      <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                      {meta && <p className="text-sm text-muted mt-0.5">{meta}</p>}
                    </div>
                    <ItemActions
                      itemName={item.title}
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
            icon={<Trophy className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No accomplishments added yet"
            description="Add awards, competition results or recognition you've received."
            actionLabel="Add accomplishment"
            onAction={handleOpenAdd}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndex !== null ? 'Edit accomplishment' : 'Add accomplishment'}
        subtitle="Awards, honours and recognition."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="Title"
          required
          placeholder="e.g. Design Excellence Award"
          maxLength={200}
          error={errors.title?.message}
          {...register('title')}
        />
        <TextAreaField
          label="Description"
          rows={3}
          placeholder="e.g. Recognised for improving product usability"
          maxLength={1000}
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField
            label="Year"
            inputMode="numeric"
            placeholder={String(CURRENT_YEAR)}
            maxLength={4}
            error={errors.year?.message}
            {...register('year')}
          />
          <SelectField
            label="Type"
            options={[
              { value: 'award', label: 'Award (trophy)' },
              { value: 'medal', label: 'Finalist / medal' },
            ]}
            error={errors.type?.message}
            {...register('type')}
          />
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={deleteIndex !== null}
        title="Delete accomplishment?"
        message="This accomplishment will be removed from your profile."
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

export default AccomplishmentsSection;
