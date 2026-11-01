// ============================================================
// CSRF protection for the cookie-authenticated refresh endpoints.
//  1. If an Origin header is present it must be one of the configured CORS origins.
//  2. `X-Requested-With: XMLHttpRequest` is required (a cross-site HTML form cannot set it, and
//     a cross-site fetch/XHR carrying it triggers a CORS preflight that disallowed origins fail).
// Runs BEFORE the handler, so a rejection never rotates the token and never clears the cookie.
// ============================================================

import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { buildAllowedOrigins } from '../../config/http.config';

@Injectable()
export class RefreshCsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const origin = req.headers?.['origin'];
    if (origin !== undefined) {
      if (typeof origin !== 'string' || !buildAllowedOrigins().includes(origin)) {
        throw new ForbiddenException({ message: 'Request origin is not allowed', error: 'CSRF_ORIGIN_REJECTED' });
      }
    }
    const xrw = req.headers?.['x-requested-with'];
    if (typeof xrw !== 'string' || xrw.trim().toLowerCase() !== 'xmlhttprequest') {
      throw new ForbiddenException({ message: 'Missing or invalid X-Requested-With header', error: 'CSRF_HEADER_REQUIRED' });
    }
    return true;
  }
}
