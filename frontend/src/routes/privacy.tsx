import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "../components/privacy-page";

const description = "What Shortlist collects, why, who processes it, and how to delete it.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy policy — Shortlist" },
      { name: "description", content: description },
      { property: "og:title", content: "Privacy policy — Shortlist" },
      { property: "og:description", content: description },
    ],
  }),
  component: PrivacyPage,
});
