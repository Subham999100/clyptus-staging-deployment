import { describe, expect, it } from "vitest";
import { interpretNaturalQuery, skillsFromDescription } from "./search-tools";

describe("search-tools interpretNaturalQuery and skillsFromDescription", () => {
  it("extracts SAP ABAP, Pune location, and experience accurately", () => {
    const jd = "Looking for an SAP ABAP developer with 4 years experience in Pune";
    const res = interpretNaturalQuery(jd);
    expect(res.skills).toContain("SAP ABAP");
    expect(res.location).toBe("Pune");
    expect(res.minExperience).toBe("4");
    expect(res.search).toContain("SAP ABAP");
  });

  it("extracts explicit Location: format accurately", () => {
    const jd = "Senior Java Engineer, Location: Hyderabad, 5+ yrs exp with Spring Boot and AWS";
    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Hyderabad");
    expect(res.minExperience).toBe("5");
    expect(res.skills).toContain("Java");
    expect(res.skills).toContain("Spring Boot");
    expect(res.skills).toContain("AWS");
  });

  it("handles city aliases like Bangalore -> Bengaluru and Gurgaon -> Gurugram", () => {
    const res1 = interpretNaturalQuery("React developer in Bangalore with 3 years exp");
    expect(res1.location).toBe("Bengaluru");
    expect(res1.skills).toContain("React");
    expect(res1.minExperience).toBe("3");

    const res2 = interpretNaturalQuery("Node.js developer located in Gurgaon");
    expect(res2.location).toBe("Gurugram");
    expect(res2.skills).toContain("Node.js");
  });

  it("extracts location and skills even without 'in' preposition", () => {
    const jd = "Python developer Jaipur 2 years experience";
    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Jaipur");
    expect(res.skills).toContain("Python");
    expect(res.minExperience).toBe("2");
  });

  it("extracts multi-word location like Delhi NCR or Navi Mumbai without truncation", () => {
    const res = interpretNaturalQuery("Backend developer in Delhi NCR with 6 years experience");
    expect(res.location).toBe("Delhi NCR");
    expect(res.minExperience).toBe("6");
  });

  it("handles freshers accurately", () => {
    const res = interpretNaturalQuery("Hiring fresher for React in Ahmedabad");
    expect(res.minExperience).toBe("0");
    expect(res.maxExperience).toBe("0");
    expect(res.location).toBe("Ahmedabad");
    expect(res.skills).toContain("React");
  });

  it("accurately parses markdown formatted Job Description with en-dash experience and title skill", () => {
    const jd = `# Job Description: SAP ABAP Developer

**Job Title:** SAP ABAP Developer  
**Experience:** 2–4 Years  
**Location:** Hyderabad  
**Employment Type:** Full-Time

### Job Summary
We are looking for an SAP ABAP Developer to develop, maintain, and support SAP applications. The candidate should have basic knowledge of SAP modules and ABAP programming.

### Required Skills
- SAP ABAP
- SAP ERP
- SQL basics

### Preferred Skills
- Knowledge of SAP S/4HANA

**Job Type:** Full-Time  
**Salary:** ₹4–8 LPA`;

    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Hyderabad");
    expect(res.minExperience).toBe("2");
    expect(res.maxExperience).toBe("4");
    expect(res.search).toBe('"SAP ABAP"');
    expect(res.skills).toContain("SAP ABAP");
    expect(res.minSalary).toBe("400000");
    expect(res.maxSalary).toBe("800000");
  });

  it("dynamically parses Python Developer JD in Pune", () => {
    const jd = `# Job Description: Senior Python Developer
**Role:** Senior Python Developer
**Location:** Pune
**Experience:** 3–6 Years

### Required Skills
- Python
- Django
- PostgreSQL
- Docker

**Salary:** 12 to 18 LPA`;

    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Pune");
    expect(res.minExperience).toBe("3");
    expect(res.maxExperience).toBe("6");
    expect(res.search).toBe("Python");
    expect(res.skills).toEqual(expect.arrayContaining(["Python", "Django", "PostgreSQL", "Docker"]));
    expect(res.minSalary).toBe("1200000");
    expect(res.maxSalary).toBe("1800000");
  });

  it("dynamically parses React Frontend Engineer JD in Bengaluru", () => {
    const jd = `Job Title: React Frontend Engineer
Location: Bengaluru
Experience: 2 to 5 years
Salary: 8-15 LPA

Must have:
- React
- TypeScript
- Next.js`;

    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Bengaluru");
    expect(res.minExperience).toBe("2");
    expect(res.maxExperience).toBe("5");
    expect(res.search).toBe("React");
    expect(res.skills).toEqual(expect.arrayContaining(["React", "TypeScript", "Next.js"]));
  });

  it("dynamically parses Cloud DevOps Engineer JD in Mumbai", () => {
    const jd = `Position: DevOps Engineer
Location: Mumbai
Experience: 4–8 Years
Required Skills:
- AWS
- Kubernetes
- Docker`;

    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Mumbai");
    expect(res.minExperience).toBe("4");
    expect(res.maxExperience).toBe("8");
    expect(res.search).toBe("DevOps");
    expect(res.skills).toEqual(expect.arrayContaining(["AWS", "Kubernetes", "Docker"]));
  });

  it("dynamically parses Data Scientist JD in Delhi NCR", () => {
    const jd = `Title: Data Scientist
Location: Delhi NCR
Experience: 3-5 years
Required Skills:
- Python
- Machine Learning
- SQL`;

    const res = interpretNaturalQuery(jd);
    expect(res.location).toBe("Delhi NCR");
    expect(res.minExperience).toBe("3");
    expect(res.maxExperience).toBe("5");
    expect(res.search).toBe('"Machine Learning" AND Python');
    expect(res.skills).toEqual(expect.arrayContaining(["Python", "Machine Learning", "SQL"]));
  });
});

