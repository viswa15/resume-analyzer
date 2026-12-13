export const TOKEN_KEY = "resume_analyzer_token";

/** Whether this browser holds a sign-in token (i.e. a 401 means the session expired, not bad credentials). */
export function hasStoredSession() {
  return typeof window !== "undefined" && Boolean(window.localStorage.getItem(TOKEN_KEY));
}

/**
 * The signed-in user, cached next to the token so the app can draw straight away on a
 * fresh visit instead of waiting for /auth/me (which can take up to a minute while the
 * free-tier backend wakes up). /auth/me still runs in the background and corrects it.
 */
export const USER_KEY = "resume_analyzer_user";
