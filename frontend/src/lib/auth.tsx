import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ApiError, api, type User } from "./resume-api";
import { TOKEN_KEY, hasStoredSession } from "./session";
import { setSentryUser } from "./sentry";

type AuthContextValue = {
  user: User | null;
  ready: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  /** Updates the signed-in user after a profile change, without a new session. */
  updateUser: (user: User) => void;
  /** Clears the session without calling the server, e.g. after the account is deleted. */
  clearSession: () => void;
  handleUnauthorized: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  // Error reports carry the user id (never the email) so one user's problems can be grouped.
  useEffect(() => {
    setSentryUser(user?.id ?? null);
  }, [user]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("resume_analyzer_token");
    if (!savedToken) {
      setReady(true);
      return;
    }
    api.me().then(setUser).catch(() => window.localStorage.removeItem("resume_analyzer_token")).finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    ready,
    signIn: (nextToken, nextUser) => {
      window.localStorage.setItem("resume_analyzer_token", nextToken);
      setUser(nextUser);
    },
    signOut: () => {
      // Tell the server first so the sign-out is logged; the token is read
      // synchronously by the request, so clearing it right after is safe.
      // A failure here must never block signing out.
      api.logout().catch(() => {});
      window.localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      toast.success("Signed out");
      void navigate({ to: "/login" });
    },
    updateUser: (nextUser) => setUser((current) => (current ? { ...current, ...nextUser } : current)),
    clearSession: () => {
      window.localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      void navigate({ to: "/login" });
    },
    handleUnauthorized: () => {
      // Several requests can fail at once when a session expires; the toast id shows it only once.
      if (hasStoredSession()) toast.error("Your session has expired. Please sign in again.", { id: "session-expired" });
      window.localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      void navigate({ to: "/login" });
    },
  }), [navigate, ready, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}