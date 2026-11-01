const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

async function main() {
  const org = await prisma.organisation.findFirst({ where: { slug: "acme-corp" } });

  const where = {
    organisationId: org.id,
    location: { contains: "Hyderabad", mode: "insensitive" },
    experienceYears: { gte: 2, lte: 4 },
    skills: { has: "SAP ABAP" }
  };

  const candidates = await prisma.candidate.findMany({
    where,
    select: { firstName: true, lastName: true, headline: true, location: true, experienceYears: true, skills: true }
  });

  console.log(`Found ${candidates.length} candidates matching SAP ABAP in Hyderabad with 2-4 yrs experience:`);
  console.log(candidates);

  await prisma.$disconnect();
}
main();
