const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

async function main() {
  const hyd = await prisma.candidate.findMany({
    where: { location: { contains: "Hyderabad", mode: "insensitive" } },
    select: { firstName: true, lastName: true, headline: true, skills: true, experienceYears: true, organisationId: true }
  });
  console.log(`Total candidates in Hyderabad across all orgs: ${hyd.length}`);
  const skillCounts = {};
  for (const c of hyd) {
    for (const s of c.skills) {
      skillCounts[s] = (skillCounts[s] || 0) + 1;
    }
  }
  console.log("Skills present in Hyderabad:", skillCounts);
  await prisma.$disconnect();
}
main();
