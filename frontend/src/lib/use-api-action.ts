import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { isUnauthorized, useAuth } from "./auth";
import { hasStoredSession } from "./session";

type ApiActionOptions<TResult> = {
  /** Toast shown when the action succeeds. Omit for actions whose result is obvious on screen (page loads). */
  success?: string | ((result: TResult) => string);
  /** Set true to keep errors inline only, without a toast. */
  silentError?: boolean;
};

/**
 * Wraps an API call with loading/error state. Every failure shows an error
 * toast (as well as the inline `error` the page may render), and actions can
 * opt in to a success toast. An expired session is reported once by
 * handleUnauthorized instead of as a raw "invalid token" error.
 */
export function useApiAction<TArgs extends unknown[], TResult>(
  action: (...args: TArgs) => Promise<TResult>,
  options: ApiActionOptions<TResult> = {},
) {
  const { handleUnauthorized } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read options through a ref so passing a new object each render doesn't recreate `run`.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const run = useCallback(
    async (...args: TArgs) => {
      setLoading(true);
      setError(null);
      try {
        const result = await action(...args);
        const { success } = optionsRef.current;
        const message = typeof success === "function" ? success(result) : success;
        if (message) toast.success(message);
        return result;
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : "Something went wrong. Please try again.";
        // A 401 while signed in means the session expired; a 401 from the login
        // form means wrong credentials and should show the server's message.
        const sessionExpired = isUnauthorized(caught) && hasStoredSession();
        if (isUnauthorized(caught)) handleUnauthorized();
        if (!sessionExpired && !optionsRef.current.silentError)
          toast.error(message, { id: message });
        setError(message);
        throw caught;
      } finally {
        setLoading(false);
      }
    },
    [action, handleUnauthorized],
  );

  return { run, loading, error, setError };
}
