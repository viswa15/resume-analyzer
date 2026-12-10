import { createFileRoute } from "@tanstack/react-router";
import { HomeGate } from "../components/resume-app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Shortlist | Resume Analyzer & Job Search" },
      { name: "description", content: "Upload a resume and get a structured, actionable breakdown." },
      { property: "og:title", content: "Shortlist | Resume Analyzer & Job Search" },
      { property: "og:description", content: "Upload a resume and get a structured, actionable breakdown." },
    ],
  }),
  component: HomeGate,
});
