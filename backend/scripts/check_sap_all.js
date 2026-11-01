const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

async function main() {
  const sap = await prisma.candidate.findMany({
    where: { skills: { has: "SAP ABAP" } },
    select: { id: true, firstName: true, lastName: true, location: true, experienceYears: true, organisationId: true }
  });
  console.log(`Found ${sap.length} candidates with 'SAP ABAP':`);
  console.log(sap);
  await prisma.$disconnect();
}
main();
