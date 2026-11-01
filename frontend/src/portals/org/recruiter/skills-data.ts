// Comprehensive list of major and minute technical and enterprise skills
export const POPULAR_SKILLS: string[] = [
  // SAP & ERP
  "SAP", "SAP / R2", "SAP / R3", "SAP ABAP", "SAP HANA", "SAP S/4HANA", "SAP FICO",
  "SAP MM", "SAP SD", "SAP PP", "SAP Basis", "SAP BW", "SAP BI", "SAP BW/4HANA",
  "SAP CRM", "SAP SuccessFactors", "SAP Ariba", "SAP NetWeaver", "SAP Security",
  "SAP BODS", "SAP CPI", "SAP QM", "SAP PM", "SAP WM", "SAP EWM", "SAP TM",
  "SAP IBP", "SAP PS", "SAP Concur", "SAP Hybris", "SAP BTP", "SAP Fiori", "SAP UI5",
  "SAP CO", "SAP HCM", "SAP HR", "SAP Plant Maintenance", "SAP Production Planning",
  "SAP Material Management", "SAP Sales and Distribution", "SAP Financial Accounting",
  "Oracle EBS", "Oracle ERP", "PeopleSoft", "JD Edwards", "NetSuite", "Workday", "ServiceNow",
  
  // AI, Data Science & Machine Learning
  "ai", "AI Development", "ai engineer", "AI", "AI Engineer", "AI Prompt Engineer",
  "AI Ethics", "AI Research", "Artificial Intelligence", "Generative AI",
  "Machine Learning", "Deep Learning", "LLM", "Large Language Models", "NLP",
  "Natural Language Processing", "Computer Vision", "TensorFlow", "PyTorch",
  "Keras", "Scikit-Learn", "LangChain", "LlamaIndex", "Hugging Face", "OpenCV",
  "Pandas", "NumPy", "Data Science", "Data Analytics", "Prompt Engineering",
  "MLOps", "RAG", "Neural Networks", "Reinforcement Learning", "Predictive Modeling",
  "Vector Databases", "Pinecone", "Milvus", "ChromaDB",
  
  // Programming & Scripting Languages
  "Java", "Python", "JavaScript", "TypeScript", "C", "C++", "C#", ".NET", "PHP",
  "Go", "Golang", "Rust", "Ruby", "Swift", "Kotlin", "Dart", "Scala", "R",
  "Shell Scripting", "Bash", "PowerShell", "Perl", "Groovy", "SQL", "PL/SQL", "T-SQL",
  "HTML", "HTML5", "CSS", "CSS3", "Sass", "LESS", "Solidity", "MATLAB", "VBA", "COBOL",
  
  // Web & Frontend Frameworks
  "React", "React.js", "Angular", "AngularJS", "Vue", "Vue.js", "Next.js", "Nuxt.js",
  "Svelte", "Redux", "Zustand", "MobX", "Tailwind CSS", "Bootstrap", "Material-UI",
  "Chakra UI", "Webpack", "Vite", "jQuery", "Responsive Web Design", "RxJS", "Electron",
  
  // Backend & Microservices
  "Node.js", "Express.js", "NestJS", "Spring Boot", "Spring MVC", "Spring Framework",
  "Django", "Flask", "FastAPI", "ASP.NET Core", "ASP.NET MVC", "Ruby on Rails",
  "Laravel", "Symfony", "CodeIgniter", "GraphQL", "REST APIs", "RESTful Web Services",
  "Microservices", "SOAP", "gRPC", "Kafka", "RabbitMQ", "Celery", "WebSockets",
  
  // Cloud & DevOps
  "AWS", "Amazon Web Services", "Azure", "Microsoft Azure", "GCP", "Google Cloud Platform",
  "Docker", "Kubernetes", "Terraform", "Ansible", "Jenkins", "CI/CD", "GitHub Actions",
  "GitLab CI", "Helm", "Prometheus", "Grafana", "ArgoCD", "Puppet", "Chef",
  "Linux", "Unix", "Ubuntu", "CentOS", "RedHat", "Nginx", "Apache HTTP Server",
  "AWS Lambda", "Amazon S3", "Amazon EC2", "AWS CloudFormation",
  
  // Databases & Big Data
  "MySQL", "PostgreSQL", "Oracle", "Oracle Database", "Microsoft SQL Server",
  "MongoDB", "Redis", "Cassandra", "DynamoDB", "Elasticsearch", "Neo4j",
  "Snowflake", "Databricks", "Apache Spark", "Hadoop", "Hive", "Apache Kafka",
  "BigQuery", "Amazon Redshift", "ETL", "Data Warehousing", "Data Pipelines", "dbt",
  "Power BI", "Tableau", "Looker",
  
  // Testing & QA
  "Selenium", "Cypress", "Playwright", "Jest", "JUnit", "TestNG", "Cucumber",
  "Postman", "JMeter", "Automation Testing", "Manual Testing", "API Testing",
  "Performance Testing", "Appium", "Load Testing",
  
  // Mobile Development
  "Android", "iOS", "Flutter", "React Native", "SwiftUI", "Jetpack Compose",
  "Objective-C", "Mobile App Development",
  
  // Cybersecurity & Networking
  "Cybersecurity", "Information Security", "Network Security", "Ethical Hacking",
  "Penetration Testing", "CISSP", "CEH", "SIEM", "SOC", "Firewall", "IAM",
  "Identity and Access Management", "Cryptography",
  
  // Enterprise, Business & Design Tools
  "Agile", "Scrum", "Kanban", "Jira", "Confluence", "Git", "GitHub", "GitLab",
  "Salesforce", "Salesforce CRM", "Figma", "Adobe XD", "Excel", "Advanced Excel",
  "Project Management", "Product Management", "MuleSoft", "Informatica", "Tally"
];

/**
 * Filters and ranks skills by relevance to the user's input:
 * 1. Exact match (highest priority, matches typed input casing or skill casing)
 * 2. Word prefix match (e.g. typing "ai" matches "AI Development", "ai engineer")
 * 3. General prefix match (e.g. "Airflow")
 * 4. Word boundary match (e.g. "Generative AI")
 * 5. Word starts with query (e.g. "Enterprise AI")
 * 6. Internal substring matches ONLY if query >= 3 characters (prevents "ai" matching "SAP Plant Maintenance")
 */
export function filterAndRankSkills(query: string, exclude: string[] = []): string[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const excludeSet = new Set(exclude.map((s) => s.trim().toLowerCase()));
  const seen = new Set<string>();

  // Ensure exact user typed query is prioritized if valid
  const rawTrimmed = query.trim();
  const candidates = [rawTrimmed, ...POPULAR_SKILLS];

  const scored: Array<{ skill: string; score: number }> = [];

  for (const item of candidates) {
    const s = item.toLowerCase();
    if (!s || excludeSet.has(s) || seen.has(s)) continue;
    seen.add(s);

    let score = 0;
    if (s === clean) {
      score = 100; // Exact match
    } else if (s.startsWith(clean + " ") || s.startsWith(clean + "-") || s.startsWith(clean + "/")) {
      score = 90; // Starts with query as a full word e.g. "AI Development", "ai engineer"
    } else if (s.startsWith(clean)) {
      score = 80; // Prefix match
    } else {
      const words = s.split(/[\s,()/-]+/);
      if (words.some((w) => w === clean)) {
        score = 70; // Skill contains the exact word e.g. "Generative AI"
      } else if (words.some((w) => w.startsWith(clean))) {
        score = 60; // Skill contains a word starting with query
      } else if (clean.length >= 3 && s.includes(clean)) {
        // Substring inside a word, strictly only if query is 3+ characters
        score = 30;
      }
    }

    if (score > 0) {
      scored.push({ skill: item, score });
    }
  }

  // Stable sort by score descending
  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, 30).map((x) => x.skill);
}
