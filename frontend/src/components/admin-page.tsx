import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLayout, ErrorNote, LoadingState, PageHeader, panel } from "./resume-app";
import { useAuth } from "../lib/auth";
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
};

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
