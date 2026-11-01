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
  "Hyderabad", "Bengaluru", "Pune", "Mumbai", "Delhi", "Delhi NCR", "Gurugram", "Noida",
  "Chennai", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "Chandigarh", "Indore",
  "Lucknow", "Coimbatore", "Surat", "Visakhapatnam", "Nagpur", "Mysore", "Bhubaneswar",
  "Bhopal", "Vadodara", "Thiruvananthapuram", "Patna"
];

const PROFILES_POOL = [
  // 1. SAP ABAP & HANA Specialists
  {
    roleCategory: "SAP",
    headlineOptions: [
      "SAP ABAP Developer",
      "Senior SAP ABAP Consultant",
      "SAP ABAP & HANA Specialist",
      "SAP Technical Lead - ABAP/HANA",
      "SAP ABAP / ERP Engineer"
    ],
    skills: ["SAP ABAP", "SAP ERP", "SAP", "SQL", "SAP HANA", "SAP S/4HANA", "ALV Reports", "Smart Forms"],
    industries: ["IT Services", "Manufacturing", "Automotive", "Supply Chain"],
    summaryTmpl: "Experienced SAP ABAP developer with solid experience in reports, forms, enhancements, debugging, and SAP ERP applications."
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
  console.log("Updating candidate database with balanced skills across all cities including Hyderabad...");

  const orgs = await prisma.organisation.findMany({ select: { id: true, name: true } });
  const adminUser = await prisma.user.findFirst({
    where: { role: { in: ["ORGANISATION_SUPER_ADMIN", "ORGANISATION_ADMIN", "RECRUITER"] } },
    select: { id: true }
  });
  const defaultActorId = adminUser ? adminUser.id : "00000000-0000-0000-0000-000000000001";

  for (const org of orgs) {
    console.log(`\nProcessing Organisation: "${org.name}" (${org.id})`);

    // Let's create specific high-demand profiles in key cities (Hyderabad, Bengaluru, Pune, Mumbai, Delhi)
    // Especially SAP ABAP Developers in Hyderabad with 2, 3, 4, 5 years experience!
    const keyProfiles = [
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Hyderabad",
        expYears: 3,
        skills: ["SAP ABAP", "SAP ERP", "SAP", "SQL", "ALV Reports", "Smart Forms", "Debugging"],
        company: "Wipro",
        salaryLPA: 6.5
      },
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Hyderabad",
        expYears: 2,
        skills: ["SAP ABAP", "SAP ERP", "SAP", "SQL", "ALV Reports"],
        company: "TCS",
        salaryLPA: 5.2
      },
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Hyderabad",
        expYears: 4,
        skills: ["SAP ABAP", "SAP ERP", "SAP", "SQL", "SAP S/4HANA", "Smart Forms"],
        company: "Infosys",
        salaryLPA: 7.8
      },
      {
        role: "SAP",
        headline: "Senior SAP ABAP Consultant",
        location: "Hyderabad",
        expYears: 5,
        skills: ["SAP ABAP", "SAP ERP", "SAP HANA", "SAP S/4HANA", "SAP MM", "SQL"],
        company: "Accenture",
        salaryLPA: 9.5
      },
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Hyderabad",
        expYears: 3,
        skills: ["SAP ABAP", "SAP ERP", "SQL", "ALV Reports", "SAP SD"],
        company: "Cognizant",
        salaryLPA: 6.0
      },
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Bengaluru",
        expYears: 3,
        skills: ["SAP ABAP", "SAP ERP", "SAP", "SQL", "ALV Reports"],
        company: "Clyptus Software Solutions",
        salaryLPA: 6.8
      },
      {
        role: "SAP",
        headline: "SAP ABAP Developer",
        location: "Pune",
        expYears: 4,
        skills: ["SAP ABAP", "SAP ERP", "SAP HANA", "SQL"],
        company: "Capgemini",
        salaryLPA: 7.5
      }
    ];

    let count = 0;
    for (const kp of keyProfiles) {
      const email = `sap.abap.${kp.location.toLowerCase()}.${count + 1}.${org.id.slice(0, 4)}@clyptus-demo.com`;
      const existing = await prisma.candidate.findFirst({
        where: { organisationId: org.id, email }
      });
      if (!existing) {
        const firstName = FIRST_NAMES[(count * 7 + 3) % FIRST_NAMES.length];
        const lastName = LAST_NAMES[(count * 11 + 5) % LAST_NAMES.length];
        const fullName = `${firstName} ${lastName}`;
        const currentSalary = kp.salaryLPA * 100000;
        const expectedSalary = Math.round(currentSalary * 1.25);
        const resumeText = `
${fullName}
Email: ${email} | Phone: +91 98${String(20000000 + count).slice(0, 8)} | Location: ${kp.location}, India
Current Designation: ${kp.headline} at ${kp.company}
Experience: ${kp.expYears} years | Notice Period: 30 days
Current CTC: ₹${kp.salaryLPA.toFixed(1)} LPA

PROFESSIONAL SUMMARY:
Dedicated SAP ABAP Developer with ${kp.expYears} years of hands-on experience in developing and maintaining SAP ERP applications, ALV reports, Smart Forms, enhancements, and performance debugging. Based in ${kp.location}.

TECHNICAL SKILLS:
- Primary Skills: ${kp.skills.join(", ")}
- Tools: SAP GUI, SE38, SE80, Eclipse ADT, SQL, Git

WORK EXPERIENCE:
${kp.headline} | ${kp.company} (${kp.location})
Duration: ${2026 - kp.expYears} - Present
- Developed custom SAP ABAP reports, function modules, and BAPIs.
- Coordinated with SAP functional consultants (MM, SD) on requirements and enhancements.
- Troubleshot and debugged production issues with high reliability.

EDUCATION:
B.Tech in Computer Science & Engineering
Graduated with First Class Honours.
        `.trim();

        await prisma.candidate.create({
          data: {
            organisationId: org.id,
            firstName,
            lastName,
            email,
            phone: `+91 98${String(20000000 + count).slice(0, 8)}`,
            headline: kp.headline,
            location: kp.location,
            experienceYears: kp.expYears,
            currentCompany: kp.company,
            skills: kp.skills,
            resumeText,
            source: "Sourced",
            createdById: defaultActorId,
            professional: {
              create: {
                summary: `${kp.headline} with ${kp.expYears} years experience in ${kp.skills.slice(0, 4).join(", ")}. Located in ${kp.location}.`,
                designation: kp.headline,
                industry: "IT Services",
                experienceMonths: kp.expYears * 12,
                currentSalary,
                expectedSalary,
                noticePeriodDays: 30,
                preferredLocations: [kp.location, "Bengaluru", "Pune"],
                workPreference: "HYBRID",
                employmentPreference: "FULL_TIME",
                education: [
                  {
                    level: "UG",
                    title: "B.Tech/B.E.",
                    organisation: "JNTU Hyderabad",
                    period: `${2022 - kp.expYears} - ${2026 - kp.expYears}`,
                    year: String(2026 - kp.expYears)
                  }
                ],
                employment: [
                  {
                    organisation: kp.company,
                    title: kp.headline,
                    current: true,
                    period: `${2026 - kp.expYears} - Present`
                  }
                ],
                searchDetails: {
                  languages: ["English", "Hindi", "Telugu"],
                  servingNotice: true
                }
              }
            }
          }
        });
        count++;
      }
    }
    console.log(`Added ${count} targeted SAP ABAP candidates in Hyderabad and tech hubs for "${org.name}".`);
  }

  await prisma.$disconnect();
  console.log("Database update complete!");
}

main().catch(err => {
  console.error("Error:", err);
  prisma.$disconnect();
  process.exit(1);
});
