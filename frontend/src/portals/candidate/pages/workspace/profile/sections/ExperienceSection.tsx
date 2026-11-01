// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Experience — logo, title, company, "Jan 2023 – Present • City",
// bullet achievements, ⋮ Edit/Delete. Form: month/year pickers with
// "I currently work here", end-after-start and no-future-date checks.
// ============================================================

import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Briefcase } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { CandidateExperienceItem, CandidateFullProfile } from '../../../../lib/types';
import {
  MONTH_OPTIONS,
  formatDateRange,
  parseMonthYear,
  toMonthYearString,
} from '../../../../lib/format';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { DividedList, DividedListItem, EntityLogo, ItemActions, toBulletLines } from '../shared/ProfileItemParts';
import { SelectField, TextAreaField, TextField } from '../shared/FormFields';

const NOW = new Date();
const CURRENT_YEAR = NOW.getFullYear();
const YEAR_OPTIONS = Array.from({ length: 50 }, (_, i) => String(CURRENT_YEAR - i)).map((y) => ({ value: y, label: y }));
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract', 'Freelance', 'Temporary'];

/** Comparable month index, e.g. Jan 2023 → 2023*12 + 0. */
const monthKey = (month: string, year: string) => Number(year) * 12 + Number(month);
const NOW_KEY = CURRENT_YEAR * 12 + NOW.getMonth();

const experienceItemSchema = z
  .object({
    jobTitle: z.string().trim().min(2, 'Job title is required').max(150, 'Job title cannot exceed 150 characters'),
    company: z.string().trim().min(2, 'Company name is required').max(200, 'Company cannot exceed 200 characters'),
    employmentType: z.string(),
    location: z.string().trim().max(100, 'Location cannot exceed 100 characters').optional(),
    startMonth: z.string().min(1, 'Select a start month'),
    startYear: z.string().min(1, 'Select a start year'),
    currentJob: z.boolean(),
    endMonth: z.string().optional(),
    endYear: z.string().optional(),
    description: z.string().max(2000, 'Description cannot exceed 2000 characters').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.startMonth && v.startYear && monthKey(v.startMonth, v.startYear) > NOW_KEY) {
      ctx.addIssue({ code: 'custom', path: ['startMonth'], message: 'Start date cannot be in the future' });
    }
    if (v.currentJob) return;
    if (!v.endMonth || !v.endYear) {
      ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'Add an end date, or tick "I currently work here"' });
      return;
    }
    if (monthKey(v.endMonth, v.endYear) > NOW_KEY) {
      ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'End date cannot be in the future' });
    } else if (v.startMonth && v.startYear && monthKey(v.endMonth, v.endYear) < monthKey(v.startMonth, v.startYear)) {
      ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'End date must be after the start date' });
    }
  });

type ExperienceFormValues = z.infer<typeof experienceItemSchema>;

const EMPTY_FORM: ExperienceFormValues = {
  jobTitle: '',
  company: '',
  employmentType: 'Full-time',
  location: '',
  startMonth: '',
  startYear: '',
  currentJob: false,
  endMonth: '',
  endYear: '',
  description: '',
};

function toFormValues(item: CandidateExperienceItem): ExperienceFormValues {
  const start = parseMonthYear(item.startDate);
  const end = parseMonthYear(item.endDate);
  return {
    jobTitle: item.jobTitle || (item as any).title || '',
    company: item.company || '',
    employmentType: item.employmentType || 'Full-time',
    location: item.location || '',
    startMonth: start.month !== null ? String(start.month) : '',
    startYear: start.year ? String(start.year) : '',
    currentJob: Boolean(item.currentJob),
    endMonth: end.month !== null ? String(end.month) : '',
    endYear: end.year ? String(end.year) : '',
    description: item.description || '',
  };
}

export interface ExperienceSectionProps {
  profile: CandidateFullProfile;
}

export const ExperienceSection: React.FC<ExperienceSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const experiences = profile.experience || [];
  const isFromResume = Boolean(profile.fromResumeSections?.includes('experience'));

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ExperienceFormValues>({
    resolver: zodResolver(experienceItemSchema),
    defaultValues: EMPTY_FORM,
  });

  const isCurrent = watch('currentJob');

  const handleOpenAdd = () => {
    setEditingIndex(null);
    reset(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    const item = experiences[index];
    if (!item) return;
    setEditingIndex(index);
    reset(toFormValues(item));
    setIsModalOpen(true);
  };

  const onSubmit = async (values: ExperienceFormValues) => {
    const existing = editingIndex !== null ? experiences[editingIndex] : undefined;
    const nextItem: CandidateExperienceItem = {
      ...existing, // keep id and any fields this form doesn't edit
      jobTitle: values.jobTitle.trim(),
      company: values.company.trim(),
      employmentType: values.employmentType,
      location: values.location?.trim() || undefined,
      startDate: toMonthYearString(Number(values.startMonth), Number(values.startYear)),
      endDate: values.currentJob
        ? undefined
        : toMonthYearString(Number(values.endMonth), Number(values.endYear)),
      currentJob: values.currentJob,
      description: values.description?.trim() || undefined,
    };

    const nextList = [...experiences];
    if (editingIndex !== null) nextList[editingIndex] = nextItem;
    else nextList.unshift(nextItem); // newest role first

    try {
      await updateMutation.mutateAsync({ experience: nextList });
      setIsModalOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleteIndex === null) return;
    try {
      await updateMutation.mutateAsync({ experience: experiences.filter((_, i) => i !== deleteIndex) });
      setDeleteIndex(null);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  const deleteTarget = deleteIndex !== null ? experiences[deleteIndex] : undefined;

  return (
    <>
      <SectionCard
        title="Experience"
        fromResume={isFromResume}
        onAdd={handleOpenAdd}
        addAriaLabel="Add experience"
      >
        {experiences.length > 0 ? (
          <DividedList label="Work experience">
            {experiences.map((exp, index) => {
              const title = exp.jobTitle || (exp as any).title || 'Untitled role';
              const dateRange = formatDateRange(exp.startDate, exp.endDate, exp.currentJob);
              const bullets = toBulletLines(exp.description);
              const meta = [dateRange, exp.location].filter(Boolean).join(' • ');

              return (
                <DividedListItem key={exp.id || index}>
                  <div className="flex items-start gap-4">
                    <EntityLogo name={exp.company} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
                      <p className="text-sm text-ink">
                        {exp.company}
                        {exp.employmentType && <span className="text-muted"> · {exp.employmentType}</span>}
                      </p>
                      {meta && <p className="text-xs text-muted mt-0.5">{meta}</p>}
                      {bullets ? (
                        <ul className="mt-2 space-y-1 list-disc pl-5 text-sm text-ink marker:text-muted">
                          {bullets.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      ) : (
                        exp.description && (
                          <p className="mt-2 text-sm text-ink whitespace-pre-line">{exp.description}</p>
                        )
                      )}
                    </div>
                    <ItemActions
                      itemName={`${title}${exp.company ? ` at ${exp.company}` : ''}`}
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
            icon={<Briefcase className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No experience added yet"
            description="Add jobs, internships or freelance work to show your track record."
            actionLabel="Add experience"
            onAction={handleOpenAdd}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndex !== null ? 'Edit experience' : 'Add experience'}
        subtitle="Role, company, dates and key achievements."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="Job title"
          required
          placeholder="e.g. Product Designer"
          maxLength={150}
          error={errors.jobTitle?.message}
          {...register('jobTitle')}
        />
        <TextField
          label="Company"
          required
          placeholder="e.g. Google"
          maxLength={200}
          error={errors.company?.message}
          {...register('company')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SelectField
            label="Employment type"
            options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: t }))}
            {...register('employmentType')}
          />
          <TextField
            label="Location"
            placeholder="e.g. Bengaluru, India"
            maxLength={100}
            error={errors.location?.message}
            {...register('location')}
          />
        </div>

        <fieldset>
          <legend className="block text-xs font-semibold text-ink mb-1">
            Start date <span className="text-danger" aria-hidden="true">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Month"
              options={[{ value: '', label: 'Month' }, ...MONTH_OPTIONS]}
              error={errors.startMonth?.message}
              {...register('startMonth')}
            />
            <SelectField
              label="Year"
              options={[{ value: '', label: 'Year' }, ...YEAR_OPTIONS]}
              error={errors.startYear?.message}
              {...register('startYear')}
            />
          </div>
        </fieldset>

        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer w-fit">
          <Controller
            name="currentJob"
            control={control}
            render={({ field }) => (
              <input
                type="checkbox"
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--color-primary)] cursor-pointer"
              />
            )}
          />
          I currently work here
        </label>

        {!isCurrent && (
          <fieldset>
            <legend className="block text-xs font-semibold text-ink mb-1">
              End date <span className="text-danger" aria-hidden="true">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                label="Month"
                options={[{ value: '', label: 'Month' }, ...MONTH_OPTIONS]}
                error={errors.endMonth?.message}
                {...register('endMonth')}
              />
              <SelectField
                label="Year"
                options={[{ value: '', label: 'Year' }, ...YEAR_OPTIONS]}
                error={errors.endYear?.message}
                {...register('endYear')}
              />
            </div>
          </fieldset>
        )}

        <TextAreaField
          label="Key achievements"
          rows={5}
          maxLength={2000}
          placeholder={'One achievement per line, e.g.\nDesigned and launched features used by 10M+ users\nLed design initiatives across product areas'}
          hint="Each line is shown as a bullet point."
          error={errors.description?.message}
          {...register('description')}
        />
      </Modal>

      <ConfirmDialog
        isOpen={deleteIndex !== null}
        title="Delete experience?"
        message={`Remove ${deleteTarget?.jobTitle || 'this role'}${deleteTarget?.company ? ` at ${deleteTarget.company}` : ''} from your profile?`}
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

export default ExperienceSection;
