// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Job Preferences — icon + label + value rows: preferred roles,
// location, willing to relocate (+ cities), employment type, work mode,
// expected salary (₹ LPA range) and notice period.
// Salaries are stored as annual rupees and edited in LPA.
// ============================================================

import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Banknote, Briefcase, Clock, Compass, FileText, Home, MapPin, Plane } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { NOTICE_PERIODS, lpaToRupees, rupeesToLpa } from '../../../../lib/constants';
import { CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { CheckboxGroupField, SelectField, TextField } from '../shared/FormFields';
import { splitCommaList } from '../shared/validation';

const JOB_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract'] as const;
const WORK_MODES = ['Remote', 'Hybrid', 'On-site'] as const;
const MAX_LIST = 10;

/** Older records saved "Onsite"; the rest of the portal uses "On-site". */
const normalizeWorkMode = (mode: string) => (mode.toLowerCase().replace(/[^a-z]/g, '') === 'onsite' ? 'On-site' : mode);

const optionalLpa = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) <= 500), {
    message: 'Enter an amount in lakhs, e.g. 18 or 18.5',
  });

const commaList = (label: string) =>
  z
    .string()
    .optional()
    .refine((v) => splitCommaList(v).length <= MAX_LIST, { message: `Add up to ${MAX_LIST} ${label}` });

const preferencesSchema = z
  .object({
    targetRoles: commaList('roles'),
    preferredLocations: commaList('locations'),
    willingToRelocate: z.boolean(),
    relocationCities: commaList('cities'),
    preferredJobTypes: z.array(z.string()).min(1, 'Select at least one employment type'),
    preferredWorkModes: z.array(z.string()).min(1, 'Select at least one work mode'),
    expectedSalaryMin: optionalLpa,
    expectedSalaryMax: optionalLpa,
    noticePeriod: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.expectedSalaryMax && !v.expectedSalaryMin) {
      ctx.addIssue({ code: 'custom', path: ['expectedSalaryMin'], message: 'Add a minimum, or clear the maximum' });
    }
    if (v.expectedSalaryMin && v.expectedSalaryMax && Number(v.expectedSalaryMax) < Number(v.expectedSalaryMin)) {
      ctx.addIssue({ code: 'custom', path: ['expectedSalaryMax'], message: 'Maximum must be at least the minimum' });
    }
  });

type PreferencesFormValues = z.infer<typeof preferencesSchema>;

function toFormValues(profile: CandidateFullProfile): PreferencesFormValues {
  const min = rupeesToLpa(profile.expectedSalary);
  const max = rupeesToLpa(profile.expectedSalaryMax);
  return {
    targetRoles: (profile.targetRoles || []).join(', '),
    preferredLocations: (profile.preferredLocations || []).join(', '),
    willingToRelocate: Boolean(profile.willingToRelocate),
    relocationCities: (profile.relocationCities || []).join(', '),
    preferredJobTypes: profile.preferredJobTypes || [],
    preferredWorkModes: Array.from(new Set((profile.preferredWorkModes || []).map(normalizeWorkMode))),
    expectedSalaryMin: min ? String(min) : '',
    expectedSalaryMax: max ? String(max) : '',
    noticePeriod: profile.noticePeriod || '',
  };
}

export interface JobPreferencesSectionProps {
  profile: CandidateFullProfile;
}

export const JobPreferencesSection: React.FC<JobPreferencesSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);
  const isFromResume = Boolean(profile.fromResumeSections?.includes('jobPreferences'));

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<PreferencesFormValues>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: toFormValues(profile),
  });

  const willingToRelocate = watch('willingToRelocate');

  const handleOpen = () => {
    reset(toFormValues(profile));
    setIsOpen(true);
  };

  const onSubmit = async (values: PreferencesFormValues) => {
    const minLpa = values.expectedSalaryMin ? Number(values.expectedSalaryMin) : null;
    const maxLpa = values.expectedSalaryMax ? Number(values.expectedSalaryMax) : null;
    try {
      await updateMutation.mutateAsync({
        targetRoles: splitCommaList(values.targetRoles),
        preferredLocations: splitCommaList(values.preferredLocations),
        willingToRelocate: values.willingToRelocate,
        relocationCities: values.willingToRelocate ? splitCommaList(values.relocationCities) : [],
        preferredJobTypes: values.preferredJobTypes,
        preferredWorkModes: values.preferredWorkModes,
        // null clears a stored value
        expectedSalary: lpaToRupees(minLpa),
        expectedSalaryMax: maxLpa && maxLpa !== minLpa ? lpaToRupees(maxLpa) : null,
        noticePeriod: values.noticePeriod || '',
      });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  // ---- View ----
  const join = (list?: string[]) => (list && list.length > 0 ? list.join(' / ') : '');
  const relocationCities = profile.relocationCities || [];
  const minLpa = rupeesToLpa(profile.expectedSalary);
  const maxLpa = rupeesToLpa(profile.expectedSalaryMax);
  const salary =
    minLpa && maxLpa && maxLpa !== minLpa ? `₹${minLpa} – ${maxLpa} LPA` : minLpa || maxLpa ? `₹${minLpa || maxLpa} LPA` : '';

  const preferenceRows = [
    { label: 'Preferred roles', icon: Briefcase, value: join(profile.targetRoles) },
    { label: 'Preferred location', icon: MapPin, value: join(profile.preferredLocations) },
    {
      label: 'Willing to relocate',
      icon: Plane,
      value: profile.willingToRelocate
        ? `Yes${relocationCities.length ? ` — ${relocationCities.join(', ')}` : ''}`
        : '',
    },
    { label: 'Employment type', icon: FileText, value: join(profile.preferredJobTypes) },
    { label: 'Work mode', icon: Home, value: join((profile.preferredWorkModes || []).map(normalizeWorkMode)) },
    { label: 'Expected salary', icon: Banknote, value: salary },
    { label: 'Notice period', icon: Clock, value: profile.noticePeriod || '' },
  ];
  const hasPreferences = preferenceRows.some((row) => row.value);

  const noticeOptions = Array.from(new Set([...NOTICE_PERIODS, ...(profile.noticePeriod ? [profile.noticePeriod] : [])]));

  return (
    <>
      <SectionCard
        title="Job Preferences"
        fromResume={isFromResume}
        onEdit={handleOpen}
        editAriaLabel="Edit job preferences"
      >
        {hasPreferences ? (
          <dl className="space-y-4">
            {preferenceRows
              .filter((row) => row.value)
              .map((row) => (
                <div key={row.label} className="flex items-start gap-3">
                  <row.icon className="w-5 h-5 text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-sm font-medium text-ink">{row.label}</dt>
                    <dd className="text-sm text-muted break-words">{row.value}</dd>
                  </div>
                </div>
              ))}
          </dl>
        ) : (
          <EmptyState
            icon={<Compass className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No preferences set yet"
            description="Tell recruiters the roles, locations and salary you're looking for."
            actionLabel="Set preferences"
            onAction={handleOpen}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Edit job preferences"
        subtitle="Helps recruiters match you with the right roles."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="xl"
      >
        <TextField
          label="Preferred roles"
          placeholder="e.g. Product Designer, Senior UX Designer"
          hint="Separate roles with commas (up to 10)."
          error={errors.targetRoles?.message}
          {...register('targetRoles')}
        />
        <TextField
          label="Preferred locations"
          placeholder="e.g. Bengaluru, Remote"
          hint="Separate locations with commas (up to 10)."
          error={errors.preferredLocations?.message}
          {...register('preferredLocations')}
        />

        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer w-fit">
          <input
            type="checkbox"
            className="w-4 h-4 rounded accent-[var(--color-primary)] cursor-pointer"
            {...register('willingToRelocate')}
          />
          I'm willing to relocate
        </label>
        {willingToRelocate && (
          <TextField
            label="Cities you'd move to"
            placeholder="e.g. Hyderabad, Pune, Mumbai"
            hint="Leave empty for anywhere."
            error={errors.relocationCities?.message}
            {...register('relocationCities')}
          />
        )}

        <Controller
          name="preferredJobTypes"
          control={control}
          render={({ field }) => (
            <CheckboxGroupField
              legend="Employment type"
              required
              options={JOB_TYPES}
              value={field.value}
              onChange={field.onChange}
              error={errors.preferredJobTypes?.message}
            />
          )}
        />
        <Controller
          name="preferredWorkModes"
          control={control}
          render={({ field }) => (
            <CheckboxGroupField
              legend="Work mode"
              required
              options={WORK_MODES}
              value={field.value}
              onChange={field.onChange}
              error={errors.preferredWorkModes?.message}
            />
          )}
        />

        <fieldset>
          <legend className="block text-xs font-semibold text-ink mb-1">Expected salary (₹ lakhs per annum)</legend>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Minimum (LPA)"
              inputMode="decimal"
              placeholder="18"
              error={errors.expectedSalaryMin?.message}
              {...register('expectedSalaryMin')}
            />
            <TextField
              label="Maximum (LPA)"
              inputMode="decimal"
              placeholder="24"
              error={errors.expectedSalaryMax?.message}
              {...register('expectedSalaryMax')}
            />
          </div>
        </fieldset>

        <SelectField
          label="Notice period"
          options={[{ value: '', label: 'Select notice period' }, ...noticeOptions.map((p) => ({ value: p, label: p }))]}
          {...register('noticePeriod')}
        />
      </Modal>
    </>
  );
};

export default JobPreferencesSection;
