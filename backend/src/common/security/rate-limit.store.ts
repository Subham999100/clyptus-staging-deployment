// ============================================================
// Shared (Postgres-backed) fixed-window counters.
// Multi-instance safe: every operation is a single atomic statement and uses
// database time, so instance clock skew cannot change a window.
// Used by RateLimiterGuard and LoginThrottleService.
// ============================================================

import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface BucketState {
  count: number;
  /** Seconds until the window expires (>= 1 while the bucket is live). */
  retryAfterSeconds: number;
}

export class TooManyRequestsException extends HttpException {
  constructor(message: string, public readonly retryAfterSeconds: number) {
    super(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, message, error: 'Too Many Requests', retryAfter: retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

const CLEANUP_INTERVAL_MS = 5 * 60_000;
const NOW_UTC = `(now() AT TIME ZONE 'utc')`;

@Injectable()
export class RateLimitStore {
  private readonly logger = new Logger(RateLimitStore.name);
  private lastCleanup = 0;

  constructor(private readonly prisma: PrismaService) {}

  /** Atomically count one hit in `key`'s window (opens a new window if the old one expired). */
  async hit(key: string, windowSeconds: number): Promise<BucketState> {
    const rows = await this.prisma.$queryRawUnsafe<{ count: number; ttl: number }[]>(
      `INSERT INTO rate_limit_buckets ("key", "count", "expiresAt")
       VALUES ($1, 1, ${NOW_UTC} + make_interval(secs => $2::double precision))
       ON CONFLICT ("key") DO UPDATE SET
         "count" = CASE WHEN rate_limit_buckets."expiresAt" <= ${NOW_UTC} THEN 1 ELSE rate_limit_buckets."count" + 1 END,
         "expiresAt" = CASE WHEN rate_limit_buckets."expiresAt" <= ${NOW_UTC}
                            THEN ${NOW_UTC} + make_interval(secs => $2::double precision)
                            ELSE rate_limit_buckets."expiresAt" END
       RETURNING "count"::int AS count,
                 GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - ${NOW_UTC}))))::int AS ttl`,
      key,
      windowSeconds,
    );
    this.maybeCleanup();
    return { count: rows[0].count, retryAfterSeconds: rows[0].ttl };
  }

  /** Read a live bucket without counting. Returns null when absent/expired. */
  async peek(key: string): Promise<BucketState | null> {
    const rows = await this.prisma.$queryRawUnsafe<{ count: number; ttl: number }[]>(
      `SELECT "count"::int AS count,
              GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - ${NOW_UTC}))))::int AS ttl
       FROM rate_limit_buckets WHERE "key" = $1 AND "expiresAt" > ${NOW_UTC}`,
      key,
    );
    return rows.length ? { count: rows[0].count, retryAfterSeconds: rows[0].ttl } : null;
  }

  /** Create/overwrite a marker bucket that lives for `ttlSeconds`. */
  async mark(key: string, ttlSeconds: number): Promise<void> {
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO rate_limit_buckets ("key", "count", "expiresAt")
       VALUES ($1, 1, ${NOW_UTC} + make_interval(secs => $2::double precision))
       ON CONFLICT ("key") DO UPDATE SET "count" = 1,
         "expiresAt" = ${NOW_UTC} + make_interval(secs => $2::double precision)`,
      key,
      ttlSeconds,
    );
  }

  async reset(key: string): Promise<void> {
    await this.prisma.$executeRawUnsafe(`DELETE FROM rate_limit_buckets WHERE "key" = $1`, key);
  }

  /** Opportunistic cleanup of expired rows, at most once per interval per process. */
  private maybeCleanup(): void {
    const now = Date.now();
    if (now - this.lastCleanup < CLEANUP_INTERVAL_MS) return;
    this.lastCleanup = now;
    this.prisma
      .$executeRawUnsafe(`DELETE FROM rate_limit_buckets WHERE "expiresAt" < ${NOW_UTC} - interval '1 minute'`)
      .catch((e) => this.logger.warn(`rate-limit cleanup failed: ${(e as Error).message}`));
  }
}
