import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLayout, ErrorNote, LoadingState, PageHeader, panel } from "./resume-app";
import { useAuth } from "../lib/auth";
import { ChevronRight, RefreshCw, Star } from "lucide-react";
import { api, type AdminModel, type AdminStats, type AdminUserDetail } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./ui/sheet";

// Same chart system as Insights: one brass series, recessive chrome.
const SERIES = "var(--color-brass)";
const GRID = "var(--border)";
const TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

const FEATURE_LABELS: Record<string, string> = {
  analysis: "Resume analysis",
  chat: "Assistant chat",
  jdMatch: "JD match",
  tailor: "Tailoring",
  coverLetter: "Cover letter",
  rewrite: "Bullet rewrite",
  search: "Search by content",
  voiceTranscribe: "Voice: transcribe",
  voiceSpeak: "Voice: read aloud",
  voiceAgent: "Voice navigator session",
};
const featureLabel = (feature: string) => FEATURE_LABELS[feature] ?? feature;

const STATUS_LABELS: Record<number, string> = {
  400: "Bad request",
  401: "Signed out",
  403: "Not allowed",
  404: "Not found",
  413: "File too large",
  500: "Server error",
  502: "Provider error",
  503: "AI unavailable",
  504: "Timed out",
};
const statusLabel = (status: number | null) => (status == null ? "Failed" : `${status} ${STATUS_LABELS[status] ?? ""}`.trim());

const SOURCE_LABELS: Record<string, string> = { menu: "Menu", prompt: "In-app prompt", email: "Email" };

const REFRESH_KEY = "shortlist_admin_refresh_ms";
const REFRESH_OPTIONS = [
  { label: "Off", ms: 0 },
  { label: "Every minute", ms: 60_000 },
  { label: "Every 5 minutes", ms: 300_000 },
  { label: "Every 15 minutes", ms: 900_000 },
];
const DEFAULT_REFRESH_MS = 300_000;

const shortDay = (day: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const dateTime = (iso: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "Never");
const clockTime = (iso: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
const seconds = (ms: number | null) => (ms == null ? "N/A" : `${(ms / 1000).toFixed(1)}s`);
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`size-3.5 ${n <= rating ? "fill-brass text-brass" : "text-muted-foreground/40"}`} />)}
    </span>
  );
}

function Tile({ label, value, hint, alert }: { label: string; value: number | string; hint?: string; alert?: boolean }) {
  return (
    <div className={`${panel} p-4`}>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={`mt-2 font-display text-3xl leading-none ${alert ? "text-destructive" : ""}`}>{value}</div>
      {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** "4 / 20", highlighted once a user has used 80% of the allowance. */
function Allowance({ used, limit, unlimited }: { used: number; limit: number; unlimited?: boolean }) {
  if (unlimited) return <span className="tabular-nums">{used} <span className="text-xs text-muted-foreground">/ no limit</span></span>;
  const tone = used >= limit ? "text-destructive" : used >= limit * 0.8 ? "text-amber-400" : "";
  return <span className={`tabular-nums ${tone}`}>{used} <span className="text-xs text-muted-foreground">/ {limit}</span></span>;
}

function SectionTitle({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-display text-lg">{title}</h2>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  );
}

function DayTip({ active, payload, unit }: { active?: boolean; payload?: { value?: number; payload?: { day: string } }[]; unit: string }) {
  const point = payload?.[0];
  if (!active || !point?.payload) return null;
  return (
    <div className="rounded-lg border border-border/70 bg-raise px-3 py-2 text-xs shadow-lg">
      <div className="text-base font-medium text-foreground">{point.value} {unit}</div>
      <div className="text-muted-foreground">{shortDay(point.payload.day)} (UTC)</div>
    </div>
  );
}

function DailyBars({ title, data, unit }: { title: string; data: { day: string; value: number }[]; unit: string }) {
  const total = data.reduce((sum, point) => sum + point.value, 0);
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title={title} note={`${total} in 30 days`} />
      <div role="img" aria-label={`${title}: ${total} in the last 30 days`} className="mt-4 h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="day" tickFormatter={shortDay} tick={TICK} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={28} />
            <YAxis allowDecimals={false} tick={TICK} tickLine={false} axisLine={false} width={28} />
            <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={<DayTip unit={unit} />} />
            <Bar dataKey="value" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function RefreshBar({ generatedAt, refreshMs, onRefreshMs, onRefresh, loading, error }: { generatedAt: string | null; refreshMs: number; onRefreshMs: (ms: number) => void; onRefresh: () => void; loading: boolean; error: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2 text-muted-foreground">
        Auto-refresh
        <select
          value={refreshMs}
          onChange={(event) => onRefreshMs(Number(event.target.value))}
          className="rounded-lg border border-white/10 bg-panel px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-brass/40"
        >
          {REFRESH_OPTIONS.map((option) => <option key={option.ms} value={option.ms}>{option.label}</option>)}
        </select>
      </label>
      <button type="button" onClick={onRefresh} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 transition-colors hover:bg-white/[0.05] disabled:opacity-60">
        <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh now
      </button>
      {generatedAt && <span className="text-xs text-muted-foreground">Updated {clockTime(generatedAt)}{refreshMs ? "" : " · auto-refresh off"}</span>}
      {error && generatedAt && <span className="text-xs text-destructive">Couldn't refresh: {error}</span>}
    </div>
  );
}

function FailuresPanel({ failures, onOpenUser }: { failures: AdminStats["failures"]; onOpenUser: (id: number) => void }) {
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title="Recent failures" note="Last 50 in 30 days. Requests refused by the daily limit are not listed." />
      {failures.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No failed requests in the last 30 days.</p>
      ) : (
        <ul className="mt-3 max-h-[420px] divide-y divide-white/[0.06] overflow-y-auto pr-1">
          {failures.map((failure) => (
            <li key={failure.id} className="py-3 first:pt-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="rounded-md bg-destructive/15 px-1.5 py-0.5 font-medium text-destructive">{statusLabel(failure.status)}</span>
                <span className="text-foreground/90">{featureLabel(failure.feature)}</span>
                {failure.userId ? (
                  <button type="button" onClick={() => onOpenUser(failure.userId!)} className="underline-offset-2 hover:text-foreground hover:underline">{failure.name || failure.email}</button>
                ) : (
                  <span>Deleted account</span>
                )}
                {failure.durationMs != null && <span>after {seconds(failure.durationMs)}</span>}
                <span className="ml-auto whitespace-nowrap">{dateTime(failure.createdAt)}</span>
              </div>
              <p className={`mt-1.5 break-words font-mono text-xs ${failure.error ? "text-foreground/80" : "italic text-muted-foreground"}`}>
                {failure.error || "No reason recorded (this failure is from before reasons were saved)."}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function modelState(model: AdminModel) {
  if (!model.configured) return { text: "No longer configured", tone: "text-muted-foreground" };
  if (model.dailyQuotaExhaustedUntil) return { text: `Daily quota used up, resting until ${dateTime(model.dailyQuotaExhaustedUntil)}`, tone: "text-destructive" };
  if (model.overloadedUntil) return { text: `Slow or overloaded, tried last until ${dateTime(model.overloadedUntil)}`, tone: "text-amber-400" };
  if (model.rpmLimit && model.usedThisMinute >= model.rpmLimit) return { text: "At its per-minute limit", tone: "text-amber-400" };
  return { text: "Ready", tone: "text-emerald-400" };
}

function ModelsPanel({ models, fallback }: { models: AdminStats["models"]; fallback: AdminStats["fallback"] }) {
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title="AI models and limits" note="Tried top to bottom; the next model steps in when one fails or is busy." />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white/[0.03] p-3 text-sm">
          <div className="text-xs text-muted-foreground">Today</div>
          <div className="mt-1"><span className="font-medium tabular-nums">{fallback.answeredToday}</span> answers, <span className="font-medium tabular-nums">{fallback.byBackupToday}</span> from a backup model ({percent(fallback.byBackupToday, fallback.answeredToday)}), <span className="font-medium tabular-nums">{fallback.byGroqToday}</span> from Groq</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3 text-sm">
          <div className="text-xs text-muted-foreground">Last 30 days</div>
          <div className="mt-1"><span className="font-medium tabular-nums">{fallback.answered30d}</span> answers, <span className="font-medium tabular-nums">{fallback.byBackup30d}</span> from a backup model ({percent(fallback.byBackup30d, fallback.answered30d)}), <span className="font-medium tabular-nums">{fallback.byGroq30d}</span> from Groq</div>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Model</th>
              <th className="py-2 pr-3 text-right font-medium">Calls today</th>
              <th className="py-2 pr-3 text-right font-medium">Failed today</th>
              <th className="py-2 pr-3 text-right font-medium">Rate-limited today</th>
              <th className="py-2 pr-3 text-right font-medium">Answers (30d)</th>
              <th className="py-2 pr-3 text-right font-medium">Failed (30d)</th>
              <th className="py-2 pr-3 text-right font-medium">Avg time</th>
              <th className="py-2 pr-3 text-right font-medium">This minute</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {models.map((model) => {
              const state = modelState(model);
              return (
                <tr key={model.name} className={model.configured ? "" : "opacity-60"}>
                  <td className="max-w-[240px] py-2 pr-3">
                    <div className="truncate font-mono text-xs">{model.name}</div>
                    <div className="text-xs text-muted-foreground">{model.provider === "groq" ? "Groq" : "Gemini"}{model.position != null ? ` · ${model.position === 0 ? "first choice" : `backup ${model.position}`}` : ""}</div>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{model.callsToday}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${model.failedToday ? "text-destructive" : ""}`}>{model.failedToday}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${model.rateLimitedToday ? "text-amber-400" : ""}`}>{model.rateLimitedToday}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{model.ok30d}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{model.failed30d}{model.timeouts30d ? <span className="text-xs text-muted-foreground"> ({model.timeouts30d} timeouts)</span> : null}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{seconds(model.avgMs)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{model.rpmLimit ? `${model.usedThisMinute} / ${model.rpmLimit}` : "N/A"}</td>
                  <td className={`py-2 text-xs ${state.tone}`}>{state.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Counts include retries, so one answer can be several calls. "This minute" and "Status" describe the running server since it last started (Render restarts it after it sleeps). Gemini and Groq don't report how much of your account quota is left, so watch the failed and rate-limited columns: they rise as you get close.
      </p>
    </section>
  );
}

function FeaturesPanel({ features }: { features: AdminStats["features"] }) {
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title="Features, last 30 days" />
      {features.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No requests recorded yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-2 pr-3 font-medium">Feature</th><th className="py-2 pr-3 text-right font-medium">Succeeded</th><th className="py-2 pr-3 text-right font-medium">Failed</th><th className="py-2 pr-3 text-right font-medium">Limit hits</th><th className="py-2 text-right font-medium">Avg time</th></tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {features.map((row) => (
                <tr key={row.feature}>
                  <td className="py-2 pr-3">{featureLabel(row.feature)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.ok}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${row.failed ? "text-destructive" : ""}`}>{row.failed}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.limitHits}</td>
                  <td className="py-2 text-right tabular-nums">{seconds(row.avgMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function VoicePanel({ voice, dailyVoiceLimit }: { voice: AdminStats["voice"]; dailyVoiceLimit: number }) {
  const on = (enabled: boolean) => <span className={enabled ? "text-emerald-400" : "text-muted-foreground"}>{enabled ? "On" : "Off"}</span>;
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title="Voice (ElevenLabs)" note={`Limit ${dailyVoiceLimit} voice actions per user per day`} />
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>Voice chat: {on(voice.enabled)}</span>
        <span>Voice navigator: {on(voice.navigatorEnabled)}</span>
      </div>
      {voice.features.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No voice use in the last 30 days.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th className="py-2 pr-3 font-medium">Action</th><th className="py-2 pr-3 text-right font-medium">Today</th><th className="py-2 pr-3 text-right font-medium">30 days</th><th className="py-2 pr-3 text-right font-medium">Failed</th><th className="py-2 text-right font-medium">Limit hits</th></tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {voice.features.map((row) => (
              <tr key={row.feature}>
                <td className="py-2 pr-3">{featureLabel(row.feature).replace(/^Voice: /, "")}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{row.okToday}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{row.ok30d}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${row.failed30d ? "text-destructive" : ""}`}>{row.failed30d}</td>
                <td className="py-2 text-right tabular-nums">{row.limitHits30d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Each spoken question uses two voice actions (transcribe, then read aloud) plus one AI action. Remaining ElevenLabs credits are shown in your ElevenLabs account.</p>
    </section>
  );
}

function FeedbackPanel({ feedback }: { feedback: AdminStats["feedback"] }) {
  const most = Math.max(1, ...feedback.distribution);
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title={`Feedback (${feedback.count})`} note={`${feedback.withComment} with a comment · ${feedback.emailsSent} reminder emails sent`} />
      {feedback.count === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No feedback yet. It arrives from the account menu, the in-app prompt after a user's third AI action, and the reminder email an hour after sign-up.</p>
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-4xl tabular-nums">{feedback.average?.toFixed(1) ?? "N/A"}</span>
              <span className="text-sm text-muted-foreground">out of 5</span>
            </div>
            <div className="mt-3 space-y-1.5">
              {[5, 4, 3, 2, 1].map((rating) => {
                const count = feedback.distribution[rating - 1] ?? 0;
                return (
                  <div key={rating} className="flex items-center gap-2 text-xs">
                    <span className="w-3 tabular-nums text-muted-foreground">{rating}</span>
                    <Star className="size-3 fill-brass text-brass" />
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-brass" style={{ width: `${(count / most) * 100}%` }} /></div>
                    <span className="w-6 text-right tabular-nums text-muted-foreground">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <ul className="max-h-[420px] divide-y divide-white/[0.06] overflow-y-auto pr-1">
            {feedback.recent.map((entry) => (
              <li key={entry.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <Stars rating={entry.rating} />
                  <span className="text-foreground/90">{entry.name || entry.email || "Deleted account"}</span>
                  {entry.name && entry.email && <span>{entry.email}</span>}
                  <span>{SOURCE_LABELS[entry.source] ?? entry.source}{entry.page ? ` · ${entry.page}` : ""}</span>
                  <span className="ml-auto whitespace-nowrap">{dateTime(entry.createdAt)}</span>
                </div>
                {entry.comment ? <p className="mt-1.5 whitespace-pre-wrap text-sm">{entry.comment}</p> : <p className="mt-1 text-xs italic text-muted-foreground">No comment</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function AccountsPanel({ stats, onOpenUser }: { stats: AdminStats; onOpenUser: (id: number) => void }) {
  return (
    <section className={`${panel} p-5`}>
      <SectionTitle title={`Accounts (${stats.users.length})`} note="Click an account for details. Today's usage turns amber at 80% of the limit." />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Account</th>
              <th className="py-2 pr-3 font-medium">Signs in with</th>
              <th className="py-2 pr-3 text-right font-medium">Resumes</th>
              <th className="py-2 pr-3 text-right font-medium">Applications</th>
              <th className="py-2 pr-3 text-right font-medium">AI today</th>
              <th className="py-2 pr-3 text-right font-medium">Voice today</th>
              <th className="py-2 pr-3 text-right font-medium">Failures (30d)</th>
              <th className="py-2 pr-3 font-medium">Joined</th>
              <th className="py-2 pr-3 font-medium">Last active</th>
              <th className="py-2"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {stats.users.map((row) => (
              <tr key={row.id} onClick={() => onOpenUser(row.id)} className="cursor-pointer transition-colors hover:bg-white/[0.03]">
                <td className="max-w-[220px] py-2 pr-3">
                  <button type="button" onClick={(event) => { event.stopPropagation(); onOpenUser(row.id); }} className="block max-w-full truncate text-left hover:underline">{row.name || "No name"}</button>
                  <div className="truncate text-xs text-muted-foreground">{row.email}{row.isAdmin ? " · admin" : ""}</div>
                </td>
                <td className="py-2 pr-3 text-muted-foreground">{[row.hasPassword && "Password", row.hasGoogle && "Google"].filter(Boolean).join(", ") || "Email code"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{row.resumes}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{row.applications}</td>
                <td className="py-2 pr-3 text-right"><Allowance used={row.aiToday} limit={stats.dailyAiLimit} unlimited={row.isAdmin} /></td>
                <td className="py-2 pr-3 text-right"><Allowance used={row.voiceToday} limit={stats.dailyVoiceLimit} unlimited={row.isAdmin} /></td>
                <td className={`py-2 pr-3 text-right tabular-nums ${row.failures30d ? "text-destructive" : ""}`}>{row.failures30d}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{dateTime(row.createdAt)}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{dateTime(row.lastActiveAt)}</td>
                <td className="py-2 text-muted-foreground"><ChevronRight className="size-4" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DetailBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-white/[0.06] pt-4">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      <div className="mt-2 text-sm">{children}</div>
    </div>
  );
}

function UserDetailBody({ detail }: { detail: AdminUserDetail }) {
  const { user, usage } = detail;
  const applicationTotal = detail.applications.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <span className="text-muted-foreground">Joined</span><span>{dateTime(user.createdAt)}</span>
        <span className="text-muted-foreground">Last active</span><span>{dateTime(user.lastActiveAt)}</span>
        <span className="text-muted-foreground">Signs in with</span><span>{[user.hasPassword && "Password", user.hasGoogle && "Google"].filter(Boolean).join(", ") || "Email code"}</span>
        <span className="text-muted-foreground">Feedback email</span>
        <span>{user.feedbackOptOut ? "Opted out" : user.feedbackEmailSentAt ? `Sent ${dateTime(user.feedbackEmailSentAt)}` : "Not sent"}</span>
      </div>

      <DetailBlock title="Today">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span>AI: <Allowance used={usage.aiToday} limit={usage.dailyAiLimit} unlimited={user.isAdmin} /></span>
          <span>Voice: <Allowance used={usage.voiceToday} limit={usage.dailyVoiceLimit} unlimited={user.isAdmin} /></span>
        </div>
      </DetailBlock>

      <DetailBlock title={`Resumes (${detail.resumes.length})`}>
        {detail.resumes.length === 0 ? <p className="text-muted-foreground">None uploaded.</p> : (
          <ul className="space-y-1.5">
            {detail.resumes.map((resume) => (
              <li key={resume.id} className="flex flex-wrap items-baseline gap-x-3">
                <span className="truncate">{resume.fileName}</span>
                <span className="text-xs text-muted-foreground">{dateTime(resume.uploadedAt)} · {resume.chatMessages} chat messages · {resume.jdMatches} JD matches</span>
              </li>
            ))}
          </ul>
        )}
      </DetailBlock>

      <DetailBlock title="Job search">
        <p>
          {applicationTotal} applications{applicationTotal ? ` (${detail.applications.map((row) => `${row.count} ${row.status}`).join(", ")})` : ""} · {detail.savedSearches.total} saved searches, {detail.savedSearches.withAlerts} with alerts
        </p>
      </DetailBlock>

      <DetailBlock title="Features used (all time)">
        {detail.features.length === 0 ? <p className="text-muted-foreground">No AI or voice features used yet.</p> : (
          <table className="w-full">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1 pr-2 font-medium">Feature</th><th className="py-1 pr-2 text-right font-medium">OK</th><th className="py-1 pr-2 text-right font-medium">Failed</th><th className="py-1 pr-2 text-right font-medium">Limit hits</th><th className="py-1 font-medium">Last used</th></tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {detail.features.map((row) => (
                <tr key={row.feature}>
                  <td className="py-1 pr-2">{featureLabel(row.feature)}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{row.ok}</td>
                  <td className={`py-1 pr-2 text-right tabular-nums ${row.failed ? "text-destructive" : ""}`}>{row.failed}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{row.limitHits}</td>
                  <td className="whitespace-nowrap py-1 text-xs text-muted-foreground">{dateTime(row.lastUsedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DetailBlock>

      <DetailBlock title="Recent activity (last 50)">
        {detail.activity.length === 0 ? <p className="text-muted-foreground">Nothing yet.</p> : (
          <ul className="divide-y divide-white/[0.06]">
            {detail.activity.map((event) => (
              <li key={event.id} className="py-1.5">
                <div className="flex flex-wrap items-center gap-x-3 text-xs">
                  <span className={`size-1.5 rounded-full ${event.ok ? "bg-emerald-400" : event.status === 429 ? "bg-amber-400" : "bg-destructive"}`} aria-hidden />
                  <span className="text-foreground/90">{featureLabel(event.feature)}</span>
                  <span className="text-muted-foreground">{event.ok ? "OK" : event.status === 429 ? "Daily limit" : statusLabel(event.status)}</span>
                  {event.durationMs != null && <span className="text-muted-foreground">{seconds(event.durationMs)}</span>}
                  <span className="ml-auto whitespace-nowrap text-muted-foreground">{dateTime(event.createdAt)}</span>
                </div>
                {event.error && <p className="mt-1 break-words pl-4 font-mono text-xs text-destructive/90">{event.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </DetailBlock>

      <DetailBlock title={`Feedback (${detail.feedback.length})`}>
        {detail.feedback.length === 0 ? <p className="text-muted-foreground">None given.</p> : (
          <ul className="space-y-2">
            {detail.feedback.map((entry) => (
              <li key={entry.id}>
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><Stars rating={entry.rating} />{SOURCE_LABELS[entry.source] ?? entry.source} · {dateTime(entry.createdAt)}</div>
                {entry.comment && <p className="mt-1 whitespace-pre-wrap">{entry.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </DetailBlock>
    </div>
  );
}

function UserDetailSheet({ userId, onClose }: { userId: number | null; onClose: () => void }) {
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const load = useApiAction(api.adminUser, { silentError: true });

  useEffect(() => {
    setDetail(null);
    if (userId != null) load.run(userId).then(setDetail).catch(() => {});
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet open={userId != null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="pr-8">
          <SheetTitle className="truncate">{detail?.user.name || detail?.user.email || "Account"}</SheetTitle>
          <SheetDescription className="truncate">{detail ? `${detail.user.email}${detail.user.isAdmin ? " · admin" : ""}` : "Loading account details"}</SheetDescription>
        </SheetHeader>
        <div className="mt-5">
          {detail ? <UserDetailBody detail={detail} /> : load.error ? <ErrorNote message={load.error} /> : <LoadingState label="Loading account…" />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function readRefreshMs() {
  if (typeof window === "undefined") return DEFAULT_REFRESH_MS;
  const stored = Number(window.localStorage.getItem(REFRESH_KEY));
  return REFRESH_OPTIONS.some((option) => option.ms === stored) && window.localStorage.getItem(REFRESH_KEY) !== null ? stored : DEFAULT_REFRESH_MS;
}

export function AdminPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [refreshMs, setRefreshMs] = useState(readRefreshMs);
  const [openUserId, setOpenUserId] = useState<number | null>(null);
  const load = useApiAction(api.adminStats, { silentError: true });
  const loadingRef = useRef(false);

  const refresh = useCallback(() => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    load
      .run()
      .then(setStats)
      .catch(() => {})
      .finally(() => { loadingRef.current = false; });
  }, [load.run]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user?.isAdmin) refresh();
  }, [user?.isAdmin, refresh]);

  // Refresh on a timer, but only while the tab is visible; catch up when it becomes visible again.
  useEffect(() => {
    if (!user?.isAdmin || !refreshMs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, refreshMs);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const generated = stats ? new Date(stats.generatedAt).getTime() : 0;
      if (Date.now() - generated >= refreshMs) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.isAdmin, refreshMs, refresh, stats]);

  const changeRefreshMs = (ms: number) => {
    setRefreshMs(ms);
    window.localStorage.setItem(REFRESH_KEY, String(ms));
  };

  if (user && !user.isAdmin) {
    return <AppLayout><PageHeader eyebrow="Admin" title="Not available" description="This page is only for the site owner." /></AppLayout>;
  }

  return (
    <AppLayout>
      <PageHeader eyebrow="Admin" title="Site overview" description="Accounts, activity, failures and AI usage across Shortlist. Days are in UTC." />
      <div className="mt-6 space-y-4">
        <RefreshBar generatedAt={stats?.generatedAt ?? null} refreshMs={refreshMs} onRefreshMs={changeRefreshMs} onRefresh={refresh} loading={load.loading} error={load.error} />
        {!stats ? (
          load.error ? <ErrorNote message={load.error} /> : <LoadingState label="Loading site numbers…" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              <Tile label="Accounts" value={stats.totals.users} />
              <Tile label="Active in 7 days" value={stats.totals.activeUsers7d} hint="Used an AI or voice feature" />
              <Tile label="AI actions today" value={stats.totals.aiActionsToday} hint={`Limit ${stats.dailyAiLimit} per user`} />
              <Tile label="Voice actions today" value={stats.totals.voiceActionsToday} hint={`Limit ${stats.dailyVoiceLimit} per user`} />
              <Tile label="Failures today" value={stats.totals.failuresToday} alert={stats.totals.failuresToday > 0} hint="See Recent failures below" />
              <Tile label="Resumes" value={stats.totals.resumes} />
              <Tile label="Applications" value={stats.totals.applications} />
              <Tile label="Chat messages" value={stats.totals.chatMessages} />
              <Tile label="Saved searches" value={stats.totals.savedSearches} />
              <Tile label="Limit hits (30 days)" value={stats.aiPerDay.reduce((sum, day) => sum + day.limitHits, 0)} hint="Requests refused by a daily limit" />
            </div>
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
              <DailyBars title="Sign-ups" unit="sign-ups" data={stats.signupsPerDay.map((d) => ({ day: d.day, value: d.count }))} />
              <DailyBars title="Resume uploads" unit="uploads" data={stats.uploadsPerDay.map((d) => ({ day: d.day, value: d.count }))} />
              <DailyBars title="Successful AI actions" unit="AI actions" data={stats.aiPerDay.map((d) => ({ day: d.day, value: d.ok }))} />
              <DailyBars title="Voice actions" unit="voice actions" data={stats.voicePerDay.map((d) => ({ day: d.day, value: d.count }))} />
            </div>

            <FailuresPanel failures={stats.failures} onOpenUser={setOpenUserId} />
            <ModelsPanel models={stats.models} fallback={stats.fallback} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <FeaturesPanel features={stats.features} />
              <VoicePanel voice={stats.voice} dailyVoiceLimit={stats.dailyVoiceLimit} />
            </div>
            <FeedbackPanel feedback={stats.feedback} />
            <AccountsPanel stats={stats} onOpenUser={setOpenUserId} />
          </>
        )}
      </div>
      <UserDetailSheet userId={openUserId} onClose={() => setOpenUserId(null)} />
    </AppLayout>
  );
}
