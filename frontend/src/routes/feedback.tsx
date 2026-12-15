import { createFileRoute } from "@tanstack/react-router";
import { FeedbackPage } from "../components/feedback-page";

// ?token=&rating= come from the reminder email's one-tap star links.
function validateFeedbackSearch(search: Record<string, unknown>): { token?: string; rating?: number } {
  const result: { token?: string; rating?: number } = {};
  const token = search["token"];
  const rating = Number(search["rating"]);
  if (typeof token === "string" && /^[a-f0-9]{48}$/.test(token)) result.token = token;
  if (Number.isInteger(rating) && rating >= 1 && rating <= 5) result.rating = rating;
  return result;
}

export const Route = createFileRoute("/feedback")({
  validateSearch: validateFeedbackSearch,
  head: () => ({ meta: [{ title: "Feedback | Shortlist" }, { name: "description", content: "Tell us how Shortlist is working for you." }, { name: "robots", content: "noindex" }] }),
  component: FeedbackPage,
});
