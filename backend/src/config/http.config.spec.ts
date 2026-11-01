import { buildAllowedOrigins, buildHelmetOptions, buildServerTimeouts, isSwaggerEnabled } from './http.config';

describe('http.config', () => {
  it('has no implicit localhost origins in production/staging', () => {
    expect(buildAllowedOrigins({ NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example' } as any)).toEqual(['https://a.example']);
    expect(
      buildAllowedOrigins({ NODE_ENV: 'staging', CORS_ORIGIN: 'https://a.example', CORS_ORIGINS: 'https://b.example, https://a.example' } as any),
    ).toEqual(['https://a.example', 'https://b.example']);
  });
  it('keeps localhost origins in development', () => {
    expect(buildAllowedOrigins({ NODE_ENV: 'development' } as any)).toContain('http://localhost:5173');
  });
  it('swagger: off in production unless ENABLE_SWAGGER=true; on in dev unless false', () => {
    expect(isSwaggerEnabled({ NODE_ENV: 'production' } as any)).toBe(false);
    expect(isSwaggerEnabled({ NODE_ENV: 'staging', ENABLE_SWAGGER: 'true' } as any)).toBe(true);
    expect(isSwaggerEnabled({ NODE_ENV: 'development' } as any)).toBe(true);
    expect(isSwaggerEnabled({ NODE_ENV: 'development', ENABLE_SWAGGER: 'false' } as any)).toBe(false);
  });
  it('strict CSP without swagger; uses R2 endpoint origin', () => {
    const o = buildHelmetOptions({ NODE_ENV: 'production', R2_ENDPOINT: 'https://acc.r2.cloudflarestorage.com/path' } as any);
    expect(o.contentSecurityPolicy.directives['script-src']).toEqual(["'none'"]);
    expect(o.contentSecurityPolicy.directives['media-src']).toContain('https://acc.r2.cloudflarestorage.com');
  });
  it('timeouts have sane defaults and overrides', () => {
    expect(buildServerTimeouts({}).keepAliveTimeout).toBe(65000);
    expect(buildServerTimeouts({ SERVER_REQUEST_TIMEOUT_MS: '1000' } as any).requestTimeout).toBe(1000);
  });
});
