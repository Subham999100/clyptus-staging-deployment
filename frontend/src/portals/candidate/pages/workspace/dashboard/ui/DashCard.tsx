// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// DashCard — white section card (1px border, 12px radius, soft shadow)
// and SectionHeader — section title, optional subtitle and "View All" link.
// ============================================================

import React from 'react';
import { TextButton, TextLink } from './DashButton';

export interface DashCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  /** Remove the default padding (e.g. for edge-to-edge tables). */
  flush?: boolean;
}

export const DashCard: React.FC<DashCardProps> = ({ as: Tag = 'section', flush = false, className = '', children, ...rest }) => (
  <Tag className={`bg-surface rounded-[12px] border border-line shadow-card ${flush ? '' : 'p-5 sm:p-6'} ${className}`} {...rest}>
    {children}
  </Tag>
);

export interface SectionHeaderProps {
  /** Id for the heading, so the card can reference it with aria-labelledby. */
  id: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** "View All …" link, or a button when there is no page yet. */
  action?: { label: string; to: string } | { label: string; onClick: () => void };
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({ id, title, subtitle, action, className = '' }) => (
  <div className={`flex items-start justify-between gap-4 ${className}`}>
    <div className="min-w-0">
      <h2 id={id} className="text-[20px] leading-7 font-bold text-ink">
        {title}
      </h2>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
    {action &&
      ('to' in action ? (
        <TextLink to={action.to} className="mt-1 shrink-0 text-[13px]">
          {action.label}
        </TextLink>
      ) : (
        <TextButton onClick={action.onClick} className="mt-1 shrink-0 text-[13px]">
          {action.label}
        </TextButton>
      ))}
  </div>
);

export default DashCard;
