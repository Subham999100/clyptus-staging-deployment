// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Recent job searches, kept per user in localStorage (there is no backend
// endpoint for them). Newest first, de-duplicated, at most MAX_RECENT.
// TODO: connect to backend if recent searches should follow the user across devices.
// ============================================================

import { useCallback, useEffect, useState } from 'react';

export interface RecentSearch {
  keyword: string;
  location: string;
}

export const MAX_RECENT_SEARCHES = 5;
const STORAGE_PREFIX = 'clyptus_candidate_recent_searches:';

export const recentSearchesKey = (userId: string) => `${STORAGE_PREFIX}${userId}`;

/** Find Jobs URL for a search (the page reads ?search= and ?location=). */
export function jobsSearchHref({ keyword, location }: Partial<RecentSearch>): string {
  const params = new URLSearchParams();
  if (keyword?.trim()) params.set('search', keyword.trim());
  if (location?.trim()) params.set('location', location.trim());
  const query = params.toString();
  return query ? `/jobs?${query}` : '/jobs';
}

/** Chip text: "React", "Bengaluru" or "React · Bengaluru". */
export const recentSearchLabel = ({ keyword, location }: RecentSearch) =>
  [keyword, location].filter(Boolean).join(' · ');

const sameSearch = (a: RecentSearch, b: RecentSearch) =>
  a.keyword.toLowerCase() === b.keyword.toLowerCase() && a.location.toLowerCase() === b.location.toLowerCase();

function read(userId: string | undefined): RecentSearch[] {
  if (!userId) return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(recentSearchesKey(userId)) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s): s is RecentSearch => typeof s?.keyword === 'string' && typeof s?.location === 'string')
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function write(userId: string | undefined, searches: RecentSearch[]) {
  if (!userId) return;
  try {
    localStorage.setItem(recentSearchesKey(userId), JSON.stringify(searches));
  } catch {
    // Storage can be full or disabled; the list still works for this visit
  }
}

export function useRecentSearches(userId: string | undefined) {
  const [searches, setSearches] = useState<RecentSearch[]>(() => read(userId));

  useEffect(() => setSearches(read(userId)), [userId]);

  const update = useCallback(
    (next: (current: RecentSearch[]) => RecentSearch[]) =>
      setSearches((current) => {
        const result = next(current);
        write(userId, result);
        return result;
      }),
    [userId],
  );

  /** Adds (or moves) a search to the front. Empty searches are ignored. */
  const add = useCallback(
    (search: RecentSearch) => {
      const clean = { keyword: search.keyword.trim(), location: search.location.trim() };
      if (!clean.keyword && !clean.location) return;
      update((current) => [clean, ...current.filter((s) => !sameSearch(s, clean))].slice(0, MAX_RECENT_SEARCHES));
    },
    [update],
  );

  const remove = useCallback(
    (search: RecentSearch) => update((current) => current.filter((s) => !sameSearch(s, search))),
    [update],
  );

  return { searches, add, remove };
}
