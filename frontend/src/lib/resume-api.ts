export type User = {
  id: number;
  email: string;
  name: string | null;
  createdAt: string;
  /** Listed in the server's ADMIN_EMAILS: sees /admin and has no daily AI limit. */
  isAdmin?: boolean;
};

export type AiUsage = { used: number; limit: number | null; remaining: number | null; resetsAt: string };
export type Account = User & { hasPassword: boolean; hasGoogle: boolean; usage: AiUsage };

export type AdminDay = { day: string; count: number };
export type AdminAiDay = { day: string; ok: number; failed: number; limitHits: number };
export type AdminUserRow = { id: number; email: string; name: string | null; createdAt: string; hasPassword: boolean; hasGoogle: boolean; isAdmin: boolean; resumes: number; applications: number; aiToday: number; voiceToday: number; failures30d: number; lastActiveAt: string | null };
export type AdminFailure = { id: number; feature: string; status: number | null; error: string | null; durationMs: number | null; createdAt: string; userId: number | null; email: string | null; name: string | null };
export type AdminModel = {
  name: string;
  provider: "gemini" | "groq";
  /** Place in the fallback chain (0 = tried first); null if no longer configured. */
  position: number | null;
  configured: boolean;
  rpmLimit: number | null;
  usedThisMinute: number;
  /** Set while the model is resting after using up its daily quota. */
  dailyQuotaExhaustedUntil: string | null;
  /** Set while the model is tried last after a recent timeout or 5xx. */
  overloadedUntil: string | null;
  callsToday: number; okToday: number; failedToday: number; rateLimitedToday: number;
  calls30d: number; ok30d: number; failed30d: number; timeouts30d: number; backupAnswers30d: number;
  avgMs: number | null;
  lastCallAt: string | null;
};
export type AdminStats = {
  generatedAt: string;
  days: number;
  dailyAiLimit: number;
  dailyVoiceLimit: number;
  totals: { users: number; resumes: number; applications: number; savedSearches: number; chatMessages: number; aiActionsToday: number; voiceActionsToday: number; failuresToday: number; activeUsers7d: number };
  signupsPerDay: AdminDay[];
  uploadsPerDay: AdminDay[];
  aiPerDay: AdminAiDay[];
  voicePerDay: AdminDay[];
  features: { feature: string; ok: number; failed: number; limitHits: number; avgMs: number | null }[];
  users: AdminUserRow[];
  failures: AdminFailure[];
  models: AdminModel[];
  fallback: { answeredToday: number; byBackupToday: number; byGroqToday: number; answered30d: number; byBackup30d: number; byGroq30d: number };
  voice: { enabled: boolean; navigatorEnabled: boolean; features: { feature: string; okToday: number; ok30d: number; failed30d: number; limitHits30d: number }[] };
  feedback: {
    count: number;
    average: number | null;
    /** Counts for 1 to 5 stars, in that order. */
    distribution: number[];
    withComment: number;
    emailsSent: number;
    recent: FeedbackEntry[];
  };
};
export type AdminUserDetail = {
  user: { id: number; email: string; name: string | null; createdAt: string; hasPassword: boolean; hasGoogle: boolean; isAdmin: boolean; feedbackEmailSentAt: string | null; feedbackOptOut: boolean; lastActiveAt: string | null };
  usage: { aiToday: number; voiceToday: number; dailyAiLimit: number; dailyVoiceLimit: number };
  resumes: { id: number; fileName: string; name: string | null; uploadedAt: string; chatMessages: number; jdMatches: number }[];
  applications: { status: string; count: number }[];
  savedSearches: { total: number; withAlerts: number };
  features: { feature: string; ok: number; failed: number; limitHits: number; lastUsedAt: string }[];
  activity: { id: number; feature: string; ok: boolean; status: number | null; error: string | null; durationMs: number | null; createdAt: string }[];
  feedback: { id: number; rating: number; comment: string | null; page: string | null; source: string; createdAt: string }[];
};

export type FeedbackEntry = { id: number; rating: number; comment: string | null; page: string | null; source: "menu" | "prompt" | "email"; createdAt: string; email: string | null; name: string | null };
export type FeedbackSource = "menu" | "prompt";

export type WorkExperience = {
  role: string;
  company: string;
  duration: string;
  description: string[];
};

export type Resume = {
  id: number;
  file_name: string;
  resume_text: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  summary: string | null;
  work_experience: WorkExperience[];
  education: { degree: string; institution: string; graduation_year: string | number }[];
  technical_skills: string[];
  soft_skills: string[];
  projects: { name: string; description: string; technologies: string[] }[];
  certifications: string[];
  resume_rating: number;
  improvement_areas: string;
  upskill_suggestions: string[];
  uploaded_at: string;
};

export type ResumeListItem = Pick<
  Resume,
  "id" | "file_name" | "name" | "email" | "uploaded_at" | "resume_rating"
>;

/** A resume ranked by how closely its content matches a "search by content" query. */
export type ContentSearchResult = ResumeListItem & { similarity: number; snippet: string };

export type Pagination = { page: number; limit: number; total: number; totalPages: number };
export type ChatMessage = { id: number | string; role: "user" | "assistant"; content: string; created_at: string };
export type MatchResult = {
  match_score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  ats_issues: string[];
  summary: string;
  recommendation: string;
};
export type RewriteResult = { rewritten: string; alternatives: string[]; why: string };
export type ExperienceRequirement = { min: number | null; max: number | null; approximate: boolean };
export type ExperienceFitTier = "good" | "unknown" | "overqualified" | "underqualified";
export type EmploymentType = "full_time" | "part_time" | "contract" | "permanent";

/** A posting a saved search found since the user last looked. */
export type SavedSearchJob = { id: string; title: string; company: string; location: string; url: string | null; salaryMin: number | null; salaryMax: number | null; postedAt: string | null };
export type SavedSearch = {
  id: number;
  name: string;
  what: string;
  location: string | null;
  max_days_old: number | null;
  salary_min: number | null;
  salary_max: number | null;
  employment_type: EmploymentType | null;
  alerts_enabled: boolean;
  new_jobs: SavedSearchJob[];
  new_count: number;
  last_checked_at: string | null;
  last_emailed_at: string | null;
  created_at: string;
};
export type NewSavedSearch = { what: string; location?: string | undefined; maxDaysOld?: number | undefined; salaryMin?: number | undefined; salaryMax?: number | undefined; employmentType?: EmploymentType | undefined };
export type JobMatch = {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  postedAt: string | null;
  category: string | null;
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  experienceRequirement: ExperienceRequirement | null;
  experienceFit: { tier: ExperienceFitTier };
  contractTime: "full_time" | "part_time" | null;
  contractType: "permanent" | "contract" | null;
};
export type JobSearchFilters = {
  what?: string | undefined;
  where?: string | undefined;
  maxDaysOld?: number | undefined;
  salaryMin?: number | undefined;
  salaryMax?: number | undefined;
  employmentType?: EmploymentType | undefined;
  // Optional - omit it entirely to search without ranking against any
  // resume (e.g. searching on someone else's behalf). Set it to opt into
  // ranking by experience-fit/skill-match against that resume.
  resumeId?: string | undefined;
};
export type CoverLetterTone = "professional" | "enthusiastic" | "concise";
export type ApplicationStatus = "saved" | "applied" | "interviewing" | "offer" | "rejected" | "withdrawn";
export type Application = {
  id: number;
  user_id: number;
  resume_id: number | null;
  company: string;
  role_title: string;
  job_url: string | null;
  status: ApplicationStatus;
  notes: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AtsCheckStatus = "pass" | "warn" | "fail";
export type AtsCheck = { id: string; label: string; status: AtsCheckStatus; detail: string };
export type AtsReport = {
  score: number;
  grade: string;
  checks: AtsCheck[];
  keywordCoverage: { requested: number; matched: string[]; missing: string[]; percent: number | null } | null;
  stats: { wordCount: number; bulletCount: number; sectionsFound: string[] };
};

export type InsightsData = {
  resumeRatings: { id: number; file_name: string; uploaded_at: string; resume_rating: number }[];
  matchHistory: { id: number; resume_id: number; file_name: string; match_score: number; job_snippet: string | null; created_at: string }[];
  topMissingKeywords: { keyword: string; count: number }[];
  applications: {
    byStatus: Record<ApplicationStatus, number>;
    total: number;
    submitted: number;
    responseRate: number | null;
    interviewRate: number | null;
    offerRate: number | null;
    weekly: { week: string; count: number }[];
  };
};

export type TailoredDocument = {
  contact: { name: string; email: string; phone: string; linkedin: string; portfolio: string };
  headline: string;
  summary: string;
  skills: string[];
  work_experience: { role: string; company: string; duration: string; bullets: string[] }[];
  education: { degree: string; institution: string; year: string }[];
  projects: { name: string; description: string; technologies: string[] }[];
  certifications: string[];
  changes?: string[];
};
export type TailorSide = { atsScore: number; keywordPercent: number | null; missingKeywords: string[] };
export type TailorResult = { document: TailoredDocument; comparison: { before: TailorSide; after: TailorSide } };

// Baked in at build time; vite.config.ts fails a production build without it,
// so the localhost fallback only ever applies in local dev.
const API_BASE_URL = (
  import.meta.env["VITE_API_BASE_URL"] || (import.meta.env.DEV ? "http://localhost:3001" : "")
).replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

function token() {
  return typeof window === "undefined" ? null : window.localStorage.getItem("resume_analyzer_token");
}

/** The first field-level reason from a 400 "Validation failed." response, e.g. "Password must be at least 8 characters long." */
function firstValidationMessage(details: unknown): string | undefined {
  const fieldErrors = (details as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
  if (!fieldErrors) return undefined;
  return Object.values(fieldErrors).find((messages) => messages?.length)?.[0];
}

async function parseResponse<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { error?: string; details?: unknown };
  if (!response.ok) {
    const message = firstValidationMessage(body.details) || body.error || "Something went wrong. Please try again.";
    throw new ApiError(message, response.status, body.details);
  }
  return body as T;
}

async function request<T>(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const authToken = token();
  if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
  const response = await fetch(`${API_BASE_URL}/api${path}`, { ...init, headers });
  return parseResponse<T>(response);
}

export const api = {
  login: (body: { email: string; password: string }) => request<{ token: string; user: User }>("/auth/login", { method: "POST", body: JSON.stringify(body) }),
  register: (body: { email: string; password: string; name?: string }) => request<{ verificationRequired: true; email: string }>("/auth/register", { method: "POST", body: JSON.stringify(body) }),
  verifyRegistration: (body: { email: string; code: string }) => request<{ token: string; user: User }>("/auth/register/verify", { method: "POST", body: JSON.stringify(body) }),
  requestLoginCode: (body: { email: string }) => request<{ sent: true; email: string }>("/auth/login/code", { method: "POST", body: JSON.stringify(body) }),
  verifyLoginCode: (body: { email: string; code: string }) => request<{ token: string; user: User }>("/auth/login/code/verify", { method: "POST", body: JSON.stringify(body) }),
  googleSignIn: (credential: string) => request<{ token: string; user: User; created: boolean }>("/auth/google", { method: "POST", body: JSON.stringify({ credential }) }),
  me: () => request<User>("/auth/me"),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  forgotPassword: (body: { email: string }) => request<{ sent: true; email: string }>("/auth/password/forgot", { method: "POST", body: JSON.stringify(body) }),
  resetPassword: (body: { email: string; code: string; password: string }) => request<{ token: string; user: User }>("/auth/password/reset", { method: "POST", body: JSON.stringify(body) }),
  getAccount: () => request<Account>("/account"),
  updateProfile: (body: { name: string }) => request<Account>("/account", { method: "PATCH", body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) => request<void>("/account/password", { method: "POST", body: JSON.stringify(body) }),
  deleteAccount: (body: { confirmEmail: string }) => request<void>("/account", { method: "DELETE", body: JSON.stringify(body) }),
  // A file download, so it reads the body as a Blob instead of parsing JSON.
  exportData: async (): Promise<{ blob: Blob; fileName: string }> => {
    const headers = new Headers();
    const authToken = token();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const response = await fetch(`${API_BASE_URL}/api/account/export`, { headers });
    if (!response.ok) return parseResponse<never>(response);
    // Content-Disposition isn't readable cross-origin, so the name is set here.
    return { blob: await response.blob(), fileName: `shortlist-data-${new Date().toISOString().slice(0, 10)}.json` };
  },
  adminStats: () => request<AdminStats>("/admin/stats"),
  adminUser: (id: number) => request<AdminUserDetail>(`/admin/users/${id}`),
  feedbackStatus: () => request<{ given: boolean; showPrompt: boolean }>("/feedback/status"),
  submitFeedback: (body: { rating: number; comment?: string; page?: string; source: FeedbackSource }) =>
    request<{ id: number; rating: number; comment: string | null }>("/feedback", { method: "POST", body: JSON.stringify(body) }),
  dismissFeedbackPrompt: () => request<void>("/feedback/prompt/dismiss", { method: "POST" }),
  // From the reminder email's links; the token stands in for signing in.
  submitEmailFeedback: (body: { token: string; rating: number; comment?: string; id?: number }) =>
    request<{ id: number; rating: number; comment: string | null; firstName: string | null }>("/feedback/email", { method: "POST", body: JSON.stringify(body) }),
  upload: (file: File) => { const body = new FormData(); body.append("resume", file); return request<Resume>("/resumes/upload", { method: "POST", body }); },
  listResumes: (page: number, limit: number, q: string) => request<{ data: ResumeListItem[]; pagination: Pagination }>(`/resumes?page=${page}&limit=${limit}&q=${encodeURIComponent(q)}`),
  searchResumesByContent: (q: string) => request<{ data: ContentSearchResult[]; pending: number }>(`/resumes/search?q=${encodeURIComponent(q)}`),
  getResume: (id: string) => request<Resume>(`/resumes/${id}`),
  deleteResume: (id: string) => request<void>(`/resumes/${id}`, { method: "DELETE" }),
  match: (id: string, jobDescription: string) => request<MatchResult>(`/resumes/${id}/match`, { method: "POST", body: JSON.stringify({ jobDescription }) }),
  getChat: (id: string) => request<ChatMessage[]>(`/resumes/${id}/chat`),
  sendChat: (id: string, question: string) => request<{ answer: string }>(`/resumes/${id}/chat`, { method: "POST", body: JSON.stringify({ question }) }),
  rewrite: (bullet: string, role?: string) => request<RewriteResult>("/resumes/rewrite", { method: "POST", body: JSON.stringify({ bullet, role }) }),
  // Resume-optional job search: omit `resumeId` for a plain, unranked
  // search (the default - useful when searching on someone else's behalf),
  // or pass it to rank results by experience-fit/skill-match against that
  // resume.
  getJobMatches: (filters: JobSearchFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.what) params.set("what", filters.what);
    if (filters.where) params.set("where", filters.where);
    if (filters.maxDaysOld) params.set("maxDaysOld", String(filters.maxDaysOld));
    if (filters.salaryMin) params.set("salaryMin", String(filters.salaryMin));
    if (filters.salaryMax) params.set("salaryMax", String(filters.salaryMax));
    if (filters.employmentType) params.set("employmentType", filters.employmentType);
    if (filters.resumeId) params.set("resumeId", filters.resumeId);
    const qs = params.toString();
    return request<{ data: JobMatch[]; candidateExperienceYears: number | null; matchedResumeId: number | null }>(`/jobs/search${qs ? `?${qs}` : ""}`);
  },
  generateCoverLetter: (id: string, jobDescription: string, companyName?: string, tone?: CoverLetterTone) => request<{ coverLetter: string }>(`/resumes/${id}/cover-letter`, { method: "POST", body: JSON.stringify({ jobDescription, companyName, tone }) }),
  atsCheck: (id: string, jobDescription?: string) => request<AtsReport>(`/resumes/${id}/ats`, { method: "POST", body: JSON.stringify(jobDescription ? { jobDescription } : {}) }),
  // Streams a chat answer over Server-Sent Events: onDelta fires for each piece of
  // text as it arrives, and the promise resolves with the complete (saved) answer.
  streamChat: async (id: string, question: string, onDelta: (text: string) => void, signal?: AbortSignal): Promise<string> => {
    const headers = new Headers({ "Content-Type": "application/json" });
    const authToken = token();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const response = await fetch(`${API_BASE_URL}/api/resumes/${id}/chat/stream`, {
      method: "POST",
      headers,
      body: JSON.stringify({ question }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return parseResponse<string>(response);
    if (!response.body) throw new ApiError("Streaming isn't supported in this browser.", 500);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let answer: string | null = null;
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
        let event = "message";
        let data = "";
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) continue;
        const payload = JSON.parse(data) as { delta?: string; answer?: string; error?: string };
        if (event === "error") throw new ApiError(payload.error || "The assistant could not finish that answer.", 500);
        if (event === "done") answer = payload.answer ?? "";
        else if (payload.delta) onDelta(payload.delta);
      }
      if (done) break;
    }
    if (answer === null) throw new ApiError("The answer was cut off before it finished. Please try again.", 502);
    return answer;
  },
  // Voice chat (ElevenLabs, through the backend so the key stays server-side).
  voiceStatus: () => request<{ enabled: boolean; agentEnabled: boolean }>("/voice/status"),
  // A one-time token for a voice navigator conversation (ElevenAgents, WebRTC).
  startVoiceAgentSession: () => request<{ conversationToken: string }>("/voice/agent/session", { method: "POST" }),
  transcribe: (audio: Blob) => {
    const body = new FormData();
    const extension = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    body.append("audio", audio, `question.${extension}`);
    return request<{ text: string }>("/voice/transcribe", { method: "POST", body });
  },
  speak: async (text: string, signal?: AbortSignal): Promise<Blob> => {
    const headers = new Headers({ "Content-Type": "application/json" });
    const authToken = token();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const response = await fetch(`${API_BASE_URL}/api/voice/speak`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return parseResponse<Blob>(response);
    return response.blob();
  },
  tailorResume: (id: string, jobDescription: string) => request<TailorResult>(`/resumes/${id}/tailor`, { method: "POST", body: JSON.stringify({ jobDescription }) }),
  downloadTailoredPdf: async (id: string, document: TailoredDocument): Promise<Blob> => {
    const headers = new Headers({ "Content-Type": "application/json" });
    const authToken = token();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const response = await fetch(`${API_BASE_URL}/api/resumes/${id}/tailor/pdf`, { method: "POST", headers, body: JSON.stringify({ document }) });
    if (!response.ok) return parseResponse<Blob>(response);
    return response.blob();
  },
  insights: () => request<InsightsData>("/insights"),
  listApplications: (status?: ApplicationStatus | "") => request<{ data: Application[] }>(`/applications${status ? `?status=${status}` : ""}`),
  listSavedSearches: () => request<{ data: SavedSearch[]; limit: number; emailEnabled: boolean }>("/saved-searches"),
  createSavedSearch: (body: NewSavedSearch) => request<SavedSearch>("/saved-searches", { method: "POST", body: JSON.stringify(body) }),
  updateSavedSearch: (id: number, body: { name?: string; alertsEnabled?: boolean }) => request<SavedSearch>(`/saved-searches/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  markSavedSearchSeen: (id: number) => request<SavedSearch>(`/saved-searches/${id}/seen`, { method: "POST" }),
  deleteSavedSearch: (id: number) => request<void>(`/saved-searches/${id}`, { method: "DELETE" }),
  createApplication: (body: { company: string; roleTitle: string; jobUrl?: string | undefined; status?: ApplicationStatus | undefined; notes?: string | undefined; appliedAt?: string | undefined; resumeId?: string | number | undefined }) => request<Application>("/applications", { method: "POST", body: JSON.stringify(body) }),
  updateApplication: (id: number, body: Partial<{ company: string; roleTitle: string; jobUrl: string; status: ApplicationStatus; notes: string; appliedAt: string }>) => request<Application>(`/applications/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteApplication: (id: number) => request<void>(`/applications/${id}`, { method: "DELETE" }),
};

export { API_BASE_URL };