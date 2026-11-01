const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

async function main() {
  const org = await prisma.organisation.findFirst({ where: { slug: "acme-corp" } });
  
  // Test with what was extracted:
  const cond1 = {
    organisationId: org.id,
    location: { contains: "Hyderabad", mode: "insensitive" },
    experienceYears: { gte: 4 },
  };
  const count1 = await prisma.candidate.count({ where: cond1 });
  console.log("Candidates in Hyderabad with >= 4 yrs exp:", count1);

  // Check candidates with SAP in Hyderabad:
  const cond2 = {
    organisationId: org.id,
    location: { contains: "Hyderabad", mode: "insensitive" },
    skills: { has: "SAP ABAP" }
  };
  const count2 = await prisma.candidate.count({ where: cond2 });
  console.log("Candidates in Hyderabad with SAP ABAP:", count2);

  const sapHyderabads = await prisma.candidate.findMany({
    where: {
      location: { contains: "Hyderabad", mode: "insensitive" },
      skills: { has: "SAP ABAP" }
    },
    select: { firstName: true, lastName: true, experienceYears: true, skills: true }
  });
  console.log("SAP ABAP in Hyderabad:", sapHyderabads);
  
  await prisma.$disconnect();
}
main();
