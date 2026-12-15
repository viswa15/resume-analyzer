import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLayout, ErrorNote, LoadingState, PageHeader, panel } from "./resume-app";
import { useAuth } from "../lib/auth";
import { Star } from "lucide-react";
import { api, type AdminStats } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";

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

const SOURCE_LABELS: Record<string, string> = { menu: "Menu", prompt: "In-app prompt", email: "Email" };

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`size-3.5 ${n <= rating ? "fill-brass text-brass" : "text-muted-foreground/40"}`} />)}
    </span>
  );
}

function FeedbackPanel({ feedback }: { feedback: AdminStats["feedback"] }) {
  const most = Math.max(1, ...feedback.distribution);
  return (
    <section className={`${panel} p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg">Feedback ({feedback.count})</h2>
        <span className="text-xs text-muted-foreground">{feedback.withComment} with a comment · {feedback.emailsSent} reminder emails sent</span>
      </div>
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

const shortDay = (day: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const dateTime = (iso: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "Never");

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className={`${panel} p-4`}>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-2 font-display text-3xl leading-none">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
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
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg">{title}</h2>
        <span className="text-xs text-muted-foreground">{total} in 30 days</span>
      </div>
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

export function AdminPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const load = useApiAction(api.adminStats, { silentError: true });

  useEffect(() => {
    if (user?.isAdmin) load.run().then(setStats).catch(() => {});
  }, [user?.isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  if (user && !user.isAdmin) {
    return <AppLayout><PageHeader eyebrow="Admin" title="Not available" description="This page is only for the site owner." /></AppLayout>;
  }

  return (
    <AppLayout>
      <PageHeader eyebrow="Admin" title="Site overview" description="Accounts, activity and AI usage across Shortlist. Days are in UTC." />
      <div className="mt-6 space-y-4">
        {!stats ? (
          load.error ? <ErrorNote message={load.error} /> : <LoadingState label="Loading site numbers…" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile label="Accounts" value={stats.totals.users} />
              <Tile label="Active in 7 days" value={stats.totals.activeUsers7d} hint="Used an AI feature" />
              <Tile label="AI actions today" value={stats.totals.aiActionsToday} hint={`Limit ${stats.dailyAiLimit} per user`} />
              <Tile label="Resumes" value={stats.totals.resumes} />
              <Tile label="Applications" value={stats.totals.applications} />
              <Tile label="Chat messages" value={stats.totals.chatMessages} />
              <Tile label="Saved searches" value={stats.totals.savedSearches} />
              <Tile label="Limit hits (30 days)" value={stats.aiPerDay.reduce((sum, day) => sum + day.limitHits, 0)} hint="Requests refused by the daily limit" />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <DailyBars title="Sign-ups" unit="sign-ups" data={stats.signupsPerDay.map((d) => ({ day: d.day, value: d.count }))} />
              <DailyBars title="Resume uploads" unit="uploads" data={stats.uploadsPerDay.map((d) => ({ day: d.day, value: d.count }))} />
              <DailyBars title="Successful AI actions" unit="AI actions" data={stats.aiPerDay.map((d) => ({ day: d.day, value: d.ok }))} />
            </div>

            <FeedbackPanel feedback={stats.feedback} />

            <section className={`${panel} p-5`}>
              <h2 className="font-display text-lg">AI features, last 30 days</h2>
              {stats.features.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No AI requests recorded yet.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr><th className="py-2 pr-3 font-medium">Feature</th><th className="py-2 pr-3 text-right font-medium">Succeeded</th><th className="py-2 pr-3 text-right font-medium">Failed</th><th className="py-2 pr-3 text-right font-medium">Limit hits</th><th className="py-2 text-right font-medium">Avg time</th></tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {stats.features.map((row) => (
                        <tr key={row.feature}>
                          <td className="py-2 pr-3">{FEATURE_LABELS[row.feature] ?? row.feature}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{row.ok}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{row.failed}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{row.limitHits}</td>
                          <td className="py-2 text-right tabular-nums">{row.avgMs == null ? "N/A" : `${(row.avgMs / 1000).toFixed(1)}s`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-display text-lg">Accounts ({stats.users.length})</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr><th className="py-2 pr-3 font-medium">Account</th><th className="py-2 pr-3 font-medium">Signs in with</th><th className="py-2 pr-3 text-right font-medium">Resumes</th><th className="py-2 pr-3 text-right font-medium">Applications</th><th className="py-2 pr-3 text-right font-medium">AI today</th><th className="py-2 pr-3 font-medium">Joined</th><th className="py-2 font-medium">Last active</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {stats.users.map((row) => (
                      <tr key={row.id}>
                        <td className="max-w-[220px] py-2 pr-3"><div className="truncate">{row.name || "No name"}</div><div className="truncate text-xs text-muted-foreground">{row.email}</div></td>
                        <td className="py-2 pr-3 text-muted-foreground">{[row.hasPassword && "Password", row.hasGoogle && "Google"].filter(Boolean).join(", ") || "Email code"}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.resumes}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.applications}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.aiToday}</td>
                        <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{dateTime(row.createdAt)}</td>
                        <td className="whitespace-nowrap py-2 text-muted-foreground">{dateTime(row.lastActiveAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}
