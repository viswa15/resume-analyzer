import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "../components/auth-page";

export const Route = createFileRoute("/forgot-password")({
  validateSearch: (search: Record<string, unknown>): { email?: string } =>
    typeof search["email"] === "string" ? { email: search["email"] } : {},
  head: () => ({ meta: [{ title: "Reset your password | Shortlist" }, { name: "description", content: "Set a new password for your Shortlist account with an emailed code." }] }),
  component: ForgotPasswordRoute,
});

function ForgotPasswordRoute() {
  const { email } = Route.useSearch();
  return <ForgotPasswordPage initialEmail={email ?? ""} />;
}
