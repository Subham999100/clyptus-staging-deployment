// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Display helpers: compact salary, interview times and labels, joinability
// and the "Add to calendar" (.ics) file.
// ============================================================

import type { DashboardInterview, InterviewType } from './dashboardApi';

/**
 * "₹2.0 LPA - ₹5.0 LPA" (backend format) → "2 - 5 LPA", as in the design.
 * Anything else ("Competitive", "₹45,000+") is returned unchanged.
 */
export function compactSalary(salary: string | null | undefined): string {
  if (!salary) return '';
  const trim = (n: string) => n.replace(/\.0$/, '');
  const range = salary.match(/^\D*([\d.]+)\s*LPA\s*-\s*\D*([\d.]+)\s*LPA$/i);
  if (range) return `${trim(range[1])} - ${trim(range[2])} LPA`;
  const single = salary.match(/^(Up to\s*)?\D*([\d.]+)\s*LPA(\+?)$/i);
  if (single) return `${single[1] ?? ''}${trim(single[2])} LPA${single[3]}`;
  return salary;
}

export const INTERVIEW_TYPE_LABELS: Record<InterviewType, string> = {
  AI_VIDEO: 'AI Video Interview',
  TECHNICAL: 'Technical Round',
  HR: 'HR Round',
  MANAGERIAL: 'Managerial Round',
};

const timeFormat: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: true };

/** "10:00 AM - 10:30 AM" in local time. */
export function formatTimeRange(startsAt: string, endsAt: string): string {
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString('en-US', timeFormat);
  return `${fmt(startsAt)} - ${fmt(endsAt)}`;
}

/** Minutes before the start time a live interview can be joined. */
export const JOIN_WINDOW_MINUTES = 15;

/**
 * "Start Interview" is offered for AI interviews (self-paced) and for live
 * interviews with a join link, from 15 minutes before the start until the end.
 */
export function isJoinable(interview: DashboardInterview, now: Date = new Date()): boolean {
  if (interview.type === 'AI_VIDEO') return true;
  if (!interview.joinUrl) return false;
  const opens = new Date(interview.startsAt).getTime() - JOIN_WINDOW_MINUTES * 60_000;
  const closes = new Date(interview.endsAt).getTime();
  return now.getTime() >= opens && now.getTime() <= closes;
}

// ------------------------------------------------------------
// Add to calendar
// ------------------------------------------------------------

const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (text: string) => text.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');

/** iCalendar (RFC 5545) event for one interview; CRLF line endings. */
export function buildInterviewIcs(interview: DashboardInterview, now: Date = new Date()): string {
  const summary = `${INTERVIEW_TYPE_LABELS[interview.type]}: ${interview.jobTitle} at ${interview.companyName}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Clyptus//Candidate Dashboard//EN',
    'BEGIN:VEVENT',
    `UID:${interview.id}@clyptus`,
    `DTSTAMP:${icsDate(now.toISOString())}`,
    `DTSTART:${icsDate(interview.startsAt)}`,
    `DTEND:${icsDate(interview.endsAt)}`,
    `SUMMARY:${icsText(summary)}`,
    ...(interview.joinUrl ? [`URL:${interview.joinUrl}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** Downloads the .ics file; returns false where the browser can't create files. */
export function downloadInterviewIcs(interview: DashboardInterview): boolean {
  if (typeof URL.createObjectURL !== 'function') return false;
  const blob = new Blob([buildInterviewIcs(interview)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `interview-${interview.companyName}-${interview.jobTitle}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.ics';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}
