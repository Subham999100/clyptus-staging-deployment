/**
 * Public base URL of the web app used to build links inside emails.
 * APP_PUBLIC_URL is preferred; APP_URL is kept as a legacy fallback.
 * Returns no trailing slash.
 */
export function resolveAppPublicUrl(env: NodeJS.ProcessEnv = process.env, fallback?: string): string {
  const raw = (env.APP_PUBLIC_URL || env.APP_URL || fallback || 'http://localhost:5173').trim();
  return raw.replace(/\/+$/, '');
}
