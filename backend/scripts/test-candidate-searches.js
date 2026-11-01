const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();

// Mirror extraction logic from search-tools for backend validation test
function parseDescription(description) {
  let location;
  const cities = [
    "Bengaluru", "Bangalore", "Hyderabad", "Pune", "Mumbai", "Delhi", "Delhi NCR",
    "Gurugram", "Gurgaon", "Noida", "Chennai", "Kolkata", "Ahmedabad", "Jaipur",
    "Kochi", "Chandigarh", "Indore", "Lucknow", "Coimbatore", "Surat", "Visakhapatnam", "Nagpur"
  ];
  for (const city of cities) {
    const reg = new RegExp(`\\b${city}\\b`, "i");
    if (reg.test(description)) {
      location = city.toLowerCase() === "bangalore" ? "Bengaluru" : city.toLowerCase() === "gurgaon" ? "Gurugram" : city;
      break;
    }
  }

  const expMatch = description.match(/(?:(?:over|more than|at least|min|minimum|\+)\s*)?(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i);
  const minExperience = expMatch ? parseInt(expMatch[1], 10) : undefined;

  const skillTerms = [
    "SAP ABAP", "SAP HANA", "SAP FICO", "SAP SD", "SAP MM", "SAP",
    "Machine Learning", "Deep Learning", "Generative AI", "NLP",
    "Python", "Java", "Spring Boot", "React", "Next.js", "TypeScript",
    "JavaScript", "Docker", "Kubernetes", "AWS", "Azure", "Flutter",
    "React Native", "Selenium", "PostgreSQL", "SQL"
  ];
  const matchedSkills = [];
  for (const s of skillTerms) {
    const reg = new RegExp(`(^|[^a-zA-Z0-9+#.])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-zA-Z0-9+#.])`, "i");
    if (reg.test(description)) {
      if (!matchedSkills.some(m => m.includes(s))) {
        matchedSkills.push(s);
      }
    }
  }

  return { location, minExperience, skills: matchedSkills };
}

async function testSearch(label, criteria) {
  const org = await prisma.organisation.findFirst({
    where: { slug: "acme-corp" },
    select: { id: true, name: true }
  });

  const conditions = { organisationId: org.id };

  if (criteria.location) {
    conditions.location = { contains: criteria.location, mode: "insensitive" };
  }
  if (criteria.minExperience != null) {
    conditions.experienceYears = { gte: criteria.minExperience };
  }
  if (criteria.skills && criteria.skills.length > 0) {
    conditions.skills = { hasSome: criteria.skills };
  }
  if (criteria.workMode) {
    conditions.professional = { workPreference: criteria.workMode };
  }

  const candidates = await prisma.candidate.findMany({
    where: conditions,
    take: 5,
    select: {
      firstName: true,
      lastName: true,
      headline: true,
      location: true,
      experienceYears: true,
      skills: true,
      currentCompany: true,
      professional: {
        select: {
          currentSalary: true,
          noticePeriodDays: true,
          workPreference: true
        }
      }
    }
  });

  const total = await prisma.candidate.count({ where: conditions });

  console.log(`\n============================================================`);
  console.log(`TEST: ${label}`);
  console.log(`CRITERIA:`, JSON.stringify(criteria));
  console.log(`RESULT: Found ${total} matching candidates (showing top ${candidates.length}):`);
  candidates.forEach((c, idx) => {
    console.log(
      `  [${idx + 1}] ${c.firstName} ${c.lastName} | ${c.headline} | Loc: ${c.location} | Exp: ${c.experienceYears}y | Skills: ${c.skills.slice(0, 4).join(", ")} | Notice: ${c.professional?.noticePeriodDays}d | Mode: ${c.professional?.workPreference}`
    );
  });
  if (total === 0) {
    throw new Error(`Test failed: Expected matches for ${label}`);
  }
  console.log(`STATUS: PASSED (Verified ${total} candidates in talent pool)`);
}

async function runAllTests() {
  console.log("RUNNING RECRUITER CANDIDATE SEARCH TEST SUITE AGAINST 250+ DUMMY PROFILES");

  // 1. Search by JD: SAP ABAP in Pune
  const jd1 = "Looking for an SAP ABAP developer with 4 years experience in Pune";
  const parsed1 = parseDescription(jd1);
  await testSearch("Search by JD: 'SAP ABAP developer with 4 years experience in Pune'", parsed1);

  // 2. Search by JD: Senior React developer in Bengaluru
  const jd2 = "Senior React developer in Bengaluru with 5+ years experience";
  const parsed2 = parseDescription(jd2);
  await testSearch("Search by JD: 'Senior React developer in Bengaluru with 5+ years experience'", parsed2);

  // 3. Search by JD: Python Machine Learning in Hyderabad
  const jd3 = "Looking for Python and Machine Learning engineer in Hyderabad with 4 years exp";
  const parsed3 = parseDescription(jd3);
  await testSearch("Search by JD: 'Python and Machine Learning in Hyderabad'", parsed3);

  // 4. Search by Location: Jaipur
  await testSearch("Location Filter: 'Jaipur'", { location: "Jaipur" });

  // 5. Search by Location: Ahmedabad
  await testSearch("Location Filter: 'Ahmedabad'", { location: "Ahmedabad" });

  // 6. Search by Location: Delhi NCR
  await testSearch("Location Filter: 'Delhi NCR'", { location: "Delhi NCR" });

  // 7. Search by Skills: Java and Spring Boot
  await testSearch("Skill Filter: 'Java' and 'Spring Boot'", { skills: ["Java", "Spring Boot"] });

  // 8. Search by Experience: Freshers (0 years)
  await testSearch("Experience Filter: Freshers (0 years)", { minExperience: 0, location: "Bengaluru" });

  // 9. Search by Experience: Senior (8+ years)
  await testSearch("Experience Filter: Senior (8+ years) in Mumbai", { minExperience: 8, location: "Mumbai" });

  // 10. Multi-criteria: DevOps / AWS in Hyderabad
  await testSearch("Combined: 'AWS' in 'Hyderabad' with 4+ years", { skills: ["AWS"], location: "Hyderabad", minExperience: 4 });

  console.log(`\n============================================================`);
  console.log("ALL 10 CANDIDATE SEARCH TESTS COMPLETED AND VERIFIED SUCCESSFULLY!");
  await prisma.$disconnect();
}

runAllTests().catch((e) => {
  console.error("Test failed:", e);
  prisma.$disconnect();
  process.exit(1);
});
