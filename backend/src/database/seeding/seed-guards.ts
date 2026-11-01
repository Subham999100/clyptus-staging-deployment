// ============================================================
// Shared seed safety helpers (no secrets are ever logged)
// ============================================================

export function isStrictSeedEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
}

/** >= 12 chars with upper, lower, digit and symbol. Returns problems (never the password itself). */
export function passwordStrengthProblems(password: string | undefined): string[] {
  const problems: string[] = [];
  if (!password || password.length < 12) problems.push('must be at least 12 characters');
  if (!password) return problems;
  if (!/[a-z]/.test(password)) problems.push('must contain a lowercase letter');
  if (!/[A-Z]/.test(password)) problems.push('must contain an uppercase letter');
  if (!/\d/.test(password)) problems.push('must contain a digit');
  if (!/[^A-Za-z0-9]/.test(password)) problems.push('must contain a symbol');
  return problems;
}

/**
 * Demo/bulk seeds: refuse in production/staging unless ALLOW_DEMO_SEED=true.
 * Returns the validated ORG_SEED_PASSWORD (required, no default) when `needsPassword` is set.
 */
export function assertDemoSeedAllowed(
  seedName: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { needsPassword?: boolean } = {},
): string | undefined {
  if (isStrictSeedEnv(env) && env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error(`${seedName} is a demo seed and refuses to run when NODE_ENV is production/staging unless ALLOW_DEMO_SEED=true`);
  }
  if (!options.needsPassword) return undefined;
  const password = env.ORG_SEED_PASSWORD;
  if (!password) throw new Error(`${seedName} requires ORG_SEED_PASSWORD to be set (no default password exists)`);
  const problems = passwordStrengthProblems(password);
  if (problems.length) throw new Error(`ORG_SEED_PASSWORD ${problems.join(', ')}`);
  return password;
}
