// backend/db/seed-demo.js
//
// Creates (or rebuilds) a demo account filled with realistic data, so every screen has
// something to show: several analysed resumes with a rising rating, JD match history,
// a chat thread, tracked applications in every status, and saved job searches with alerts.
//
// Usage (from the backend folder):
//   npm run seed-demo                    seeds the database in DATABASE_URL, if it is local
//   npm run seed-demo -- --allow-remote  also allows a hosted database (e.g. a staging Neon branch)
//
// Running it again deletes the demo user (and everything it owns) and seeds it fresh.
// No other account is touched. Nothing here calls Gemini or Adzuna.
const bcrypt = require('bcryptjs');

const DEMO_EMAIL = 'demo@shortlist.app';
const DEMO_PASSWORD = 'ShortlistDemo1';
const DEMO_NAME = 'Priya Raman';

const daysAgo = (days, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dateOnly = (days) => daysAgo(days).slice(0, 10);

// Plain-text version of a resume, laid out the way a parsed PDF reads, so the ATS
// check (headings, length, bullets) and content search have real text to work on.
const toResumeText = (r) => [
  r.name, [r.email, r.phone, r.linkedin_url].filter(Boolean).join(' | '),
  '', 'SUMMARY', r.summary,
  '', 'EXPERIENCE',
  ...r.work_experience.flatMap((w) => [`${w.role}, ${w.company} (${w.duration})`, ...w.description.map((b) => `• ${b}`)]),
  '', 'EDUCATION',
  ...r.education.map((e) => `${e.degree}, ${e.institution}, ${e.graduation_year}`),
  '', 'SKILLS', [...r.technical_skills, ...r.soft_skills].join(', '),
  '', 'PROJECTS',
  ...r.projects.map((p) => `${p.name}: ${p.description} (${p.technologies.join(', ')})`),
  '', 'CERTIFICATIONS', ...r.certifications,
].join('\n');

const priyaContact = { name: DEMO_NAME, email: 'priya.raman@example.com', phone: '+1 555 0134', linkedin_url: 'linkedin.com/in/priyaraman', portfolio_url: 'github.com/priyaraman' };
const priyaEducation = [{ degree: 'B.Tech, Computer Science', institution: 'State Technical University', graduation_year: 2020 }];
const priyaSoft = ['Mentoring', 'Code review', 'Written communication', 'Stakeholder updates'];

// Four uploads of the same person's resume over six weeks, each a little stronger,
// so Insights shows a rating trend and History has versions to compare.
const priyaVersions = [
  {
    days: 42, file: 'priya-raman-resume-v1.pdf', rating: 5,
    summary: 'Backend developer with experience on payment systems.',
    fintech: ['Worked on the payments API and fixed bugs', 'Responsible for code reviews', 'Helped with the migration to microservices', 'Wrote unit tests'],
    brightline: ['Built an event pipeline with Kafka', 'Worked on database performance'],
    skills: ['Go', 'PostgreSQL', 'Kafka', 'AWS'],
    improvement: 'Most bullets describe duties instead of results. Add numbers (latency, volume, revenue) and lead each bullet with a strong verb. The summary is too short to say what level you are at.',
    upskill: ['Learn Kubernetes basics', 'Add CI/CD experience', 'Learn observability tooling'],
  },
  {
    days: 28, file: 'priya-raman-resume-v2.pdf', rating: 6,
    summary: 'Backend engineer with 4 years building payment and event-driven systems in Go and PostgreSQL.',
    fintech: ['Led migration of 12 services from a monolith to Go microservices', 'Worked on the payments API and fixed bugs', 'Responsible for code reviews', 'Wrote unit and integration tests for the ledger service'],
    brightline: ['Built a Kafka-based event pipeline processing 2M events a day', 'Improved database performance on the ledger table'],
    skills: ['Go', 'PostgreSQL', 'Kafka', 'AWS', 'Docker'],
    improvement: 'Good migration bullet, but it needs an outcome. Two bullets still read as duties ("worked on", "responsible for"). Add Docker and cloud depth to the skills section.',
    upskill: ['Deploy one service to Kubernetes', 'Set up a CI/CD pipeline with GitHub Actions', 'Add tracing with OpenTelemetry'],
  },
  {
    days: 14, file: 'priya-raman-resume-v3.pdf', rating: 7,
    summary: 'Backend engineer with 4 years building payment and event-driven systems in Go and PostgreSQL, focused on reliability and latency.',
    fintech: ['Led migration of 12 services from a monolith to Go microservices, cutting p95 latency by 38%', 'Rebuilt the payments API retry logic, reducing failed checkouts by 22%', 'Responsible for code reviews', 'Raised ledger service test coverage from 41% to 86%'],
    brightline: ['Built a Kafka-based event pipeline processing 2M events a day', 'Introduced PostgreSQL partitioning that halved query times on the ledger table'],
    skills: ['Go', 'PostgreSQL', 'Kafka', 'AWS', 'Docker', 'gRPC'],
    improvement: 'Strong, quantified bullets now. The code review bullet is still a duty; describe what changed because of it. Kubernetes and CI/CD keep appearing in job descriptions you match against.',
    upskill: ['Deploy one service to Kubernetes', 'Own a CI/CD pipeline end to end', 'Add tracing with OpenTelemetry'],
  },
  {
    days: 2, file: 'priya-raman-resume.pdf', rating: 8,
    summary: 'Backend engineer with 4 years building payment and event-driven systems in Go and PostgreSQL. I care about reliability, latency and making on-call quiet.',
    fintech: ['Led migration of 12 services from a monolith to Go microservices, cutting p95 latency by 38%', 'Worked on the payments API and fixed bugs', 'Responsible for code reviews', 'Raised ledger service test coverage from 41% to 86%, cutting production incidents by a third'],
    brightline: ['Built a Kafka-based event pipeline processing 2M events a day', 'Introduced PostgreSQL partitioning that halved query times on the ledger table', 'Mentored 3 junior engineers through their first on-call rotations'],
    skills: ['Go', 'PostgreSQL', 'Kafka', 'AWS', 'Docker', 'gRPC', 'REST APIs', 'Terraform'],
    improvement: 'This is a strong resume. Two bullets still read as duties: "Worked on the payments API and fixed bugs" and "Responsible for code reviews". Rewrite them with outcomes, and mention Kubernetes and CI/CD if you have used them.',
    upskill: ['Learn Kubernetes basics and deploy one service to a cluster', 'Set up a CI/CD pipeline with GitHub Actions', 'Add observability with OpenTelemetry'],
  },
];

const buildPriya = (v) => ({
  ...priyaContact,
  file_name: v.file,
  uploaded_at: daysAgo(v.days),
  summary: v.summary,
  work_experience: [
    { role: 'Backend Engineer', company: 'Fintech Co.', duration: '2022 – present', description: v.fintech },
    { role: 'Software Engineer', company: 'Brightline Labs', duration: '2020 – 2022', description: v.brightline },
  ],
  education: priyaEducation,
  technical_skills: v.skills,
  soft_skills: priyaSoft,
  projects: [
    { name: 'Ledger reconciler', description: 'Nightly job that reconciles payment ledgers across three providers and flags mismatches.', technologies: ['Go', 'PostgreSQL'] },
    { name: 'kafka-replay', description: 'Open-source CLI for replaying Kafka topics into a local environment for debugging.', technologies: ['Go', 'Kafka'] },
  ],
  certifications: ['AWS Certified Developer – Associate'],
  resume_rating: v.rating,
  improvement_areas: v.improvement,
  upskill_suggestions: v.upskill,
});

// A second person, so History has more than one candidate and content search
// ("dashboards", "forecasting") has something different to find.
const arjun = {
  name: 'Arjun Mehta', email: 'arjun.mehta@example.com', phone: '+1 555 0177', linkedin_url: 'linkedin.com/in/arjunmehta', portfolio_url: null,
  file_name: 'arjun-mehta-data-analyst.docx', uploaded_at: daysAgo(21),
  summary: 'Data analyst with 3 years turning product and sales data into dashboards and forecasts that teams act on.',
  work_experience: [
    { role: 'Data Analyst', company: 'Northwind Retail', duration: '2022 – present', description: ['Built a demand forecasting model that cut stockouts by 17% across 40 stores', 'Designed 12 Tableau dashboards used weekly by the sales leadership team', 'Automated the monthly revenue report, saving 2 days of manual work each month'] },
    { role: 'Junior Analyst', company: 'Contoso Marketing', duration: '2021 – 2022', description: ['Ran A/B test analysis for email campaigns reaching 300k subscribers', 'Cleaned and joined CRM exports in SQL for quarterly churn reviews'] },
  ],
  education: [{ degree: 'B.Sc. Statistics', institution: 'Riverside University', graduation_year: 2021 }],
  technical_skills: ['SQL', 'Python', 'pandas', 'Tableau', 'Excel', 'dbt'],
  soft_skills: ['Storytelling with data', 'Stakeholder management'],
  projects: [{ name: 'Store footfall forecaster', description: 'Prophet-based weekly footfall forecast with holiday effects.', technologies: ['Python', 'Prophet'] }],
  certifications: ['Tableau Desktop Specialist'],
  resume_rating: 7,
  improvement_areas: 'Clear and quantified. Add the business decision each dashboard drove, and list the warehouse you query (Snowflake, BigQuery) since data roles screen for it.',
  upskill_suggestions: ['Learn a cloud warehouse such as BigQuery or Snowflake', 'Add an experimentation platform to your toolkit', 'Publish one analysis as a portfolio case study'],
};

const MATCHES = [
  { days: 40, version: 0, score: 48, snippet: 'Senior Backend Engineer, Payments - Stripe-like scale, Go, Kubernetes, CI/CD, on-call ownership', missing: ['Kubernetes', 'CI/CD', 'gRPC', 'Observability'] },
  { days: 33, version: 0, score: 55, snippet: 'Backend Engineer (Go) - build and run high-throughput ledger services on AWS', missing: ['Kubernetes', 'Terraform', 'CI/CD'] },
  { days: 26, version: 1, score: 63, snippet: 'Platform Engineer - Go, Kafka, Kubernetes, Terraform, incident response', missing: ['Kubernetes', 'Terraform', 'Incident response'] },
  { days: 19, version: 1, score: 68, snippet: 'Software Engineer II, Payments Infrastructure - Go, PostgreSQL, distributed systems', missing: ['Kubernetes', 'CI/CD'] },
  { days: 12, version: 2, score: 74, snippet: 'Backend Engineer - event-driven systems with Kafka, PostgreSQL and AWS', missing: ['Kubernetes', 'Observability'] },
  { days: 6, version: 2, score: 79, snippet: 'Senior Software Engineer, Ledger - Go, gRPC, PostgreSQL, reliability focus', missing: ['Kubernetes', 'CI/CD'] },
  { days: 1, version: 3, score: 84, snippet: 'Backend Engineer, Checkout - Go microservices, Kafka, AWS, Terraform', missing: ['Kubernetes'] },
];

const APPLICATIONS = [
  { company: 'Northstar Payments', role: 'Senior Backend Engineer', status: 'offer', days: 38, applied: 36, url: 'https://example.com/jobs/northstar-senior-backend', notes: 'Offer received. Base is 12% above current. Decision due Friday.' },
  { company: 'Ledgerly', role: 'Backend Engineer (Go)', status: 'interviewing', days: 25, applied: 23, url: 'https://example.com/jobs/ledgerly-go', notes: 'System design round next Tuesday. Review idempotency keys and outbox pattern.' },
  { company: 'Cloudbank', role: 'Platform Engineer', status: 'interviewing', days: 20, applied: 18, url: 'https://example.com/jobs/cloudbank-platform', notes: 'Recruiter screen went well. Asked about Kubernetes experience.' },
  { company: 'Fable Commerce', role: 'Software Engineer II, Checkout', status: 'applied', days: 12, applied: 11, url: 'https://example.com/jobs/fable-checkout', notes: null },
  { company: 'Atlas Freight', role: 'Backend Engineer, Event Systems', status: 'applied', days: 8, applied: 8, url: 'https://example.com/jobs/atlas-events', notes: 'Referred by Sam from the Go meetup.' },
  { company: 'Quanta Health', role: 'Senior Software Engineer', status: 'rejected', days: 34, applied: 33, url: 'https://example.com/jobs/quanta-senior', notes: 'Rejected after take-home. Feedback: wanted more testing strategy detail.' },
  { company: 'Orbit Analytics', role: 'Backend Engineer', status: 'withdrawn', days: 30, applied: 29, url: null, notes: 'Withdrew: role turned out to be mostly frontend.' },
  { company: 'Helio Energy', role: 'Software Engineer, Billing', status: 'saved', days: 3, applied: null, url: 'https://example.com/jobs/helio-billing', notes: 'Deadline end of month. Tailor resume for billing domain first.' },
  { company: 'Mosaic Bank', role: 'Staff Engineer, Payments', status: 'saved', days: 1, applied: null, url: 'https://example.com/jobs/mosaic-staff', notes: null },
];

const CHAT = [
  ['user', 'Is this resume ready for a senior backend role?'],
  ['assistant', 'Mostly, yes. Your strongest evidence is the monolith-to-microservices migration (12 services, 38% lower p95 latency) and the Kafka pipeline at 2M events a day: both show senior-level scope.\n\nTwo things hold it back:\n1. "Worked on the payments API and fixed bugs" and "Responsible for code reviews" describe duties, not outcomes. Senior screens look for impact.\n2. There is no mention of Kubernetes or CI/CD, which most senior backend postings list.'],
  ['user', 'How should I rewrite the payments API bullet?'],
  ['assistant', 'Lead with what changed and by how much. For example:\n\n"Rebuilt the payments API retry and idempotency logic, reducing failed checkouts by 22%."\n\nIf you do not have the exact number, use the scale instead: "...across 1.4M monthly transactions." Only use figures you can back up in an interview.'],
];

const jobsFor = (prefix, titles) => titles.map(([title, company, location, min, max], i) => ({
  id: `${prefix}-${i + 1}`, title, company, location, url: `https://example.com/jobs/${prefix}-${i + 1}`, salaryMin: min, salaryMax: max, postedAt: daysAgo(i),
}));

const SAVED_SEARCHES = [
  {
    name: 'Go backend roles', what: 'golang backend engineer', location: 'Remote', max_days_old: 7, salary_min: 120000, salary_max: null, employment_type: 'full_time', alerts_enabled: true,
    new_jobs: jobsFor('go', [
      ['Backend Engineer (Go)', 'Ledgerly', 'Remote', 130000, 160000],
      ['Senior Go Engineer, Payments', 'Mosaic Bank', 'Remote, US', 150000, 185000],
      ['Software Engineer, Platform', 'Atlas Freight', 'Remote', 125000, 150000],
    ]),
  },
  {
    name: 'Payments infra in Austin', what: 'payments infrastructure', location: 'Austin, TX', max_days_old: 14, salary_min: null, salary_max: null, employment_type: null, alerts_enabled: false,
    new_jobs: [],
  },
];

const insertResume = async (db, userId, r) => {
  const { rows } = await db.query(
    `INSERT INTO resumes (file_name, uploaded_at, name, email, phone, linkedin_url, portfolio_url, summary, work_experience, education,
       technical_skills, soft_skills, projects, certifications, resume_rating, improvement_areas, upskill_suggestions, user_id, resume_text)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id;`,
    [r.file_name, r.uploaded_at, r.name, r.email, r.phone, r.linkedin_url, r.portfolio_url, r.summary,
      JSON.stringify(r.work_experience), JSON.stringify(r.education), JSON.stringify(r.technical_skills), JSON.stringify(r.soft_skills),
      JSON.stringify(r.projects), JSON.stringify(r.certifications), r.resume_rating, r.improvement_areas, JSON.stringify(r.upskill_suggestions),
      userId, toResumeText(r)]
  );
  return rows[0].id;
};

/** @param {{ query: Function }} db */
const seedDemo = async (db) => {
  await db.query('DELETE FROM users WHERE LOWER(email) = LOWER($1);', [DEMO_EMAIL]); // cascades to everything it owns
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, password_hash, name, created_at, email_verified_at) VALUES ($1, $2, $3, $4, $4) RETURNING id;',
    [DEMO_EMAIL, hash, DEMO_NAME, daysAgo(45)]
  );

  const priyaIds = [];
  for (const v of priyaVersions) priyaIds.push(await insertResume(db, user.id, buildPriya(v)));
  await insertResume(db, user.id, arjun);
  const latest = priyaIds[priyaIds.length - 1];

  for (const m of MATCHES) {
    await db.query(
      'INSERT INTO match_history (user_id, resume_id, match_score, job_snippet, missing_keywords, created_at) VALUES ($1,$2,$3,$4,$5,$6);',
      [user.id, priyaIds[m.version], m.score, m.snippet.slice(0, 160), JSON.stringify(m.missing), daysAgo(m.days)]
    );
  }

  for (const a of APPLICATIONS) {
    await db.query(
      `INSERT INTO applications (user_id, resume_id, company, role_title, job_url, status, notes, applied_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9);`,
      [user.id, latest, a.company, a.role, a.url, a.status, a.notes, a.applied === null ? null : dateOnly(a.applied), daysAgo(a.days)]
    );
  }

  for (const [i, [role, content]] of CHAT.entries()) {
    await db.query(
      'INSERT INTO chat_messages (resume_id, user_id, role, content, created_at) VALUES ($1,$2,$3,$4,$5);',
      [latest, user.id, role, content, daysAgo(1, 9 + i)]
    );
  }

  for (const s of SAVED_SEARCHES) {
    await db.query(
      `INSERT INTO saved_searches (user_id, name, what, location, max_days_old, salary_min, salary_max, employment_type, alerts_enabled,
         seen_job_ids, new_jobs, new_count, unsubscribe_token, last_checked_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,md5(random()::text || clock_timestamp()::text),$13,$14);`,
      [user.id, s.name, s.what, s.location, s.max_days_old, s.salary_min, s.salary_max, s.employment_type, s.alerts_enabled,
        JSON.stringify(s.new_jobs.map((j) => j.id)), JSON.stringify(s.new_jobs), s.new_jobs.length, daysAgo(0, 7), daysAgo(10)]
    );
  }

  return { userId: user.id, resumes: priyaIds.length + 1, latestResumeId: latest };
};

const isLocalDatabase = (url) => {
  if (!url) return true; // falls back to DB_HOST etc., which local setups use
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

if (require.main === module) {
  require('dotenv').config();
  if (!isLocalDatabase(process.env.DATABASE_URL) && !process.argv.includes('--allow-remote')) {
    console.error(`Refusing to seed: DATABASE_URL points at ${new URL(process.env.DATABASE_URL).hostname}, not a local database.\nRe-run with --allow-remote if you really want demo data there.`);
    process.exit(1);
  }
  const db = require('./index');
  seedDemo(db)
    .then((result) => {
      console.log(`Demo account ready (${result.resumes} resumes, latest resume id ${result.latestResumeId}).`);
      console.log(`  Email:    ${DEMO_EMAIL}`);
      console.log(`  Password: ${DEMO_PASSWORD}`);
    })
    .catch((err) => { console.error('Seeding failed:', err.message); process.exitCode = 1; })
    .finally(() => db.pool.end());
}

module.exports = { seedDemo, isLocalDatabase, DEMO_EMAIL };
