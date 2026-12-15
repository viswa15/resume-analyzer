import { createFileRoute } from "@tanstack/react-router";
import { JobsPage } from "../components/resume-app";
import type { EmploymentType } from "../lib/resume-api";

// Optional filters in the URL, e.g. /jobs?what=react&where=Bangalore&maxDaysOld=7.
// The voice navigator opens searches this way, and the links can be shared.
export type JobsSearch = { what?: string; where?: string; maxDaysOld?: number; employmentType?: EmploymentType; salaryMin?: number };
const EMPLOYMENT_TYPES: EmploymentType[] = ["full_time", "part_time", "contract", "permanent"];

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 100) : undefined);
const positive = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined;
};

function validateJobsSearch(search: Record<string, unknown>): JobsSearch {
  const result: JobsSearch = {};
  const what = text(search["what"]);
  const where = text(search["where"]);
  const maxDaysOld = positive(search["maxDaysOld"]);
  const salaryMin = positive(search["salaryMin"]);
  const employmentType = EMPLOYMENT_TYPES.find((type) => type === search["employmentType"]);
  if (what) result.what = what;
  if (where) result.where = where;
  if (maxDaysOld) result.maxDaysOld = maxDaysOld;
  if (salaryMin) result.salaryMin = salaryMin;
  if (employmentType) result.employmentType = employmentType;
  return result;
}

export const Route = createFileRoute("/jobs")({ validateSearch: validateJobsSearch, head: () => ({ meta: [{ title: "Job matches | Shortlist" }, { name: "description", content: "Search live job postings for anyone, optionally ranked against one of your resumes." }, { property: "og:title", content: "Job matches | Shortlist" }, { property: "og:description", content: "Search live job postings for anyone, optionally ranked against one of your resumes." }] }), component: JobsPage });
