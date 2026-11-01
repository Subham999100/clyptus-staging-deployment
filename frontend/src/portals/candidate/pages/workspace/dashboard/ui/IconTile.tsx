// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// IconTile — tinted rounded square holding a section icon.
// ============================================================

import React from 'react';

export type IconTileTone = 'brand' | 'violet';
export type IconTileSize = 'sm' | 'md' | 'lg';

const TONES: Record<IconTileTone, string> = {
  brand: 'bg-brand-soft text-action',
  violet: 'bg-violet-soft text-violet',
};

const SIZES: Record<IconTileSize, string> = {
  sm: 'w-9 h-9 rounded-[10px] [&>svg]:w-[18px] [&>svg]:h-[18px]',
  md: 'w-11 h-11 rounded-[12px] [&>svg]:w-5 [&>svg]:h-5',
  lg: 'w-12 h-12 rounded-[12px] [&>svg]:w-[22px] [&>svg]:h-[22px]',
};

export interface IconTileProps {
  icon: React.ReactNode;
  tone?: IconTileTone;
  size?: IconTileSize;
  className?: string;
}

/** Decorative: the text next to it carries the meaning. */
export const IconTile: React.FC<IconTileProps> = ({ icon, tone = 'brand', size = 'md', className = '' }) => (
  <span aria-hidden="true" className={`inline-flex items-center justify-center shrink-0 ${TONES[tone]} ${SIZES[size]} ${className}`}>
    {icon}
  </span>
);

export default IconTile;
