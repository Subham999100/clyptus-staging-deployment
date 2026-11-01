// ============================================================
// Clyptus Job Portal - Candidate Portal
// Formatting & Presentation Utilities
// ============================================================

import { ApplicationStage } from './types';

export function formatDate(input?: string | Date | null): string {
  if (!input) return '—';
  try {
    const d = typeof input === 'string' ? new Date(input) : input;
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

export function formatRelative(input?: string | Date | null): string {
  if (!input) return '—';
  try {
    const d = typeof input === 'string' ? new Date(input) : input;
    if (isNaN(d.getTime())) return '—';
    const now = new Date();
    const diffSecs = Math.floor((now.getTime() - d.getTime()) / 1000);

    if (diffSecs < 60) return 'Just now';
    if (diffSecs < 3600) return `${Math.max(1, Math.floor(diffSecs / 60))}m ago`;
    if (diffSecs < 86400) return `${Math.max(1, Math.floor(diffSecs / 3600))}h ago`;
    const days = Math.floor(diffSecs / 86400);
    if (days <= 1) return '1 day ago';
    if (days < 30) return `${days} days ago`;
    const months = Math.floor(days / 30);
    if (months <= 1) return '1 month ago';
    return `${months} months ago`;
  } catch {
    return '—';
  }
}

export function getCompanyInitials(name?: string | null): string {
  if (!name || !name.trim()) return 'CP';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const STAGE_CONFIG: Record<
  ApplicationStage,
  { label: string; tone: 'gray' | 'blue' | 'indigo' | 'amber' | 'green' | 'red' }
> = {
  APPLIED: { label: 'Applied', tone: 'gray' },
  SCREENING: { label: 'In Review', tone: 'blue' },
  SHORTLISTED: { label: 'Shortlisted', tone: 'indigo' },
  INTERVIEW: { label: 'Interview Scheduled', tone: 'amber' },
  OFFER: { label: 'Offer Received', tone: 'green' },
  HIRED: { label: 'Hired', tone: 'green' },
  REJECTED: { label: 'Not Selected', tone: 'red' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'gray' },
};

export function formatBytes(bytes?: number | null): string {
  if (bytes == null || isNaN(bytes)) return '0 B';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function formatSalaryDisplay(salary?: string | null): string {
  if (!salary || salary === 'Competitive') return salary || '';
  return salary;
}


const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Normalises the date strings stored on profile items ("January 2024", "Jan 2024",
 * "2024-01", "2024-01-15", "2024") to "Jan 2024". Unknown formats are returned as-is.
 */
export function formatMonthYear(value?: string | number | null): string {
  if (value == null || value === '') return '';
  const text = String(value).trim();

  const iso = /^(\d{4})-(\d{1,2})/.exec(text);
  if (iso) {
    const month = SHORT_MONTHS[Number(iso[2]) - 1];
    return month ? `${month} ${iso[1]}` : iso[1];
  }

  const named = /^([A-Za-z]+)\.?\s+(\d{4})$/.exec(text);
  if (named) {
    const idx = SHORT_MONTHS.findIndex((m) => named[1].toLowerCase().startsWith(m.toLowerCase()));
    return idx >= 0 ? `${SHORT_MONTHS[idx]} ${named[2]}` : text;
  }

  return text;
}

/** "Jan 2023 – Present", "Jun 2021 – Dec 2022", or a single side when the other is missing. */
export function formatDateRange(
  start?: string | number | null,
  end?: string | number | null,
  isCurrent?: boolean,
): string {
  const from = formatMonthYear(start);
  const to = isCurrent ? 'Present' : formatMonthYear(end);
  if (from && to) return `${from} – ${to}`;
  return from || to;
}

/**
 * Returns a safe absolute http(s) URL for an external link, or null.
 * Bare domains get https://; any other scheme (javascript:, data:, …) is rejected.
 */
export function safeExternalUrl(url?: string | null): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** "https://www.linkedin.com/in/sarahk/" → "linkedin.com/in/sarahk" */
export function displayUrl(url?: string | null): string {
  if (!url) return '';
  return url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
}

/**
 * Splits a stored phone into country code + national digits. Onboarding stores bare
 * digits with phoneCountryCode; older profile edits stored "+91XXXXXXXXXX" in phone.
 */
export function parsePhone(
  phone?: string | null,
  countryCode?: string | null,
  knownCodes: readonly string[] = [],
): { code: string; number: string } {
  const fallbackCode = countryCode || '+91';
  const raw = (phone || '').replace(/[\s()-]/g, '');
  if (raw.startsWith('+')) {
    // Longest matching known code wins (+353 before +35…)
    const match = [...knownCodes].sort((a, b) => b.length - a.length).find((c) => raw.startsWith(c));
    if (match) return { code: match, number: raw.slice(match.length) };
  }
  return { code: fallbackCode, number: raw.replace(/^\+/, '') };
}

/** "+91 98765 43210" for Indian numbers, "+44 7700900123" otherwise. */
export function formatPhone(code: string, number: string): string {
  if (!number) return '';
  const pretty = code === '+91' && number.length === 10 ? `${number.slice(0, 5)} ${number.slice(5)}` : number;
  return `${code} ${pretty}`;
}

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Parses "January 2024", "Jan 2024", "2024-01" or "2024" into { month (0-11 | null), year }. */
export function parseMonthYear(value?: string | null): { month: number | null; year: number | null } {
  const text = (value || '').trim();
  const iso = /^(\d{4})(?:-(\d{1,2}))?/.exec(text);
  if (iso) {
    const m = iso[2] ? Number(iso[2]) - 1 : null;
    return { month: m !== null && m >= 0 && m < 12 ? m : null, year: Number(iso[1]) };
  }
  const named = /^([A-Za-z]+)\.?\s+(\d{4})$/.exec(text);
  if (named) {
    const idx = SHORT_MONTHS.findIndex((m) => named[1].toLowerCase().startsWith(m.toLowerCase()));
    return { month: idx >= 0 ? idx : null, year: Number(named[2]) };
  }
  return { month: null, year: null };
}

/** Inverse of parseMonthYear — stored as "January 2024" (the existing profile format). */
export function toMonthYearString(month: number, year: number): string {
  return `${FULL_MONTHS[month]} ${year}`;
}

export const MONTH_OPTIONS = FULL_MONTHS.map((label, value) => ({ value: String(value), label }));
