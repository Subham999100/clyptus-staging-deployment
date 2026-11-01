// ============================================================
// Platform seed logic (testable: takes a prisma client).
// Bin entry: prisma/seed.ts
// ============================================================

import { BillingCycle, OrganisationStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { assertDemoSeedAllowed, isStrictSeedEnv, passwordStrengthProblems } from './seed-guards';

export interface SuperAdminSeedConfig {
  email: string;
  password: string;
}

/** Reads and validates SEED_SUPERADMIN_EMAIL / SEED_SUPERADMIN_PASSWORD. Errors name variables, never values. */
export function readSuperAdminSeedConfig(env: NodeJS.ProcessEnv = process.env): SuperAdminSeedConfig {
  const email = env.SEED_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = env.SEED_SUPERADMIN_PASSWORD;
  const errors: string[] = [];
  if (!email) errors.push('SEED_SUPERADMIN_EMAIL is required');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('SEED_SUPERADMIN_EMAIL must be a valid email address');
  if (!password) errors.push('SEED_SUPERADMIN_PASSWORD is required');
  else passwordStrengthProblems(password).forEach((p) => errors.push(`SEED_SUPERADMIN_PASSWORD ${p}`));
  if (errors.length) throw new Error(`Cannot seed platform super admin:\n - ${errors.join('\n - ')}`);
  return { email, password };
}

/**
 * Create-only: an existing user is NEVER modified (password hash, role and isActive are preserved),
 * so re-running the seed cannot reset a rotated password or re-enable a disabled admin.
 */
export async function seedSuperAdmin(prisma: any, config: SuperAdminSeedConfig) {
  const passwordHash = await bcrypt.hash(config.password, 12);
  return prisma.user.upsert({
    where: { email: config.email },
    update: {},
    create: {
      email: config.email,
      passwordHash,
      firstName: 'Platform',
      lastName: 'SuperAdmin',
      role: UserRole.PLATFORM_SUPER_ADMIN,
      isActive: true,
      isEmailVerified: true,
      mustChangePassword: true,
    },
  });
}

const PLANS = [
  {
    name: 'Starter Plan',
    code: 'PLAN_STARTER',
    description: 'Ideal for growing companies with up to 5 job openings',
    tokenAmount: 1000,
    priceCents: 9900,
    currency: 'USD',
    billingCycle: BillingCycle.MONTHLY,
    features: ['5 Active Job Posts', 'Resume Parsing', 'Basic Support'],
    sortOrder: 1,
  },
  {
    name: 'Growth Plan',
    code: 'PLAN_GROWTH',
    description: 'For scaling companies with advanced recruitment workflows',
    tokenAmount: 5000,
    priceCents: 39900,
    currency: 'USD',
    billingCycle: BillingCycle.MONTHLY,
    features: ['Unlimited Job Posts', 'AI Candidate Matching', 'ATS Integration', 'Priority Support'],
    sortOrder: 2,
  },
  {
    name: 'Enterprise Plan',
    code: 'PLAN_ENTERPRISE',
    description: 'Dedicated capacity and volume token discounts for enterprises',
    tokenAmount: 25000,
    priceCents: 149900,
    currency: 'USD',
    billingCycle: BillingCycle.ANNUAL,
    features: ['Custom Token Allocation', 'Dedicated Account Manager', 'Custom Workflows', 'SSO & Audit Export'],
    sortOrder: 3,
  },
];

const SETTINGS = [
  { key: 'PLATFORM_NAME', value: 'Clyptus Recruitment Platform', category: 'GENERAL', description: 'Global name for the multi-tenant recruitment portal', isPublic: true },
  { key: 'SECURITY_MFA_ENFORCED', value: false, category: 'SECURITY', description: 'Enforce multi-factor authentication for platform personnel', isPublic: false },
  { key: 'TOKEN_EXPIRY_DAYS', value: 365, category: 'BILLING', description: 'Default token validity in days before expiration', isPublic: false },
  { key: 'INTEGRATION_RAZORPAY_ACTIVE', value: true, category: 'INTEGRATION', description: 'Enable Razorpay payment gateway integration', isPublic: false },
  { key: 'INTEGRATION_STRIPE_ACTIVE', value: true, category: 'INTEGRATION', description: 'Enable Stripe payment gateway integration', isPublic: false },
  { key: 'INTEGRATION_OPEN_SEARCH_ACTIVE', value: true, category: 'INTEGRATION', description: 'Enable OpenSearch index synchronisation', isPublic: false },
];

export async function seedPlatformReferenceData(prisma: any) {
  for (const plan of PLANS) {
    await prisma.tokenPlan.upsert({ where: { code: plan.code }, update: {}, create: plan });
  }
  for (const s of SETTINGS) {
    await prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: s });
  }
}

/** Demo-only sample organisation (acme-corp). Never seeded in production/staging unless explicitly allowed. */
export async function seedSampleOrganisation(prisma: any) {
  return prisma.organisation.upsert({
    where: { slug: 'acme-corp' },
    update: {},
    create: {
      name: 'Acme Corporation',
      slug: 'acme-corp',
      domain: 'acme.com',
      contactEmail: 'talent@acme.com',
      contactPhone: '+1-555-0199',
      status: OrganisationStatus.ACTIVE,
      tier: 'ENTERPRISE',
      recruiterLimit: 20,
      metadata: { create: { industry: 'Information Technology', companySize: '500-1000', website: 'https://acme.com' } },
      tokenBalance: { create: { balance: 8500, allocatedTokens: 10000, consumedTokens: 1500, reservedTokens: 0 } },
      allocationLimit: { create: { monthlyMaxAllocation: 25000, singleTxLimit: 10000 } },
    },
  });
}

export async function runPlatformSeed(prisma: any, env: NodeJS.ProcessEnv = process.env, log: (m: string) => void = console.log) {
  const config = readSuperAdminSeedConfig(env); // fail before touching the database
  const admin = await seedSuperAdmin(prisma, config);
  log(`Super admin ensured: ${admin.email} (${admin.id}); existing accounts are never modified`);

  await seedPlatformReferenceData(prisma);
  log('Seeded token plans and platform settings');

  const demoAllowed = !isStrictSeedEnv(env) || env.ALLOW_DEMO_SEED === 'true';
  if (demoAllowed) {
    assertDemoSeedAllowed('sample organisation seed', env);
    const org = await seedSampleOrganisation(prisma);
    log(`Ensured sample organisation: ${org.name} (${org.id})`);
  } else {
    log('Skipped demo sample organisation (production/staging without ALLOW_DEMO_SEED=true)');
  }
}
