import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "../components/settings-page";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings | Shortlist" }, { name: "description", content: "Your Shortlist profile, sign-in methods, AI usage and data." }, { name: "robots", content: "noindex" }] }),
  component: SettingsPage,
});
