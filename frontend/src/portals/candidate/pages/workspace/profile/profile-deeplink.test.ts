// ============================================================
// Profile deep link helpers used by the Dashboard and navbar
// (?section=<key>[&edit=1] on /candidate/profile).
// ============================================================

import { describe, it, expect } from 'vitest';
import { isProfileSectionKey, profileSectionHref } from './profileSections';

describe('profile deep links', () => {
  it('builds section links, optionally opening the form', () => {
    expect(profileSectionHref('video')).toBe('/candidate/profile?section=video');
    expect(profileSectionHref('about', true)).toBe('/candidate/profile?section=about&edit=1');
  });

  it('accepts only known section keys from the URL', () => {
    expect(isProfileSectionKey('jobPreferences')).toBe(true);
    expect(isProfileSectionKey('video')).toBe(true);
    expect(isProfileSectionKey('settings')).toBe(false);
    expect(isProfileSectionKey('')).toBe(false);
    expect(isProfileSectionKey(null)).toBe(false);
  });
});
