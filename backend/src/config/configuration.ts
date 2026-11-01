// ============================================================
// Clyptus Job Portal - Platform Super Admin
// Central Configuration Loader
// ============================================================

import { Logger } from '@nestjs/common';
import { assertValidEnv, isStrictEnv, parseTrustProxy } from './env.validation';

export default () => {
  const jwtSecret = process.env.JWT_SECRET;
  const isProduction = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging';

  if (!jwtSecret) {
    if (isProduction) {
      throw new Error('FATAL: JWT_SECRET must be securely configured with at least 32 characters in production.');
    }
  } else if (isProduction && (jwtSecret.includes('replace-in-production') || jwtSecret.length < 32)) {
    throw new Error('FATAL: JWT_SECRET must be securely configured with at least 32 characters in production.');
  }

  // Aggregated startup validation (throws in production/staging; warnings otherwise)
  const warnings = assertValidEnv(process.env);
  if (process.env.NODE_ENV !== 'test') {
    const logger = new Logger('Configuration');
    warnings.forEach((w) => logger.warn(w));
  }

  return {
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY, isStrictEnv(process.env)),
    port: parseInt(process.env.PORT, 10) || 3000,
    nodeEnv: process.env.NODE_ENV || 'development',
    apiPrefix: process.env.API_PREFIX || '/api/v1',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    jwt: {
      secret: jwtSecret,
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    },
    database: {
      url: process.env.DATABASE_URL,
    },
    globalSearch: {
      dailyLimit: parseInt(process.env.GLOBAL_SEARCH_DAILY_LIMIT || '0', 10),
      unlockDailyLimit: parseInt(process.env.GLOBAL_UNLOCK_DAILY_LIMIT || '0', 10),
    },
  };
};

