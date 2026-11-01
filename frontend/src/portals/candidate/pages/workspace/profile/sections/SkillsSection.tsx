// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Skills — wrapped grey tags. Edit: tag input (Enter / comma to
// add, suggestions from the skills taxonomy), 3–30 skills, no duplicates.
// The backend stores skills as plain strings.
// ============================================================

import React, { useId, useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { Chip } from '../../../../components/Chip';
import { EmptyState } from '../../../../components/EmptyState';
import { SKILLS_TAXONOMY } from '../../../../lib/constants';
import { CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { Tag } from '../shared/ProfileItemParts';

const MIN_SKILLS = 3;
const MAX_SKILLS = 30;
const MAX_SKILL_LENGTH = 50;

/** Plain names, trimmed and de-duplicated case-insensitively (legacy items may be objects). */
function normalizeSkills(raw: CandidateFullProfile['skills']): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const name = (typeof item === 'string' ? item : item?.name || '').trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      result.push(name);
    }
  }
  return result;
}

export interface SkillsSectionProps {
  profile: CandidateFullProfile;
}

export const SkillsSection: React.FC<SkillsSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [inputVal, setInputVal] = useState('');
  const [error, setError] = useState('');
  const inputId = useId();
  const errorId = useId();

  const skills = useMemo(() => normalizeSkills(profile.skills), [profile.skills]);
  const isFromResume = Boolean(profile.fromResumeSections?.includes('skills'));
  const has = (name: string) => draft.some((s) => s.toLowerCase() === name.toLowerCase());

  const handleOpen = () => {
    setDraft(skills);
    setInputVal('');
    setError('');
    setIsOpen(true);
  };

  /** Adds one or more comma-separated skills. */
  const addSkills = (text: string) => {
    const names = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length === 0) return;
    const next = [...draft];
    for (const name of names) {
      if (name.length > MAX_SKILL_LENGTH) {
        setError(`Each skill can be at most ${MAX_SKILL_LENGTH} characters.`);
        return;
      }
      if (next.length >= MAX_SKILLS) {
        setError(`You can add up to ${MAX_SKILLS} skills.`);
        break;
      }
      if (!next.some((s) => s.toLowerCase() === name.toLowerCase())) next.push(name);
    }
    setDraft(next);
    setInputVal('');
    if (next.length < MAX_SKILLS) setError('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault(); // Enter would otherwise submit the modal form
      addSkills(inputVal);
    } else if (e.key === 'Backspace' && !inputVal && draft.length > 0) {
      setDraft(draft.slice(0, -1));
    }
  };

  const handleSave = async () => {
    const finalList = inputVal.trim() ? [...draft, inputVal.trim()] : draft; // include an un-added entry
    if (finalList.length < MIN_SKILLS) {
      setError(`Add at least ${MIN_SKILLS} skills so recruiters can find you.`);
      return;
    }
    try {
      await updateMutation.mutateAsync({ skills: normalizeSkills(finalList).slice(0, MAX_SKILLS) });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const suggestions = SKILLS_TAXONOMY.filter(
    (s) => !has(s) && (!inputVal.trim() || s.toLowerCase().includes(inputVal.trim().toLowerCase())),
  ).slice(0, 8);

  const isDirty =
    JSON.stringify(draft.map((s) => s.toLowerCase())) !== JSON.stringify(skills.map((s) => s.toLowerCase()));

  return (
    <>
      <SectionCard title="Skills" fromResume={isFromResume} onEdit={handleOpen} editAriaLabel="Edit skills">
        {skills.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Skills">
            {skills.map((skill) => (
              <li key={skill.toLowerCase()}>
                <Tag label={skill} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Sparkles className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No skills added yet"
            description={`Add at least ${MIN_SKILLS} skills so recruiters can find you.`}
            actionLabel="Add skills"
            onAction={handleOpen}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Edit skills"
        subtitle={`Add ${MIN_SKILLS}–${MAX_SKILLS} skills, tools or methods.`}
        isDirty={isDirty}
        isSubmitting={updateMutation.isPending}
        onSubmit={() => void handleSave()}
        maxWidth="lg"
      >
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor={inputId} className="block text-xs font-semibold text-ink">
              Add a skill
            </label>
            <span className="text-[11px] text-muted" aria-live="polite">
              {draft.length}/{MAX_SKILLS}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              id={inputId}
              type="text"
              value={inputVal}
              maxLength={MAX_SKILL_LENGTH * 3}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. Figma — press Enter to add"
              aria-describedby={error ? errorId : undefined}
              aria-invalid={Boolean(error)}
              className={`w-full px-3 py-2.5 rounded-lg border bg-white text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand-soft focus:border-brand ${
                error ? 'border-danger' : 'border-line'
              }`}
            />
            <button
              type="button"
              onClick={() => addSkills(inputVal)}
              disabled={!inputVal.trim()}
              className="inline-flex items-center gap-1 px-3 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-soft disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add
            </button>
          </div>
          {error && (
            <p id={errorId} className="text-xs text-danger mt-1" role="alert">
              {error}
            </p>
          )}
        </div>

        {draft.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Your skills">
            {draft.map((skill) => (
              <li key={skill.toLowerCase()}>
                <Chip
                  label={skill}
                  onRemove={() => setDraft(draft.filter((s) => s !== skill))}
                  removeAriaLabel={`Remove ${skill}`}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No skills yet.</p>
        )}

        {suggestions.length > 0 && draft.length < MAX_SKILLS && (
          <div>
            <p className="text-xs font-semibold text-muted mb-1.5">Suggestions</p>
            <ul className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => addSkills(s)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-line-strong text-xs text-ink hover:border-brand hover:text-link focus-visible:outline-2 focus-visible:outline-action"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
};

export default SkillsSection;
