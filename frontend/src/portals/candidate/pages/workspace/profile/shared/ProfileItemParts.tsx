// ============================================================
// Clyptus Job Portal - Candidate Portal
// Small view building blocks shared by the profile sections:
// logo tile, orange "View … →" link, divided item list, item actions.
// ============================================================

import React from 'react';
import { ArrowRight, Pencil, Trash2 } from 'lucide-react';
import { KebabMenu } from '../../../../components/KebabMenu';
import { getCompanyInitials, safeExternalUrl } from '../../../../lib/format';

/**
 * Logo tile for companies, institutes and issuers. Profiles don't store logos yet,
 * so this shows initials (or an icon) in a neutral rounded tile.
 */
export const EntityLogo: React.FC<{ name?: string | null; icon?: React.ReactNode; size?: 'md' | 'lg' }> = ({
  name,
  icon,
  size = 'md',
}) => (
  <div
    aria-hidden="true"
    className={`${size === 'lg' ? 'w-14 h-14 text-base' : 'w-12 h-12 text-sm'} shrink-0 rounded-full bg-white border border-line shadow-[0_1px_2px_rgba(23,22,20,0.06)] flex items-center justify-center font-bold text-ink select-none`}
  >
    {icon ?? getCompanyInitials(name)}
  </div>
);

/** Orange external link ("View project →"). Renders nothing for unsafe or empty URLs. */
export const ArrowLink: React.FC<{ href?: string | null; children: React.ReactNode; ariaLabel?: string }> = ({
  href,
  children,
  ariaLabel,
}) => {
  const safe = safeExternalUrl(href);
  if (!safe) return null;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:text-link-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action rounded"
    >
      {children}
      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
    </a>
  );
};

/** Vertical list with a divider between items, as in the design. */
export const DividedList: React.FC<{ children: React.ReactNode; label?: string }> = ({ children, label }) => (
  <ul className="divide-y divide-line" aria-label={label}>
    {children}
  </ul>
);

export const DividedListItem: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <li className="py-4 first:pt-0 last:pb-0">{children}</li>
);

/** Standard ⋮ menu with Edit and Delete. */
export const ItemActions: React.FC<{ itemName: string; onEdit: () => void; onDelete: () => void }> = ({
  itemName,
  onEdit,
  onDelete,
}) => (
  <KebabMenu
    label={`Actions for ${itemName}`}
    items={[
      { label: 'Edit', onSelect: onEdit, icon: <Pencil className="w-3.5 h-3.5 text-muted" aria-hidden="true" /> },
      { label: 'Delete', onSelect: onDelete, danger: true, icon: <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> },
    ]}
  />
);

/** Splits a free-text description into bullet lines when it is written as a list. */
export function toBulletLines(text?: string | null): string[] | null {
  if (!text) return null;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-•*▪]\s*/, '').trim())
    .filter(Boolean);
  return lines.length > 1 || /^\s*[-•*▪]/.test(text) ? lines : null;
}

/** Light grey rounded tag used for skills and tools. */
export const Tag: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-soft text-ink">
    {label}
  </span>
);

/** Simple brand marks (lucide-react ships no brand icons). Decorative: label the link instead. */
export const LinkedInIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <rect width="24" height="24" rx="4" fill="#0A66C2" />
    <path
      fill="#fff"
      d="M7.1 9.6h2.4V17H7.1V9.6Zm1.2-3.7a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm2.7 3.7h2.3v1h.1c.3-.6 1.1-1.2 2.3-1.2 2.4 0 2.9 1.6 2.9 3.7V17h-2.4v-3.4c0-.8 0-1.9-1.2-1.9s-1.4.9-1.4 1.8V17H11V9.6Z"
    />
  </svg>
);

export const GitHubIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true" fill="currentColor">
    <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5Z" />
  </svg>
);
