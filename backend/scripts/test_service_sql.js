const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

async function main() {
  const org = await prisma.organisation.findFirst({ where: { slug: "acme-corp" } });
  const user = await prisma.user.findFirst({ where: { organisationId: org.id } });

  const ctx = {
    organisationId: org.id,
    userId: user.id,
    role: user.role,
    permissions: ["candidates.search", "candidates.read"]
  };

  // Test the exact SQL that recruiter.service.ts runs
  const query = `
    SELECT c.id, c."firstName", c."lastName", c.headline, c.location, c."experienceYears", c.skills
    FROM candidates c
    LEFT JOIN recruiter_profiles p ON p."candidateId" = c.id
    WHERE c."organisationId" = '${org.id}'
      AND c.location ILIKE '%Hyderabad%'
      AND coalesce(c."experienceYears", 0) >= 2
      AND coalesce(c."experienceYears", 0) <= 4
      AND (
        c.headline ILIKE '%SAP ABAP%'
        OR array_to_string(c.skills, ' ') ILIKE '%SAP ABAP%'
        OR c."resumeText" ILIKE '%SAP ABAP%'
      )
  `;

  const results = await prisma.$queryRawUnsafe(query);
  console.log(`Recruiter search SQL found ${results.length} candidates:`, results);

  await prisma.$disconnect();
}
main();
