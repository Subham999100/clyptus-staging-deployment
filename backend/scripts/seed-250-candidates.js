const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../node_modules/@prisma/client"));
const prisma = new PrismaClient();
// Demo/bulk data guard: never run against production/staging unless explicitly allowed.
if ((process.env.NODE_ENV === "production" || process.env.NODE_ENV === "staging") && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("This is a demo seed script; refusing to run in production/staging without ALLOW_DEMO_SEED=true");
  process.exit(1);
}


const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Aayan", "Krishna", "Ishan",
  "Shaurya", "Atharv", "Dhruv", "Kabir", "Ritvik", "Ananya", "Diya", "Saanvi", "Aadhya", "Pari",
  "Kiara", "Myra", "Riya", "Anika", "Sneha", "Pooja", "Neha", "Priya", "Tanvi", "Khaja",
  "Hussain", "Farhan", "Rohan", "Rahul", "Amit", "Suresh", "Ramesh", "Karthik", "Rajesh", "Meera",
  "Sangeeta", "Akhil", "Lokesh", "Venkatesh", "Deepa", "Shilpa", "Divya", "Manoj", "Harish", "Swati",
  "Kavita", "Vikas", "Alok", "Nikhil", "Prateek", "Gaurav", "Tarun", "Kunal", "Rohit", "Deepak",
  "Ankit", "Vishal", "Sachin", "Varun", "Chetan", "Ashish", "Sandeep", "Sumit", "Manish", "Naveen",
  "Mayank", "Yash", "Shubham", "Abhinav", "Mohit", "Pankaj", "Hemant", "Saurabh", "Rakesh", "Vinay",
  "Sanjay", "Vijay", "Sunil", "Prakash", "Pradeep", "Jitendra", "Dharmendra", "Ashok", "Anil", "Mahesh",
  "Dinesh", "Rajendra", "Mukesh", "Naresh", "Satish", "Girish", "Gautam", "Dev", "Kiran", "Madhav"
];

const LAST_NAMES = [
  "Sharma", "Verma", "Gupta", "Singh", "Kumar", "Patel", "Shah", "Joshi", "Rao", "Reddy",
  "Nair", "Iyer", "Pillai", "Menon", "Das", "Banerjee", "Chatterjee", "Mukherjee", "Ghosh", "Bose",
  "Sen", "Dutta", "Roy", "Paul", "Biswas", "Mehta", "Jain", "Agarwal", "Mittal", "Bansal",
  "Goel", "Goyal", "Garg", "Singhal", "Jindal", "Bhatia", "Arora", "Malhotra", "Kapoor", "Khanna",
  "Chopra", "Sethi", "Grover", "Anand", "Ahuja", "Chawla", "Malik", "Kulkarni", "Deshmukh", "Patil"
];

const LOCATIONS = [
  "Bengaluru", "Pune", "Hyderabad", "Mumbai", "Delhi", "Delhi NCR", "Gurugram", "Noida",
  "Chennai", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "Chandigarh", "Indore",
  "Lucknow", "Coimbatore", "Surat", "Visakhapatnam", "Nagpur", "Mysore", "Bhubaneswar",
  "Bhopal", "Vadodara", "Thiruvananthapuram", "Patna"
];

const PROFILES_POOL = [
  // 1. SAP ABAP & HANA Specialists
  {
    roleCategory: "SAP",
    headlineOptions: [
      "SAP ABAP Consultant",
      "Senior SAP ABAP Developer",
      "SAP HANA & ABAP Specialist",
      "SAP Technical Lead - ABAP/HANA",
      "SAP Integration Consultant"
    ],
    skills: ["SAP", "SAP ABAP", "SAP HANA", "SQL", "ERP", "SAP S/4HANA", "OData"],
    industries: ["IT Services", "Manufacturing", "Automotive", "Supply Chain"],
    summaryTmpl: "Accomplished SAP ABAP consultant with deep hands-on expertise in SAP S/4HANA migrations, custom RICEFW development, OData services, and performance tuning."
  },
  // 2. SAP Functional (FICO, SD, MM)
  {
    roleCategory: "SAP Functional",
    headlineOptions: [
      "SAP FICO Consultant",
      "SAP SD Functional Consultant",
      "SAP MM Specialist",
      "SAP Financial Accounting Lead",
      "SAP Supply Chain Consultant"
    ],
    skills: ["SAP", "SAP FICO", "SAP SD", "SAP MM", "SAP ERP", "Financial Accounting"],
    industries: ["Banking & Financial Services", "Retail", "Manufacturing", "FMCG"],
    summaryTmpl: "Experienced SAP functional consultant specializing in end-to-end ERP implementations, business process mapping, and financial configuration."
  },
  // 3. React & Frontend Engineers
  {
    roleCategory: "Frontend",
    headlineOptions: [
      "Senior React Developer",
      "Frontend Engineer",
      "Next.js & React Specialist",
      "Lead UI Engineer",
      "Full Stack React / TypeScript Developer"
    ],
    skills: ["React", "TypeScript", "JavaScript", "Next.js", "Redux", "Tailwind CSS", "HTML5", "CSS3", "REST APIs"],
    industries: ["Software Product", "Fintech", "E-commerce", "SaaS"],
    summaryTmpl: "Frontend engineer dedicated to building high-performance, accessible, and responsive user interfaces with modern React, Next.js, and TypeScript architectures."
  },
  // 4. Java & Spring Boot Engineers
  {
    roleCategory: "Backend Java",
    headlineOptions: [
      "Senior Java Developer",
      "Java Backend Engineer",
      "Spring Boot & Microservices Specialist",
      "Lead Java Architect",
      "Enterprise Java Developer"
    ],
    skills: ["Java", "Spring Boot", "Microservices", "REST APIs", "PostgreSQL", "Docker", "AWS", "Kafka", "SQL"],
    industries: ["Banking", "Fintech", "Telecom", "Enterprise Software"],
    summaryTmpl: "Seasoned Java backend engineer with proven track record in architecting cloud-native microservices using Spring Boot, Apache Kafka, and relational databases."
  },
  // 5. Python & AI / Machine Learning
  {
    roleCategory: "AI / Data Science",
    headlineOptions: [
      "Machine Learning Engineer",
      "AI Development Engineer",
      "Python Data Scientist",
      "Deep Learning Specialist",
      "Generative AI & LLM Engineer"
    ],
    skills: ["Python", "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "NLP", "Pandas", "NumPy", "SQL", "FastAPI", "Generative AI"],
    industries: ["Artificial Intelligence", "Healthcare", "Edtech", "Analytics"],
    summaryTmpl: "AI and machine learning specialist with expertise in training deep neural networks, building NLP and LLM pipelines, and deploying production AI systems."
  },
  // 6. Python Backend Engineers
  {
    roleCategory: "Backend Python",
    headlineOptions: [
      "Python Developer",
      "Backend Engineer (Python/Django)",
      "FastAPI & Microservices Engineer",
      "Senior Python Software Engineer"
    ],
    skills: ["Python", "Django", "FastAPI", "Flask", "PostgreSQL", "Redis", "Docker", "REST APIs", "AWS"],
    industries: ["SaaS", "Fintech", "Media & Entertainment"],
    summaryTmpl: "Skilled backend engineer building asynchronous, scalable web APIs with Python, Django, FastAPI, and containerized microservices."
  },
  // 7. DevOps & Cloud Architects
  {
    roleCategory: "DevOps",
    headlineOptions: [
      "Senior DevOps Engineer",
      "Cloud Solutions Architect (AWS/Azure)",
      "Site Reliability Engineer (SRE)",
      "Kubernetes & Infrastructure Lead",
      "DevOps & CI/CD Specialist"
    ],
    skills: ["AWS", "Azure", "Docker", "Kubernetes", "Terraform", "CI/CD", "Jenkins", "Linux", "Python", "Ansible"],
    industries: ["Cloud Infrastructure", "E-commerce", "Financial Services"],
    summaryTmpl: "DevOps specialist with deep expertise in infrastructure-as-code, Kubernetes cluster administration, cloud migrations, and robust CI/CD automation."
  },
  // 8. QA Automation Engineers
  {
    roleCategory: "QA",
    headlineOptions: [
      "QA Automation Engineer",
      "Senior SDET",
      "Test Automation Lead",
      "Quality Assurance Specialist"
    ],
    skills: ["Automation Testing", "Selenium", "Cypress", "Playwright", "Java", "Python", "API Testing", "Postman", "Manual Testing"],
    industries: ["Enterprise Software", "Banking", "Healthcare"],
    summaryTmpl: "Quality assurance test engineer with extensive experience developing end-to-end test automation frameworks using Selenium, Cypress, and Playwright."
  },
  // 9. Mobile App Developers (Flutter / React Native / Android / iOS)
  {
    roleCategory: "Mobile",
    headlineOptions: [
      "Flutter Developer",
      "React Native Engineer",
      "Android Developer",
      "iOS Developer",
      "Mobile App Architect"
    ],
    skills: ["Flutter", "React Native", "Android", "iOS", "Kotlin", "Swift", "Dart", "Mobile App Development", "REST APIs"],
    industries: ["Mobile Solutions", "Consumer Internet", "Logistics"],
    summaryTmpl: "Mobile application developer creating engaging, high-performance native and cross-platform mobile apps for iOS and Android."
  },
  // 10. Full Stack Developers
  {
    roleCategory: "Full Stack",
    headlineOptions: [
      "Full Stack Engineer",
      "Senior Full Stack Developer",
      "MERN Stack Developer",
      "Full Stack Tech Lead"
    ],
    skills: ["React", "Node.js", "TypeScript", "Express.js", "MongoDB", "PostgreSQL", "Docker", "AWS", "GraphQL"],
    industries: ["Internet", "B2B SaaS", "E-commerce"],
    summaryTmpl: "Full stack software engineer delivering end-to-end digital solutions spanning modern React interfaces and scalable Node.js backend microservices."
  }
];

const COMPANIES = [
  "Infosys", "TCS", "Wipro", "Accenture", "Cognizant", "HCL Tech", "Tech Mahindra",
  "Capgemini", "Amazon", "Microsoft", "Flipkart", "Swiggy", "Zomato", "Deloitte",
  "Mindtree", "LTI", "Clyptus Software Solutions", "Persistent Systems", "Zoho",
  "Freshworks", "PhonePe", "Razorpay", "Ola Cabs", "Paytm", "Oracle", "SAP Labs"
];

const COLLEGES = [
  "IIT Bombay", "IIT Delhi", "IIT Madras", "IIT Kharagpur", "BITS Pilani",
  "NIT Trichy", "NIT Surathkal", "IIIT Hyderabad", "DTU Delhi", "VIT Vellore",
  "Anna University", "Osmania University", "Pune University", "Mumbai University"
];

const DEGREES = ["B.Tech/B.E.", "BCA", "B.Sc", "M.Tech/M.E.", "MCA", "MBA/PGDM"];

async function main() {
  console.log("Starting generation of 250 dummy candidate profiles...");

  // Fetch all recruiter organisations to seed
  const orgs = await prisma.organisation.findMany({ select: { id: true, name: true } });
  if (orgs.length === 0) {
    console.error("No organisations found in database!");
    return;
  }

  // Find a system or recruiter user to be createdById
  const adminUser = await prisma.user.findFirst({
    where: { role: { in: ["ORGANISATION_SUPER_ADMIN", "ORGANISATION_ADMIN", "RECRUITER"] } },
    select: { id: true }
  });
  const defaultActorId = adminUser ? adminUser.id : "00000000-0000-0000-0000-000000000001";

  for (const org of orgs) {
    console.log(`\nSeeding candidates for Organisation: "${org.name}" (${org.id})`);

    // Fetch existing emails for this org to prevent duplicates
    const existing = await prisma.candidate.findMany({
      where: { organisationId: org.id },
      select: { email: true }
    });
    const existingEmails = new Set(existing.map(c => c.email.toLowerCase()));

    let createdCount = 0;
    const targetCount = 250;

    for (let i = 1; i <= targetCount; i++) {
      const email = `candidate.${org.id.slice(0, 4)}.${i}@clyptus-demo.com`.toLowerCase();
      if (existingEmails.has(email)) {
        continue;
      }

      const firstName = FIRST_NAMES[(i * 3 + 7) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(i * 5 + 11) % LAST_NAMES.length];
      const fullName = `${firstName} ${lastName}`;
      const location = LOCATIONS[(i * 7 + 13) % LOCATIONS.length];
      const profile = PROFILES_POOL[i % PROFILES_POOL.length];
      const headline = profile.headlineOptions[i % profile.headlineOptions.length];
      const company = COMPANIES[(i * 11 + 3) % COMPANIES.length];
      const college = COLLEGES[(i * 13 + 5) % COLLEGES.length];
      const degree = DEGREES[i % DEGREES.length];

      // Realistic experience distribution:
      // i % 25 === 0 -> Fresher (0 years)
      // i % 3 === 0 -> 1-3 years
      // i % 3 === 1 -> 4-7 years
      // i % 3 === 2 -> 8-14 years
      let expYears = 0;
      if (i % 25 === 0) {
        expYears = 0;
      } else if (i % 3 === 0) {
        expYears = 1 + (i % 3);
      } else if (i % 3 === 1) {
        expYears = 4 + (i % 4);
      } else {
        expYears = 8 + (i % 7);
      }
      const expMonths = expYears * 12 + (i % 12);

      // Salary in INR
      let salaryMinLacs = expYears === 0 ? 4 : expYears <= 3 ? 6 + expYears * 2 : expYears <= 7 ? 12 + expYears * 2 : 25 + expYears * 2;
      const currentSalary = salaryMinLacs * 100000;
      const expectedSalary = Math.round(currentSalary * 1.3);

      // Notice period
      const noticePeriodDays = (i % 5 === 0) ? 0 : (i % 5 === 1) ? 15 : (i % 5 === 2) ? 30 : (i % 5 === 3) ? 60 : 90;

      // Work mode
      const workPreference = (i % 4 === 0) ? "REMOTE" : (i % 4 === 1) ? "HYBRID" : "ONSITE";

      // Alternate preferred locations
      const otherLoc1 = LOCATIONS[(i + 3) % LOCATIONS.length];
      const otherLoc2 = LOCATIONS[(i + 7) % LOCATIONS.length];
      const preferredLocations = [location, otherLoc1, otherLoc2];

      // Comprehensive resumeText for high-accuracy search & matching
      const resumeText = `
${fullName}
Email: ${email} | Phone: +91 98${String(10000000 + i).slice(0, 8)} | Location: ${location}, India
Current Designation: ${headline} at ${company}
Experience: ${expYears} years (${expMonths} months) | Notice Period: ${noticePeriodDays === 0 ? "Immediate Joiner" : noticePeriodDays + " days"}
Work Mode Preference: ${workPreference} | Current CTC: ₹${(currentSalary / 100000).toFixed(1)} LPA

PROFESSIONAL SUMMARY:
${profile.summaryTmpl} Currently based in ${location}, with ${expYears} years of progressive experience delivering enterprise solutions. Strong expertise in ${profile.skills.slice(0, 5).join(", ")}.

TECHNICAL SKILLS:
- Primary Skills: ${profile.skills.join(", ")}
- Tools & Environments: Git, Docker, JIRA, VS Code, Linux
- Domain Expertise: ${profile.industries.join(", ")}

WORK EXPERIENCE:
${headline} | ${company} (${location})
Duration: ${expYears > 0 ? (2026 - expYears) + " - Present" : "Recent Graduate / Trainee"}
- Spearheaded core feature development using ${profile.skills.slice(0, 3).join(" and ")}.
- Collaborated with cross-functional teams in ${location} to meet delivery deadlines with high code quality.
- Optimized performance, resolved critical defects, and enhanced test coverage.

EDUCATION:
${degree} in Computer Science & Engineering
${college} - Graduated with First Class Honours
      `.trim();

      const candidate = await prisma.candidate.create({
        data: {
          organisationId: org.id,
          firstName,
          lastName,
          email,
          phone: `+91 98${String(10000000 + i).slice(0, 8)}`,
          headline,
          location,
          experienceYears: expYears,
          currentCompany: expYears === 0 ? "Fresher / Available Immediately" : company,
          skills: profile.skills,
          resumeText,
          source: (i % 3 === 0) ? "Registered" : (i % 3 === 1) ? "Sourced" : "Direct_Application",
          createdById: defaultActorId,
          professional: {
            create: {
              summary: `${headline} with ${expYears} years experience in ${profile.skills.slice(0, 4).join(", ")}. Located in ${location}.`,
              designation: headline,
              industry: profile.industries[0],
              experienceMonths: expMonths,
              currentSalary,
              expectedSalary,
              noticePeriodDays,
              preferredLocations,
              workPreference,
              employmentPreference: "FULL_TIME",
              education: [
                {
                  level: "UG",
                  title: degree,
                  organisation: college,
                  period: `${2022 - expYears} - ${2026 - expYears}`,
                  year: String(2026 - expYears)
                }
              ],
              employment: expYears > 0 ? [
                {
                  organisation: company,
                  title: headline,
                  current: true,
                  period: `${2026 - expYears} - Present`
                }
              ] : [],
              searchDetails: {
                languages: ["English", "Hindi"],
                servingNotice: noticePeriodDays === 0 || noticePeriodDays <= 30
              }
            }
          }
        }
      });

      createdCount++;
    }

    console.log(`Successfully created ${createdCount} new candidate profiles for "${org.name}". Total candidates now: ${existing.length + createdCount}`);
  }

  await prisma.$disconnect();
  console.log("\nAll candidate profiles created successfully!");
}

main().catch((err) => {
  console.error("Error creating candidate profiles:", err);
  prisma.$disconnect();
  process.exit(1);
});
