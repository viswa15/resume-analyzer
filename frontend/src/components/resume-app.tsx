import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowUp, Bell, Mic, Bot, ChartLine, ScanSearch, BookOpen, BriefcaseBusiness, Building2, Check, ChevronLeft, ChevronRight, ClipboardList, Copy, DollarSign, Eye, EyeOff, ExternalLink, FileText, Filter, History, ListChecks, Mail, MapPin, MessageCircle, Milestone, Plus, Search, Send, Sparkles, Trash2, Upload, WandSparkles, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { api, type Application, type ApplicationStatus, type ChatMessage, type ContentSearchResult, type CoverLetterTone, type EmploymentType, type JobMatch, type MatchResult, type Resume, type ResumeListItem, type RewriteResult } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";
import { useAuth } from "../lib/auth";
import { SavedSearchesPanel, type SavedSearchFilters } from "./saved-searches";
import { AppLayout, Brand, tileColor } from "./app-shell";
export { AppLayout };
import { byRichnessThenOriginal, getResumeContentProfile, type SectionRichness } from "../lib/content-profile";

export const panel = "rounded-2xl border border-white/[0.07] bg-panel/80 shadow-[0_24px_70px_-28px_rgba(0,0,0,0.8)] backdrop-blur-xl";
export const quietButton = "rounded-lg border-white/10 bg-white/[0.03] text-foreground/80 hover:bg-white/[0.08] hover:text-foreground";

// --- Score gauge -----------------------------------------------------------
// A circular progress ring used everywhere a score/rating is the headline
// number (resume rating, ATS score, JD match score). Replaces the old flat
// number + linear bar with something that reads as a dashboard, not a report.
type GaugeTone = "good" | "warn" | "bad";

function gaugeTone(percent: number): GaugeTone {
  if (percent >= 70) return "good";
  if (percent >= 40) return "warn";
  return "bad";
}

const GAUGE_STROKE: Record<GaugeTone, string> = {
  good: "var(--color-brass)",
  warn: "oklch(0.75 0.15 85)",
  bad: "oklch(0.62 0.18 25)",
};

export function ScoreGauge({
  value,
  max = 100,
  label,
  sublabel,
  size = 128,
  strokeWidth = 10,
  tone = "auto",
}: {
  value: number;
  max?: number;
  label?: string;
  sublabel?: React.ReactNode;
  size?: number;
  strokeWidth?: number;
  tone?: "auto" | "brass";
}) {
  const gradientId = useId();
  const clamped = Math.max(0, Math.min(value, max));
  const percent = max > 0 ? (clamped / max) * 100 : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - percent / 100);
  const stroke = tone === "brass" ? `url(#${gradientId})` : GAUGE_STROKE[gaugeTone(percent)];
  return (
    <div className="inline-flex flex-col items-center gap-3">
      <div className="score-reveal relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--color-brass)" />
              <stop offset="100%" stopColor="var(--color-brass-lt)" />
            </linearGradient>
          </defs>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-border)" strokeWidth={strokeWidth} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 700ms ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-3xl leading-none text-foreground">{Math.round(clamped)}</span>
          <span className="text-[11px] text-muted-foreground">/ {max}</span>
        </div>
      </div>
      {(label || sublabel) && (
        <div className="text-center">
          {label && <div className="text-xs font-medium text-muted-foreground">{label}</div>}
          {sublabel && <div className="mt-0.5 text-xs text-muted-foreground">{sublabel}</div>}
        </div>
      )}
    </div>
  );
}

// --- Mascot ------------------------------------------------------------
// A small recurring "character" (a badge around the existing Bot icon, with
// a pulsing brass status dot) used in loading and empty states so the app
// has one consistent friendly presence instead of a different bare icon
// every time.
export function Mascot({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <div
      className={`relative inline-grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)] ${className}`}
      style={{ width: size, height: size }}
    >
      <Bot style={{ width: size * 0.5, height: size * 0.5 }} />
      <span className="pulse-dot absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-tile-green shadow-[0_0_0_2px_var(--color-panel)]" />
    </div>
  );
}

// A candidate's initials in a small badge - gives the resume dossier header
// a document/identity feel instead of being purely typographic.
export function InitialsBadge({ name, size = 48 }: { name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";
  return (
    <div
      className="grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-tile-purple to-tile-blue font-display text-lg text-white shadow-[0_12px_30px_-12px_var(--color-tile-purple)]"
      style={{ width: size, height: size }}
    >
      {initials}
    </div>
  );
}

function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value)); }
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description?: string; actions?: React.ReactNode }) { return <header className="flex flex-wrap items-end justify-between gap-4"><div className="max-w-[70ch]"><div className="text-xs font-medium text-brass/80">{eyebrow}</div><h1 className="mt-2 font-display text-3xl leading-tight md:text-4xl">{title}</h1>{description && <p className="mt-2 text-base text-muted-foreground">{description}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>; }
export function LoadingState({ label }: { label: string }) { return <div className={`${panel} flex min-h-40 items-center justify-center gap-3 p-6 text-sm text-muted-foreground`}><span className="size-4 animate-spin rounded-full border-2 border-brass/30 border-t-brass" />{label}</div>; }
export function ErrorNote({ message }: { message: string | null }) { return message ? <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive-foreground" role="alert">{message}</div> : null; }

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const RESUME_ACCEPT = `application/pdf,.pdf,${DOCX_MIME},.docx`;
function isSupportedResume(file: File) {
  const name = file.name.toLowerCase();
  return file.type === "application/pdf" || file.type === DOCX_MIME || name.endsWith(".pdf") || name.endsWith(".docx");
}

// The upload request gives no progress events, so the steps advance on a
// timer that matches a typical analysis; the last step keeps spinning until
// the result actually arrives, so the card never claims to be done early.
const ANALYSIS_STEPS: { label: string; at: number }[] = [
  { label: "Reading the file", at: 0 },
  { label: "Extracting sections", at: 3 },
  { label: "Scoring against hiring signals", at: 8 },
  { label: "Building your dossier", at: 15 },
];

function AnalysisProgress({ fileName }: { fileName: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, []);
  const current = ANALYSIS_STEPS.reduce((index, step, stepIndex) => (elapsed >= step.at ? stepIndex : index), 0);
  return (
    <div className="mt-4 rounded-xl border border-border/60 bg-raise/40 p-4" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">Analyzing {fileName}</span>
        <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{elapsed}s</span>
      </div>
      <ol className="mt-3 space-y-2 text-sm">
        {ANALYSIS_STEPS.map((step, index) => (
          <li key={step.label} className={`flex items-center gap-2.5 ${index > current ? "text-muted-foreground/50" : index < current ? "text-muted-foreground" : "text-foreground"}`}>
            {index < current ? <Check className="size-4 text-emerald-400" /> : index === current ? <span className="inline-block size-4 animate-spin rounded-full border-2 border-brass/25 border-t-brass" /> : <span className="inline-block size-4 rounded-full border border-border" />}
            {step.label}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">Usually 15 to 30 seconds.</p>
    </div>
  );
}

function UploadPanel({ onUploaded, onBusyChange }: { onUploaded: (resume: Resume) => void; onBusyChange?: (busy: boolean) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const upload = useApiAction(api.upload);
  const choose = (candidate: File | undefined) => {
    setFileError(null);
    if (!candidate) return;
    if (!isSupportedResume(candidate)) return setFileError(candidate.name.toLowerCase().endsWith(".doc") ? "Old .doc files aren't supported. Save it as .docx or PDF and try again." : "Please choose a PDF or DOCX resume.");
    if (candidate.size > 5 * 1024 * 1024) return setFileError("This file is over 5MB. Please choose a smaller file.");
    setFile(candidate);
  };
  const submit = async () => { if (!file) return setFileError("Choose a PDF or DOCX file before starting analysis."); onBusyChange?.(true); try { onUploaded(await upload.run(file)); setFile(null); } catch { /* surfaced inline */ } finally { onBusyChange?.(false); } };
  return <section className={`${panel} flex flex-col p-5 md:p-6`}><div className="flex items-center justify-between gap-3"><div className="font-display text-lg">New analysis</div><span className="text-xs font-medium text-muted-foreground">PDF or DOCX · up to 5MB</span></div><div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); choose(event.dataTransfer.files[0]); }} className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-raise/40 px-6 py-9 text-center"><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><ArrowUp /></div><p className="mt-4 text-sm text-muted-foreground">{file ? file.name : "Drop a resume here, or"}</p><input ref={inputRef} type="file" accept={RESUME_ACCEPT} className="hidden" onChange={(event) => choose(event.target.files?.[0])} /><Button variant="default" className="mt-3 rounded-full bg-brass text-primary-foreground ring-1 ring-brass/40 hover:bg-brass-lt" disabled={upload.loading} onClick={() => inputRef.current?.click()}>{file ? "Choose another" : "Choose file"}</Button><p className="mt-3 text-xs text-muted-foreground">We parse text, extract structure, and score it against hiring signals.</p></div><ErrorNote message={fileError || upload.error} />{file && !upload.loading && <Button className="mt-4 w-full rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt" onClick={submit}><Sparkles />Analyze {file.name}</Button>}{upload.loading && file && <AnalysisProgress fileName={file.name} />}</section>;
}

function ScoreCard({ resume }: { resume: Resume | null }) { const rating = resume?.resume_rating ?? 0; return <section className={`${panel} flex flex-col p-5 md:p-6`}><div className="text-xs font-medium text-muted-foreground">Overall rating</div>{resume ? <><div className="mt-4 flex items-center gap-5"><ScoreGauge value={rating} max={10} tone="brass" size={104} strokeWidth={9} /><div className="min-w-0"><p className="line-clamp-4 text-sm text-muted-foreground">{resume.improvement_areas || "Your structured analysis is ready to review."}</p>{resume.improvement_areas && <a href="#improving" className="mt-1.5 inline-block text-xs text-brass hover:text-brass-lt">See details</a>}</div></div><div className="mt-auto grid grid-cols-2 gap-3 pt-5"><Stat label="Sections found" value={sectionCount(resume)} /><Stat label="Uploaded" value={formatDate(resume.uploaded_at)} small /></div></> : <div className="mt-8 text-sm text-muted-foreground">Upload a resume to see its signal strength and improvement path.</div>}</section>; }
function Stat({ label, value, small = false }: { label: string; value: string | number; small?: boolean }) { return <div className="rounded-lg border border-border/60 bg-raise/50 p-3"><div className="text-xs font-medium text-muted-foreground">{label}</div><div className={`${small ? "text-base" : "text-2xl"} mt-1 font-display leading-none text-foreground`}>{value}</div></div>; }
function sectionCount(resume: Resume) { return [resume.summary, resume.work_experience.length, resume.education.length, resume.technical_skills.length, resume.projects.length, resume.certifications.length].filter(Boolean).length; }

type Feature = { icon: React.ReactNode; title: string; body: string; isNew?: boolean };

// The landing page groups features by stage of a job search, mirroring the README.
const LANDING_GROUPS: { title: string; blurb: string; features: Feature[] }[] = [
  {
    title: "Understand your resume",
    blurb: "See how strong your resume is today, and exactly what to fix first.",
    features: [
      { icon: <FileText />, title: "Instant rating", body: "Upload a PDF or Word resume and get a 1-10 rating, a structured breakdown, improvement areas, and upskilling ideas.", isNew: true },
      { icon: <MessageCircle />, title: "Chat with your resume", body: "Ask anything, like \"Is this ready for a senior role?\" Answers are grounded only in what you actually wrote." },
      { icon: <Mic />, title: "Voice chat", body: "Tap the mic in the assistant to ask out loud and hear the answer read back, or press Listen on any answer.", isNew: true },
      { icon: <ScanSearch />, title: "ATS checker", body: "Instant checks for headings, length, action verbs, numbers in your bullets, and keyword coverage. Free to run as often as you like." },
    ],
  },
  {
    title: "Target a specific job",
    blurb: "Shape the same resume to fit each role you actually want.",
    features: [
      { icon: <BriefcaseBusiness />, title: "Job description match", body: "Paste a job description for a 0-100 match score, the keywords you hit and miss, and a recommendation." },
      { icon: <WandSparkles />, title: "Tailored resume + PDF", body: "Rewrite your resume for one job using only facts already in it, see the score change, and export an ATS-friendly PDF." },
      { icon: <Sparkles />, title: "Bullet rewrites", body: "Turn any weak bullet into a stronger, metric-driven one, with alternatives to choose from." },
      { icon: <Mail />, title: "Cover letters", body: "Draft a cover letter for a job description, grounded in your real experience." },
    ],
  },
  {
    title: "Find and track jobs",
    blurb: "Find openings that fit you, and never lose track of an application.",
    features: [
      { icon: <Search />, title: "Live job search, ranked for you", body: "Current openings with filters for location, salary, and posting age, ranked by experience fit and skill overlap." },
      { icon: <Bell />, title: "Saved searches and job alerts", body: "Save up to five searches and get a daily heads-up when new postings match.", isNew: true },
      { icon: <ClipboardList />, title: "Application tracker", body: "Save a role in one click and move it from applied to interviewing to offer, with notes." },
    ],
  },
  {
    title: "See the bigger picture",
    blurb: "Watch your progress over time and plan what to learn next.",
    features: [
      { icon: <ChartLine />, title: "Insights", body: "Rating and match-score trends, the skills you most often miss, and your application funnel." },
      { icon: <Milestone />, title: "Learning roadmaps", body: "Learning paths for five tracks, checked against your resume to show what you've already covered." },
      { icon: <History />, title: "Search by content", body: "Find any past resume by what it says, not just its name: \"container orchestration\" finds Kubernetes experience.", isNew: true },
    ],
  },
];

function NewBadge() { return <span className="rounded-full bg-brass/15 px-2 py-0.5 text-[11px] font-medium text-brass">New</span>; }

function LandingPage() {
  return (
    <div className="min-h-screen app-bg text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/40 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:px-10">
          <Brand />
          <div className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="outline" className={`px-3 sm:px-4 ${quietButton}`}><Link to="/login">Sign in</Link></Button>
            <Button asChild className="rounded-full bg-brass px-3 text-primary-foreground hover:bg-brass-lt sm:px-4"><Link to="/register"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create account</span></Link></Button>
          </div>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-10 text-center md:pt-16">
        <Link to="/register" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 text-xs text-foreground/80 backdrop-blur transition-colors hover:bg-white/[0.08]"><span className="rounded-full bg-brass/15 px-2 py-0.5 font-semibold text-brass">New</span>Daily alerts for saved job searches<ChevronRight className="size-3.5 text-muted-foreground" /></Link>
        <h1 className="mt-6 bg-gradient-to-b from-white to-white/65 bg-clip-text mx-auto max-w-5xl font-display text-4xl leading-[1.05] text-transparent md:text-6xl xl:text-7xl">Know exactly where your resume stands, and how to make it stronger.</h1>
        <p className="mx-auto mt-5 max-w-3xl text-base text-muted-foreground md:text-lg">Upload a PDF or Word resume once. Get an instant rating, tailor it to any job, find openings ranked for you, and get alerts when new ones appear.</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Link to="/register">Analyze your resume</Link></Button>
          <Button asChild size="lg" variant="outline" className={quietButton}><Link to="/guide">See how it works</Link></Button>
        </div>
        <LauncherPreview />
      </section>
      <div className="mx-auto max-w-7xl space-y-20 px-6 pb-24 lg:px-10">
        {LANDING_GROUPS.map((group, groupIndex) => (
          <section key={group.title}>
            <SectionHeading index={groupIndex} title={group.title} blurb={group.blurb} />
            <div className={`mt-6 grid gap-4 sm:grid-cols-2 ${group.features.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
              {group.features.map((feature, featureIndex) => (
                <div key={feature.title} className={`${panel} p-5 transition-colors hover:border-white/15 md:p-6`}>
                  <div className="flex items-center justify-between gap-2"><div className={`icon-tile icon-tile-lg ${tileColor(groupIndex * 4 + featureIndex)}`}>{feature.icon}</div>{feature.isNew && <NewBadge />}</div>
                  <h3 className="mt-4 font-display text-lg">{feature.title}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{feature.body}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
        <div className="text-center"><Button asChild size="lg" className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Link to="/register">Get started, it's free</Link></Button></div>
      </div>
      <footer className="border-t border-border/40 py-8 text-center text-xs text-muted-foreground"><Link to="/privacy" className="hover:text-foreground">Privacy policy</Link></footer>
    </div>
  );
}

// A static picture of the command palette, so visitors see how the app feels before signing up.
const PREVIEW_ROWS: { icon: React.ReactNode; tile: string; title: string; sub: string; hint: string }[] = [
  { icon: <WandSparkles />, tile: "bg-tile-red", title: "Rewrite a weak bullet", sub: "“Worked on the payments API and fixed bugs”", hint: "Impact" },
  { icon: <Search />, tile: "bg-tile-orange", title: "Add missing keywords", sub: "Kubernetes, CI/CD", hint: "Keywords" },
  { icon: <BriefcaseBusiness />, tile: "bg-tile-green", title: "Match to a job description", sub: "Paste a role, get a 0-100 score", hint: "Command" },
  { icon: <MessageCircle />, tile: "bg-tile-sky", title: "Ask the assistant", sub: "“Is this ready for a senior role?”", hint: "Command" },
];
// Big numbered section title used on the landing page and the Guide.
function SectionHeading({ index, title, blurb }: { index: number; title: string; blurb?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-white/[0.06] pb-5">
      <div className="flex items-center gap-4">
        <span className={`icon-tile icon-tile-lg font-mono text-sm font-semibold ${tileColor(index * 4)}`}>{String(index + 1).padStart(2, "0")}</span>
        <h2 className="bg-gradient-to-b from-white to-white/70 bg-clip-text font-display text-2xl text-transparent md:text-3xl">{title}</h2>
      </div>
      {blurb && <p className="max-w-sm text-sm text-muted-foreground md:text-right">{blurb}</p>}
    </div>
  );
}

function LauncherPreview() {
  return (
    <div role="img" aria-label="Preview of the Shortlist command palette" className={`${panel} mx-auto mt-12 max-w-2xl overflow-hidden bg-panel/90 text-left`}>
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-3.5 text-[15px] text-muted-foreground"><Search className="size-4" />Ask about this resume, or type a command…<span className="ml-auto rounded-md bg-raise px-2 py-0.5 text-xs text-foreground/80">Priya Raman</span></div>
      <div className="p-1.5">
        <div className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">Overall 8/10 · 3 fixes suggested</div>
        {PREVIEW_ROWS.map((row, index) => (
          <div key={row.title} className={`flex items-center gap-3 rounded-lg px-2.5 py-2 ${index === 0 ? "bg-white/[0.07]" : ""}`}>
            <span className={`icon-tile ${row.tile}`}>{row.icon}</span>
            <span className="min-w-0 flex-1"><span className="block text-sm text-foreground">{row.title}</span><span className="block truncate text-xs text-muted-foreground">{row.sub}</span></span>
            <span className="text-xs text-muted-foreground">{row.hint}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 border-t border-white/[0.07] bg-black/20 px-4 py-2.5 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className="size-3.5 rounded bg-gradient-to-br from-brass to-ember" />Shortlist</span><span className="ml-auto flex items-center gap-1.5 text-foreground/80">Apply rewrite<span className="kbd">↵</span></span><span className="h-3.5 w-px bg-white/10" /><span className="flex items-center gap-1.5">Actions<span className="kbd">Ctrl K</span></span></div>
    </div>
  );
}

export function HomeGate() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="min-h-screen app-bg" />;
  return user ? <AnalysisPage /> : <LandingPage />;
}

export function AnalysisPage() {
  const [resume, setResume] = useState<Resume | null>(null);
  const [recent, setRecent] = useState<ResumeListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const { handleUnauthorized } = useAuth();
  useEffect(() => { api.listResumes(1, 3, "").then(async (result) => { setRecent(result.data); const first = result.data[0]; if (first) setResume(await api.getResume(String(first.id))); }).catch((error) => { if (error?.status === 401) handleUnauthorized(); }).finally(() => setLoading(false)); }, [handleUnauthorized]);
  return <AppLayout><PageHeader eyebrow="Analysis workspace" title={resume?.name ? `${resume.name}'s dossier` : "Build your resume dossier"} description={resume ? `${resume.file_name} · analyzed ${formatDate(resume.uploaded_at)}` : "Upload a resume to turn experience into a clear, actionable read."} actions={resume ? <><Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/match" params={{ id: String(resume.id) }}>JD match</Link></Button>
          <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/ats" params={{ id: String(resume.id) }}><ScanSearch />ATS check</Link></Button><Button asChild className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Link to="/resumes/$id/chat" params={{ id: String(resume.id) }}><MessageCircle />Start assistant</Link></Button></> : undefined} /><WhatsNew resumeId={resume?.id} /><div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"><UploadPanel onBusyChange={setAnalyzing} onUploaded={(next) => { setResume(next); setRecent((items) => [next, ...items.filter((item) => item.id !== next.id)].slice(0, 3)); toast.success("Resume analysis is ready"); }} /><ScoreCard resume={resume} /></div>{loading ? <div className="mt-4"><LoadingState label="Loading your latest dossier…" /></div> : analyzing ? <OverviewPlaceholder /> : resume ? <ResumeOverview resume={resume} /> : <EmptyAnalysis />}{recent.length > 0 && <RecentUploads items={recent} onDeleted={(id) => { setRecent((items) => items.filter((item) => item.id !== id)); setResume((current) => (current?.id === id ? null : current)); }} />}</AppLayout>;
}

// Signed-in users never see the landing page, so new features are announced here once.
// Bump WHATS_NEW_VERSION (and the list) when shipping new features; it shows again for everyone.
const WHATS_NEW_VERSION = "2026-12-voice";
const WHATS_NEW_KEY = "shortlist_whats_new_dismissed";
function WhatsNew({ resumeId }: { resumeId?: number | string | undefined }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setVisible(window.localStorage.getItem(WHATS_NEW_KEY) !== WHATS_NEW_VERSION); }, []);
  if (!visible) return null;
  const dismiss = () => { window.localStorage.setItem(WHATS_NEW_KEY, WHATS_NEW_VERSION); setVisible(false); };
  const ctaClass = "mt-2 inline-flex items-center text-xs text-brass hover:text-brass-lt";
  const arrow = <ChevronRight className="ml-0.5 size-3" />;
  // Voice chat lives in a resume's assistant, so it links there when there is a resume, else to the Guide.
  const items: { icon: React.ReactNode; title: string; body: string; action: React.ReactNode }[] = [
    { icon: <Mic />, title: "Voice chat", body: "Ask the assistant out loud and hear its answer read back.", action: resumeId ? <Link to="/resumes/$id/chat" params={{ id: String(resumeId) }} className={ctaClass}>Try it{arrow}</Link> : <Link to="/guide" className={ctaClass}>Learn more{arrow}</Link> },
    { icon: <Bell />, title: "Job alerts", body: "Save a search on Jobs and hear about new postings every day.", action: <Link to="/jobs" className={ctaClass}>Try it{arrow}</Link> },
    { icon: <Search />, title: "Search by content", body: "Find past resumes by meaning in History, not just by name.", action: <Link to="/history" className={ctaClass}>Try it{arrow}</Link> },
  ];
  return <section className={`${panel} mt-6 border-brass/30 p-5 md:p-6`} aria-label="What's new">
    <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2"><Sparkles className="size-4 text-brass" /><h2 className="font-display text-lg">What's new</h2></div><Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" onClick={dismiss} aria-label="Dismiss what's new"><X /></Button></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-3">{items.map((item, index) => <div key={item.title} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"><div className="flex items-center gap-2.5 text-sm font-medium text-foreground"><span className={`icon-tile ${tileColor(index + 1)}`}>{item.icon}</span>{item.title}</div><p className="mt-1.5 text-xs text-muted-foreground">{item.body}</p>{item.action}</div>)}</div>
    <p className="mt-3 text-xs text-muted-foreground">See every feature in the <Link to="/guide" className="text-brass hover:text-brass-lt">Guide</Link>.</p>
  </section>;
}

// Card-shaped placeholders in the masonry layout while a new resume is analyzed.
function OverviewPlaceholder() {
  const bar = "rounded bg-white/[0.06]";
  return (
    <div className="mt-4 columns-1 gap-4 md:columns-2 xl:columns-3" aria-hidden="true">
      {[5, 3, 4].map((lines, index) => (
        <div key={index} className={`${panel} mb-4 break-inside-avoid animate-pulse p-5`}>
          <div className={`${bar} h-4 w-28`} />
          <div className="mt-4 space-y-2.5">{Array.from({ length: lines }, (_, line) => <div key={line} className={`${bar} h-3`} style={{ width: `${92 - ((line * 13) % 35)}%` }} />)}</div>
        </div>
      ))}
    </div>
  );
}
function EmptyAnalysis() { return <section className={`${panel} mt-4 p-6`}><div className="flex items-start gap-4"><div className="icon-tile icon-tile-lg bg-tile-red"><FileText /></div><div><h2 className="font-display text-xl">Your next opportunity starts here.</h2><p className="mt-1 max-w-prose text-sm text-muted-foreground">A first analysis gives you the rating, structure, and next steps to make your resume easier to trust.</p></div></div></section>; }
// Masonry: one card per role plus the skills and feedback cards, packed into
// columns by their real height, so a resume with two roles and forty skills
// doesn't leave a tall empty Experience box next to a long sidebar.
function ResumeOverview({ resume }: { resume: Resume }) {
  const card = `${panel} mb-4 break-inside-avoid p-5`;
  const roles = resume.work_experience;
  const skills = [...resume.technical_skills, ...resume.soft_skills];
  return (
    <div className="mt-4 columns-1 gap-4 md:columns-2 xl:columns-3">
      {roles.map((experience, index) => (
        <section key={`${experience.company}-${index}`} className={card}>
          <div className="flex items-center justify-between"><h2 className="font-display text-base">Experience</h2><span className="text-xs text-muted-foreground">{roles.length > 1 ? `${index + 1} of ${roles.length}` : "1 role"}</span></div>
          <div className="mt-3"><ExperienceBlock experience={experience} /></div>
        </section>
      ))}
      {skills.length > 0 && <section className={card}><h2 className="font-display text-base">Skills</h2><div className="mt-3"><TagList items={skills} /></div></section>}
      {resume.improvement_areas && <section id="improving" className={`${card} scroll-mt-24`}><h2 className="font-display text-base">Improving</h2><p className="mt-3 text-sm text-muted-foreground">{resume.improvement_areas}</p></section>}
      {resume.upskill_suggestions.length > 0 && <section className={card}><h2 className="font-display text-base">Upskills</h2><div className="mt-3"><BulletList items={resume.upskill_suggestions} /></div></section>}
    </div>
  );
}
function ExperienceBlock({ experience, resumeId }: { experience: Resume["work_experience"][number]; resumeId?: number }) { return <div className="rounded-xl border border-border/60 bg-raise/40 p-4"><div className="flex flex-wrap items-baseline justify-between gap-2"><div className="font-medium">{experience.role}</div><div className="text-xs text-muted-foreground">{experience.company} · {experience.duration}</div></div><ul className="mt-3 space-y-2 text-sm text-muted-foreground">{experience.description.map((bullet, index) => <BulletRewrite key={`${bullet}-${index}`} bullet={bullet} role={experience.role} />)}</ul>{resumeId && <Link className="mt-3 inline-flex text-xs text-brass hover:text-brass-lt" to="/resumes/$id" params={{ id: String(resumeId) }}>Open full dossier <ChevronRight className="ml-1 size-3" /></Link>}</div>; }
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  };
  return <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" aria-label="Copy to clipboard">{copied ? <Check className="size-3" /> : <Copy className="size-3" />}</button>;
}

function BulletRewrite({ bullet, role }: { bullet: string; role: string }) { const rewrite = useApiAction(api.rewrite, { success: "Bullet rewritten" }); const [result, setResult] = useState<RewriteResult | null>(null); const run = async () => { try { setResult(await rewrite.run(bullet, role)); } catch { /* surfaced inline */ } }; return <li className="flex flex-col gap-2"><div className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-brass/70" /><span className="flex-1">{bullet}</span></div>{result ? <div className="ml-3 border-l border-brass/30 pl-3 text-sm text-foreground"><div className="flex items-start justify-between gap-2"><div className="text-brass">{result.rewritten}</div><CopyButton text={result.rewritten} /></div>{result.alternatives.map((alternative) => <div key={alternative} className="mt-1 flex items-start justify-between gap-2 text-muted-foreground"><span>Alternative: {alternative}</span><CopyButton text={alternative} /></div>)}<div className="mt-2 text-xs text-muted-foreground">Why: {result.why}</div></div> : <div className="ml-3 flex items-center gap-2"><Button variant="outline" size="sm" className={`h-7 ${quietButton}`} onClick={run} disabled={rewrite.loading}><WandSparkles />{rewrite.loading ? "Rewriting…" : "Rewrite bullet"}</Button>{rewrite.error && <span className="text-xs text-destructive-foreground">{rewrite.error}</span>}</div>}</li>; }
function InfoPanel({ title, children }: { title: string; children: React.ReactNode }) { return <section className={`${panel} p-5`}><h2 className="font-display text-base">{title}</h2><div className="mt-3">{children}</div></section>; }
function TagList({ items }: { items: string[] }) { return items.length ? <div className="flex flex-wrap gap-2">{items.map((item) => <span key={item} className="rounded-full border border-border bg-raise/50 px-3 py-1 text-xs text-muted-foreground">{item}</span>)}</div> : <p className="text-sm text-muted-foreground">No skills listed.</p>; }
function BulletList({ items }: { items: string[] }) { return items.length ? <ul className="space-y-2 text-sm text-muted-foreground">{items.map((item) => <li key={item} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-brass/70" />{item}</li>)}</ul> : <p className="text-sm text-muted-foreground">No suggestions returned.</p>; }
function RecentUploads({ items, onDeleted }: { items: ResumeListItem[]; onDeleted: (id: number) => void }) { return <section className={`${panel} mt-4 p-5 md:p-6`}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg">Recent uploads</h2><p className="mt-1 text-sm text-muted-foreground">Your latest dossiers, most recent first.</p></div><Link to="/history" className="text-sm text-brass hover:text-brass-lt">View all history <ChevronRight className="inline size-4" /></Link></div><div className="-mx-5 mt-4 divide-y divide-border/60 md:-mx-6">{items.map((item) => <ResumeRow key={item.id} item={item} onDeleted={onDeleted} />)}</div></section>; }
// Shared by the history header and rows so the columns always line up.
const resumeGrid = "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 px-5 md:px-6 sm:grid-cols-[minmax(0,1fr)_8rem_4.5rem_2rem]";

function ResumeRow({ item, onDeleted }: { item: ResumeListItem; onDeleted: (id: number) => void }) {
  const del = useApiAction(api.deleteResume, { success: "Resume deleted" });
  const [confirming, setConfirming] = useState(false);
  const handleDelete = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!confirming) {
      setConfirming(true);
      return;
    }
    try {
      await del.run(String(item.id));
      onDeleted(item.id);
    } catch {
      setConfirming(false); // the hook shows the error toast
    }
  };
  return (
    <div className={`${resumeGrid} group py-3 transition-colors hover:bg-white/[0.03]`}>
      <Link to="/resumes/$id" params={{ id: String(item.id) }} className="flex min-w-0 items-center gap-3">
        <span className="icon-tile icon-tile-lg shrink-0 bg-white/[0.06] text-foreground/70 group-hover:text-brass-lt"><FileText className="size-4" /></span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground group-hover:text-brass-lt">{item.file_name}</span>
          <span className="block truncate text-xs text-muted-foreground">{item.name || "Unnamed candidate"} · {item.email || "No email"}</span>
        </span>
      </Link>
      <Link to="/resumes/$id" params={{ id: String(item.id) }} className="hidden text-sm text-muted-foreground sm:block">{formatDate(item.uploaded_at)}</Link>
      <Link to="/resumes/$id" params={{ id: String(item.id) }} className="text-right font-display text-lg text-brass-lt">{item.resume_rating}<span className="text-xs text-muted-foreground">/10</span></Link>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={`size-8 shrink-0 ${confirming ? "border-destructive text-destructive hover:bg-destructive/10" : quietButton}`}
        onClick={handleDelete}
        onBlur={() => setConfirming(false)}
        disabled={del.loading}
        aria-label={confirming ? "Confirm delete resume" : "Delete resume"}
        title={confirming ? "Click again to confirm delete" : "Delete resume"}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

// Results within this similarity of the best match count as close; the rest fold away.
// Gemini scores unrelated resumes only ~0.05-0.1 below a real match, so a raw percentage would mislead.
const CLOSE_MATCH_GAP = 0.04;

export function HistoryPage() {
  const [items, setItems] = useState<ResumeListItem[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"name" | "content">("name");
  const [loading, setLoading] = useState(true);
  const list = useApiAction(api.listResumes);
  const contentSearch = useApiAction(api.searchResumesByContent);
  const [contentResults, setContentResults] = useState<{ query: string; data: ContentSearchResult[]; pending: number } | null>(null);
  const load = async (page: number, q = query) => { try { const result = await list.run(page, 10, q); setItems(result.data); setPagination(result.pagination); } catch { /* surfaced inline */ } };
  useEffect(() => { load(1).finally(() => setLoading(false)); }, []);
  const handleDeleted = () => { const nextPage = items.length === 1 && pagination.page > 1 ? pagination.page - 1 : pagination.page; void load(nextPage); };
  const switchMode = (next: "name" | "content") => {
    if (next === mode) return;
    setMode(next);
    setQuery("");
    setContentResults(null);
    if (next === "name") void load(1, "");
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === "name") return void load(1);
    const q = query.trim();
    if (q.length < 2) return;
    try { const result = await contentSearch.run(q); setContentResults({ query: q, ...result }); } catch { /* surfaced inline */ }
  };
  return <AppLayout>
    <PageHeader eyebrow="Archive" title="Resume history" description="Search and revisit every dossier you have analyzed." />
    <div className="mt-6 inline-flex rounded-full border border-border/70 bg-panel p-1 text-sm" role="tablist" aria-label="Search mode">
      {([["name", "Name or file"], ["content", "Content"]] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => switchMode(value)} className={`rounded-full px-4 py-1.5 transition-colors ${mode === value ? "bg-raise text-foreground ring-1 ring-border/60" : "text-muted-foreground hover:text-foreground"}`}>{value === "content" && <Sparkles className="mr-1.5 inline size-3.5 text-brass" />}{label}</button>)}
    </div>
    <form className="mt-3 flex max-w-xl gap-2" onSubmit={submit}>
      <div className="relative flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={300} placeholder={mode === "name" ? "Search name, email, or filename" : "e.g. led a Kubernetes migration"} aria-label={mode === "name" ? "Search by name, email, or filename" : "Search resume content by meaning"} className="h-10 rounded-full border-border/70 bg-panel pl-9" /></div>
      <Button type="submit" disabled={contentSearch.loading || (mode === "content" && query.trim().length < 2)} className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt">Search</Button>
    </form>
    {mode === "content" && <p className="mt-2 max-w-xl text-xs text-muted-foreground">Finds resumes by what they say, not just exact words. "Container orchestration" also finds Kubernetes experience.</p>}
    <div className="mt-6">
      {mode === "content"
        ? <ContentSearchResults loading={contentSearch.loading} error={contentSearch.error} results={contentResults} />
        : <>{list.error && <ErrorNote message={list.error} />}{loading ? <LoadingState label="Loading your archive…" /> : items.length ? <section className={`${panel} overflow-hidden`}><div className={`${resumeGrid} !hidden border-b border-border/60 py-3 text-xs font-medium text-muted-foreground sm:!grid`}><span>Resume</span><span>Uploaded</span><span className="text-right">Rating</span><span /></div><div className="divide-y divide-border/60">{items.map((item) => <ResumeRow key={item.id} item={item} onDeleted={handleDeleted} />)}</div><div className="flex items-center justify-between border-t border-border/60 px-5 md:px-6 py-3 text-xs text-muted-foreground"><span>{pagination.total} dossier{pagination.total === 1 ? "" : "s"}</span><div className="flex items-center gap-2"><Button variant="outline" size="icon" className={quietButton} disabled={pagination.page <= 1 || list.loading} onClick={() => void load(pagination.page - 1)} aria-label="Previous page"><ChevronLeft /></Button><span>{pagination.page} / {Math.max(1, pagination.totalPages)}</span><Button variant="outline" size="icon" className={quietButton} disabled={pagination.page >= pagination.totalPages || list.loading} onClick={() => void load(pagination.page + 1)} aria-label="Next page"><ChevronRight /></Button></div></div></section> : <EmptyHistory query={query} />}</>}
    </div>
  </AppLayout>;
}

function ContentSearchResults({ loading, error, results }: { loading: boolean; error: string | null; results: { query: string; data: ContentSearchResult[]; pending: number } | null }) {
  const [showWeaker, setShowWeaker] = useState(false);
  useEffect(() => setShowWeaker(false), [results]);
  if (loading) return <LoadingState label="Reading through your resumes…" />;
  if (error) return <ErrorNote message={error} />;
  if (!results) return null;
  if (!results.data.length) return <section className={`${panel} flex min-h-48 flex-col items-center justify-center px-6 py-10 text-center`}><div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><Search /></div><h2 className="mt-4 font-display text-xl">Nothing to search yet.</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">Upload a resume and it becomes searchable by content.</p></section>;
  const best = results.data[0]!.similarity;
  const close = results.data.filter((r) => best - r.similarity <= CLOSE_MATCH_GAP);
  const weaker = results.data.slice(close.length);
  return <section className={`${panel} p-5 md:p-6`}>
    <div className="text-sm text-muted-foreground">{close.length === 1 ? "1 close match" : `${close.length} close matches`} for <span className="text-foreground">"{results.query}"</span></div>
    {results.pending > 0 && <p className="mt-1 text-xs text-muted-foreground">{results.pending} older resume{results.pending === 1 ? " is" : "s are"} still being indexed. Search again to include {results.pending === 1 ? "it" : "them"}.</p>}
    <div className="mt-4 space-y-3">{close.map((r, index) => <ContentResultCard key={r.id} result={r} best={index === 0} />)}</div>
    {weaker.length > 0 && (showWeaker
      ? <div className="mt-3 space-y-3 opacity-80">{weaker.map((r) => <ContentResultCard key={r.id} result={r} best={false} />)}</div>
      : <Button type="button" variant="outline" className={`mt-4 rounded-full ${quietButton}`} onClick={() => setShowWeaker(true)}>Show {weaker.length} weaker match{weaker.length === 1 ? "" : "es"}</Button>)}
  </section>;
}

function ContentResultCard({ result, best }: { result: ContentSearchResult; best: boolean }) {
  return <Link to="/resumes/$id" params={{ id: String(result.id) }} className="block rounded-lg border border-border/60 bg-raise/40 p-4 transition-colors hover:border-brass/40 hover:bg-raise">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm">{result.file_name}</span>{best && <span className="rounded-full bg-brass/15 px-2 py-0.5 text-[11px] font-medium text-brass">Best match</span>}</div><div className="truncate text-xs text-muted-foreground">{result.name || "Unnamed candidate"} · {formatDate(result.uploaded_at)}</div></div>
      <div className="shrink-0 font-display text-lg text-brass-lt">{result.resume_rating}<span className="text-xs text-muted-foreground">/10</span></div>
    </div>
    <p className="mt-2 border-l-2 border-brass/40 pl-3 text-sm text-muted-foreground">{result.snippet}</p>
  </Link>;
}
function EmptyHistory({ query }: { query: string }) { return <section className={`${panel} flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center`}><div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><History /></div><h2 className="mt-4 font-display text-xl">{query ? "No dossiers match that search." : "Your archive is waiting."}</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">{query ? "Try a different name, email, or filename." : "Upload your first resume to create a structured dossier you can return to anytime."}</p>{!query && <Button asChild className="mt-5 rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Link to="/"><Upload />Analyze a resume</Link></Button>}</section>; }

// Every feature, in the order a job search usually goes, using the app's real button names.
const GUIDE_SECTIONS: { title: string; steps: Feature[] }[] = [
  {
    title: "Understand your resume",
    steps: [
      { icon: <Upload />, title: "Upload your resume", body: "On the Analysis page, drop in a PDF or Word (.docx) file. Within seconds you get a rating out of 10 and a full breakdown: contact info, experience, education, skills, projects, certifications, improvement areas, and upskill suggestions. Old .doc files need to be saved as .docx or PDF first." },
      { icon: <MessageCircle />, title: "Ask the assistant", body: "From a resume's dossier, click \"Assistant\" to chat about that resume. Ask what to tailor for a role, which bullets need more proof, or how to prepare for an interview. Answers stream in, can be stopped, and the conversation is saved. Tap the mic to ask by voice, and the answer is read aloud; press Listen under any answer to hear it again." },
      { icon: <ScanSearch />, title: "Run the ATS check", body: "Click \"ATS check\" to see how well applicant-tracking software can read your resume: headings, length, action verbs, numbers in bullets, and layout. Paste a job description to check keyword coverage too. It uses no AI, so run it as often as you like." },
    ],
  },
  {
    title: "Target a specific job",
    steps: [
      { icon: <BriefcaseBusiness />, title: "Score it against a job description", body: "Click \"JD match\", paste a job description, and click \"Score my resume\". You get a 0-100 match score, matched and missing keywords, formatting issues, and a recommendation. Every score is saved for your Insights." },
      { icon: <WandSparkles />, title: "Tailor it and export a PDF", body: "Click \"Tailor\" and paste a job description. Your resume is rewritten for that role using only facts already in it, with a before/after view of the score. Edit anything you like, then download an ATS-friendly PDF." },
      { icon: <Sparkles />, title: "Rewrite weak bullets", body: "In a dossier's work experience, click \"Rewrite bullet\" under any line for a stronger version plus alternatives, each with a copy button." },
      { icon: <Mail />, title: "Write a cover letter", body: "Click \"Cover letter\", paste the job description, and pick a tone. The letter is based on your real experience." },
    ],
  },
  {
    title: "Find and track jobs",
    steps: [
      { icon: <Search />, title: "Search live openings", body: "On Jobs, search by role and location, and filter by posting age, salary, and employment type. Pick one of your resumes to rank results by experience fit and skill overlap, or search without one, for example for a friend." },
      { icon: <Bell />, title: "Save searches and get alerts", body: "After searching, click \"Save this search\" (up to five). Each one is checked once a day, and new postings show up as \"N new\" on the Jobs page, and by email where email alerts are set up. Use the bell to turn alerts off, or the link in any alert email." },
      { icon: <ClipboardList />, title: "Track your applications", body: "Click \"Track application\" on any job, then move it through saved, applied, interviewing, offer, or rejected on the Applications page, with notes." },
    ],
  },
  {
    title: "See the bigger picture",
    steps: [
      { icon: <ChartLine />, title: "Check your Insights", body: "See how your resume rating and match scores change over time, the skills job descriptions most often say you're missing, and how your applications are converting." },
      { icon: <Milestone />, title: "Follow a learning roadmap", body: "Pick a track (frontend, backend, data/ML, DevOps, or product) to see which steps your latest resume already covers and what to learn next." },
      { icon: <History />, title: "Find past resumes", body: "Every resume is saved in History. Search by name, email, or file name, or switch to \"Content\" to search by meaning, for example \"led a cloud migration\"." },
    ],
  },
];

export function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen app-bg text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/40 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-4 sm:px-6">
          <Brand />
          <div className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="outline" className={`px-3 sm:px-4 ${quietButton}`}><Link to="/login">Sign in</Link></Button>
            <Button asChild className="rounded-full bg-brass px-3 text-primary-foreground hover:bg-brass-lt sm:px-4"><Link to="/register"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create account</span></Link></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 pb-20 pt-10 md:pt-14">{children}</main>
    </div>
  );
}

export function GuidePage() {
  const { user, ready } = useAuth();
  const content = <>
    <PageHeader eyebrow="Guide" title="How Shortlist works" description="Everything you can do, from a first upload to tracking offers." />
    {GUIDE_SECTIONS.map((section, sectionIndex) => (
      <div key={section.title} className="mt-12">
        <SectionHeading index={sectionIndex} title={section.title} />
        <div className="mt-5 space-y-3">{section.steps.map((step, stepIndex) => <section key={step.title} className={`${panel} flex gap-4 p-5 md:p-6`}><div className={`icon-tile icon-tile-lg ${tileColor(sectionIndex * 4 + stepIndex)}`}>{step.icon}</div><div><h3 className="font-display text-lg">{step.title}</h3><p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{step.body}</p></div></section>)}</div>
      </div>
    ))}
    <section className={`${panel} mt-4 p-5 md:p-6`}><h2 className="font-display text-lg">Two different scores, two different jobs</h2><p className="mt-2 max-w-prose text-sm text-muted-foreground">The <strong className="text-foreground">resume rating (out of 10)</strong> is generated once at upload and judges the resume on its own, how well-written, complete, and structured it is. The <strong className="text-foreground">JD match score (out of 100)</strong> only appears after you paste a job description, and measures how well that resume aligns with that specific role. Uploading again won't change the rating unless the resume itself changes; matching against a different JD will always give a different match score.</p></section>
  </>;
  if (!ready) return <div className="min-h-screen app-bg" />;
  return user ? <AppLayout>{content}</AppLayout> : <PublicPage>{content}</PublicPage>;
}


type LayoutMode = "classic" | "flow" | "masonry";

const LAYOUT_MODE_OPTIONS: { value: LayoutMode; label: string; hint: string }[] = [
  { value: "classic", label: "Classic", hint: "A fixed two-column layout - the same shape for every resume." },
  { value: "flow", label: "Content flow", hint: "Sections resize, reorder, and hide based on what this resume actually has." },
  { value: "masonry", label: "Masonry", hint: "Every section becomes its own card, packed by height like a waterfall." },
];

function LayoutModeToggle({ value, onChange }: { value: LayoutMode; onChange: (mode: LayoutMode) => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Layout</span>
      <div className="flex flex-wrap gap-1.5">
        {LAYOUT_MODE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${value === option.value ? "border-brass bg-brass/10 text-brass-lt" : "border-border/60 bg-panel text-muted-foreground hover:text-foreground"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ResumeDetailPage() {
  const { id } = useParams({ strict: false });
  const [resume, setResume] = useState<Resume | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("masonry");
  const { handleUnauthorized } = useAuth();
  useEffect(() => {
    if (!id) return;
    api.getResume(id).then(setResume).catch((caught) => { if (caught?.status === 401) handleUnauthorized(); setError(caught instanceof Error ? caught.message : "This resume was not found."); }).finally(() => setLoading(false));
  }, [handleUnauthorized, id]);
  if (loading) return <AppLayout><LoadingState label="Loading dossier…" /></AppLayout>;
  if (error || !resume) return <AppLayout><ErrorNote message={error || "This resume was not found."} /></AppLayout>;
  return (
    <AppLayout>
      <PageHeader
        eyebrow="Resume dossier"
        title={resume.name || resume.file_name}
        description={[resume.email, resume.phone].filter(Boolean).join(" · ") || "Structured analysis"}
        actions={<>
          <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/match" params={{ id: String(resume.id) }}>JD match</Link></Button>
          <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/jobs" params={{ id: String(resume.id) }}><BriefcaseBusiness />Job matches</Link></Button>
          <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/tailor" params={{ id: String(resume.id) }}><WandSparkles />Tailor</Link></Button>
          <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id/cover-letter" params={{ id: String(resume.id) }}><Mail />Cover letter</Link></Button>
          <Button asChild className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Link to="/resumes/$id/chat" params={{ id: String(resume.id) }}><MessageCircle />Assistant</Link></Button>
        </>}
      />
      <LayoutModeToggle value={layoutMode} onChange={setLayoutMode} />
      {layoutMode === "classic" && <ClassicDossierBody resume={resume} />}
      {layoutMode === "flow" && <FlowDossierBody resume={resume} />}
      {layoutMode === "masonry" && <MasonryDossierBody resume={resume} />}
    </AppLayout>
  );
}
function ScoreValue({ score }: { score: number }) { return <ScoreGauge value={score} max={10} tone="brass" label="Rating" size={104} strokeWidth={9} />; }
function DetailSection({ title, children }: { title: string; children: React.ReactNode }) { return <section><h3 className="font-display text-xl">{title}</h3><div className="mt-3">{children}</div></section>; }

// The original, always-the-same-shape layout: a fixed 340px sidebar next to
// a main column with sections in a fixed order, regardless of how much
// content any given resume actually has.
function ClassicDossierBody({ resume }: { resume: Resume }) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className={`${panel} p-5 md:p-6`}>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-5">
          <div className="flex items-start gap-4">
            <InitialsBadge name={resume.name || resume.file_name} size={52} />
            <div>
              <div className="text-xs text-muted-foreground">{resume.file_name} · {formatDate(resume.uploaded_at)}</div>
              <h2 className="mt-2 font-display text-2xl">{resume.name || "Unnamed candidate"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{resume.summary || "No summary returned."}</p>
            </div>
          </div>
          <ScoreValue score={resume.resume_rating} />
        </div>
        <div className="mt-6 space-y-6">
          <DetailSection title="Work experience">{resume.work_experience.map((experience, index) => <ExperienceBlock key={`${experience.company}-${index}`} experience={experience} />)}</DetailSection>
          <DetailSection title="Education"><div className="grid gap-3 sm:grid-cols-2">{resume.education.map((item) => <div key={`${item.institution}-${item.degree}`} className="rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{item.degree}</div><div className="mt-1 text-sm text-muted-foreground">{item.institution} · {item.graduation_year}</div></div>)}</div></DetailSection>
          <DetailSection title="Projects"><div className="grid gap-3 sm:grid-cols-2">{resume.projects.map((project) => <div key={project.name} className="rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{project.name}</div><div className="mt-1 text-sm text-muted-foreground">{project.description}</div><div className="mt-3"><TagList items={project.technologies} /></div></div>)}</div></DetailSection>
          <DetailSection title="Certifications"><BulletList items={resume.certifications} /></DetailSection>
        </div>
      </section>
      <div className="flex flex-col gap-4">
        <InfoPanel title="Contact"><div className="space-y-2 text-sm text-muted-foreground">{[resume.email, resume.phone, resume.linkedin_url, resume.portfolio_url].filter(Boolean).map((item) => <div key={item}>{item}</div>)}</div></InfoPanel>
        <InfoPanel title="Skills"><TagList items={[...resume.technical_skills, ...resume.soft_skills]} /></InfoPanel>
        <InfoPanel title="Improvement areas"><p className="text-sm text-muted-foreground">{resume.improvement_areas || "No improvement areas returned."}</p></InfoPanel>
        <InfoPanel title="Upskill suggestions"><BulletList items={resume.upskill_suggestions} /></InfoPanel>
      </div>
    </div>
  );
}

// Content-aware grid: still a main column + sidebar, but which sections show
// up, in what order, and how wide they render all depend on this specific
// resume's content - not a fixed template every resume is forced into.
function FlowDossierBody({ resume }: { resume: Resume }) {
  const profile = getResumeContentProfile(resume);
  const work = profile.sections.find((section) => section.key === "work")!;
  const restSections = byRichnessThenOriginal(profile.sections.filter((section) => section.key !== "work" && section.richness !== "empty"));
  const skillsPanel = profile.panels.find((panelInfo) => panelInfo.key === "skills")!;
  // A long skills list gets cramped in a 340px sidebar - once it's rich
  // enough, give it a full-width home in the main column instead.
  const promoteSkills = skillsPanel.richness === "rich";
  const sidebarPanels = profile.panels.filter((panelInfo) => panelInfo.richness !== "empty" && !(panelInfo.key === "skills" && promoteSkills));
  const cardGridClass = (richness: SectionRichness) => (richness === "sparse" ? "grid gap-3" : "grid gap-3 sm:grid-cols-2");
  return (
    <div className={`mt-4 grid gap-4 ${sidebarPanels.length ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
      <section className={`${panel} p-5 md:p-6`}>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-5">
          <div className="flex items-start gap-4">
            <InitialsBadge name={resume.name || resume.file_name} size={52} />
            <div>
              <div className="text-xs text-muted-foreground">{resume.file_name} · {formatDate(resume.uploaded_at)}</div>
              <h2 className="mt-2 font-display text-2xl">{resume.name || "Unnamed candidate"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{resume.summary || "No summary returned."}</p>
            </div>
          </div>
          <ScoreValue score={resume.resume_rating} />
        </div>
        <div className="mt-6 space-y-6">
          {work.richness !== "empty" && <DetailSection title="Work experience">{resume.work_experience.map((experience, index) => <ExperienceBlock key={`${experience.company}-${index}`} experience={experience} />)}</DetailSection>}
          {promoteSkills && <DetailSection title="Skills"><TagList items={[...resume.technical_skills, ...resume.soft_skills]} /></DetailSection>}
          {restSections.map((section) => {
            if (section.key === "education") return <DetailSection key="education" title="Education"><div className={cardGridClass(section.richness)}>{resume.education.map((item) => <div key={`${item.institution}-${item.degree}`} className="rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{item.degree}</div><div className="mt-1 text-sm text-muted-foreground">{item.institution} · {item.graduation_year}</div></div>)}</div></DetailSection>;
            if (section.key === "projects") return <DetailSection key="projects" title="Projects"><div className={cardGridClass(section.richness)}>{resume.projects.map((project) => <div key={project.name} className="rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{project.name}</div><div className="mt-1 text-sm text-muted-foreground">{project.description}</div><div className="mt-3"><TagList items={project.technologies} /></div></div>)}</div></DetailSection>;
            if (section.key === "certifications") return <DetailSection key="certifications" title="Certifications"><BulletList items={resume.certifications} /></DetailSection>;
            return null;
          })}
        </div>
      </section>
      {sidebarPanels.length > 0 && (
        <div className="flex flex-col gap-4">
          {sidebarPanels.map((panelInfo) => {
            if (panelInfo.key === "contact") return <InfoPanel key="contact" title="Contact"><div className="space-y-2 text-sm text-muted-foreground">{[resume.email, resume.phone, resume.linkedin_url, resume.portfolio_url].filter(Boolean).map((item) => <div key={item}>{item}</div>)}</div></InfoPanel>;
            if (panelInfo.key === "skills") return <InfoPanel key="skills" title="Skills"><TagList items={[...resume.technical_skills, ...resume.soft_skills]} /></InfoPanel>;
            if (panelInfo.key === "improvement") return <InfoPanel key="improvement" title="Improvement areas"><p className="text-sm text-muted-foreground">{resume.improvement_areas}</p></InfoPanel>;
            if (panelInfo.key === "upskills") return <InfoPanel key="upskills" title="Upskill suggestions"><BulletList items={resume.upskill_suggestions} /></InfoPanel>;
            return null;
          })}
        </div>
      )}
    </div>
  );
}

// True masonry/waterfall: every section - and every individual work
// experience, education, and project entry - becomes its own independent
// card. Cards pack into columns by their natural height (CSS multi-column
// layout), so no two resumes with different amounts of content end up with
// the same silhouette. Empty sections simply contribute no card.
function MasonryDossierBody({ resume }: { resume: Resume }) {
  const profile = getResumeContentProfile(resume);
  const cardClass = `${panel} mb-4 break-inside-avoid p-5`;
  return (
    <div className="mt-4 columns-1 gap-4 md:columns-2 xl:columns-3">
      <div className={cardClass}>
        <div className="flex items-start gap-4">
          <InitialsBadge name={resume.name || resume.file_name} size={44} />
          <div>
            <div className="text-xs text-muted-foreground">{resume.file_name} · {formatDate(resume.uploaded_at)}</div>
            <h2 className="mt-2 font-display text-2xl">{resume.name || "Unnamed candidate"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{resume.summary || "No summary returned."}</p>
          </div>
        </div>
        <div className="mt-4"><ScoreValue score={resume.resume_rating} /></div>
      </div>
      {resume.work_experience.map((experience, index) => (
        <div key={`work-${experience.company}-${index}`} className={cardClass}>
          <h3 className="font-display text-lg">Work experience</h3>
          <div className="mt-3"><ExperienceBlock experience={experience} /></div>
        </div>
      ))}
      {resume.education.map((item) => (
        <div key={`education-${item.institution}-${item.degree}`} className={cardClass}>
          <h3 className="font-display text-lg">Education</h3>
          <div className="mt-3 rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{item.degree}</div><div className="mt-1 text-sm text-muted-foreground">{item.institution} · {item.graduation_year}</div></div>
        </div>
      ))}
      {resume.projects.map((project) => (
        <div key={`project-${project.name}`} className={cardClass}>
          <h3 className="font-display text-lg">Project</h3>
          <div className="mt-3 rounded-lg border border-border/60 bg-raise/40 p-4"><div className="font-medium">{project.name}</div><div className="mt-1 text-sm text-muted-foreground">{project.description}</div><div className="mt-3"><TagList items={project.technologies} /></div></div>
        </div>
      ))}
      {resume.certifications.length > 0 && <div className={cardClass}><h3 className="font-display text-lg">Certifications</h3><div className="mt-3"><BulletList items={resume.certifications} /></div></div>}
      {profile.panels.filter((panelInfo) => panelInfo.richness !== "empty").map((panelInfo) => {
        if (panelInfo.key === "contact") return <div key="contact" className={cardClass}><h3 className="font-display text-lg">Contact</h3><div className="mt-3 space-y-2 text-sm text-muted-foreground">{[resume.email, resume.phone, resume.linkedin_url, resume.portfolio_url].filter(Boolean).map((item) => <div key={item}>{item}</div>)}</div></div>;
        if (panelInfo.key === "skills") return <div key="skills" className={cardClass}><h3 className="font-display text-lg">Skills</h3><div className="mt-3"><TagList items={[...resume.technical_skills, ...resume.soft_skills]} /></div></div>;
        if (panelInfo.key === "improvement") return <div key="improvement" className={cardClass}><h3 className="font-display text-lg">Improvement areas</h3><p className="mt-3 text-sm text-muted-foreground">{resume.improvement_areas}</p></div>;
        if (panelInfo.key === "upskills") return <div key="upskills" className={cardClass}><h3 className="font-display text-lg">Upskill suggestions</h3><div className="mt-3"><BulletList items={resume.upskill_suggestions} /></div></div>;
        return null;
      })}
    </div>
  );
}

export function MatchPage() { const { id } = useParams({ strict: false }); const [description, setDescription] = useState(""); const [result, setResult] = useState<MatchResult | null>(null); const match = useApiAction(api.match, { success: (result) => `Match score ready: ${result.match_score}%` }); const submit = async () => { if (!id || description.trim().length < 30) return; try { setResult(await match.run(id, description.trim())); } catch { /* surfaced inline */ } }; return <AppLayout><PageHeader eyebrow="JD match" title="Score your resume against a role" description="Paste the job description and find the strongest overlap, missing signals, and ATS friction." actions={id ? <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id" params={{ id }}>Back to dossier</Link></Button> : undefined} /><div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"><section className={`${panel} p-5 md:p-6`}><div className="flex items-center justify-between"><div className="font-display text-lg">Job description</div><span className="text-xs text-muted-foreground">Minimum 30 characters</span></div><Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Paste the role, responsibilities, and requirements here…" className="mt-4 min-h-72 border-border/70 bg-raise/40" /><div className="mt-3 flex items-center justify-between gap-3"><span className={`text-xs ${description.trim().length < 30 ? "text-destructive" : "text-muted-foreground"}`}>{description.trim().length < 30 ? `${description.trim().length}/30 characters minimum` : `${description.trim().length} characters`}</span><Button onClick={submit} disabled={description.trim().length < 30 || match.loading} className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt">{match.loading ? <><span className="size-3 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />Scoring…</> : <><Sparkles />Score my resume</>}</Button></div><ErrorNote message={match.error} /></section>{result ? <MatchResultPanel result={result} /> : <section className={`${panel} flex min-h-64 items-center justify-center p-6 text-center`}><div><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><BriefcaseBusiness /></div><h2 className="mt-4 font-display text-xl">Your match score will land here.</h2><p className="mt-2 max-w-xs text-sm text-muted-foreground">See how clearly your resume speaks to this specific role.</p></div></section>}</div></AppLayout>; }
function MatchResultPanel({ result }: { result: MatchResult }) { return <section className={`${panel} p-5 md:p-6`}><div className="flex items-center gap-5"><ScoreGauge value={result.match_score} max={100} size={124} /><div><div className="text-xs font-medium text-muted-foreground">Match score</div><p className="mt-1 max-w-xs text-sm text-muted-foreground">How closely this resume lines up with the role you pasted.</p></div></div><div className="mt-6 space-y-5"><MatchList title="Matched keywords" items={result.matched_keywords} /><MatchList title="Missing keywords" items={result.missing_keywords} /><MatchList title="ATS formatting issues" items={result.ats_issues} /><div><h3 className="font-display text-lg">Summary</h3><p className="mt-2 text-sm text-muted-foreground">{result.summary}</p></div><div><h3 className="font-display text-lg">Recommendation</h3><p className="mt-2 text-sm text-muted-foreground">{result.recommendation}</p></div></div></section>; }
function MatchList({ title, items }: { title: string; items: string[] }) { return <div><h3 className="font-display text-lg">{title}</h3>{items.length ? <div className="mt-2 flex flex-wrap gap-2">{items.map((item) => <span key={item} className="rounded-full border border-border bg-raise/50 px-3 py-1 text-xs text-muted-foreground">{item}</span>)}</div> : <p className="mt-2 text-sm text-muted-foreground">None returned.</p>}</div>; }


export function PasswordField({ label, value, onChange, placeholder, autoComplete, minLength }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; autoComplete?: string; minLength?: number | undefined }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block text-sm">
      {label}
      <div className="relative mt-2">
        <Input required minLength={minLength} maxLength={72} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} className="border-border/70 bg-raise pr-10" placeholder={placeholder} />
        <button type="button" onClick={() => setVisible((current) => !current)} className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground" aria-label={visible ? "Hide password" : "Show password"} tabIndex={-1}>
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </label>
  );
}

const POSTED_WITHIN_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Posted: any time" },
  { value: "7", label: "Posted within 7 days" },
  { value: "15", label: "Posted within 15 days" },
  { value: "30", label: "Posted within 30 days" },
];
const EMPLOYMENT_TYPE_OPTIONS: { value: EmploymentType | ""; label: string }[] = [
  { value: "", label: "Any employment type" },
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "permanent", label: "Permanent" },
];

// Experience brackets for the Jobs page. Adzuna has no experience filter, so this
// narrows the loaded results using the years each posting asks for (parsed on the
// backend by extractJobExperienceRequirement). A posting matches when its range
// overlaps the bracket; "5+ yrs" counts as open-ended.
const EXPERIENCE_LEVEL_OPTIONS = [
  { value: "", label: "Any experience", min: 0, max: Infinity },
  { value: "0-1", label: "Fresher (0–1 yrs)", min: 0, max: 1 },
  { value: "1-3", label: "1–3 yrs", min: 1, max: 3 },
  { value: "3-5", label: "3–5 yrs", min: 3, max: 5 },
  { value: "5-8", label: "5–8 yrs", min: 5, max: 8 },
  { value: "8+", label: "8+ yrs", min: 8, max: Infinity },
] as const;
type ExperienceLevel = (typeof EXPERIENCE_LEVEL_OPTIONS)[number]["value"];

function matchesExperienceLevel(job: JobMatch, level: ExperienceLevel, includeUnstated: boolean): boolean {
  if (!level) return true;
  const bracket = EXPERIENCE_LEVEL_OPTIONS.find((option) => option.value === level);
  const requirement = job.experienceRequirement;
  if (!bracket || !requirement || (requirement.min == null && requirement.max == null)) return includeUnstated;
  const jobMin = requirement.min ?? 0;
  // "N+ yrs" has no ceiling, so it belongs to the bracket N falls in rather than
  // every bracket above it (a "2+ yrs" role is not an 8+ yrs role).
  if (requirement.max == null) return jobMin >= bracket.min && (jobMin < bracket.max || bracket.max === Infinity);
  // A stated range matches any bracket it overlaps.
  return jobMin <= bracket.max && requirement.max >= bracket.min;
}

type JobsUrlSearch = { what?: string; where?: string; maxDaysOld?: number; employmentType?: EmploymentType; salaryMin?: number };
function jobsFiltersFromUrl(search: JobsUrlSearch) {
  return {
    what: search.what ?? "",
    where: search.where ?? "",
    maxDaysOld: search.maxDaysOld ? String(search.maxDaysOld) : "",
    employmentType: (search.employmentType ?? "") as EmploymentType | "",
    salaryMin: search.salaryMin ? String(search.salaryMin) : "",
  };
}
type JobsPageFilterState = { what: string; where: string; maxDaysOld: string; employmentType: EmploymentType | ""; salaryMin: string; salaryMax: string };

export function JobsPage() {
  // Present only when this page is mounted at /resumes/$id/jobs (a deep
  // link from a specific resume's dossier) - absent on the standalone
  // /jobs route. selectedResumeId is this page's OWN resume choice, used
  // only on the standalone route; pathResumeId always wins when present,
  // since that's an explicit deep link the dossier page constructed.
  const { id: pathResumeId } = useParams({ strict: false });
  // Filters passed in the URL (by the voice navigator or a shared link) seed the form.
  const urlSearch = useSearch({ strict: false }) as JobsUrlSearch;
  const urlFilters = jobsFiltersFromUrl(urlSearch);
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<JobMatch[] | null>(null);
  const [candidateExperienceYears, setCandidateExperienceYears] = useState<number | null>(null);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [what, setWhat] = useState(urlFilters.what);
  const [where, setWhere] = useState(urlFilters.where);
  const [maxDaysOld, setMaxDaysOld] = useState(urlFilters.maxDaysOld);
  const [employmentType, setEmploymentType] = useState<EmploymentType | "">(urlFilters.employmentType);
  const [salaryMin, setSalaryMin] = useState(urlFilters.salaryMin);
  const [salaryMax, setSalaryMax] = useState("");
  // These two filters never touch the network - they just narrow down
  // whatever the last search already fetched, so toggling them applies
  // instantly instead of waiting on another round trip.
  const [goodFitOnly, setGoodFitOnly] = useState(false);
  const [skillMatchOnly, setSkillMatchOnly] = useState(false);
  // Also applied instantly to loaded results, with or without a resume.
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("");
  const [includeUnstatedExperience, setIncludeUnstatedExperience] = useState(true);
  const [resumeOptions, setResumeOptions] = useState<ResumeListItem[] | null>(null);
  const search = useApiAction(api.getJobMatches);
  const effectiveResumeId = pathResumeId ?? (selectedResumeId || undefined);
  const load = async (overrides: Partial<JobsPageFilterState> = {}) => {
    const effective = { what, where, maxDaysOld, employmentType, salaryMin, salaryMax, ...overrides };
    try {
      const result = await search.run({
        resumeId: effectiveResumeId,
        what: effective.what.trim() || undefined,
        where: effective.where.trim() || undefined,
        maxDaysOld: effective.maxDaysOld ? Number(effective.maxDaysOld) : undefined,
        salaryMin: effective.salaryMin ? Number(effective.salaryMin) : undefined,
        salaryMax: effective.salaryMax ? Number(effective.salaryMax) : undefined,
        employmentType: effective.employmentType || undefined,
      });
      setJobs(result.data);
      setCandidateExperienceYears(result.candidateExperienceYears);
    } catch {
      /* surfaced inline */
    }
  };
  // Re-searches whenever which resume (if any) is in play changes - a
  // fresh path id from the dossier, or a pick from this page's own
  // dropdown. No resume selected is a valid, immediately-loadable state:
  // it runs a plain, unranked search rather than waiting for a pick.
  useEffect(() => { void load(); }, [pathResumeId, selectedResumeId]);
  // A new search in the URL while this page is already open (the voice
  // navigator searching again) replaces the filters and searches. The first
  // render is skipped: the state above already started from these values.
  const urlFiltersKey = JSON.stringify(urlFilters);
  const appliedUrlFilters = useRef(urlFiltersKey);
  useEffect(() => {
    if (appliedUrlFilters.current === urlFiltersKey) return;
    appliedUrlFilters.current = urlFiltersKey;
    setWhat(urlFilters.what);
    setWhere(urlFilters.where);
    setMaxDaysOld(urlFilters.maxDaysOld);
    setEmploymentType(urlFilters.employmentType);
    setSalaryMin(urlFilters.salaryMin);
    setSalaryMax("");
    void load({ ...urlFilters, salaryMax: "" });
  }, [urlFiltersKey]);
  // The list of every analyzed resume, so this page can offer ranking
  // against one without a trip back through the dossier.
  useEffect(() => {
    let cancelled = false;
    api.listResumes(1, 50, "").then((result) => { if (!cancelled) setResumeOptions(result.data); }).catch(() => { /* the picker is a convenience, not critical */ });
    return () => { cancelled = true; };
  }, []);
  const activeResume = resumeOptions?.find((item) => String(item.id) === effectiveResumeId);
  const hasActiveFilters = Boolean(what || where || maxDaysOld || employmentType || salaryMin || salaryMax || goodFitOnly || skillMatchOnly || experienceLevel);
  const clearFilters = () => {
    setWhat("");
    setWhere("");
    setMaxDaysOld("");
    setEmploymentType("");
    setSalaryMin("");
    setSalaryMax("");
    setGoodFitOnly(false);
    setSkillMatchOnly(false);
    setExperienceLevel("");
    setIncludeUnstatedExperience(true);
    void load({ what: "", where: "", maxDaysOld: "", employmentType: "", salaryMin: "", salaryMax: "" });
  };
  const applySaved = (filters: SavedSearchFilters) => {
    setWhat(filters.what);
    setWhere(filters.where);
    setMaxDaysOld(filters.maxDaysOld);
    setEmploymentType(filters.employmentType);
    setSalaryMin(filters.salaryMin);
    setSalaryMax(filters.salaryMax);
    void load(filters);
  };
  const visibleJobs =
    jobs?.filter(
      (job) =>
        (!goodFitOnly || job.experienceFit.tier === "good") &&
        (!skillMatchOnly || job.score > 0) &&
        matchesExperienceLevel(job, experienceLevel, includeUnstatedExperience),
    ) ?? null;
  return (
    <AppLayout>
      <PageHeader
        eyebrow="Job matches"
        title={effectiveResumeId ? "Live openings ranked for this resume" : "Search live job openings"}
        description={effectiveResumeId ? "Pulled from current postings and ranked by how much of what each job asks for this resume actually covers." : "Search current postings for anyone - pick a resume below if you'd like results ranked against its skills and experience."}
        actions={pathResumeId ? <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id" params={{ id: pathResumeId }}>Back to dossier</Link></Button> : undefined}
      />
      {pathResumeId ? (
        resumeOptions && resumeOptions.length > 1 && (
          <label className="mt-6 block max-w-md text-sm">
            Matching against
            <select
              value={pathResumeId}
              onChange={(event) => void navigate({ to: "/resumes/$id/jobs", params: { id: event.target.value } })}
              className="mt-2 h-10 w-full rounded-md border border-border/70 bg-panel px-3 text-sm text-foreground"
            >
              {resumeOptions.map((item) => <option key={item.id} value={item.id}>{item.file_name}{item.name ? ` (${item.name})` : ""}</option>)}
            </select>
          </label>
        )
      ) : (
        resumeOptions && resumeOptions.length > 0 && (
          <label className="mt-6 block max-w-md text-sm">
            Rank against a resume (optional)
            <select
              value={selectedResumeId}
              onChange={(event) => setSelectedResumeId(event.target.value)}
              className="mt-2 h-10 w-full rounded-md border border-border/70 bg-panel px-3 text-sm text-foreground"
            >
              <option value="">Search for anyone (no ranking)</option>
              {resumeOptions.map((item) => <option key={item.id} value={item.id}>{item.file_name}{item.name ? ` (${item.name})` : ""}</option>)}
            </select>
          </label>
        )
      )}
      <form className="mt-6 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input value={what} onChange={(event) => setWhat(event.target.value)} placeholder="Role or keywords (e.g. backend engineer)" className="h-10 rounded-full border-border/70 bg-panel pl-9" /></div>
        <div className="relative min-w-[160px] flex-1"><MapPin className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input value={where} onChange={(event) => setWhere(event.target.value)} placeholder="Location (optional)" className="h-10 rounded-full border-border/70 bg-panel pl-9" /></div>
        <Button type="submit" disabled={search.loading} className="h-10 rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt"><Filter />{search.loading ? "Searching…" : "Search"}</Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select value={maxDaysOld} onChange={(event) => setMaxDaysOld(event.target.value)} className="h-9 rounded-md border border-border/70 bg-panel px-3 text-xs text-foreground">
          {POSTED_WITHIN_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select value={employmentType} onChange={(event) => setEmploymentType(event.target.value as EmploymentType | "")} className="h-9 rounded-md border border-border/70 bg-panel px-3 text-xs text-foreground">
          {EMPLOYMENT_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <div className="flex items-center gap-1.5">
          <Input value={salaryMin} onChange={(event) => setSalaryMin(event.target.value.replace(/\D/g, ""))} placeholder="Min salary" inputMode="numeric" className="h-9 w-28 border-border/70 bg-panel text-xs" />
          <span className="text-xs text-muted-foreground">–</span>
          <Input value={salaryMax} onChange={(event) => setSalaryMax(event.target.value.replace(/\D/g, ""))} placeholder="Max salary" inputMode="numeric" className="h-9 w-28 border-border/70 bg-panel text-xs" />
        </div>
        <select aria-label="Experience" value={experienceLevel} onChange={(event) => setExperienceLevel(event.target.value as ExperienceLevel)} className="h-9 rounded-md border border-border/70 bg-panel px-3 text-xs text-foreground">
          {EXPERIENCE_LEVEL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {experienceLevel && <FilterChip label="Include postings that don't say" active={includeUnstatedExperience} onClick={() => setIncludeUnstatedExperience((value) => !value)} />}
        {effectiveResumeId && <FilterChip label="Confirmed experience fit only" active={goodFitOnly} onClick={() => setGoodFitOnly((value) => !value)} />}
        {effectiveResumeId && <FilterChip label="Matches my skills only" active={skillMatchOnly} onClick={() => setSkillMatchOnly((value) => !value)} />}
        {hasActiveFilters && <Button type="button" variant="outline" className={`${quietButton} h-9`} onClick={clearFilters}><X />Clear filters</Button>}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">Posted-within, employment type, and salary range apply on Search. {effectiveResumeId ? "Experience and the toggles apply" : "Experience applies"} instantly to the results already loaded, using the years each posting asks for. {effectiveResumeId ? "" : "Pick a resume above to unlock experience-fit and skill-match filtering."}</p>
      {activeResume ? (
        <p className="mt-2 text-xs text-muted-foreground">Currently matching against <span className="text-foreground">{activeResume.file_name}</span>{activeResume.name ? ` (${activeResume.name})` : ""}.</p>
      ) : (
        !pathResumeId && <p className="mt-2 text-xs text-muted-foreground">Showing general results, not ranked against any resume.</p>
      )}
      {candidateExperienceYears !== null && candidateExperienceYears > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Based on this resume's work history, you have <span className="text-brass-lt">~{candidateExperienceYears.toFixed(1)} {candidateExperienceYears === 1 ? "year" : "years"}</span> of experience. Results are ranked by experience fit first, skill match second.
        </p>
      )}
      {!pathResumeId && <SavedSearchesPanel current={{ what: what.trim(), location: where.trim() || undefined, maxDaysOld: maxDaysOld ? Number(maxDaysOld) : undefined, salaryMin: salaryMin ? Number(salaryMin) : undefined, salaryMax: salaryMax ? Number(salaryMax) : undefined, employmentType: employmentType || undefined }} onApply={applySaved} />}
      <div className="mt-6">
        <ErrorNote message={search.error} />
        {jobs === null ? (
          <LoadingState label="Finding matching roles…" />
        ) : visibleJobs && visibleJobs.length ? (
          <div className="grid gap-4">{visibleJobs.map((job) => <JobCard key={job.id} job={job} resumeId={effectiveResumeId} />)}</div>
        ) : jobs.length > 0 ? (
          <FilteredEmptyJobs onClear={clearFilters} />
        ) : (
          <EmptyJobs />
        )}
      </div>
    </AppLayout>
  );
}

// Labels/styling for the experience-fit tiers computed on the backend
// (backend/utils/experience.js - scoreExperienceFit). "unknown" (most
// postings don't state a number of years) is intentionally not shown as a
// badge at all - it's a neutral, unremarkable case, not a signal worth a
// visual callout.
const EXPERIENCE_FIT_STYLES: Record<Exclude<JobMatch["experienceFit"]["tier"], "unknown">, { label: string; className: string }> = {
  good: { label: "Good experience fit", className: "border-brass/30 bg-brass/10 text-brass-lt" },
  underqualified: { label: "Needs more experience", className: "border-destructive/30 bg-destructive/10 text-destructive-foreground" },
  overqualified: { label: "May be overqualified", className: "border-border/60 bg-raise/40 text-muted-foreground" },
};

function ExperienceFitBadge({ tier }: { tier: JobMatch["experienceFit"]["tier"] }) {
  if (tier === "unknown") return null;
  const style = EXPERIENCE_FIT_STYLES[tier];
  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${style.className}`}>{style.label}</span>;
}

function formatExperienceRequirement(requirement: JobMatch["experienceRequirement"]): string | null {
  if (!requirement) return null;
  const { min, max, approximate } = requirement;
  let core: string;
  if (min != null && max != null && min === max) core = `${min} yrs experience`;
  else if (min != null && max != null) core = `${min}–${max} yrs experience`;
  else if (min != null) core = `${min}+ yrs experience`;
  else if (max != null) core = `Up to ${max} yrs experience`;
  else return null;
  return approximate ? `${core} (approx., from title)` : core;
}

function formatEmploymentType(job: Pick<JobMatch, "contractTime" | "contractType">): string | null {
  const parts = [
    job.contractTime === "full_time" ? "Full-time" : job.contractTime === "part_time" ? "Part-time" : null,
    job.contractType === "permanent" ? "Permanent" : job.contractType === "contract" ? "Contract" : null,
  ].filter((part): part is string => part != null);
  return parts.length ? parts.join(" · ") : null;
}

// A compact score chip instead of a dial: the dial was taller than the
// title block and opened a gap above the description. When the posting
// names no skills we recognise, the score is unknown, not 0. Counts, not a
// percentage: "100%" from a single skill overstates the fit.
function SkillMatchPill({ matched, total }: { matched: number; total: number }) {
  if (!total) return <span className="shrink-0 rounded-full border border-border/60 bg-raise/40 px-3 py-1 text-xs text-muted-foreground" title="This posting doesn't name skills we can compare with your resume.">Skills not listed</span>;
  const score = (matched / total) * 100;
  const tone = score >= 70 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : score >= 40 ? "border-brass/30 bg-brass/10 text-brass-lt" : "border-border/60 bg-raise/40 text-muted-foreground";
  return <span className={`shrink-0 rounded-full border px-3 py-1 text-xs ${tone}`}><strong className="font-semibold">{matched} of {total}</strong> skills</span>;
}

function JobCard({ job, resumeId }: { job: JobMatch; resumeId?: string | undefined }) {
  const save = useApiAction(api.createApplication, { success: "Added to your application tracker" });
  const [saved, setSaved] = useState(false);
  const track = async () => {
    try {
      await save.run({ company: job.company, roleTitle: job.title, jobUrl: job.url || undefined, status: "saved", resumeId });
      setSaved(true);
    } catch {
      /* surfaced inline */
    }
  };
  const shortDescription = job.description.length > 260 ? `${job.description.slice(0, 260).trim()}…` : job.description;
  const experienceRequirementText = formatExperienceRequirement(job.experienceRequirement);
  const employmentTypeText = formatEmploymentType(job);
  return (
    <div className={`${panel} p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="font-display text-lg">{job.title}</div>
          <ExperienceFitBadge tier={job.experienceFit.tier} />
        </div>
        {resumeId && <SkillMatchPill matched={job.matchedSkills.length} total={job.matchedSkills.length + job.missingSkills.length} />}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1"><Building2 className="size-3.5" />{job.company}</span>
        <span className="flex items-center gap-1"><MapPin className="size-3.5" />{job.location}</span>
        {(job.salaryMin || job.salaryMax) && <span className="flex items-center gap-1"><DollarSign className="size-3.5" />{[job.salaryMin, job.salaryMax].filter((value): value is number => value != null).map((value) => value.toLocaleString()).join(" – ")}</span>}
        {employmentTypeText && <span className="flex items-center gap-1">{employmentTypeText}</span>}
        {experienceRequirementText && <span className="flex items-center gap-1">{experienceRequirementText}</span>}
      </div>
      {job.matchedSkills.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-medium text-muted-foreground">You have</div>
          <div className="mt-1.5"><TagList items={job.matchedSkills} /></div>
        </div>
      )}
      {job.missingSkills.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-medium text-muted-foreground">This role also wants</div>
          <div className="mt-1.5 flex flex-wrap gap-2">{job.missingSkills.map((skill) => <span key={skill} className="rounded-full border border-destructive/30 bg-destructive/10 px-3 py-1 text-xs text-destructive-foreground">{skill}</span>)}</div>
        </div>
      )}
      {shortDescription && <p className="mt-3 text-sm text-muted-foreground">{shortDescription}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {job.url && <Button asChild variant="outline" className={quietButton}><a href={job.url} target="_blank" rel="noreferrer"><ExternalLink />View posting</a></Button>}
        <Button variant="outline" className={quietButton} onClick={track} disabled={save.loading || saved}>{saved ? <><Check />Saved</> : <><Plus />Track application</>}</Button>
      </div>
      {save.error && <div className="mt-2"><ErrorNote message={save.error} /></div>}
    </div>
  );
}

function EmptyJobs() { return <section className={`${panel} flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center`}><div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><BriefcaseBusiness /></div><h2 className="mt-4 font-display text-xl">No open roles matched right now.</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">Try a broader keyword or a different location, or check back soon as new postings come in.</p></section>; }

// Distinct from EmptyJobs: this is what happens when Adzuna DID return
// postings, but the "confirmed experience fit" / "matches my skills"
// toggles (both client-side, see JobsPage) filtered every one of them out.
// A different message here matters - the fix is "loosen your filters", not
// "try a different search".
function FilteredEmptyJobs({ onClear }: { onClear: () => void }) {
  return (
    <section className={`${panel} flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center`}>
      <div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><Filter /></div>
      <h2 className="mt-4 font-display text-xl">No roles match your current filters.</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">Postings came back for this search, but none passed the "confirmed experience fit" / "matches my skills" toggles. Try clearing filters to see everything.</p>
      <Button variant="outline" className={`${quietButton} mt-4`} onClick={onClear}><X />Clear filters</Button>
    </section>
  );
}

export function CoverLetterPage() {
  const { id } = useParams({ strict: false });
  const [description, setDescription] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [tone, setTone] = useState<CoverLetterTone>("professional");
  const [letter, setLetter] = useState<string | null>(null);
  const generate = useApiAction(api.generateCoverLetter, { success: "Cover letter ready" });
  const submit = async () => {
    if (!id || description.trim().length < 30) return;
    try {
      setLetter((await generate.run(id, description.trim(), companyName.trim() || undefined, tone)).coverLetter);
    } catch {
      /* surfaced inline */
    }
  };
  return (
    <AppLayout>
      <PageHeader
        eyebrow="Cover letter"
        title="Draft a tailored cover letter"
        description="Grounded in this resume's actual experience - paste the job description and pick a tone."
        actions={id ? <Button asChild variant="outline" className={quietButton}><Link to="/resumes/$id" params={{ id }}>Back to dossier</Link></Button> : undefined}
      />
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className={`${panel} p-5 md:p-6`}>
          <div className="font-display text-lg">Job description</div>
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Paste the role, responsibilities, and requirements here…" className="mt-4 min-h-56 border-border/70 bg-raise/40" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">Company (optional)<Input value={companyName} onChange={(event) => setCompanyName(event.target.value)} className="mt-2 h-10 border-border/70 bg-raise" placeholder="e.g. Acme Corp" /></label>
            <label className="block text-sm">Tone
              <select value={tone} onChange={(event) => setTone(event.target.value as CoverLetterTone)} className="mt-2 h-10 w-full rounded-md border border-border/70 bg-raise px-3 text-sm text-foreground">
                <option value="professional">Professional</option>
                <option value="enthusiastic">Enthusiastic</option>
                <option value="concise">Concise</option>
              </select>
            </label>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className={`text-xs ${description.trim().length < 30 ? "text-destructive" : "text-muted-foreground"}`}>{description.trim().length < 30 ? `${description.trim().length}/30 characters minimum` : `${description.trim().length} characters`}</span>
            <Button onClick={submit} disabled={description.trim().length < 30 || generate.loading} className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt">{generate.loading ? <><span className="size-3 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />Drafting…</> : <><Sparkles />Draft cover letter</>}</Button>
          </div>
          <ErrorNote message={generate.error} />
        </section>
        {letter ? (
          <section className={`${panel} score-reveal p-5 md:p-6`}>
            <div className="flex items-center justify-between"><div className="text-xs font-medium text-muted-foreground">Draft</div><CopyButton text={letter} /></div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{letter}</div>
          </section>
        ) : (
          <section className={`${panel} flex min-h-64 items-center justify-center p-6 text-center`}><div><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><Mail /></div><h2 className="mt-4 font-display text-xl">Your draft will land here.</h2><p className="mt-2 max-w-xs text-sm text-muted-foreground">Always review before sending - treat it as a strong first draft.</p></div></section>
        )}
      </div>
    </AppLayout>
  );
}

const APPLICATION_STATUSES: { value: ApplicationStatus; label: string }[] = [
  { value: "saved", label: "Saved" },
  { value: "applied", label: "Applied" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" },
];

export function ApplicationsPage() {
  const [items, setItems] = useState<Application[] | null>(null);
  const [filter, setFilter] = useState<ApplicationStatus | "">("");
  const [showForm, setShowForm] = useState(false);
  const list = useApiAction(api.listApplications);
  const load = async (status: ApplicationStatus | "" = filter) => {
    try {
      setItems((await list.run(status)).data);
    } catch {
      /* surfaced inline */
    }
  };
  useEffect(() => { void load(); }, []);
  return (
    <AppLayout>
      <PageHeader
        eyebrow="Tracker"
        title="Your applications"
        description="Every role you're pursuing, in one place - add manually or save straight from job matches."
        actions={<Button onClick={() => setShowForm((current) => !current)} className="rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt">{showForm ? <><X />Close</> : <><Plus />Add application</>}</Button>}
      />
      {showForm && <NewApplicationForm onCreated={(application) => { setItems((current) => [application, ...(current || [])]); setShowForm(false); }} />}
      <div className="mt-6 flex flex-wrap gap-2">
        <FilterChip label="All" active={filter === ""} onClick={() => { setFilter(""); void load(""); }} />
        {APPLICATION_STATUSES.map((status) => <FilterChip key={status.value} label={status.label} active={filter === status.value} onClick={() => { setFilter(status.value); void load(status.value); }} />)}
      </div>
      <div className="mt-4">
        <ErrorNote message={list.error} />
        {items === null ? <LoadingState label="Loading your tracker…" /> : items.length ? (
          <div className="grid gap-3">
            {items.map((application) => (
              <ApplicationRow
                key={application.id}
                application={application}
                onChanged={(next) => setItems((current) => (current || []).map((item) => (item.id === next.id ? next : item)))}
                onDeleted={(deletedId) => setItems((current) => (current || []).filter((item) => item.id !== deletedId))}
              />
            ))}
          </div>
        ) : <EmptyApplications />}
      </div>
    </AppLayout>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) { return <button type="button" onClick={onClick} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${active ? "border-brass/60 bg-brass/15 text-brass" : "border-border/70 bg-transparent text-muted-foreground hover:bg-raise"}`}>{label}</button>; }

function NewApplicationForm({ onCreated }: { onCreated: (application: Application) => void }) {
  const [form, setForm] = useState({ company: "", roleTitle: "", jobUrl: "", notes: "" });
  const create = useApiAction(api.createApplication, { success: (application) => `${application.company} added to your tracker` });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.company.trim() || !form.roleTitle.trim()) return;
    try {
      const application = await create.run({ company: form.company.trim(), roleTitle: form.roleTitle.trim(), jobUrl: form.jobUrl.trim() || undefined, notes: form.notes.trim() || undefined });
      onCreated(application);
    } catch {
      /* surfaced inline */
    }
  };
  return (
    <form className={`${panel} mt-4 grid gap-3 p-5 sm:grid-cols-2`} onSubmit={submit}>
      <label className="block text-sm">Company<Input required value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} className="mt-2 h-10 border-border/70 bg-raise" placeholder="e.g. Acme Corp" /></label>
      <label className="block text-sm">Role<Input required value={form.roleTitle} onChange={(event) => setForm({ ...form, roleTitle: event.target.value })} className="mt-2 h-10 border-border/70 bg-raise" placeholder="e.g. Backend Engineer" /></label>
      <label className="block text-sm sm:col-span-2">Job posting URL (optional)<Input value={form.jobUrl} onChange={(event) => setForm({ ...form, jobUrl: event.target.value })} className="mt-2 h-10 border-border/70 bg-raise" placeholder="https://…" /></label>
      <label className="block text-sm sm:col-span-2">Notes (optional)<Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} className="mt-2 min-h-20 border-border/70 bg-raise" placeholder="Referral, recruiter contact, prep notes…" /></label>
      <div className="sm:col-span-2"><ErrorNote message={create.error} /><Button type="submit" disabled={create.loading} className="mt-1 rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt">{create.loading ? "Adding…" : "Add to tracker"}</Button></div>
    </form>
  );
}

function ApplicationRow({ application, onChanged, onDeleted }: { application: Application; onChanged: (application: Application) => void; onDeleted: (id: number) => void }) {
  const update = useApiAction(api.updateApplication, { success: (updated) => `Status changed to ${updated.status}` });
  const remove = useApiAction(api.deleteApplication, { success: "Application removed" });
  const [confirming, setConfirming] = useState(false);
  const changeStatus = async (status: ApplicationStatus) => {
    try {
      onChanged(await update.run(application.id, { status }));
    } catch {
      /* surfaced inline */
    }
  };
  const del = async () => {
    if (!confirming) { setConfirming(true); return; }
    try {
      await remove.run(application.id);
      onDeleted(application.id);
    } catch {
      /* surfaced inline */
    }
  };
  return (
    <div className={`${panel} flex flex-wrap items-center justify-between gap-4 p-4`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 font-medium"><Building2 className="size-4 text-muted-foreground" />{application.company}</div>
        <div className="mt-1 text-sm text-muted-foreground">{application.role_title}</div>
        {application.job_url && <a href={application.job_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brass hover:text-brass-lt"><ExternalLink className="size-3" />View posting</a>}
        {application.notes && <p className="mt-2 text-xs text-muted-foreground">{application.notes}</p>}
      </div>
      <div className="flex items-center gap-2">
        <select value={application.status} onChange={(event) => void changeStatus(event.target.value as ApplicationStatus)} disabled={update.loading} className="h-9 rounded-md border border-border/70 bg-raise px-2 text-xs text-foreground">
          {APPLICATION_STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
        </select>
        <Button variant="outline" size="icon" className={quietButton} onClick={del} onBlur={() => setConfirming(false)} aria-label={confirming ? "Confirm delete" : "Delete"}><Trash2 className={confirming ? "text-destructive" : ""} /></Button>
      </div>
      {(update.error || remove.error) && <div className="w-full"><ErrorNote message={update.error || remove.error} /></div>}
    </div>
  );
}

function EmptyApplications() { return <section className={`${panel} flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center`}><div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brass to-ember text-primary-foreground shadow-[0_12px_30px_-10px_var(--color-brass)]"><ClipboardList /></div><h2 className="mt-4 font-display text-xl">Nothing tracked yet.</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">Add a role manually, or save one straight from your job matches.</p></section>; }

type RoadmapStep = { title: string; detail: string; skills: string[] };
type RoadmapTrack = { key: string; title: string; tagline: string; steps: RoadmapStep[] };

const ROADMAP_TRACKS: RoadmapTrack[] = [
  {
    key: "frontend",
    title: "Frontend engineering",
    tagline: "From markup to production-grade UI systems.",
    steps: [
      { title: "Foundations", detail: "Semantic HTML, CSS layout with flexbox and grid, and core JavaScript - closures, promises, async/await, and how the DOM actually updates.", skills: ["html", "css", "javascript"] },
      { title: "Pick a framework and go deep", detail: "Choose one component framework (React, Vue, or Svelte) and build several small, real apps before reaching for a state-management library.", skills: ["react", "vue", "svelte", "typescript"] },
      { title: "State and data fetching", detail: "Learn a query/cache library (React Query, SWR) or a state library (Redux, Zustand), and practice modeling loading, error, and empty states well.", skills: ["react query", "redux", "zustand"] },
      { title: "Tooling and performance", detail: "Get comfortable with a modern bundler (Vite, Webpack), code-splitting, and running a Lighthouse audit end to end - then fix what it flags.", skills: ["vite", "webpack"] },
      { title: "Testing and accessibility", detail: "Add unit tests (Vitest/Jest), component tests (Testing Library), and learn enough ARIA and keyboard-navigation basics to ship accessible UI by default.", skills: ["jest", "vitest", "testing library", "accessibility"] },
    ],
  },
  {
    key: "backend",
    title: "Backend engineering",
    tagline: "APIs, data, and the systems that keep them reliable.",
    steps: [
      { title: "A server-side language", detail: "Get fluent in one backend language (Node.js, Python, Java, or Go) and its standard tooling for packages, testing, and formatting.", skills: ["node.js", "python", "java", "go"] },
      { title: "HTTP APIs done properly", detail: "Build REST (or GraphQL) APIs with real validation, consistent error handling, and versioning - not just happy-path routes.", skills: ["rest", "express", "graphql", "fastapi"] },
      { title: "Databases", detail: "Learn relational modeling and SQL deeply (Postgres/MySQL), then when and why you'd reach for a document or key-value store instead.", skills: ["sql", "postgresql", "mongodb", "redis"] },
      { title: "Auth, security, and rate limiting", detail: "Implement token-based auth (JWT/OAuth), understand common vulnerabilities (injection, XSS, CSRF), and add rate limiting to anything public-facing.", skills: ["jwt", "oauth", "security"] },
      { title: "Observability and reliability", detail: "Add structured logging, health checks, and basic metrics; practice writing code that fails loudly and recovers gracefully instead of crashing silently.", skills: ["logging", "monitoring", "docker"] },
    ],
  },
  {
    key: "data-ml",
    title: "Data & machine learning",
    tagline: "From spreadsheets to models people can trust.",
    steps: [
      { title: "Statistics and Python for data", detail: "Solidify probability, statistics, and the pandas/numpy toolchain - most real ML work is data cleaning and exploration, not modeling.", skills: ["python", "pandas", "numpy", "statistics"] },
      { title: "Classical machine learning", detail: "Learn regression, classification, and tree-based models with scikit-learn, and how to evaluate them properly (cross-validation, the right metric for the problem).", skills: ["scikit-learn", "machine learning"] },
      { title: "Deep learning fundamentals", detail: "Understand neural networks from first principles, then get productive in one framework (PyTorch or TensorFlow).", skills: ["pytorch", "tensorflow", "deep learning"] },
      { title: "Working with modern LLMs", detail: "Learn prompting, embeddings, retrieval-augmented generation, and where an LLM API call is (and isn't) the right tool.", skills: ["llm", "nlp", "rag"] },
      { title: "Shipping models", detail: "Package a model behind an API, monitor it for drift, and practice the full loop from notebook to something a product can actually call.", skills: ["mlops", "docker", "api"] },
    ],
  },
  {
    key: "devops",
    title: "DevOps & cloud",
    tagline: "Making deploys boring, in a good way.",
    steps: [
      { title: "Linux and the shell", detail: "Get fast at the command line, shell scripting, and the basics of processes, permissions, and networking on Linux.", skills: ["linux", "bash"] },
      { title: "Containers", detail: "Learn Docker deeply - images, layers, multi-stage builds - then Docker Compose for multi-service local setups.", skills: ["docker", "docker compose"] },
      { title: "CI/CD", detail: "Build a pipeline (GitHub Actions, GitLab CI) that runs tests and lints on every push, and only deploys what passes.", skills: ["ci/cd", "github actions"] },
      { title: "Cloud fundamentals", detail: "Pick one cloud provider (AWS, GCP, or Azure) and learn its compute, storage, and networking basics before chasing every managed service.", skills: ["aws", "gcp", "azure"] },
      { title: "Infrastructure as code and orchestration", detail: "Learn Terraform (or equivalent) to describe infrastructure declaratively, and get a working understanding of Kubernetes even if you don't run it day to day.", skills: ["terraform", "kubernetes"] },
    ],
  },
  {
    key: "product",
    title: "Product management",
    tagline: "Turning problems worth solving into shipped features.",
    steps: [
      { title: "Problem discovery", detail: "Practice writing a clear problem statement before a solution - user interviews, support tickets, and usage data are your raw material.", skills: ["user research", "product discovery"] },
      { title: "Prioritization frameworks", detail: "Learn a couple of prioritization models (RICE, MoSCoW) and, more importantly, when to override them with judgment.", skills: ["prioritization", "roadmapping"] },
      { title: "Writing specs that ship", detail: "Write specs and acceptance criteria precise enough that an engineer doesn't have to guess what 'done' means.", skills: ["product requirements", "specs"] },
      { title: "Working with data", detail: "Get comfortable defining and reading the metrics that matter (activation, retention, conversion) instead of vanity numbers.", skills: ["analytics", "sql", "a/b testing"] },
      { title: "Cross-functional delivery", detail: "Practice running the loop from spec to launch with design and engineering - status updates, unblocking decisions, and a clean retro afterward.", skills: ["stakeholder management", "agile"] },
    ],
  },
];

export function RoadmapsPage() {
  const [skills, setSkills] = useState<string[] | null>(null);
  const [activeTrack, setActiveTrack] = useState(ROADMAP_TRACKS[0]?.key ?? "frontend");
  useEffect(() => {
    let cancelled = false;
    api.listResumes(1, 1, "")
      .then((result) => {
        const latest = result.data[0];
        return latest ? api.getResume(String(latest.id)) : null;
      })
      .then((resume) => {
        if (!cancelled && resume) setSkills(resume.technical_skills.map((skill) => skill.toLowerCase()));
      })
      .catch(() => { /* roadmaps still work without a resume on file */ });
    return () => { cancelled = true; };
  }, []);
  const track = ROADMAP_TRACKS.find((item) => item.key === activeTrack) ?? ROADMAP_TRACKS[0]!;
  return (
    <AppLayout>
      <PageHeader
        eyebrow="Roadmaps"
        title="Curated learning paths"
        description={skills ? "Steps you already show signal for on your latest resume are marked as covered." : "Sign in and upload a resume to see which steps you already cover."}
      />
      <div className="mt-6 flex flex-wrap gap-2">
        {ROADMAP_TRACKS.map((item) => <FilterChip key={item.key} label={item.title} active={item.key === activeTrack} onClick={() => setActiveTrack(item.key)} />)}
      </div>
      <div className={`${panel} mt-6 p-5 md:p-6`}>
        <div className="font-display text-xl">{track.title}</div>
        <p className="mt-1 text-sm text-muted-foreground">{track.tagline}</p>
        <div className="mt-5 space-y-4">
          {track.steps.map((step, index) => <RoadmapStepRow key={step.title} index={index} step={step} skills={skills} />)}
        </div>
      </div>
    </AppLayout>
  );
}

function RoadmapStepRow({ index, step, skills }: { index: number; step: RoadmapStep; skills: string[] | null }) {
  const covered = skills ? step.skills.some((skill) => skills.some((owned) => owned.includes(skill) || skill.includes(owned))) : false;
  return (
    <div className="flex gap-4">
      <div className={`grid size-8 shrink-0 place-items-center rounded-full border font-display text-sm ${covered ? "border-brass/60 bg-brass/15 text-brass" : "border-border/60 text-muted-foreground"}`}>{covered ? <Check className="size-4" /> : index + 1}</div>
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{step.title}</h3>{covered && <span className="rounded-full border border-brass/40 bg-brass/10 px-2 py-0.5 text-[11px] font-medium tracking-wide text-brass">On your resume</span>}</div>
        <p className="mt-1 text-sm text-muted-foreground">{step.detail}</p>
      </div>
    </div>
  );
}
