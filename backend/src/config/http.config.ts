// ============================================================
// HTTP perimeter helpers (CORS origins, helmet options, swagger toggle)
// Pure functions so they are unit-testable without booting Nest.
// ============================================================

import { isStrictEnv } from './env.validation';

const DEV_ORIGINS = ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:5174'];

const splitList = (v?: string) =>
  (v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** In production/staging only explicitly configured origins are allowed (no implicit localhost). */
export function buildAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const configured = [...splitList(env.CORS_ORIGIN), ...splitList(env.CORS_ORIGINS)];
  if (isStrictEnv(env)) return Array.from(new Set(configured));
  return Array.from(new Set([...(configured.length ? configured : ['http://localhost:5173']), ...DEV_ORIGINS]));
}

export function isSwaggerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.ENABLE_SWAGGER || '').trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return env.NODE_ENV !== 'production' && env.NODE_ENV !== 'staging';
}

export function resolveR2Origin(env: NodeJS.ProcessEnv = process.env): string {
  const endpoint = env.R2_ENDPOINT?.trim();
  if (endpoint) {
    try {
      return new URL(endpoint).origin;
    } catch {
      // fall through to default
    }
  }
  const accountId = env.R2_ACCOUNT_ID?.trim();
  return accountId ? `https://${accountId}.r2.cloudflarestorage.com` : 'https://*.r2.cloudflarestorage.com';
}

/** Helmet options. Strict API CSP; relaxed only when Swagger UI is served (needs inline script/style). */
export function buildHelmetOptions(env: NodeJS.ProcessEnv = process.env) {
  const r2 = resolveR2Origin(env);
  const swagger = isSwaggerEnabled(env);
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'none'"],
        'script-src': swagger ? ["'self'", "'unsafe-inline'"] : ["'none'"],
        'style-src': swagger ? ["'self'", "'unsafe-inline'"] : ["'none'"],
        'img-src': ["'self'", 'data:', r2],
        'media-src': ["'self'", r2],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    hsts: { maxAge: 31536000, includeSubDomains: true },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    // Media is served via presigned R2 URLs to the SPA on another origin.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  } as const;
}

const intEnv = (v: string | undefined, def: number) => {
  const n = parseInt(v || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : def;
};

export function buildServerTimeouts(env: NodeJS.ProcessEnv = process.env) {
  return {
    // keep-alive must exceed the reverse proxy upstream idle timeout to avoid 502s
    keepAliveTimeout: intEnv(env.SERVER_KEEP_ALIVE_TIMEOUT_MS, 65_000),
    headersTimeout: intEnv(env.SERVER_HEADERS_TIMEOUT_MS, 66_000),
    // Media uploads go browser -> R2 via presigned URL; only multipart recordings/resumes hit the API.
    requestTimeout: intEnv(env.SERVER_REQUEST_TIMEOUT_MS, 300_000),
  };
}
