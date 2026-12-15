import { useEffect, useRef, useState } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { AppLayout, ErrorNote, PageHeader, PublicPage, panel, quietButton } from "./resume-app";
import { FeedbackForm } from "./feedback";
import { api } from "../lib/resume-api";
import { isUnauthorized, useAuth } from "../lib/auth";

type FeedbackSearch = { token?: string; rating?: number };

function ThankYou({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-emerald-400" />
      <div>
        <h2 className="font-display text-xl">Thanks, that really helps.</h2>
        <p className="mt-1 text-sm text-muted-foreground">Every rating and comment is read and goes into what gets built next.</p>
        <Button asChild variant="outline" className={`mt-4 ${quietButton}`}>
          <Link to="/">{signedIn ? "Back to Shortlist" : "Open Shortlist"}</Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * Opened from a reminder email: /feedback?token=...&rating=4. No sign-in. The
 * tapped rating is saved as soon as the page opens, so one tap is enough; the
 * form then lets them change it or add a comment to the same entry.
 */
function EmailFeedback({ token, rating }: FeedbackSearch & { token: string }) {
  const tapped = rating && rating >= 1 && rating <= 5 ? rating : 0;
  const [savedId, setSavedId] = useState<number | null>(null);
  const [firstName, setFirstName] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedOnce = useRef(false);

  useEffect(() => {
    if (!tapped || savedOnce.current) return; // also guards React's double-run in development
    savedOnce.current = true;
    api.submitEmailFeedback({ token, rating: tapped })
      .then((saved) => { setSavedId(saved.id); setFirstName(saved.firstName); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not save your rating."));
  }, [token, tapped]);

  return (
    <PublicPage>
      <section className={`${panel} p-6 md:p-8`}>
        {done ? (
          <ThankYou signedIn={false} />
        ) : (
          <>
            <h1 className="font-display text-2xl">{firstName ? `Thanks, ${firstName}!` : "How is Shortlist working for you?"}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {savedId ? "Your rating is saved. Want to add a sentence about what to improve?" : "Pick a rating, and add a comment if you like."}
            </p>
            <ErrorNote message={error} />
            <div className="mt-5">
              <FeedbackForm
                initialRating={tapped}
                submitLabel={savedId ? "Add comment" : "Send feedback"}
                onSubmit={async (next, comment) => {
                  await api.submitEmailFeedback({ token, rating: next, ...(comment ? { comment } : {}), ...(savedId ? { id: savedId } : {}) });
                  setDone(true);
                }}
              />
            </div>
          </>
        )}
      </section>
    </PublicPage>
  );
}

/** Signed-in feedback, from the account menu. */
function SignedInFeedback() {
  const { handleUnauthorized } = useAuth();
  const [done, setDone] = useState(false);
  return (
    <AppLayout>
      <PageHeader eyebrow="Feedback" title="Tell us how it's going" description="Rate Shortlist and say what would make it more useful. You can send feedback as often as you like." />
      <section className={`${panel} mt-6 max-w-2xl p-5 md:p-6`}>
        {done ? (
          <ThankYou signedIn />
        ) : (
          <FeedbackForm
            onSubmit={async (rating, comment) => {
              try {
                await api.submitFeedback({ rating, source: "menu", ...(comment ? { comment } : {}) });
              } catch (caught) {
                if (isUnauthorized(caught)) handleUnauthorized();
                throw caught;
              }
              setDone(true);
              toast.success("Thanks for the feedback!");
            }}
          />
        )}
      </section>
    </AppLayout>
  );
}

export function FeedbackPage() {
  const search = useSearch({ strict: false }) as FeedbackSearch;
  if (search.token) return <EmailFeedback token={search.token} {...(search.rating ? { rating: search.rating } : {})} />;
  return <SignedInFeedback />;
}
