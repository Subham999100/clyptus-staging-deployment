import * as bcrypt from 'bcryptjs';
import { assertDemoSeedAllowed, passwordStrengthProblems } from './seed-guards';
import { readSuperAdminSeedConfig, runPlatformSeed, seedSuperAdmin } from './platform-seed';

/** Minimal in-memory prisma double that implements upsert semantics faithfully (update branch applied to existing rows). */
function fakePrisma() {
  const users = new Map<string, any>();
  const gen = () => 'id_' + users.size;
  const generic = () => ({ upsert: jest.fn().mockImplementation(async ({ create }) => ({ ...create, id: 'x', name: create.name })) });
  return {
    users,
    user: {
      upsert: jest.fn().mockImplementation(async ({ where, update, create }) => {
        const existing = users.get(where.email);
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const row = { id: gen(), ...create };
        users.set(where.email, row);
        return row;
      }),
    },
    tokenPlan: generic(),
    platformSetting: generic(),
    organisation: generic(),
  };
}

const goodEnv = {
  NODE_ENV: 'development',
  SEED_SUPERADMIN_EMAIL: 'Admin@Example.org',
  SEED_SUPERADMIN_PASSWORD: 'Str0ng!Passphrase-1',
} as any;

describe('platform seed', () => {
  it('fails when env is missing, naming variables but never values', () => {
    expect(() => readSuperAdminSeedConfig({} as any)).toThrow(/SEED_SUPERADMIN_EMAIL is required[\s\S]*SEED_SUPERADMIN_PASSWORD is required/);
    let msg = '';
    try {
      readSuperAdminSeedConfig({ SEED_SUPERADMIN_EMAIL: 'a@b.co', SEED_SUPERADMIN_PASSWORD: 'weakpw' } as any);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain('SEED_SUPERADMIN_PASSWORD must be at least 12 characters');
    expect(msg).not.toContain('weakpw');
  });

  it('enforces password complexity', () => {
    expect(passwordStrengthProblems('alllowercase1234!')).toContain('must contain an uppercase letter');
    expect(passwordStrengthProblems('Str0ng!Passphrase-1')).toEqual([]);
  });

  it('runPlatformSeed refuses to touch the database when env is missing', async () => {
    const prisma = fakePrisma();
    await expect(runPlatformSeed(prisma, { NODE_ENV: 'development' } as any, () => undefined)).rejects.toThrow('SEED_SUPERADMIN_EMAIL');
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('creates the admin with mustChangePassword and a bcrypt hash of the env password', async () => {
    const prisma = fakePrisma();
    await runPlatformSeed(prisma, goodEnv, () => undefined);
    const row = prisma.users.get('admin@example.org');
    expect(row.mustChangePassword).toBe(true);
    expect(row.role).toBe('PLATFORM_SUPER_ADMIN');
    expect(await bcrypt.compare(goodEnv.SEED_SUPERADMIN_PASSWORD, row.passwordHash)).toBe(true);
  });

  it('repeated seeding preserves a rotated password hash, role and a disabled admin', async () => {
    const prisma = fakePrisma();
    await runPlatformSeed(prisma, goodEnv, () => undefined);
    const row = prisma.users.get('admin@example.org');
    row.passwordHash = 'ROTATED_HASH';
    row.isActive = false;
    row.mustChangePassword = false;
    row.role = 'ORGANISATION_ADMIN';

    await runPlatformSeed(prisma, { ...goodEnv, SEED_SUPERADMIN_PASSWORD: 'Another!Passw0rd-2' }, () => undefined);
    await seedSuperAdmin(prisma, { email: 'admin@example.org', password: 'Another!Passw0rd-3' });

    expect(row.passwordHash).toBe('ROTATED_HASH');
    expect(row.isActive).toBe(false);
    expect(row.role).toBe('ORGANISATION_ADMIN');
    expect(row.mustChangePassword).toBe(false);
  });

  it('the upsert update branch is empty (create-only)', async () => {
    const prisma = fakePrisma();
    await seedSuperAdmin(prisma, { email: 'a@b.co', password: 'Str0ng!Passphrase-1' });
    expect(prisma.user.upsert.mock.calls[0][0].update).toEqual({});
  });

  it('skips the demo sample org in production unless ALLOW_DEMO_SEED=true', async () => {
    const prod = { ...goodEnv, NODE_ENV: 'production' };
    const a = fakePrisma();
    await runPlatformSeed(a, prod, () => undefined);
    expect(a.organisation.upsert).not.toHaveBeenCalled();
    const b = fakePrisma();
    await runPlatformSeed(b, { ...prod, ALLOW_DEMO_SEED: 'true' }, () => undefined);
    expect(b.organisation.upsert).toHaveBeenCalled();
  });

  it('never logs the password', async () => {
    const logs: string[] = [];
    await runPlatformSeed(fakePrisma(), goodEnv, (m) => logs.push(m));
    expect(logs.join('\n')).not.toContain(goodEnv.SEED_SUPERADMIN_PASSWORD);
  });
});

describe('demo seed guards', () => {
  const pw = 'Str0ng!Passphrase-1';
  it('refuses production/staging without ALLOW_DEMO_SEED=true', () => {
    expect(() => assertDemoSeedAllowed('seed-org', { NODE_ENV: 'production', ORG_SEED_PASSWORD: pw } as any, { needsPassword: true })).toThrow('ALLOW_DEMO_SEED');
    expect(() => assertDemoSeedAllowed('seed-org', { NODE_ENV: 'staging', ORG_SEED_PASSWORD: pw } as any, { needsPassword: true })).toThrow('ALLOW_DEMO_SEED');
  });
  it('requires ORG_SEED_PASSWORD (no default) and enforces strength', () => {
    expect(() => assertDemoSeedAllowed('seed-org', { NODE_ENV: 'development' } as any, { needsPassword: true })).toThrow('ORG_SEED_PASSWORD');
    expect(() => assertDemoSeedAllowed('seed-org', { NODE_ENV: 'development', ORG_SEED_PASSWORD: 'weak' } as any, { needsPassword: true })).toThrow('ORG_SEED_PASSWORD must');
  });
  it('allows production with ALLOW_DEMO_SEED=true and a strong password', () => {
    expect(assertDemoSeedAllowed('seed-org', { NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true', ORG_SEED_PASSWORD: pw } as any, { needsPassword: true })).toBe(pw);
  });
});
