import { Global, Module } from '@nestjs/common';
import { LoginThrottleService } from './login-throttle.service';
import { RateLimitStore } from './rate-limit.store';
import { SessionTokenService } from './session-token.service';

/** Shared auth-hardening providers (rate-limit store, login throttle, refresh sessions). */
@Global()
@Module({
  providers: [RateLimitStore, LoginThrottleService, SessionTokenService],
  exports: [RateLimitStore, LoginThrottleService, SessionTokenService],
})
export class AuthSecurityModule {}
