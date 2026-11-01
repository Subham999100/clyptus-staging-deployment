// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// Time-of-day greeting (browser local time) and the first name to show.
// ============================================================

import { useEffect, useState } from 'react';

export type Greeting = 'Good morning' | 'Good afternoon' | 'Good evening';

/** Morning 05:00–11:59, afternoon 12:00–16:59, evening otherwise. */
export function getGreeting(date: Date = new Date()): Greeting {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Re-checks every minute so a dashboard left open rolls over to the next greeting. */
export function useGreeting(): Greeting {
  const [greeting, setGreeting] = useState(() => getGreeting());
  useEffect(() => {
    const timer = window.setInterval(() => setGreeting(getGreeting()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return greeting;
}

/** First word of the first name ("Hema Sriram" → "Hema"); empty when unknown. */
export function greetingName(firstName: string | null | undefined): string {
  return firstName?.trim().split(/\s+/)[0] ?? '';
}
