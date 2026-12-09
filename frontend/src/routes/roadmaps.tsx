import { createFileRoute } from "@tanstack/react-router";
import { RoadmapsPage } from "../components/resume-app";
export const Route = createFileRoute("/roadmaps")({ head: () => ({ meta: [{ title: "Roadmaps — Shortlist" }, { name: "description", content: "Curated learning paths, matched against your resume." }, { property: "og:title", content: "Roadmaps — Shortlist" }, { property: "og:description", content: "Curated learning paths, matched against your resume." }] }), component: RoadmapsPage });
