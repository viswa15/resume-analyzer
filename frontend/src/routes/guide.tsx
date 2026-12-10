import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "../components/resume-app";
export const Route = createFileRoute("/guide")({ head: () => ({ meta: [{ title: "Guide | Shortlist" }, { name: "description", content: "How Shortlist's four AI features fit together." }, { property: "og:title", content: "Guide | Shortlist" }, { property: "og:description", content: "How Shortlist's four AI features fit together." }] }), component: GuidePage });
