// Preset profile covers, saved as coverUrl = "preset:<id>".
import type { CSSProperties } from 'react';

export interface CoverPreset {
  id: string;
  name: string;
  style: CSSProperties;
}

export const PRESET_COVERS: CoverPreset[] = [
  { id: 'tint', name: 'Brand Tint', style: { backgroundColor: '#F3D9C4' } },
  { id: 'sunset', name: 'Sunset Amber', style: { background: 'linear-gradient(135deg, #FFF1E6 0%, #FED7AA 50%, #FDBA74 100%)' } },
  { id: 'terracotta', name: 'Terracotta Dark', style: { background: 'linear-gradient(135deg, #C2410C 0%, #EA580C 50%, #9A3412 100%)' } },
  { id: 'sage', name: 'Soft Sage', style: { background: 'linear-gradient(135deg, #E6EFE9 0%, #D1E5D8 100%)' } },
  { id: 'sandstone', name: 'Sandstone Dune', style: { background: 'linear-gradient(135deg, #FAF6F1 0%, #E8DFD4 50%, #D7C7B8 100%)' } },
  { id: 'midnight', name: 'Midnight Slate', style: { background: 'linear-gradient(135deg, #1E293B 0%, #334155 100%)' } },
];

export const PRESET_PREFIX = 'preset:';

/** Resolves a stored coverUrl to a preset, an image URL, or nothing. */
export function resolveCover(coverUrl?: string | null): { preset: CoverPreset | null; imageUrl: string | null } {
  if (!coverUrl) return { preset: null, imageUrl: null };
  if (coverUrl.startsWith(PRESET_PREFIX)) {
    const id = coverUrl.slice(PRESET_PREFIX.length);
    return { preset: PRESET_COVERS.find((p) => p.id === id) ?? null, imageUrl: null };
  }
  return { preset: null, imageUrl: coverUrl };
}
