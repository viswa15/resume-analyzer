import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";
import { api, type FeedbackSource } from "../lib/resume-api";
import { isUnauthorized, useAuth } from "../lib/auth";

const RATING_WORDS = ["", "Not useful", "Could be better", "Okay", "Useful", "Very useful"];

/** Five clickable stars. Arrow keys work too, since it's a radio group. */
export function StarRating({ value, onChange, size = "md" }: { value: number; onChange: (rating: number) => void; size?: "sm" | "md" }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const iconSize = size === "sm" ? "size-5" : "size-8";
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating out of 5" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          type="button"
          role="radio"
          aria-checked={value === rating}
          aria-label={`${rating} star${rating > 1 ? "s" : ""}: ${RATING_WORDS[rating]}`}
          onMouseEnter={() => setHover(rating)}
          onClick={() => onChange(rating)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowUp") { event.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
            if (event.key === "ArrowLeft" || event.key === "ArrowDown") { event.preventDefault(); onChange(Math.max(1, (value || 2) - 1)); }
          }}
          className="rounded-md p-0.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/60"
        >
          <Star className={`${iconSize} ${rating <= shown ? "fill-brass text-brass" : "text-muted-foreground/50"}`} />
        </button>
      ))}
      {size === "md" && <span className="ml-2 min-w-28 text-sm text-muted-foreground">{RATING_WORDS[shown]}</span>}
    </div>
  );
}

/**
 * Rating plus optional comment. `onSubmit` does the saving, so the same form
 * serves signed-in users and the email link page.
 */
export function FeedbackForm({
  initialRating = 0,
  submitLabel = "Send feedback",
  onSubmit,
}: {
  initialRating?: number;
  submitLabel?: string;
  onSubmit: (rating: number, comment: string) => Promise<void>;
}) {
  const [rating, setRating] = useState(initialRating);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!rating) {
          setError("Pick a rating from 1 to 5 stars.");
          return;
        }
        setSaving(true);
        setError(null);
        try {
          await onSubmit(rating, comment.trim());
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Could not send that. Please try again.");
        } finally {
          setSaving(false);
        }
      }}
    >
      <StarRating value={rating} onChange={(next) => { setRating(next); setError(null); }} />
      <div>
        <label htmlFor="feedback-comment" className="text-sm font-medium">What should we improve? <span className="font-normal text-muted-foreground">(optional)</span></label>
        <Textarea
          id="feedback-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="What worked, what was confusing, what you wish it did…"
          className="mt-1.5 border-border/70 bg-raise"
        />
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" disabled={saving} className="rounded-lg bg-brass font-semibold text-primary-foreground hover:bg-brass-lt">
        {saving ? "Sending…" : submitLabel}
      </Button>
    </form>
  );
}

/**
 * The one-time "How's Shortlist so far?" card, bottom left. The server decides
 * when it's due (after the third successful AI action, if the user hasn't
 * given feedback or dismissed it). Answering or closing it hides it for good.
 */
export function FeedbackPrompt() {
  const { user, handleUnauthorized } = useAuth();
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);
  const [settled, setSettled] = useState(false);
  const [dialogRating, setDialogRating] = useState(0);

  // Re-checked on page changes (cheap), so it appears soon after the third AI action.
  useEffect(() => {
    if (!user || settled || show || pathname === "/feedback") return;
    let cancelled = false;
    api.feedbackStatus().then((status) => {
      if (cancelled) return;
      if (status.showPrompt) setShow(true);
      if (status.given) setSettled(true);
    }).catch(() => { /* optional; try again on the next page */ });
    return () => { cancelled = true; };
  }, [user, pathname, settled, show]);

  if (!user || !show) return null;

  const dismiss = () => {
    setShow(false);
    setSettled(true);
    api.dismissFeedbackPrompt().catch(() => { /* it may show once more; harmless */ });
  };

  return (
    <>
      {!dialogRating && (
        <div className="fixed bottom-24 left-4 z-40 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-popover/95 p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:bottom-6 sm:left-6" role="dialog" aria-label="Rate Shortlist">
          <button type="button" onClick={dismiss} className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" aria-label="Close">
            <X className="size-3.5" />
          </button>
          <p className="pr-6 text-sm font-medium">How's Shortlist so far?</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Tap a star. It takes five seconds and helps a lot.</p>
          <div className="mt-2.5"><StarRating value={0} onChange={setDialogRating} size="sm" /></div>
          <button type="button" onClick={dismiss} className="mt-2 text-xs text-muted-foreground hover:text-foreground">Not now</button>
        </div>
      )}
      <Dialog
        open={dialogRating > 0}
        onOpenChange={(open) => {
          if (open) return;
          // Closed without sending: the star they tapped still counts.
          api.submitFeedback({ rating: dialogRating, page: pathname, source: "prompt" }).catch(() => { /* best effort */ });
          setShow(false);
          setSettled(true);
          setDialogRating(0);
        }}
      >
        <DialogContent className="rounded-2xl border-white/10 bg-popover/95 backdrop-blur-xl">
          <DialogTitle className="font-display text-xl">Thanks! Anything to add?</DialogTitle>
          <DialogDescription>Your rating is filled in. A sentence about what to improve helps the most.</DialogDescription>
          {dialogRating > 0 && (
            <FeedbackForm
              initialRating={dialogRating}
              onSubmit={async (rating, comment) => {
                try {
                  await api.submitFeedback({ rating, page: pathname, source: "prompt", ...(comment ? { comment } : {}) });
                } catch (caught) {
                  if (isUnauthorized(caught)) handleUnauthorized();
                  throw caught;
                }
                setShow(false);
                setSettled(true);
                setDialogRating(0);
                toast.success("Thanks for the feedback!");
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
