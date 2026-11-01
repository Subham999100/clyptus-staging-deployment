// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Languages — bordered cards with a signal-bar proficiency icon
// (full green: Native/Professional, partial orange: Conversational/Basic).
// "Edit" opens one list editor: add / change level / remove languages.
// ============================================================

import React, { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Languages as LanguagesIcon, Plus, Trash2 } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { LANGUAGE_PROFICIENCIES } from '../../../../lib/constants';
import { CandidateFullProfile, CandidateLanguageItem } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { SelectField, TextField } from '../shared/FormFields';

type Proficiency = (typeof LANGUAGE_PROFICIENCIES)[number];
const MAX_LANGUAGES = 20;

/** Older records use 'Fluent' (and free text); map them onto the design's four levels. */
function normalizeProficiency(value?: string | null): Proficiency {
  const match = LANGUAGE_PROFICIENCIES.find((l) => l.toLowerCase() === value?.trim().toLowerCase());
  return match ?? 'Professional';
}

const BARS_BY_LEVEL: Record<Proficiency, number> = { Native: 4, Professional: 4, Conversational: 2, Basic: 1 };

/** Signal-bar icon: full green for Native/Professional, partial orange for lower levels. */
const LanguageLevelBars: React.FC<{ proficiency: string }> = ({ proficiency }) => {
  const filled = BARS_BY_LEVEL[normalizeProficiency(proficiency)];
  const fillClass = filled === 4 ? 'bg-success' : 'bg-brand';
  return (
    <span className="flex items-end gap-[3px] h-5 shrink-0" aria-hidden="true">
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={`w-1 rounded-sm ${bar <= filled ? fillClass : 'bg-line'}`}
          style={{ height: `${bar * 25}%` }}
        />
      ))}
    </span>
  );
};

/** Accepts plain strings (legacy) and objects; drops empty names. */
function normalizeLanguages(raw: CandidateFullProfile['languages']): CandidateLanguageItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item.trim() ? { name: item.trim(), proficiency: 'Professional' } : null;
      const name = item?.name?.trim();
      return name ? { name, proficiency: normalizeProficiency(item.proficiency) } : null;
    })
    .filter((item): item is CandidateLanguageItem => item !== null);
}

const languagesSchema = z.object({
  languages: z
    .array(
      z.object({
        name: z.string().trim().min(2, 'Enter a language').max(100, 'Language cannot exceed 100 characters'),
        proficiency: z.enum(LANGUAGE_PROFICIENCIES),
      }),
    )
    .max(MAX_LANGUAGES, `Add up to ${MAX_LANGUAGES} languages`)
    .superRefine((list, ctx) => {
      const seen = new Set<string>();
      list.forEach((lang, i) => {
        const key = lang.name.trim().toLowerCase();
        if (key && seen.has(key)) {
          ctx.addIssue({ code: 'custom', path: [i, 'name'], message: `${lang.name.trim()} is already listed` });
        }
        seen.add(key);
      });
    }),
});

type LanguagesFormValues = z.infer<typeof languagesSchema>;

export interface LanguagesSectionProps {
  profile: CandidateFullProfile;
}

export const LanguagesSection: React.FC<LanguagesSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);

  const languages = normalizeLanguages(profile.languages);
  const isFromResume = Boolean(profile.fromResumeSections?.includes('languages'));

  const toFormValues = (): LanguagesFormValues => ({
    languages: languages.map((l) => ({ name: l.name, proficiency: normalizeProficiency(l.proficiency) })),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<LanguagesFormValues>({
    resolver: zodResolver(languagesSchema),
    defaultValues: toFormValues(),
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'languages' });

  const handleOpen = () => {
    const values = toFormValues();
    // Opening on an empty list starts with one blank row, ready to type
    reset(values.languages.length ? values : { languages: [{ name: '', proficiency: 'Professional' }] });
    setIsOpen(true);
  };

  const addRow = () => {
    append({ name: '', proficiency: 'Professional' });
    window.setTimeout(() => setFocus(`languages.${fields.length}.name`), 0);
  };

  const onSubmit = async (values: LanguagesFormValues) => {
    try {
      await updateMutation.mutateAsync({
        languages: values.languages.map((l) => ({ name: l.name.trim(), proficiency: l.proficiency })),
      });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  return (
    <>
      <SectionCard
        title="Languages"
        fromResume={isFromResume}
        onEdit={handleOpen}
        editAriaLabel="Edit languages"
      >
        {languages.length > 0 ? (
          <ul className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 gap-3" aria-label="Languages">
            {languages.map((lang) => (
              <li key={lang.name} className="flex items-center gap-3 p-3 rounded-[10px] border border-line bg-white">
                <LanguageLevelBars proficiency={lang.proficiency} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{lang.name}</p>
                  <p className="text-xs text-muted">{normalizeProficiency(lang.proficiency)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<LanguagesIcon className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No languages added yet"
            description="Add the languages you speak and how well you speak them."
            actionLabel="Add languages"
            onAction={handleOpen}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Edit languages"
        subtitle="Native and Professional show full bars; Conversational and Basic show partial bars."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        {fields.length === 0 && <p className="text-sm text-muted">No languages. Add one below, or save to clear the list.</p>}
        <ul className="space-y-3">
          {fields.map((field, index) => (
            <li key={field.id} className="grid grid-cols-[1fr_150px_auto] gap-2 items-start">
              <TextField
                label={`Language ${index + 1}`}
                placeholder="e.g. English"
                maxLength={100}
                error={errors.languages?.[index]?.name?.message}
                {...register(`languages.${index}.name` as const)}
              />
              <SelectField
                label="Level"
                options={LANGUAGE_PROFICIENCIES.map((l) => ({ value: l, label: l }))}
                {...register(`languages.${index}.proficiency` as const)}
              />
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={`Remove language ${index + 1}`}
                className="mt-6 p-2 rounded-lg text-muted hover:text-danger hover:bg-danger-soft transition-colors focus-visible:outline-2 focus-visible:outline-action"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {errors.languages?.message && (
          <p className="text-xs text-danger" role="alert">
            {errors.languages.message}
          </p>
        )}
        {fields.length < MAX_LANGUAGES && (
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:text-link-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action rounded"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add language
          </button>
        )}
      </Modal>
    </>
  );
};

export default LanguagesSection;
