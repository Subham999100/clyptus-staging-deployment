// Shared zod rules for the profile edit forms.
import { z } from 'zod';
import { safeExternalUrl } from '../../../../lib/format';

/** Optional web link: empty is fine, otherwise must be http(s) (bare domains allowed). */
export const optionalWebUrl = (message = 'Enter a valid web link, e.g. github.com/you/project') =>
  z
    .string()
    .trim()
    .max(500, 'Link cannot exceed 500 characters')
    .optional()
    .refine((v) => !v || safeExternalUrl(v) !== null, { message });

/** Normalises a validated optional link for saving (adds https://), or undefined when empty. */
export const toSavedUrl = (value?: string) => (value && value.trim() ? safeExternalUrl(value) ?? undefined : undefined);

/** "Figma, User research,  Prototyping" → ["Figma", "User research", "Prototyping"] (deduped). */
export const splitCommaList = (value?: string) =>
  Array.from(new Set((value || '').split(',').map((t) => t.trim()).filter(Boolean)));
