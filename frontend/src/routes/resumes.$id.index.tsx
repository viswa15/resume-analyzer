import { createFileRoute } from "@tanstack/react-router";
import { ResumeDetailPage } from "../components/resume-app";
export const Route = createFileRoute("/resumes/$id/")({ head: () => ({ meta: [{ title: "Resume dossier | Shortlist" }, { name: "description", content: "Review the full structured analysis for a resume." }, { property: "og:title", content: "Resume dossier | Shortlist" }, { property: "og:description", content: "Review the full structured analysis for a resume." }] }), component: ResumeDetailPage });
