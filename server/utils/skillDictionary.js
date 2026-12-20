/**
 * Versioned, curated technical & professional skill dictionary.
 * All patterns are static, boundary-aware, and free of nested quantifiers (ReDoS-safe).
 */

const SKILL_DICTIONARY_VERSION = "1.0.0";

const SKILL_ENTRIES = Object.freeze([
  // Languages
  { name: "JavaScript", category: "Language", pattern: /\b(?:javascript|ecmascript|es6\+?)\b|\bjs\b/i },
  { name: "TypeScript", category: "Language", pattern: /\btypescript\b|\bts\b/i },
  { name: "Python", category: "Language", pattern: /\bpython\b/i },
  { name: "Java", category: "Language", pattern: /\bjava\b(?!\s*script)/i },
  { name: "Go", category: "Language", pattern: /\b(?:[Gg]olang|GOLANG)\b|(?:^|[\s,/(;:])Go(?=[\s,/);:.]|$)/ },
  { name: "C++", category: "Language", pattern: /(?:^|[\s,/(;:])c\+\+(?=[\s,/);:.]|$)/i },
  { name: "C#", category: "Language", pattern: /(?:^|[\s,/(;:])c#(?=[\s,/);:.]|$)|\bcsharp\b/i },
  { name: "C", category: "Language", pattern: /(?:^|[\s,/(;:])C(?=\s*\/\s*C\+\+|\s+language|\s+programming)/ },
  { name: "Rust", category: "Language", pattern: /\brust\b/i },
  { name: "Ruby", category: "Language", pattern: /\bruby\b/i },
  { name: "PHP", category: "Language", pattern: /\bphp\b/i },
  { name: "Swift", category: "Language", pattern: /\bswift\b/i },
  { name: "Kotlin", category: "Language", pattern: /\bkotlin\b/i },
  { name: "SQL", category: "Database", pattern: /(?<!no)(?<!no\s)\bsql\b/i },
  { name: "HTML", category: "Frontend", pattern: /\bhtml5?\b/i },
  { name: "CSS", category: "Frontend", pattern: /\bcss3?\b/i },

  // Frontend
  { name: "React", category: "Frontend", pattern: /\breact(?:\.js|js)?\b/i },
  { name: "Next.js", category: "Frontend", pattern: /\bnext(?:\.js|js)\b/i },
  { name: "Vue.js", category: "Frontend", pattern: /\bvue(?:\.js|js)?\b/i },
  { name: "Angular", category: "Frontend", pattern: /\bangular\b/i },
  { name: "Tailwind CSS", category: "Frontend", pattern: /\btailwind(?:\s*css)?\b/i },
  { name: "Redux", category: "Frontend", pattern: /\bredux\b/i },
  { name: "Vite", category: "Frontend", pattern: /\bvite\b/i },
  { name: "Webpack", category: "Frontend", pattern: /\bwebpack\b/i },
  { name: "Accessibility", category: "Frontend", pattern: /\b(?:accessibility|a11y|wcag)\b/i },

  // Backend
  { name: "Node.js", category: "Backend", pattern: /\bnode(?:\.js|js)?\b/i },
  { name: "Express", category: "Backend", pattern: /\bexpress(?:\.js|js)?\b/i },
  { name: "NestJS", category: "Backend", pattern: /\bnest(?:\.js|js)\b/i },
  { name: "Django", category: "Backend", pattern: /\bdjango\b/i },
  { name: "Flask", category: "Backend", pattern: /\bflask\b/i },
  { name: "FastAPI", category: "Backend", pattern: /\bfastapi\b/i },
  { name: "Spring Boot", category: "Backend", pattern: /\bspring\s*boot\b/i },
  { name: "GraphQL", category: "Backend", pattern: /\bgraphql\b/i },
  { name: "REST API", category: "Backend", pattern: /\brest(?:ful)?\s*apis?\b/i },
  { name: "Microservices", category: "Backend", pattern: /\bmicroservices?\b/i },
  { name: "WebSockets", category: "Backend", pattern: /\bweb\s*sockets?\b/i },

  // Databases
  { name: "MongoDB", category: "Database", pattern: /\bmongo(?:db)?\b/i },
  { name: "PostgreSQL", category: "Database", pattern: /\bpostgre(?:sql|s)\b/i },
  { name: "MySQL", category: "Database", pattern: /\bmysql\b/i },
  { name: "Redis", category: "Database", pattern: /\bredis\b/i },
  { name: "Elasticsearch", category: "Database", pattern: /\belasticsearch\b/i },
  { name: "NoSQL", category: "Database", pattern: /\bno\s*sql\b/i },
  { name: "Mongoose", category: "Database", pattern: /\bmongoose\b/i },
  { name: "Prisma", category: "Database", pattern: /\bprisma\b/i },

  // Cloud & DevOps
  { name: "Amazon Web Services", category: "Cloud", pattern: /\b(?:amazon\s+web\s+services|aws)\b/i },
  { name: "Google Cloud Platform", category: "Cloud", pattern: /\b(?:google\s+cloud(?:\s+platform)?|gcp)\b/i },
  { name: "Microsoft Azure", category: "Cloud", pattern: /\b(?:microsoft\s+)?azure\b/i },
  { name: "Docker", category: "DevOps", pattern: /\bdocker\b/i },
  { name: "Kubernetes", category: "DevOps", pattern: /\b(?:kubernetes|k8s)\b/i },
  { name: "Continuous Integration", category: "DevOps", pattern: /\b(?:continuous\s+integration|ci\s*\/\s*cd|ci)\b/i },
  { name: "Continuous Deployment", category: "DevOps", pattern: /\b(?:continuous\s+deployment|continuous\s+delivery|cd)\b/i },
  { name: "GitHub Actions", category: "DevOps", pattern: /\bgithub\s+actions\b/i },
  { name: "Terraform", category: "DevOps", pattern: /\bterraform\b/i },
  { name: "Linux", category: "DevOps", pattern: /\blinux\b/i },
  { name: "Git", category: "DevOps", pattern: /\bgit\b(?!hub|lab)/i },
  { name: "GitHub", category: "DevOps", pattern: /\bgithub\b/i },
  { name: "Nginx", category: "DevOps", pattern: /\bnginx\b/i },

  // Testing
  { name: "Jest", category: "Testing", pattern: /\bjest\b/i },
  { name: "Playwright", category: "Testing", pattern: /\bplaywright\b/i },
  { name: "Cypress", category: "Testing", pattern: /\bcypress\b/i },
  { name: "Vitest", category: "Testing", pattern: /\bvitest\b/i },
  { name: "Unit Testing", category: "Testing", pattern: /\bunit\s+test(?:s|ing)?\b/i },
  { name: "Integration Testing", category: "Testing", pattern: /\bintegration\s+test(?:s|ing)?\b/i },

  // Security & Auth
  { name: "OAuth", category: "Security", pattern: /\boauth\s*2?(?:\.0)?\b/i },
  { name: "JWT", category: "Security", pattern: /\b(?:jwt|json\s+web\s+tokens?)\b/i },
  { name: "OWASP", category: "Security", pattern: /\bowasp\b/i },
  { name: "Cybersecurity", category: "Security", pattern: /\b(?:cyber\s*security|application\s+security|appsec)\b/i },

  // Data & ML
  { name: "Data Analytics", category: "Data", pattern: /\bdata\s+(?:analytics?|analysis)\b/i },
  { name: "Pandas", category: "Data", pattern: /\bpandas\b/i },
  { name: "NumPy", category: "Data", pattern: /\bnumpy\b/i },
  { name: "Machine Learning", category: "ML", pattern: /\bmachine\s+learning\b/i },
  { name: "NLP", category: "ML", pattern: /\b(?:nlp|natural\s+language\s+processing)\b/i },
  { name: "PyTorch", category: "ML", pattern: /\bpytorch\b/i },
  { name: "TensorFlow", category: "ML", pattern: /\btensorflow\b/i },

  // Project Management & Professional
  { name: "Agile", category: "Process", pattern: /\bagile\b/i },
  { name: "Scrum", category: "Process", pattern: /\bscrum\b/i },
  { name: "Jira", category: "Process", pattern: /\bjira\b/i },
  { name: "System Design", category: "Architecture", pattern: /\bsystem\s+design\b/i },
  { name: "Code Review", category: "Process", pattern: /\bcode\s+reviews?\b/i },
  { name: "Communication", category: "Professional", pattern: /\bcommunication(?:\s+skills?)?\b/i },
  { name: "Leadership", category: "Professional", pattern: /\bleadership\b/i },
  { name: "Collaboration", category: "Professional", pattern: /\b(?:collaboration|collaborative|cross[- ]functional)\b/i },
  { name: "Problem Solving", category: "Professional", pattern: /\bproblem[- ]solving\b/i },
  { name: "Mentoring", category: "Professional", pattern: /\bmentor(?:ing|ship)?\b/i },
]);

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can", "could", "did",
  "do", "does", "for", "from", "had", "has", "have", "in", "into", "is", "it", "its", "may",
  "more", "must", "not", "of", "on", "or", "our", "out", "should", "such", "than", "that",
  "the", "their", "them", "then", "there", "these", "they", "this", "those", "to", "us", "use",
  "using", "we", "will", "with", "work", "working", "you", "your", "about", "ability", "strong",
  "experience", "years", "year", "role", "team", "company", "build", "building", "help", "make",
  "new", "who", "what", "when", "where", "which", "while", "well", "good", "great", "plus",
  "bonus", "preferred", "required", "requirements", "qualifications", "minimum", "responsibilities",
  "knowledge", "skills", "skill", "familiarity", "proficiency", "understanding", "equivalent",
  "degree", "bachelor", "master", "including", "related", "field", "other", "also", "very",
  "high", "level", "fast", "paced", "looking", "seeking", "join", "ideal", "candidate",
]);

module.exports = {
  SKILL_DICTIONARY_VERSION,
  SKILL_ENTRIES,
  STOP_WORDS,
};
