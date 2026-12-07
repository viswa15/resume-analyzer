export const TOKEN_KEY = "resume_analyzer_token";

/** Whether this browser holds a sign-in token (i.e. a 401 means the session expired, not bad credentials). */
export function hasStoredSession() {
  return typeof window !== "undefined" && Boolean(window.localStorage.getItem(TOKEN_KEY));
}
