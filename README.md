# 📄 Shortlist: Resume Analyzer & Job Search

![React](https://img.shields.io/badge/Frontend-TanStack%20Start-61DAFB?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Backend-Node.js-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Framework-Express.js-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-Neon%20Postgres-336791?logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?logo=google&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-Jest%20%2B%20Supertest-15c213?logo=jest&logoColor=white)

**An end-to-end job-search workspace built around your resume.** Upload a PDF or Word resume once and
Shortlist turns it into a structured profile, rates it, and then helps with every step after
that: checking it against a job description, tailoring it, writing the cover letter, finding live
openings that fit your experience, alerting you when new ones appear, and tracking the
applications you send.

🌐 **Live app:** https://shortlist.viswa15.tech
🧪 **Interactive API docs (Swagger):** https://api.shortlist.viswa15.tech/api/docs

> The API runs on Render's free tier. A cron-job.org ping keeps it warm, but if it has been
> idle, the first request can take up to a minute.

---

## ✨ What you can do

### 1. Understand your resume
- **AI analysis on upload.** Gemini extracts contact details, summary, work experience,
  education, technical and soft skills, projects and certifications into structured data, then
  rates the resume 1-10 with specific improvement areas and upskilling suggestions. The file
  (PDF or DOCX) is parsed and analyzed **once**; everything after reuses the stored result.
- **Chat with your resume.** Ask anything ("Is this ready for a senior role?", "What's my
  weakest section?"). Answers stream in word by word, can be stopped mid-answer, are grounded
  only in that resume's text, and the conversation is saved per resume.
- **Voice chat.** Tap the mic to ask out loud and hear the answer read back, or press
  "Listen" on any answer. Speech-to-text and text-to-speech run through the
  [ElevenLabs](https://elevenlabs.io/) API on the backend, with its own daily allowance.
- **Voice navigator.** A floating button starts a spoken conversation with an
  [ElevenAgents](https://elevenlabs.io/agents) voice agent that moves around the app for you:
  "find React jobs in Bangalore from this week", "open the ATS check for my latest resume",
  "how many applications am I tracking?". The agent calls client-side tools in the browser
  (open a page, open a resume tool, run a job search, list resumes, summarise applications);
  the backend only mints a one-time conversation token, so the API key never reaches the browser.
- **Feedback.** Users rate Shortlist 1 to 5 stars with an optional comment, from the account menu
  ("Give feedback"), a one-time in-app prompt after their third AI action, or a single reminder
  email about an hour after sign-up (one-tap star links that work without signing in, plus a
  "don't ask again" link). Ratings and comments show on the admin page.
- **Admin monitoring.** `/admin` (accounts in `ADMIN_EMAILS` only) refreshes itself on a timer you
  pick and shows recent failures with the reason, each AI model's calls, failures and rate limits
  in fallback order, how often a backup model or Groq answered, voice usage against its own daily
  limit, and a detail view for each account. Model calls and failure reasons are kept for 30 days.
- **Rule-based ATS checker.** Instant checks for contact info, section headings, length, action
  verbs, quantified bullets, passive phrasing and layout, plus keyword coverage against a pasted
  job description. **No AI calls**, so it's free to run as often as you like.

### 2. Target a specific job
- **JD match score.** Paste a job description to get a match score, matched and missing
  keywords, ATS formatting red flags and a recommendation. Every match is saved, so you can see
  your scores trend over time.
- **Tailored resume + PDF export.** One AI call rewrites the resume for a job description using
  only facts already in it. Contact details, employers and dates are restored from the stored
  resume rather than trusted from the model, so nothing can be invented. A before/after view
  shows the ATS and keyword score change, and you can export an ATS-friendly single-column PDF.
- **Bullet-point rewriter.** One click on any experience bullet returns a stronger,
  metric-driven rewrite plus alternative phrasings.
- **Cover letter generator.** Drafts a cover letter for a pasted job description, grounded in
  your actual experience.

### 3. Find and track jobs
- **Live job search.** Pulls current openings from [Adzuna](https://developer.adzuna.com/) with
  filters for location, posting age, salary range and employment type.
- **Ranked for you, not just listed.** Results are ranked first by **experience fit** (your
  total years against what each posting asks for: good fit → not stated → overqualified →
  underqualified), then by **skill overlap**, with the matched and missing skills shown for each
  role. Ranking runs locally, so browsing jobs never spends AI quota. You can also search
  without picking a resume (for example, on behalf of a friend); results are then sorted newest
  first.
- **Saved searches and job alerts.** Save up to five searches from the Jobs page. Once a day
  each one is re-run, and postings that weren't there before show up as "N new" on the Jobs
  page and, when email is set up, in one daily summary email. Every email has a one-click
  unsubscribe link, and alerts can be turned off per search.
- **Application tracker.** Save a role in one click from the job results and move it through
  saved → applied → interviewing → offer / rejected, with notes on each.

### 4. See the bigger picture
- **Insights dashboard.** Resume-rating and match-score trends, the skills you're most often
  missing, and an application funnel with response, interview and offer rates.
- **Learning roadmaps.** Hand-written learning paths for five tracks (frontend, backend,
  data/ML, DevOps and product), checked against your latest resume to show which steps you've
  already covered.
- **History.** Every analyzed resume, searchable by file name, candidate name or email, with
  pagination. **Search by content** finds resumes by meaning, not exact words: "container
  orchestration" also finds a resume that only says Kubernetes. It uses Gemini embeddings
  stored in Postgres with `pgvector`; close matches come first, weaker ones fold away.

### Built properly underneath
- **Clear feedback.** Toast notifications confirm completed actions (analysis ready, match
  scored, PDF downloaded, application saved) and surface every error, including an expired
  session.
- **Accounts and ownership.** JWT sign-up and login; every resume, chat, match and application
  belongs to its owner and is invisible to everyone else.
- **Hardened API.** Zod validation on every input, per-route rate limits, Helmet security
  headers, CORS locked to the frontend, structured Winston logging and one central error handler.
- **Resilient AI layer.** A configurable chain of Gemini models with automatic fallback, a
  client-side requests-per-minute limiter and smart retries (see
  [How AI usage works](#-how-ai-usage-works)).
- **Versioned migrations.** Ordered, idempotent SQL files applied automatically on every deploy.
- **Tested.** Jest + Supertest on the API with the database and Gemini mocked. CI type-checks and
  builds the frontend on every push and pull request.

---

## 🤖 How AI usage works

Only the features that genuinely need a language model call Gemini, and each one makes **a
single request** per action:

| Feature | AI calls | When |
|---|:---:|---|
| Resume analysis | 1 | once per upload |
| Chat | 1 | per question (the prompt includes the resume and recent conversation) |
| JD match score | 1 | per match |
| Tailored resume | 1 | per tailoring run; the PDF export is generated locally |
| Bullet rewriter | 1 | per bullet |
| Cover letter | 1 | per letter |
| Search by content | 1 embedding call | per search, plus one per upload (embedding quota, separate from the text models) |
| ATS checker, job search ranking, insights, roadmaps, history, tracker | **0** | never |

Job search makes **one Adzuna request per search** (20 results) and no AI calls.

**Quota handling and concurrent users** (`backend/utils/geminiClient.js`):
- `GEMINI_MODEL` is a comma-separated list of models tried in order. If one is withdrawn, has
  used up its daily quota, or keeps failing, the request moves on to the next model.
- **Optional Groq fallback:** set `GROQ_API_KEY` (free at [console.groq.com](https://console.groq.com/keys))
  and Groq-hosted models (`GROQ_MODEL`, default `openai/gpt-oss-120b,qwen/qwen3.8-27b`) are added after the
  Gemini models.
- A built-in limiter caps each model's requests per minute (`GEMINI_RPM_LIMIT`, default 5;
  `GROQ_RPM_LIMIT`, default 30). When a model is at its limit, a request **goes to the next model
  with free capacity** instead of waiting, so several people can use the AI features at once.
  Requests only queue when every model is busy.
- A per-minute rate-limit error is retried once after the delay Google asks for. A daily-quota
  error marks that model as exhausted until the reset at midnight Pacific time.
- API rate limits **per account** (for example, 60 AI requests per 15 minutes) stop any single
  user from draining the shared quota, without penalizing people who share a network. Sign-in
  limits count only failed attempts.

---

## 🛠️ Technology Stack

| Layer      | Stack |
|------------|-------|
| Frontend   | React 19, TanStack Start + Router + Query, Tailwind CSS 4, shadcn/ui (Radix), Recharts, Vite |
| Backend    | Node.js, Express 5, JWT auth (`jsonwebtoken` + `bcryptjs`), Zod, Winston, Helmet |
| Database   | PostgreSQL on [Neon](https://neon.com), with versioned SQL migrations (`backend/db/migrate.js`) |
| AI         | Google Gemini (`@google/generative-ai`) with a multi-model fallback chain, Groq as an optional overflow |
| Voice      | ElevenLabs (speech to text, text to speech, ElevenAgents voice navigator) |
| Email      | Resend (sign-in codes, job alerts, feedback reminders) |
| Jobs data  | Adzuna Jobs API |
| Files      | `multer` (uploads), `pdf-parse` and `mammoth` (PDF and DOCX text extraction), `pdfkit` (tailored-resume PDF export) |
| Docs       | OpenAPI 3 spec served by Swagger UI at `/api/docs` |
| Testing    | Jest + Supertest (backend), TypeScript type-check + production build (frontend) |
| Hosting    | Vercel (frontend), Render (API), Neon (Postgres), GitHub Actions (CI), cron-job.org (keep-awake ping, feedback reminders, job alerts) |

---

## 🏛️ Architecture

<picture>
  <source media="(prefers-color-scheme: light)" srcset="diagrams/system-architecture-light.png">
  <img alt="System architecture: the Vercel frontend calls the Express API on Render, which uses Neon Postgres, Adzuna for jobs, ElevenLabs for voice, Resend for email, and a model chain that tries Gemini first and overflows to Groq. Every request and model call is logged for the admin page. cron-job.org triggers the keep-awake ping, feedback reminders and job alerts" src="diagrams/system-architecture-dark.png">
</picture>

GitHub shows the dark or light version to match your theme. The diagram is generated by
[`diagrams/build-diagram.js`](diagrams/build-diagram.js): edit it, then run
`node diagrams/build-diagram.js diagrams/system-architecture-dark.svg dark` (or `light`) and
export the SVG to PNG.

<details>
<summary>Routes and the tables they use</summary>

```
Browser ── TanStack Start app on Vercel (SSR)
   │  JWT in the Authorization header
   ▼
Express API on Render ── Helmet · CORS · rate limits · Zod validation
   │
   ├── /api/auth ─────────────► users · email_codes (sign-in codes sent by Resend)
   ├── /api/account ──────────► users (profile, password, data export, delete)
   ├── /api/resumes ──────────► resumes · resume_embeddings · chat_messages · match_history
   │      ├── Gemini: analysis · chat · JD match · tailor · rewrite · cover letter
   │      └── local:  ATS checker · PDF export
   ├── /api/jobs ─────────────► Adzuna API, ranked locally (experience fit → skill overlap)
   ├── /api/saved-searches ───► saved_searches
   ├── /api/applications ─────► applications
   ├── /api/insights ─────────► aggregates over the tables above
   ├── /api/voice ────────────► ElevenLabs: transcribe · speak · navigator session token
   ├── /api/feedback ─────────► feedback
   ├── /api/admin ────────────► stats and per-account detail (ADMIN_EMAILS only)
   └── /api/internal ─────────► job alerts and feedback reminders (Bearer CRON_SECRET)

   Every AI and voice request ──► usage_events (feature, ok, status, time, failure reason)
   Every model attempt ─────────► ai_model_calls (model, outcome, fallback position)
                                      │
                              Neon Postgres (all tables)
```

</details>

---

## 🚀 Getting Started

**Prerequisites:** Node.js 20+ (22 for the frontend), npm, and a PostgreSQL database (local, or
a free [Neon](https://neon.com) project).

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env      # fill in the DB connection, JWT_SECRET and GOOGLE_API_KEY
npm run migrate           # creates or updates all tables (safe to re-run)
npm run dev               # http://localhost:3001, auto-reloads
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env      # set VITE_API_BASE_URL if the backend isn't on localhost:3001
npm run dev               # http://localhost:8080
```

### Tests

```bash
cd backend && npm test                         # Jest + Supertest; DB and Gemini are mocked
cd frontend && npm run typecheck && npm run build
```

Both run automatically on every push and pull request (`.github/workflows/ci.yml`).

### API docs

Open `http://localhost:3001/api/docs` locally, or the [live Swagger UI](https://api.shortlist.viswa15.tech/api/docs).
To call protected endpoints: run **POST /auth/login** (or `/auth/register`), copy the `token`
from the response, click **Authorize** and paste it in.

---

## 🔑 Environment Variables

### `backend/.env`

| Variable | Required | Notes |
|---|:---:|---|
| `PORT` | no (3001) | API port |
| `NODE_ENV` | prod: **yes** | `production` turns on the startup check that `DATABASE_URL` and `GOOGLE_API_KEY` are set |
| `DATABASE_URL` | prod: **yes** | Postgres connection string. Takes priority over the `DB_*` variables. For Neon, use the **pooled** string |
| `DB_USER` / `DB_HOST` / `DB_DATABASE` / `DB_PASSWORD` / `DB_PORT` | if no `DATABASE_URL` | Separate fields for a local Postgres |
| `DB_SSL` | no (`false`) | Set `true` for hosted Postgres such as Neon |
| `JWT_SECRET` | **yes** | Long random string that signs auth tokens |
| `JWT_EXPIRES_IN` | no (`7d`) | Token lifetime |
| `GOOGLE_API_KEY` | **yes** | Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | no | Comma-separated fallback chain, e.g. `gemini-3.6-flash,gemini-flash-latest,gemini-flash-lite-latest`. Defaults to `gemini-flash-latest` |
| `GEMINI_RPM_LIMIT` | no (`5`) | Requests per minute allowed per model; match your key's quota |
| `GROQ_API_KEY` | no | Turns on Groq as an extra AI provider after Gemini. Free key from https://console.groq.com/keys |
| `GROQ_MODEL` | no | Comma-separated Groq model ids (default `openai/gpt-oss-120b,qwen/qwen3.8-27b`); see https://console.groq.com/docs/models |
| `GROQ_RPM_LIMIT` | no (`30`) | Requests per minute allowed per Groq model |
| `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` | for job search | Free keys from https://developer.adzuna.com/. Without them, job search returns a friendly "not configured" message |
| `ADZUNA_COUNTRY` | no (`in`) | Country to search: `in`, `us`, `gb`, ... |
| `CORS_ORIGIN` | prod: recommended | Comma-separated frontend URLs allowed to call the API. Unset allows any site |
| `CRON_SECRET` | for job alerts and feedback reminders | Long random string. The scheduler sends it as `Authorization: Bearer <secret>` to `/api/internal/job-alerts/run` and `/api/internal/feedback-reminders/run`; without it those endpoints don't exist |
| `RESEND_API_KEY` | **prod: yes** | From [resend.com](https://resend.com). Sends sign-up and sign-in codes and job-alert emails. Without it, production can't create accounts or send login codes; local dev prints codes in the server log instead |
| `ALERTS_FROM_EMAIL` | no | Sender, e.g. `Job Alerts <alerts@your-domain.com>`. Defaults to Resend's test sender, which only delivers to the Resend account's own email; verify a domain in Resend to email every user |
| `AUTH_FROM_EMAIL` | no | Sender for sign-in codes, e.g. `Shortlist <no-reply@your-domain.com>`. Defaults to `ALERTS_FROM_EMAIL` |
| `GOOGLE_CLIENT_ID` | for Google sign-in | OAuth client ID from Google Cloud Console (same value as `VITE_GOOGLE_CLIENT_ID`). Comma-separate several. Unset disables `/api/auth/google` |
| `APP_URL` | no | Frontend URL for links in emails. Defaults to the first `CORS_ORIGIN` |
| `API_PUBLIC_URL` | no | Backend URL for unsubscribe links. Defaults to the URL the alerts run was called on |
| `JOB_ALERTS_MAX_PER_RUN` / `JOB_ALERTS_DELAY_MS` | no (`50` / `2500`) | Saved searches checked per run and the pause between Adzuna calls, to stay inside Adzuna's free limits |
| `LOG_LEVEL` | no (`info`) | Winston log level |
| `AI_ATTEMPT_TIMEOUT_MS` / `AI_TOTAL_TIMEOUT_MS` | no (`30000` / `90000`) | Time limit for one AI call to one model, and for a whole request including fallbacks. While backup models are waiting, one call may use at most half the time left, so a hung model can't starve them. Tune from the average times on `/admin` |
| `AI_OVERLOAD_COOLDOWN_MS` | no (`120000`) | After a model times out or answers 5xx ("high demand"), it's tried last for this long, so requests go straight to a model that's answering |
| `ADMIN_EMAILS` | no | Comma-separated emails that can open `/admin` (site stats and users) and have no daily AI limit |
| `DAILY_AI_LIMIT` | no (`20`) | Successful AI actions each user gets per day (resets at midnight UTC). Failed calls don't count |
| `ELEVENLABS_API_KEY` | for voice | ElevenLabs key. Voice chat needs **Speech to Text** and **Text to Speech** access; the voice navigator also needs **ElevenAgents** access. Unset hides every voice control |
| `ELEVENLABS_VOICE_ID` / `ELEVENLABS_STT_MODEL` / `ELEVENLABS_TTS_MODEL` | no | Voice and models for voice chat (defaults: a premade voice, `scribe_v2`, `eleven_flash_v2_5`) |
| `ELEVENLABS_AGENT_ID` | for the voice navigator | Agent id printed by `npm run setup-voice-agent` (run it again after changing `config/voiceAgent.js`). Unset hides the navigator |
| `DAILY_VOICE_LIMIT` | no (`30`) | Voice actions per user per day (transcriptions, read-alouds and navigator conversations), separate from `DAILY_AI_LIMIT` |
| `FEEDBACK_REMINDERS_MAX_PER_RUN` | no (`50`) | Feedback reminder emails sent per hourly run (needs `CRON_SECRET` and `RESEND_API_KEY`) |
| `SENTRY_DSN` | no | Sentry error tracking for the API. Server errors (5xx) are reported with the user id only. Unset turns it off |
| `SENTRY_ENVIRONMENT` / `SENTRY_TRACES_SAMPLE_RATE` | no (`NODE_ENV` / `0.1`) | Environment name shown in Sentry, and the share of requests traced for performance |
| `BETTERSTACK_SOURCE_TOKEN` / `BETTERSTACK_INGESTING_HOST` | no | Ships every log line to Better Stack. Both come from the source's page in Better Stack. Unset keeps logs local |

### `frontend/.env`

| Variable | Notes |
|---|---|
| `VITE_API_BASE_URL` | Backend URL **without** `/api`. Baked in at build time, and the production build fails if it's missing |
| `DEPLOY_TARGET` | Optional build-time Nitro preset such as `vercel` or `netlify` |
| `VITE_GOOGLE_CLIENT_ID` | Optional. Shows the "Sign in with Google" button. Must match the backend's `GOOGLE_CLIENT_ID` |
| `VITE_SENTRY_DSN` | Optional. Sentry error tracking in the browser. Use a separate Sentry project from the backend's |

---

## 📂 Project Structure

```
backend/
  app.js                 Express app (exported separately for tests)
  server.js              Validates env, starts listening
  config/env.js          Fails fast on missing required env vars
  db/migrate.js          Applies pending SQL migrations
  db/migrations/*.sql    Versioned schema changes
  middleware/            auth, validate, rateLimiter, errorHandler
  validators/            Zod request schemas
  services/              analysis, chat, jdMatch, tailor, rewrite, coverLetter (Gemini);
                         ats, adzuna, pdf (local, no AI); voice (ElevenLabs);
                         email, jobAlert, feedback (Resend); usage, aiCallLog (admin monitoring)
  utils/geminiClient.js  Model fallback chain, rate limiter, retries
  controllers/, routes/  auth, account, resumes, jobs, saved searches, applications, insights,
                         voice, feedback, admin, internal
  openapi.yaml           API spec behind Swagger UI
  tests/                 Jest + Supertest

frontend/src/
  routes/                File-based routes: login, register, history, jobs, applications,
                         insights, roadmaps, guide, resumes/$id (overview, chat, match, ats,
                         tailor, cover-letter, jobs)
  components/            Feature pages and ui/ (shadcn primitives)
  lib/resume-api.ts      Typed API client

.github/workflows/
  ci.yml                 Backend tests, frontend type-check and build
  keep-backend-awake.yml Pings /api/health        ┐ manual backups of the
  job-alerts.yml         Sends job alerts         ├ cron-job.org jobs
  feedback-reminders.yml Sends feedback reminders ┘ (Actions → Run workflow)

diagrams/
  build-diagram.js       Generates the architecture diagram SVG (dark or light theme)
  system-architecture-*  Rendered SVG and PNG, dark and light
```

---

## ☁️ Deployment

The live setup is **Neon** (database) → **Render** (API) → **Vercel** (frontend). Set them up in
that order, because each step needs the previous one's URL.

### 1. Database (Neon)
1. Create a free project at [neon.com](https://neon.com) in the same region as your Render
   service (for example, US West 2 / Oregon).
2. Copy the **pooled** connection string from **Connect**.

Neon's free databases don't expire, and they wake from idle in about a second. Render's free
Postgres is deleted after 30 days.

### 2. API (Render)
1. **New +** → **Web Service** → select this repo.
2. Root directory: `backend` · Build command: `npm install` · Start command:
   `npm run migrate && npm start` (this runs migrations on every deploy; it's idempotent).
3. Environment: `NODE_ENV=production`, `DATABASE_URL` (the Neon string), `DB_SSL=true`,
   `JWT_SECRET`, `GOOGLE_API_KEY`, and optionally `GEMINI_MODEL`, `ADZUNA_APP_ID`,
   `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY`.
4. Check that `<your-url>/api/health` returns `{"status":"ok"}`.

> `render.yaml` is a Blueprint alternative, but it provisions Render's own free Postgres, which
> expires after 30 days. If you use it, replace its `DATABASE_URL` with your Neon string.

**Staying awake:** free Render services sleep after 15 idle minutes.
A free [cron-job.org](https://cron-job.org) job sends `GET /api/health` every 10 minutes to
prevent that. (GitHub's scheduled workflows ran hours late or not at all, so the files in
`.github/workflows/` are now manual backups you can run from the **Actions** tab.)

**Job alerts and feedback reminders:** generate a secret (`openssl rand -hex 32`) and add it as
`CRON_SECRET` in Render's Environment, plus `RESEND_API_KEY` to send the emails. Then add two
more cron-job.org jobs, each a `POST` with the header `Authorization: Bearer <your secret>`:
`/api/internal/job-alerts/run` once a day (09:00 IST) and `/api/internal/feedback-reminders/run`
every hour. To run either by hand, use its workflow in the **Actions** tab (it reads `CRON_SECRET`
from the repo's **Settings → Secrets and variables → Actions**).

### 3. Frontend (Vercel)
1. **Add New → Project** → import this repo, with **Root Directory** set to `frontend`.
2. Environment: `VITE_API_BASE_URL` = your Render URL (no `/api`), `DEPLOY_TARGET=vercel`.
3. Deploy. Redeploy whenever the backend URL changes, because it's baked into the build.

### 4. Lock down CORS
In Render, set `CORS_ORIGIN` to your Vercel URL (no trailing slash; separate several with
commas). Only your frontend can then call the API from a browser.
