export interface DesignationCategory {
  id: string;
  name: string;
  count: number;
  subcategories: string[];
}

export const DESIGNATION_CATEGORIES: DesignationCategory[] = [
  // Matches Reference Image 1
  {
    id: "chef-de-partie",
    name: "Chef De Partie",
    count: 5,
    subcategories: [
      "Chef",
      "Chef De Cuisine",
      "Chef De Partie",
      "Chef De Partie Trainee",
      "Demi Chef De Partie",
    ],
  },
  {
    id: "chef-de-cuisine",
    name: "Chef De Cuisine",
    count: 5,
    subcategories: [
      "Executive Chef",
      "Head Chef",
      "Chef De Cuisine",
      "Sous Chef",
      "Master Chef",
    ],
  },
  {
    id: "demi-chef-de-partie",
    name: "Demi Chef De Partie",
    count: 1,
    subcategories: ["Demi Chef De Partie"],
  },
  {
    id: "senior-chef-de-partie",
    name: "Senior Chef De Partie",
    count: 1,
    subcategories: ["Senior Chef De Partie"],
  },
  {
    id: "chef-de-partie-trainee",
    name: "Chef De Partie Trainee",
    count: 5,
    subcategories: [
      "Commis Chef",
      "Apprentice Chef",
      "Trainee Chef",
      "Kitchen Assistant",
      "Cook",
    ],
  },
  {
    id: "developer",
    name: "Developer",
    count: 5,
    subcategories: [
      "Software Developer",
      "Senior Developer",
      "Frontend Developer",
      "Backend Developer",
      "Full Stack Developer",
    ],
  },
  {
    id: "development-lead",
    name: "Development Lead",
    count: 6,
    subcategories: [
      "Team Lead",
      "Tech Lead",
      "Engineering Lead",
      "Software Development Manager",
      "Principal Engineer",
      "Software Architect",
    ],
  },
  {
    id: "developer-analyst",
    name: "Developer Analyst",
    count: 5,
    subcategories: [
      "Application Analyst",
      "Programmer Analyst",
      "Systems Analyst",
      "Technical Analyst",
      "BI Developer Analyst",
    ],
  },
  {
    id: "developer-trainee",
    name: "Developer Trainee",
    count: 5,
    subcategories: [
      "Graduate Trainee",
      "Associate Software Engineer",
      "Junior Developer",
      "Trainee Programmer",
      "Entry Level Developer",
    ],
  },
  {
    id: "developer-tester",
    name: "Developer & Tester",
    count: 5,
    subcategories: [
      "SDET",
      "Automation Test Engineer",
      "QA Developer",
      "Test Automation Engineer",
      "Software Test Engineer",
    ],
  },
  {
    id: "development-intern",
    name: "Development Intern",
    count: 1,
    subcategories: ["Software Development Intern"],
  },

  // Additional major technical & business designation families
  {
    id: "software-engineer",
    name: "Software Engineer",
    count: 8,
    subcategories: [
      "Software Engineer",
      "Senior Software Engineer",
      "Staff Software Engineer",
      "Lead Software Engineer",
      "Cloud Engineer",
      "DevOps Engineer",
      "Site Reliability Engineer (SRE)",
      "Solutions Architect",
    ],
  },
  {
    id: "product-management",
    name: "Product Manager",
    count: 5,
    subcategories: [
      "Associate Product Manager",
      "Product Manager",
      "Senior Product Manager",
      "Lead Product Manager",
      "Director of Product",
    ],
  },
  {
    id: "project-management",
    name: "Project Manager / Scrum Master",
    count: 6,
    subcategories: [
      "Technical Project Manager",
      "Scrum Master",
      "Agile Coach",
      "Delivery Manager",
      "Program Manager",
      "Project Coordinator",
    ],
  },
  {
    id: "data-ai",
    name: "Data & AI Specialist",
    count: 7,
    subcategories: [
      "Data Scientist",
      "Senior Data Scientist",
      "Data Engineer",
      "Machine Learning Engineer",
      "AI Engineer",
      "Data Analyst",
      "BI Specialist",
    ],
  },
  {
    id: "design",
    name: "UI / UX & Product Design",
    count: 5,
    subcategories: [
      "UI Designer",
      "UX Designer",
      "Product Designer",
      "UI/UX Lead",
      "Graphic Designer",
    ],
  },
  {
    id: "qa-testing",
    name: "QA & Quality Engineering",
    count: 5,
    subcategories: [
      "QA Analyst",
      "Manual Tester",
      "QA Lead",
      "Performance Test Engineer",
      "Security Tester",
    ],
  },
  {
    id: "consulting",
    name: "Consultant & Advisory",
    count: 5,
    subcategories: [
      "Associate Consultant",
      "Technology Consultant",
      "Senior Consultant",
      "Principal Consultant",
      "Management Consultant",
    ],
  },
  {
    id: "sales-bizdev",
    name: "Sales & Business Development",
    count: 6,
    subcategories: [
      "Business Development Executive",
      "BDM",
      "Account Manager",
      "Sales Manager",
      "Client Partner",
      "Inside Sales Executive",
    ],
  },
  {
    id: "hr-talent",
    name: "Human Resources & Talent",
    count: 5,
    subcategories: [
      "HR Executive",
      "Technical Recruiter",
      "Talent Acquisition Lead",
      "HR Manager",
      "HRBP",
    ],
  },
  {
    id: "leadership",
    name: "Executive & Engineering Leadership",
    count: 6,
    subcategories: [
      "CTO",
      "VP of Engineering",
      "Director of Engineering",
      "Head of Technology",
      "CEO",
      "COO",
    ],
  },
];
