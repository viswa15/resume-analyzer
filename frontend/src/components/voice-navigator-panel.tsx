import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { ConversationProvider, useConversation, useConversationClientTool } from "@elevenlabs/react";
import { AudioLines, Loader2, Mic, MicOff, PhoneOff, X } from "lucide-react";
import { toast } from "sonner";
import { api, type ApplicationStatus, type EmploymentType, type ResumeListItem } from "../lib/resume-api";
import { isUnauthorized, useAuth } from "../lib/auth";

// Tool and parameter names must match backend/config/voiceAgent.js, which is
// what the agent on ElevenLabs was configured from.
type Page = "home" | "jobs" | "history" | "applications" | "insights" | "roadmaps" | "guide" | "settings";
type ResumeTool = "overview" | "assistant" | "jd_match" | "ats_check" | "tailor" | "cover_letter" | "jobs";
const EMPLOYMENT_TYPES: EmploymentType[] = ["full_time", "part_time", "contract", "permanent"];

// Tool arguments come from the LLM, so read them defensively.
type Params = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");
const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined;
};

const PAGE_LABELS: Record<Page, string> = {
  home: "home",
  jobs: "Jobs",
  history: "History",
  applications: "Applications",
  insights: "Insights",
  roadmaps: "Roadmaps",
  guide: "Guide",
  settings: "Settings",
};
const RESUME_TOOL_LABELS: Record<ResumeTool, string> = {
  overview: "the analysis",
  assistant: "the resume assistant",
  jd_match: "job description match",
  ats_check: "the ATS check",
  tailor: "resume tailoring",
  cover_letter: "the cover letter writer",
  jobs: "jobs ranked for this resume",
};
const APPLICATION_STATUSES: ApplicationStatus[] = ["saved", "applied", "interviewing", "offer", "rejected", "withdrawn"];

const pageName = (pathname: string) => {
  if (pathname === "/") return "home";
  const [, first, , rest] = pathname.split("/");
  if (first === "resumes") return rest ? `resume ${rest.replace("-", " ")}` : "resume analysis";
  return first || "home";
};

type Line = { id: number; role: "user" | "agent"; text: string };

// A one-time bubble that introduces the navigator; gone once tried or closed.
const INTRO_KEY = "shortlist_voice_navigator_intro_seen";
function useIntro() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (window.localStorage.getItem(INTRO_KEY)) return;
    const timer = window.setTimeout(() => setShow(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  const dismiss = () => {
    window.localStorage.setItem(INTRO_KEY, "1");
    setShow(false);
  };
  return { show, dismiss };
}

function NavigatorPanel({ firstName }: { firstName: string }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { handleUnauthorized } = useAuth();
  const [starting, setStarting] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const lineId = useRef(0);
  const intro = useIntro();

  const conversation = useConversation({
    onMessage: ({ message, role }) => {
      if (!message.trim()) return;
      lineId.current += 1;
      const line = { id: lineId.current, role, text: message };
      setLines((current) => [...current, line].slice(-4));
    },
    onError: (message) => {
      toast.error(message || "The voice navigator ran into a problem.", { id: "voice-navigator" });
    },
    onDisconnect: () => setStarting(false),
  });
  const { status, isSpeaking, isMuted, setMuted } = conversation;
  const active = status === "connected";

  // End the call if the panel goes away (e.g. the user signs out).
  const endRef = useRef(conversation.endSession);
  endRef.current = conversation.endSession;
  useEffect(() => () => endRef.current(), []);

  // Every tool reports what happened in words the agent can repeat. Failures
  // are reported, not thrown, so the agent can explain them.
  const report = (caught: unknown, fallback: string) => {
    if (isUnauthorized(caught)) {
      handleUnauthorized();
      return "Error: the user's session expired. They need to sign in again.";
    }
    return `Error: ${caught instanceof Error ? caught.message : fallback}`;
  };

  const findResume = async (resumeId?: string): Promise<ResumeListItem | null> => {
    const { data } = await api.listResumes(1, 50, "");
    if (!resumeId) return data[0] ?? null;
    return data.find((item) => String(item.id) === String(resumeId)) ?? null;
  };

  useConversationClientTool("navigate_to", async (params: Params) => {
    const page = str(params["page"]) as Page;
    const label = PAGE_LABELS[page];
    if (!label) return `Error: there is no "${page}" page. Use one of: ${Object.keys(PAGE_LABELS).join(", ")}.`;
    switch (page) {
      case "home": await navigate({ to: "/" }); break;
      case "jobs": await navigate({ to: "/jobs" }); break;
      case "history": await navigate({ to: "/history" }); break;
      case "applications": await navigate({ to: "/applications" }); break;
      case "insights": await navigate({ to: "/insights" }); break;
      case "roadmaps": await navigate({ to: "/roadmaps" }); break;
      case "guide": await navigate({ to: "/guide" }); break;
      case "settings": await navigate({ to: "/settings" }); break;
    }
    return `Opened the ${label} page.`;
  });

  useConversationClientTool("open_resume_tool", async (params: Params) => {
    const tool = str(params["tool"]) as ResumeTool;
    const resume_id = str(params["resume_id"]) || undefined;
    if (!RESUME_TOOL_LABELS[tool]) return `Error: unknown tool "${tool}". Use one of: ${Object.keys(RESUME_TOOL_LABELS).join(", ")}.`;
    try {
      const resume = await findResume(resume_id);
      if (!resume) {
        return resume_id
          ? `Error: no resume with id ${resume_id}. Call list_resumes to see the user's resumes.`
          : "The user has no resumes yet. They can upload a PDF or Word resume on the home page.";
      }
      const params = { id: String(resume.id) };
      switch (tool) {
        case "overview": await navigate({ to: "/resumes/$id", params }); break;
        case "assistant": await navigate({ to: "/resumes/$id/chat", params }); break;
        case "jd_match": await navigate({ to: "/resumes/$id/match", params }); break;
        case "ats_check": await navigate({ to: "/resumes/$id/ats", params }); break;
        case "tailor": await navigate({ to: "/resumes/$id/tailor", params }); break;
        case "cover_letter": await navigate({ to: "/resumes/$id/cover-letter", params }); break;
        case "jobs": await navigate({ to: "/resumes/$id/jobs", params }); break;
      }
      return `Opened ${RESUME_TOOL_LABELS[tool]} for ${resume.name || resume.file_name}.`;
    } catch (caught) {
      return report(caught, "could not open that resume.");
    }
  });

  useConversationClientTool("search_jobs", async (params: Params) => {
    const search: { what: string; where?: string; maxDaysOld?: number; employmentType?: EmploymentType; salaryMin?: number } = { what: str(params["what"]).slice(0, 100) };
    if (!search.what) return "Error: say what role or keywords to search for.";
    const where = str(params["where"]).slice(0, 100);
    const maxDaysOld = num(params["max_days_old"]);
    const employmentType = EMPLOYMENT_TYPES.find((type) => type === params["employment_type"]);
    const salaryMin = num(params["salary_min"]);
    if (where) search.where = where;
    if (maxDaysOld) search.maxDaysOld = maxDaysOld;
    if (employmentType) search.employmentType = employmentType;
    if (salaryMin) search.salaryMin = salaryMin;
    await navigate({ to: "/jobs", search });
    return `Searching Jobs for "${search.what}"${search.where ? ` in ${search.where}` : ""}. Results are loading on screen, ranked newest first.`;
  });

  useConversationClientTool("list_resumes", async () => {
    try {
      const { data } = await api.listResumes(1, 10, "");
      if (!data.length) return "The user has no resumes yet.";
      return JSON.stringify(
        data.map((item) => ({ id: String(item.id), name: item.name, file_name: item.file_name, rating_out_of_10: item.resume_rating, uploaded: item.uploaded_at.slice(0, 10) })),
      );
    } catch (caught) {
      return report(caught, "could not load resumes.");
    }
  });

  useConversationClientTool("get_application_summary", async () => {
    try {
      const { data } = await api.listApplications();
      if (!data.length) return "The user is not tracking any applications yet.";
      const counts = Object.fromEntries(APPLICATION_STATUSES.map((status) => [status, data.filter((item) => item.status === status).length]));
      const recent = data.slice(0, 5).map((item) => ({ company: item.company, role: item.role_title, status: item.status }));
      return JSON.stringify({ total: data.length, by_status: counts, most_recent: recent });
    } catch (caught) {
      return report(caught, "could not load applications.");
    }
  });

  const start = async () => {
    if (starting || status === "connecting" || active) return;
    intro.dismiss();
    setStarting(true);
    setLines([]);
    try {
      // Ask for the mic first, so a refusal doesn't use up a voice action.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      setStarting(false);
      toast.error("Microphone access was blocked. Allow it in your browser's site settings to use the voice navigator.", { id: "voice-navigator" });
      return;
    }
    try {
      const { conversationToken } = await api.startVoiceAgentSession();
      conversation.startSession({ conversationToken, dynamicVariables: { user_name: firstName, current_page: pageName(pathname) } });
    } catch (caught) {
      setStarting(false);
      if (isUnauthorized(caught)) handleUnauthorized();
      else toast.error(caught instanceof Error ? caught.message : "Could not start the voice navigator.", { id: "voice-navigator" });
    }
  };

  useEffect(() => {
    if (status === "connected" || status === "error") setStarting(false);
  }, [status]);

  const connecting = starting || status === "connecting";

  return (
    // Bottom right, out of the way of content that starts on the left. On phones it sits above
    // the chat input bar. Toasts are offset upward in __root.tsx so they never cover it.
    // The resume chat has its Send button at the bottom right, so sit higher there.
    <div className={`fixed right-4 z-50 flex flex-col items-end gap-2 sm:right-6 ${pathname.endsWith("/chat") ? "bottom-28" : "bottom-24 sm:bottom-6"}`}>
      {active && (
        <div className="w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-popover/95 p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl" role="status" aria-live="polite">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span className={`size-2 rounded-full ${isSpeaking ? "bg-brass pulse-dot" : isMuted ? "bg-muted-foreground" : "bg-emerald-400 pulse-dot"}`} />
            {isSpeaking ? "Speaking…" : isMuted ? "Muted" : "Listening…"}
            <span className="ml-auto">Voice navigator</span>
          </div>
          <div className="mt-3 space-y-1.5 text-sm">
            {lines.length ? (
              lines.map((line) => (
                <p key={line.id} className={line.role === "user" ? "text-foreground/70" : "text-foreground"}>
                  <span className="mr-1.5 text-xs text-muted-foreground">{line.role === "user" ? "You" : "Navigator"}</span>
                  {line.text}
                </p>
              ))
            ) : (
              <p className="text-muted-foreground">Try “find React jobs in Bangalore from this week” or “open the ATS check for my latest resume”.</p>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setMuted(!isMuted)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs text-foreground/80 hover:bg-white/[0.08]"
              aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
            >
              {isMuted ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
              {isMuted ? "Unmute" : "Mute"}
            </button>
            <button
              type="button"
              onClick={() => conversation.endSession()}
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-destructive px-3 text-xs font-medium text-white hover:bg-destructive/90"
            >
              <PhoneOff className="size-3.5" />
              End
            </button>
          </div>
        </div>
      )}
      {!active && intro.show && !connecting && (
        <div className="relative w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-brass/30 bg-popover/95 p-4 text-sm shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl" role="dialog" aria-label="Introducing the voice navigator">
          <button type="button" onClick={intro.dismiss} className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" aria-label="Close">
            <X className="size-3.5" />
          </button>
          <div className="flex items-center gap-2 font-medium">
            <span className="rounded-full bg-brass/15 px-2 py-0.5 text-[11px] font-semibold text-brass">New</span>
            Voice navigator
          </div>
          <p className="mt-1.5 text-muted-foreground">Talk to Shortlist instead of clicking around. Try “find React jobs in Bangalore from this week”.</p>
          <button type="button" onClick={() => void start()} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-brass px-3 text-xs font-semibold text-primary-foreground hover:bg-brass-lt">
            <Mic className="size-3.5" />
            Try it
          </button>
          {/* Points at the button below. */}
          <span className="absolute -bottom-1.5 right-5 size-3 rotate-45 border-b border-r border-brass/30 bg-popover" aria-hidden="true" />
        </div>
      )}
      {!active && (
        <button
          type="button"
          onClick={() => void start()}
          disabled={connecting}
          className="group inline-flex h-12 items-center rounded-full border border-brass/40 bg-popover/90 pl-3.5 pr-3.5 text-sm font-medium text-foreground shadow-[0_12px_40px_-12px_var(--color-brass)] backdrop-blur-xl transition-all hover:border-brass/70 focus-visible:border-brass/70 disabled:opacity-70"
          aria-label={connecting ? "Connecting the voice navigator" : "Start the voice navigator"}
          title="Voice navigator: open pages, search jobs, find a resume"
        >
          {connecting ? <Loader2 className="size-5 animate-spin text-brass" /> : <AudioLines className="size-5 text-brass" />}
          {/* The name slides out on hover or keyboard focus, and stays out while connecting. */}
          <span className={`overflow-hidden whitespace-nowrap transition-all duration-200 ${connecting ? "ml-2 max-w-40" : "max-w-0 group-hover:ml-2 group-hover:max-w-40 group-focus-visible:ml-2 group-focus-visible:max-w-40"}`}>
            {connecting ? "Connecting…" : "Voice navigator"}
          </span>
        </button>
      )}
    </div>
  );
}

export default function VoiceNavigatorPanel({ firstName }: { firstName: string }) {
  return (
    <ConversationProvider>
      <NavigatorPanel firstName={firstName} />
    </ConversationProvider>
  );
}
