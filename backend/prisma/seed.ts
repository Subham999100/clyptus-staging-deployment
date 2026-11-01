// ============================================================
// Clyptus Job Portal - Prisma Database Seeder
// Module: Platform Super Admin Initial Setup
// Requires SEED_SUPERADMIN_EMAIL and SEED_SUPERADMIN_PASSWORD (see backend/.env.example).
// Logic lives in src/database/seeding/platform-seed.ts (unit-tested).
// ============================================================

import { PrismaClient } from '@prisma/client';
import { runPlatformSeed } from '../src/database/seeding/platform-seed';

const prisma = new PrismaClient();

runPlatformSeed(prisma)
  .then(() => console.log('Seeding completed successfully.'))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : 'Seeding failed');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
