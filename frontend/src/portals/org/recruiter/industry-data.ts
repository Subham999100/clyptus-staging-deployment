export interface IndustryCategory {
  id: string;
  name: string;
  subcategories: string[];
}

export const INDUSTRY_CATEGORIES: IndustryCategory[] = [
  {
    id: "bpm-ites",
    name: "BPM / ITES",
    subcategories: ["Analytics / KPO / Research", "BPM / BPO"],
  },
  {
    id: "it-services",
    name: "IT Services & Consulting",
    subcategories: ["IT Services & Consulting"],
  },
  {
    id: "software-product",
    name: "Software Product",
    subcategories: [
      "Enterprise Software",
      "SaaS / Cloud Software",
      "Mobile Applications",
      "Web Applications & Platforms",
      "Consumer Software",
    ],
  },
  {
    id: "technology",
    name: "Technology",
    subcategories: [
      "Information Technology",
      "Internet / E-commerce",
      "Artificial Intelligence / Robotics",
      "Data Analytics & Science",
      "Cloud Services",
      "Cybersecurity Services",
      "FinTech Software",
      "EdTech Software",
      "HealthTech Software",
      "Gaming & Animation",
      "Blockchain / Web3",
      "Database Management",
      "Embedded Systems",
    ],
  },
  {
    id: "hardware",
    name: "Hardware & Semiconductors",
    subcategories: [
      "Semiconductors & VLSI",
      "Computer Hardware",
      "Networking Equipment",
    ],
  },
  {
    id: "electronics",
    name: "Electronics Manufacturing",
    subcategories: [
      "Consumer Electronics",
      "Electronic Components",
    ],
  },
  {
    id: "bfsi",
    name: "Banking / Financial Services / Broking",
    subcategories: [
      "Commercial Banking",
      "Investment Banking",
      "Financial Services & Broking",
      "Insurance",
      "FinTech",
      "Venture Capital & Private Equity",
      "Accounting & Auditing",
      "Microfinance",
    ],
  },
  {
    id: "healthcare",
    name: "Healthcare / Life Sciences / Pharma",
    subcategories: [
      "Pharmaceuticals",
      "Biotechnology",
      "Hospitals & Healthcare Facilities",
      "Medical Devices & Equipment",
      "Clinical Research",
    ],
  },
  {
    id: "retail",
    name: "Retail / E-commerce / FMCG",
    subcategories: [
      "E-commerce / Online Retail",
      "Retail Chains",
      "FMCG / Foods & Beverage",
      "Consumer Durables",
      "Apparel & Fashion",
    ],
  },
  {
    id: "education",
    name: "Education / EdTech / Training",
    subcategories: [
      "EdTech / E-Learning",
      "Higher Education & Universities",
      "Schools & Colleges",
      "Training & Coaching Institutes",
    ],
  },
  {
    id: "manufacturing",
    name: "Manufacturing & Production",
    subcategories: [
      "Automotive & Auto Components",
      "Heavy Machinery & Capital Goods",
      "Chemicals & Petrochemicals",
      "Aerospace & Defense",
      "Textiles & Garments",
      "Steel & Metals",
      "Packaging",
    ],
  },
  {
    id: "telecom",
    name: "Telecommunications",
    subcategories: [
      "Telecom Service Providers",
      "Network Equipment & Infrastructure",
      "ISP / Broadband Services",
      "Satellite Communications",
    ],
  },
  {
    id: "media",
    name: "Media / Entertainment / Publishing",
    subcategories: [
      "Digital Media & Entertainment",
      "Advertising & Public Relations",
      "Broadcasting & Television",
      "Publishing & Print Media",
      "Gaming & Animation",
    ],
  },
  {
    id: "construction",
    name: "Construction / Real Estate / Infrastructure",
    subcategories: [
      "Real Estate & Property Management",
      "Architecture & Civil Engineering",
      "Construction Materials",
      "Infrastructure Development",
    ],
  },
  {
    id: "logistics",
    name: "Logistics / Supply Chain / Transport",
    subcategories: [
      "Freight & Cargo Transportation",
      "Warehousing & Storage",
      "Supply Chain Management",
      "Aviation & Airlines",
    ],
  },
  {
    id: "consulting",
    name: "Professional Services / Consulting",
    subcategories: [
      "Management Consulting",
      "Legal Services",
      "Staffing & Recruiting Services",
      "Market Research",
    ],
  },
];
