// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: SectionCard
// White profile card: serif title on the left, orange "Edit" / "Add"
// actions on the right, optional count and "From resume" badges
// ============================================================

import React from 'react';
import { Pencil, Plus } from 'lucide-react';

export interface SectionCardProps {
  title: string;
  count?: number;
  fromResume?: boolean;
  onEdit?: () => void;
  editAriaLabel?: string;
  onAdd?: () => void;
  addAriaLabel?: string;
  actionButton?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const actionClass =
  'inline-flex items-center gap-1.5 px-2 py-1 -mr-2 rounded-lg text-xs font-semibold text-link hover:text-link-hover hover:bg-brand-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action';

export const SectionCard: React.FC<SectionCardProps> = ({
  title,
  count,
  fromResume,
  onEdit,
  editAriaLabel,
  onAdd,
  addAriaLabel,
  actionButton,
  children,
  className = '',
}) => {
  const headingId = `section-heading-${title.toLowerCase().replace(/\s+/g, '-')}`;

  return (
    <section
      className={`bg-white rounded-[12px] border border-line p-5 sm:p-6 shadow-card ${className}`}
      aria-labelledby={headingId}
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <h2 id={headingId} className="candidate-heading text-lg font-bold text-ink">
            {title}
          </h2>

          {typeof count === 'number' && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-soft text-muted">
              {count}
            </span>
          )}

          {fromResume && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-brand-soft text-link flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-brand inline-block" aria-hidden="true" />
              From resume - review
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {actionButton}
          {onAdd && (
            <button type="button" onClick={onAdd} aria-label={addAriaLabel || `Add ${title}`} className={actionClass}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          )}
          {onEdit && (
            <button type="button" onClick={onEdit} aria-label={editAriaLabel || `Edit ${title}`} className={actionClass}>
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
        </div>
      </div>

      <div className="text-ink text-sm leading-relaxed">{children}</div>
    </section>
  );
};
export default SectionCard;
