// ───────────────────────────── role catalog ─────────────────────────────
//
// One entry per role family. A person picks families (by id or label) in `target_roles`;
// anything else they type there is a free-text role.
//   titleWords  job titles that count as this role (free rules, title_include)
//   notWords    title words that never fit this role (added to title_exclude)
//   allowWords  exclusion words that DO fit this role (e.g. "manager" for product managers)
//   keywords    search words for Remotive search / RemoteOK tags / Himalayas
//   remotive    Remotive category slugs (remotive.com/api/remote-jobs/categories, checked 2026-11-22)
//   wwr         We Work Remotely RSS category slugs (checked 2026-11-22)
//   linkedin    keyword string for a LinkedIn job search

const ROLE_CATALOG = [
  // Engineering
  { id: 'backend', label: 'Backend', group: 'Engineering',
    titleWords: ['backend', 'back-end', 'back end', 'server-side', 'api engineer', 'api developer'], notWords: [], allowWords: [],
    keywords: ['backend'], remotive: ['software-development'], wwr: ['remote-back-end-programming-jobs'],
    linkedin: '"backend engineer" OR "backend developer"' },
  { id: 'frontend', label: 'Frontend', group: 'Engineering',
    titleWords: ['frontend', 'front-end', 'front end', 'ui engineer', 'ui developer', 'react developer', 'angular developer', 'vue developer'],
    notWords: [], allowWords: [],
    keywords: ['frontend'], remotive: ['software-development'], wwr: ['remote-front-end-programming-jobs'],
    linkedin: '"frontend engineer" OR "frontend developer"' },
  { id: 'fullstack', label: 'Full-stack', group: 'Engineering',
    titleWords: ['full stack', 'full-stack', 'fullstack'], notWords: [], allowWords: [],
    keywords: ['full stack'], remotive: ['software-development'], wwr: ['remote-full-stack-programming-jobs'],
    linkedin: '"full stack engineer" OR "full stack developer"' },
  { id: 'mobile', label: 'Mobile', group: 'Engineering',
    titleWords: ['mobile', 'ios', 'android', 'flutter', 'react native'], notWords: [], allowWords: [],
    keywords: ['mobile', 'ios', 'android'], remotive: ['software-development'], wwr: [],
    linkedin: '"mobile developer" OR "ios developer" OR "android developer"' },
  { id: 'embedded', label: 'Embedded / firmware', group: 'Engineering',
    titleWords: ['embedded', 'firmware'], notWords: [], allowWords: [],
    keywords: ['embedded', 'firmware'], remotive: ['software-development'], wwr: [],
    linkedin: '"embedded engineer" OR "firmware engineer"' },
  { id: 'game', label: 'Game development', group: 'Engineering',
    titleWords: ['game developer', 'game engineer', 'gameplay', 'unity developer', 'unreal'], notWords: [], allowWords: [],
    keywords: ['game developer'], remotive: ['software-development'], wwr: [],
    linkedin: '"game developer"' },

  // Infrastructure
  { id: 'devops', label: 'DevOps', group: 'Infrastructure',
    titleWords: ['devops', 'dev ops', 'kubernetes'], notWords: [], allowWords: [],
    keywords: ['devops'], remotive: ['devops'], wwr: ['remote-devops-sysadmin-jobs'],
    linkedin: 'devops' },
  { id: 'platform', label: 'Platform engineering', group: 'Infrastructure',
    titleWords: ['platform'], notWords: [], allowWords: [],
    keywords: ['platform engineer'], remotive: ['devops'], wwr: ['remote-devops-sysadmin-jobs'],
    linkedin: '"platform engineer"' },
  { id: 'sre', label: 'SRE', group: 'Infrastructure',
    titleWords: ['sre', 'site reliability', 'reliability engineer'], notWords: [], allowWords: [],
    keywords: ['sre', 'site reliability'], remotive: ['devops'], wwr: ['remote-devops-sysadmin-jobs'],
    linkedin: 'SRE' },
  { id: 'cloud-infra', label: 'Cloud / infrastructure', group: 'Infrastructure',
    titleWords: ['infrastructure engineer', 'cloud engineer'], notWords: [], allowWords: [],
    keywords: ['cloud engineer'], remotive: ['devops'], wwr: ['remote-devops-sysadmin-jobs'],
    linkedin: '"cloud engineer"' },
  { id: 'security', label: 'Security engineering', group: 'Infrastructure',
    titleWords: ['security engineer', 'devsecops', 'application security', 'appsec', 'cloud security', 'security analyst', 'penetration tester', 'pentester'],
    notWords: ['guard'], allowWords: [],
    keywords: ['security engineer'], remotive: [], wwr: [],
    linkedin: '"security engineer"' },

  // Data & AI
  { id: 'data-eng', label: 'Data engineering', group: 'Data & AI',
    titleWords: ['data engineer', 'data platform', 'etl developer', 'analytics engineer', 'ingeniero de datos', 'ingeniera de datos'],
    notWords: [], allowWords: [],
    keywords: ['data engineer'], remotive: ['data'], wwr: [],
    linkedin: '"data engineer"' },
  { id: 'data-science', label: 'Data science', group: 'Data & AI',
    titleWords: ['data scientist', 'data science', 'research scientist', 'applied scientist', 'machine learning scientist',
      'ml scientist', 'ai scientist', 'decision scientist', 'product scientist', 'científico de datos', 'cientifico de datos',
      'científica de datos', 'cientifica de datos'],
    notWords: [], allowWords: [],
    keywords: ['data scientist', 'machine learning', 'data science'], remotive: ['data'], wwr: [],
    linkedin: '"data scientist" OR "machine learning scientist" OR "applied scientist"' },
  { id: 'ml-eng', label: 'ML engineering / MLOps', group: 'Data & AI',
    titleWords: ['mlops', 'ml ops', 'ml platform', 'ml infrastructure', 'machine learning engineer', 'ml engineer'], notWords: [], allowWords: [],
    keywords: ['mlops'], remotive: [], wwr: [],
    linkedin: 'mlops' },
  { id: 'ai-eng', label: 'AI / LLM engineering', group: 'Data & AI',
    titleWords: ['ai engineer', 'llm engineer', 'genai engineer', 'gen ai engineer', 'generative ai', 'nlp engineer', 'applied ai',
      'ai developer', 'ingeniero de ia', 'ingeniera de ia'],
    notWords: [], allowWords: [],
    keywords: ['ai engineer', 'llm'], remotive: ['artificial-intelligence'], wwr: [],
    linkedin: '"AI engineer" OR "LLM engineer" OR "NLP engineer"' },
  { id: 'data-analyst', label: 'Data / BI analyst', group: 'Data & AI',
    titleWords: ['data analyst', 'bi analyst', 'business intelligence', 'analytics analyst', 'reporting analyst', 'bi developer',
      'product analyst', 'analista de datos', 'analista bi'],
    notWords: [], allowWords: [],
    keywords: ['data analyst'], remotive: ['data'], wwr: [],
    linkedin: '"data analyst" OR "BI analyst"' },

  // Quality
  { id: 'qa', label: 'QA / test automation', group: 'Quality',
    titleWords: ['qa', 'quality assurance', 'test automation', 'sdet', 'test engineer', 'tester', 'automation engineer'],
    notWords: [], allowWords: [],
    keywords: ['qa'], remotive: ['qa'], wwr: [],
    linkedin: '"QA engineer" OR "test automation"' },

  // Product & design
  { id: 'product-management', label: 'Product management', group: 'Product & design',
    titleWords: ['product manager', 'product owner', 'technical product manager'], notWords: [], allowWords: ['manager'],
    keywords: ['product manager'], remotive: ['product'], wwr: ['remote-product-jobs'],
    linkedin: '"product manager"' },
  { id: 'design', label: 'Product / UX design', group: 'Product & design',
    titleWords: ['designer', 'ux', 'ui/ux', 'product design', 'user experience', 'ux researcher'], notWords: [], allowWords: [],
    keywords: ['designer'], remotive: ['design'], wwr: ['remote-design-jobs'],
    linkedin: '"product designer" OR "UX designer"' },

  // Business
  { id: 'support', label: 'Customer support / success', group: 'Business',
    titleWords: ['customer support', 'customer success', 'support specialist', 'support engineer', 'customer service', 'technical support', 'support agent', 'customer experience'],
    notWords: [], allowWords: ['support specialist', 'manager'],
    keywords: ['customer support', 'customer success'], remotive: ['customer-service'], wwr: ['remote-customer-support-jobs'],
    linkedin: '"customer success" OR "customer support"' },
  { id: 'sales', label: 'Sales', group: 'Business',
    titleWords: ['sales', 'account executive', 'account exec', 'business development', 'sdr', 'bdr', 'account manager'],
    notWords: [], allowWords: ['sales', 'account exec', 'account executive', 'manager'],
    keywords: ['sales'], remotive: ['sales', 'business-development'], wwr: ['remote-sales-and-marketing-jobs'],
    linkedin: '"account executive" OR sales' },
  { id: 'marketing', label: 'Marketing', group: 'Business',
    titleWords: ['marketing', 'growth', 'seo', 'content marketing', 'social media', 'marketer', 'brand'],
    notWords: [], allowWords: ['manager'],
    keywords: ['marketing'], remotive: ['marketing'], wwr: ['remote-sales-and-marketing-jobs'],
    linkedin: 'marketing' },
  { id: 'project-management', label: 'Project / delivery management', group: 'Business',
    titleWords: ['project manager', 'program manager', 'delivery manager', 'scrum master', 'agile coach', 'project coordinator'],
    notWords: [], allowWords: ['manager'],
    keywords: ['project manager'], remotive: ['project-management'], wwr: ['remote-management-and-finance-jobs'],
    linkedin: '"project manager" OR "delivery manager"' },
  { id: 'hr', label: 'HR / recruiting', group: 'Business',
    titleWords: ['recruiter', 'recruiting', 'talent acquisition', 'hr', 'human resources', 'people partner', 'people operations', 'sourcer'],
    notWords: [], allowWords: ['recruit', 'recruiter', 'recruiting', 'manager'],
    keywords: ['recruiter', 'human resources'], remotive: ['human-resources'], wwr: ['remote-management-and-finance-jobs'],
    linkedin: 'recruiter OR "talent acquisition"' },
  { id: 'finance', label: 'Finance / accounting', group: 'Business',
    titleWords: ['accountant', 'finance', 'financial analyst', 'bookkeeper', 'controller', 'accounting', 'payroll'],
    notWords: [], allowWords: ['manager'],
    keywords: ['accountant', 'finance'], remotive: ['finance'], wwr: ['remote-management-and-finance-jobs'],
    linkedin: 'accountant OR "financial analyst"' },

  // Other
  { id: 'tech-writing', label: 'Technical writing', group: 'Other',
    titleWords: ['technical writer', 'documentation engineer', 'content writer', 'copywriter'], notWords: [], allowWords: [],
    keywords: ['technical writer'], remotive: ['writing'], wwr: [],
    linkedin: '"technical writer"' },
  { id: 'it-support', label: 'IT support / sysadmin', group: 'Other',
    titleWords: ['it support', 'helpdesk', 'help desk', 'system administrator', 'sysadmin', 'it technician', 'desktop support', 'service desk'],
    notWords: [], allowWords: [],
    keywords: ['sysadmin', 'it support'], remotive: ['information-technology'], wwr: ['remote-devops-sysadmin-jobs'],
    linkedin: '"system administrator" OR "IT support"' },
];

/** Title words per level. A level not in allowed_levels adds its words to title_exclude. */
const LEVEL_WORDS = {
  junior: ['junior', 'jr', 'jr.', 'intern', 'internship', 'trainee', 'graduate', 'entry level', 'entry-level',
    'becario', 'becaria', 'prácticas', 'practicas'],
  senior: ['senior', 'sr', 'sr.', 'staff', 'principal'],
  lead: ['lead', 'head of', 'manager', 'director', 'vp', 'vice president'],
};

/** Title words that are excluded for everyone unless a selected family allows them. */
const ALWAYS_EXCLUDE_WORDS = ['architect', 'sales', 'recruit', 'recruiter', 'recruiting', 'account exec', 'account executive', 'support specialist'];

/** The person's role families (in the order they listed them) and free-text roles. */
function selectedRoles_(s) {
  const families = [], free = [];
  listSetting_(s.target_roles).forEach(item => {
    const k = item.toLowerCase();
    const f = ROLE_CATALOG.find(x => x.id === k || x.label.toLowerCase() === k);
    if (f) { if (families.indexOf(f) === -1) families.push(f); } else free.push(item);
  });
  return { families, free };
}
