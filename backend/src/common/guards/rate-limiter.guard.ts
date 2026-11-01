// ============================================================
// Rate Limiter Guard - Postgres-backed fixed window, safe across instances.
// The client key is req.ip ONLY. Never read x-forwarded-for here: the
// proxy chain is trusted (or not) centrally via Express `trust proxy`
// (TRUST_PROXY), so a spoofed header cannot mint new buckets.
// ============================================================

import {
  Injectable,
  CanActivate,
  ExecutionContext,
  Logger,
  SetMetadata,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitStore, TooManyRequestsException } from '../security/rate-limit.store';

export const RATE_LIMIT_KEY = 'rate_limit_options';

export interface RateLimitOptions {
  points: number; // Maximum allowed requests per window
  duration: number; // Window in seconds
  /** Also key on the authenticated user (use on guarded routes AFTER JwtAuthGuard). */
  perUser?: boolean;
  /** Reject (503) when the shared store is unavailable. Default false = fail open + log. Use for login. */
  failClosed?: boolean;
}

export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

@Injectable()
export class RateLimiterGuard implements CanActivate {
  private readonly logger = new Logger(RateLimiterGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options =
      this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]) ||
      { points: 5, duration: 60 };

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    const ip: string = request.ip || request.socket?.remoteAddress || 'unknown';
    const route = `${context.getClass()?.name ?? 'c'}.${context.getHandler()?.name ?? 'h'}`;
    let key = `rl:${route}:${ip}`;
    if (options.perUser) key += `:u:${request.user?.userId ?? 'anon'}`;

    let state;
    try {
      state = await this.store.hit(key, options.duration);
    } catch (err) {
      this.logger.error(`Rate-limit store failure on ${route}: ${(err as Error).message}`);
      if (options.failClosed) {
        throw new ServiceUnavailableException('Service temporarily unavailable. Please try again shortly.');
      }
      return true;
    }

    if (state.count > options.points) {
      if (response && typeof response.setHeader === 'function') {
        response.setHeader('Retry-After', state.retryAfterSeconds);
      }
      throw new TooManyRequestsException(
        `Too many requests. Please try again after ${state.retryAfterSeconds} seconds.`,
        state.retryAfterSeconds,
      );
    }
    return true;
  }
}
