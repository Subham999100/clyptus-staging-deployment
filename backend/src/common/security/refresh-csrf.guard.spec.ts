import { ForbiddenException } from '@nestjs/common';
import { RefreshCsrfGuard } from './refresh-csrf.guard';

const ctx = (headers: Record<string, any>) => ({ switchToHttp: () => ({ getRequest: () => ({ headers }) }) }) as any;
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ForbiddenException);
    return (e as ForbiddenException).getResponse() as any;
  }
  throw new Error('expected rejection');
};

describe('RefreshCsrfGuard', () => {
  const guard = new RefreshCsrfGuard();
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGIN = 'https://app.example.test';
    delete process.env.CORS_ORIGINS;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('allows allowed origin with X-Requested-With', () => {
    expect(guard.canActivate(ctx({ origin: 'https://app.example.test', 'x-requested-with': 'XMLHttpRequest' }))).toBe(true);
  });
  it('allows no Origin (non-browser) when X-Requested-With present', () => {
    expect(guard.canActivate(ctx({ 'x-requested-with': 'XMLHttpRequest' }))).toBe(true);
  });
  it('rejects a disallowed origin with a clear code', () => {
    expect(code(() => guard.canActivate(ctx({ origin: 'https://evil.test', 'x-requested-with': 'XMLHttpRequest' }))).error).toBe('CSRF_ORIGIN_REJECTED');
  });
  it('rejects Origin "null"', () => {
    expect(code(() => guard.canActivate(ctx({ origin: 'null', 'x-requested-with': 'XMLHttpRequest' }))).error).toBe('CSRF_ORIGIN_REJECTED');
  });
  it('rejects missing X-Requested-With', () => {
    expect(code(() => guard.canActivate(ctx({ origin: 'https://app.example.test' }))).error).toBe('CSRF_HEADER_REQUIRED');
    expect(code(() => guard.canActivate(ctx({}))).error).toBe('CSRF_HEADER_REQUIRED');
  });
  it('rejects wrong X-Requested-With value', () => {
    expect(code(() => guard.canActivate(ctx({ 'x-requested-with': 'fetch' }))).error).toBe('CSRF_HEADER_REQUIRED');
  });
  it('does not allow implicit localhost in production', () => {
    expect(code(() => guard.canActivate(ctx({ origin: 'http://localhost:5173', 'x-requested-with': 'XMLHttpRequest' }))).error).toBe('CSRF_ORIGIN_REJECTED');
  });
});
