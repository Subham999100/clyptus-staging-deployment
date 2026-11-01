const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

/** Escapes every dynamic value interpolated into an HTML email body or attribute. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, (c) => HTML_ESCAPES[c]);
}

/** Escapes text and converts newlines to <br/> (for user-written message bodies). */
export function escapeHtmlWithBreaks(value: unknown): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br/>');
}

/** Only http(s) URLs are allowed in email links; anything else yields '#'. Result is attribute-escaped. */
export function safeUrlAttr(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return escapeHtml(parsed.toString());
  } catch {
    /* fall through */
  }
  return '#';
}
