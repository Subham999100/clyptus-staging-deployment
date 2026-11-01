// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// DashboardImage — local illustration from src/assets/dashboard/, or a
// neutral placeholder until the file is added. The folder is globbed at
// build time, so dropping the file in is enough (no code change, and a
// missing file never breaks the build).
// ============================================================

import React from 'react';
import { ImageIcon } from 'lucide-react';

const ASSETS = import.meta.glob('/src/assets/dashboard/*.{png,jpg,jpeg,webp,svg}', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

/** URL of `src/assets/dashboard/<fileName>`, or undefined if it isn't there yet. */
export function getDashboardAsset(fileName: string): string | undefined {
  return ASSETS[`/src/assets/dashboard/${fileName}`];
}

export interface DashboardImageProps {
  /** File name inside src/assets/dashboard/, e.g. "hero-illustration.png". */
  fileName: string;
  /** Alt text; pass "" for purely decorative images. */
  alt: string;
  className?: string;
  /** Classes for the placeholder only (defaults to the image classes). */
  placeholderClassName?: string;
}

export const DashboardImage: React.FC<DashboardImageProps> = ({ fileName, alt, className = '', placeholderClassName }) => {
  const src = getDashboardAsset(fileName);
  if (src) return <img src={src} alt={alt} loading="lazy" className={className} />;

  return (
    <div
      aria-hidden="true"
      data-placeholder={fileName}
      className={`flex items-center justify-center bg-chip border border-dashed border-line-strong text-muted rounded-[12px] ${
        placeholderClassName ?? className
      }`}
    >
      <ImageIcon className="w-6 h-6" />
    </div>
  );
};

export default DashboardImage;
