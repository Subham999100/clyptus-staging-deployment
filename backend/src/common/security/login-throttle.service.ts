// ============================================================
// Account-focused brute-force protection WITHOUT trivial lock-out DoS.
//
// DESIGN
//  1. Strong, per (account, IP) pair: after LOGIN_PAIR_MAX_FAILURES (5) failures in
//     the window the pair is blocked until the window ends (default 15 min).
//     An attacker burns only their own bucket; the victim, on another IP, is unaffected.
//  2. Soft, per account (all IPs): after LOGIN_ACCOUNT_SOFT_MAX_FAILURES (25) failures
//     in the window, IPs that have NEVER successfully signed in to this account
//     (no "known-good" marker) are delayed until the window ends. IPs that signed in
//     successfully in the last 30 days keep working, so a distributed attacker cannot
//     lock the real owner out of their usual network.
//  3. Success clears the pair bucket and refreshes the known-good marker.
//  4. Keys are derived from the SUBMITTED identifier (hashed), whether or not the
//     account exists, so blocking responses never reveal account existence.
//  5. Fail-closed: if the shared store errors, login is rejected with 503.
// The per-IP flood limit (RateLimiterGuard on the route) is a separate, outer layer.
// ============================================================

import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import { RateLimitStore, TooManyRequestsException } from './rate-limit.store';

export type LoginScope = 'candidate' | 'org' | 'platform';

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

@Injectable()
export class LoginThrottleService {
  private readonly logger = new Logger(LoginThrottleService.name);

  constructor(private readonly store: RateLimitStore) {}

  private get pairMax() { return num(process.env.LOGIN_PAIR_MAX_FAILURES, 5); }
  private get accountMax() { return num(process.env.LOGIN_ACCOUNT_SOFT_MAX_FAILURES, 25); }
  private get windowSec() { return num(process.env.LOGIN_THROTTLE_WINDOW_SECONDS, 900); }
  private get knownGoodSec() { return num(process.env.LOGIN_KNOWN_IP_TTL_SECONDS, 30 * 86400); }

  private id(email: string) {
    return crypto.createHash('sha256').update(email.toLowerCase().trim()).digest('hex').slice(0, 32);
  }
  private keys(scope: LoginScope, email: string, ip: string) {
    const a = `${scope}:${this.id(email)}`;
    return { pair: `lf:p:${a}:${ip}`, account: `lf:a:${a}`, good: `lg:${a}:${ip}` };
  }

  private async guarded<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof TooManyRequestsException) throw err;
      this.logger.error(`Login throttle store failure: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Service temporarily unavailable. Please try again shortly.');
    }
  }

  /** Call BEFORE verifying the password. Throws 429 when blocked. */
  async assertAllowed(scope: LoginScope, email: string, ip: string | undefined): Promise<void> {
    const k = this.keys(scope, email, ip || 'unknown');
    await this.guarded(async () => {
      const pair = await this.store.peek(k.pair);
      if (pair && pair.count >= this.pairMax) {
        throw new TooManyRequestsException('Too many attempts. Please wait a few minutes and try again.', pair.retryAfterSeconds);
      }
      const account = await this.store.peek(k.account);
      if (account && account.count >= this.accountMax) {
        const known = await this.store.peek(k.good);
        if (!known) {
          throw new TooManyRequestsException('Too many attempts. Please wait a few minutes and try again.', account.retryAfterSeconds);
        }
      }
    });
  }

  async recordFailure(scope: LoginScope, email: string, ip: string | undefined): Promise<void> {
    const k = this.keys(scope, email, ip || 'unknown');
    try {
      await this.store.hit(k.pair, this.windowSec);
      await this.store.hit(k.account, this.windowSec);
    } catch (err) {
      this.logger.error(`Could not record login failure: ${(err as Error).message}`);
    }
  }

  async recordSuccess(scope: LoginScope, email: string, ip: string | undefined): Promise<void> {
    const k = this.keys(scope, email, ip || 'unknown');
    try {
      await this.store.reset(k.pair);
      await this.store.mark(k.good, this.knownGoodSec);
    } catch (err) {
      this.logger.error(`Could not record login success: ${(err as Error).message}`);
    }
  }
}
