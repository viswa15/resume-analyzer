import { useEffect, useState } from "react";
import { Bell, BellOff, BookmarkPlus, ExternalLink, Play, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { api, type EmploymentType, type NewSavedSearch, type SavedSearch } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";
import { panel, quietButton } from "./resume-app";

const EMPLOYMENT_LABELS: Record<EmploymentType, string> = { full_time: "Full-time", part_time: "Part-time", contract: "Contract", permanent: "Permanent" };

/** The filters a saved search applies, in the shape the Jobs page form uses. */
export type SavedSearchFilters = { what: string; where: string; maxDaysOld: string; employmentType: EmploymentType | ""; salaryMin: string; salaryMax: string };

const toFilters = (search: SavedSearch): SavedSearchFilters => ({
  what: search.what,
  where: search.location ?? "",
  maxDaysOld: search.max_days_old ? String(search.max_days_old) : "",
  employmentType: search.employment_type ?? "",
  salaryMin: search.salary_min ? String(search.salary_min) : "",
  salaryMax: search.salary_max ? String(search.salary_max) : "",
});

function describe(search: SavedSearch) {
  const parts = [
    search.location,
    search.max_days_old ? `last ${search.max_days_old} days` : null,
    search.employment_type ? EMPLOYMENT_LABELS[search.employment_type] : null,
    search.salary_min || search.salary_max ? `salary ${search.salary_min ?? "any"}–${search.salary_max ?? "any"}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Any location";
}

/**
 * Saved job searches on the Jobs page: save the current search, re-run a saved one, see the
 * postings that appeared since the last visit, and turn the daily alerts on or off.
 */
export function SavedSearchesPanel({ current, onApply }: { current: NewSavedSearch; onApply: (filters: SavedSearchFilters) => void }) {
  const [searches, setSearches] = useState<SavedSearch[] | null>(null);
  const [limit, setLimit] = useState(5);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const list = useApiAction(api.listSavedSearches);
  const create = useApiAction(api.createSavedSearch, { success: "Search saved. You'll get alerts for new postings." });

  useEffect(() => {
    list.run().then((result) => { setSearches(result.data); setLimit(result.limit); setEmailEnabled(result.emailEnabled); }).catch(() => setSearches([]));
  }, []);

  const replace = (updated: SavedSearch) => setSearches((items) => items?.map((item) => (item.id === updated.id ? updated : item)) ?? null);
  const canSave = current.what.trim().length >= 2;
  const full = (searches?.length ?? 0) >= limit;
  const save = async () => {
    try { const saved = await create.run(current); setSearches((items) => [saved, ...(items ?? [])]); } catch { /* the hook shows the error */ }
  };

  return (
    <section className={`${panel} mt-6 p-4 md:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg">Saved searches</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Checked daily for new postings. {emailEnabled ? "New matches are emailed to you and shown here." : "New matches show up here."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className={`${quietButton} h-9 rounded-full`}
          disabled={!canSave || full || create.loading}
          title={!canSave ? "Enter a role or keywords first" : full ? `You can save up to ${limit} searches` : undefined}
          onClick={() => void save()}
        >
          <BookmarkPlus />{create.loading ? "Saving…" : "Save this search"}
        </Button>
      </div>
      {searches === null ? (
        <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
      ) : searches.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {canSave ? "Save the search above to hear about new postings that match it." : "Type a role or keywords above, then save the search to get alerts."}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60">
          {searches.map((search) => (
            <SavedSearchRow
              key={search.id}
              search={search}
              onApply={() => onApply(toFilters(search))}
              onChanged={replace}
              onDeleted={() => setSearches((items) => items?.filter((item) => item.id !== search.id) ?? null)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SavedSearchRow({ search, onApply, onChanged, onDeleted }: { search: SavedSearch; onApply: () => void; onChanged: (search: SavedSearch) => void; onDeleted: () => void }) {
  const [showNew, setShowNew] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const toggle = useApiAction(api.updateSavedSearch, { success: (s) => (s.alerts_enabled ? "Alerts on" : "Alerts off") });
  const seen = useApiAction(api.markSavedSearchSeen);
  const del = useApiAction(api.deleteSavedSearch, { success: "Saved search deleted" });

  const setAlerts = async () => { try { onChanged(await toggle.run(search.id, { alertsEnabled: !search.alerts_enabled })); } catch { /* toast */ } };
  const markSeen = async () => { try { onChanged(await seen.run(search.id)); setShowNew(false); } catch { /* toast */ } };
  const remove = async () => {
    if (!confirming) return setConfirming(true);
    try { await del.run(search.id); onDeleted(); } catch { setConfirming(false); }
  };

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm">{search.name}</span>
            {search.new_count > 0 && (
              <button type="button" onClick={() => setShowNew((value) => !value)} className="rounded-full bg-brass/15 px-2 py-0.5 text-[11px] text-brass hover:bg-brass/25" aria-expanded={showNew}>
                {search.new_count} new
              </button>
            )}
          </div>
          <div className="truncate text-xs text-muted-foreground">{describe(search)}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" className={`${quietButton} h-8`} onClick={onApply} aria-label={`Run saved search ${search.name}`}><Play className="size-3.5" /><span className="hidden sm:inline">Run</span></Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={`size-8 ${search.alerts_enabled ? "border-brass/40 text-brass hover:bg-brass/10" : quietButton}`}
            onClick={() => void setAlerts()}
            disabled={toggle.loading}
            aria-label={search.alerts_enabled ? "Turn off alerts" : "Turn on alerts"}
            title={search.alerts_enabled ? "Alerts on. Click to turn off" : "Alerts off. Click to turn on"}
          >
            {search.alerts_enabled ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={`size-8 ${confirming ? "border-destructive text-destructive hover:bg-destructive/10" : quietButton}`}
            onClick={() => void remove()}
            onBlur={() => setConfirming(false)}
            disabled={del.loading}
            aria-label={confirming ? "Confirm delete saved search" : "Delete saved search"}
            title={confirming ? "Click again to confirm delete" : "Delete saved search"}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      {showNew && search.new_jobs.length > 0 && (
        <div className="mt-3 rounded-lg border border-border/60 bg-raise/40 p-3">
          <ul className="space-y-2">
            {search.new_jobs.map((job) => (
              <li key={job.id} className="text-sm">
                {job.url
                  ? <a href={job.url} target="_blank" rel="noreferrer" className="text-brass-lt hover:underline">{job.title}<ExternalLink className="ml-1 inline size-3" /></a>
                  : <span>{job.title}</span>}
                <div className="text-xs text-muted-foreground">{[job.company, job.location].filter(Boolean).join(" · ")}</div>
              </li>
            ))}
          </ul>
          {search.new_count > search.new_jobs.length && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {search.new_jobs.length}. Run the search to see everything.</p>}
          <Button type="button" variant="outline" size="sm" className={`${quietButton} mt-3 h-8`} onClick={() => void markSeen()} disabled={seen.loading}>Mark as seen</Button>
        </div>
      )}
    </li>
  );
}
