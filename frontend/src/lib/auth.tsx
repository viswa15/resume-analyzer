import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ApiError, api, type User } from "./resume-api";
import { TOKEN_KEY, USER_KEY, hasStoredSession } from "./session";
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

function readCachedUser(): User | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function cacheUser(user: User | null) {
  if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  else window.localStorage.removeItem(USER_KEY);
}

function forgetSession() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  // Error reports carry the user id (never the email) so one user's problems can be grouped.
  useEffect(() => {
    setSentryUser(user?.id ?? null);
  }, [user]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem(TOKEN_KEY);
    if (!savedToken) {
      window.localStorage.removeItem(USER_KEY);
      setReady(true);
      return;
    }
    // Show the app at once from the cached user; /auth/me confirms it in the background.
    // Without this the page stays blank while a sleeping backend wakes up.
    const cached = readCachedUser();
    if (cached) {
      setUser(cached);
      setReady(true);
    }
    api
      .me()
      .then((freshUser) => {
        setUser(freshUser);
        cacheUser(freshUser);
      })
      .catch((error: unknown) => {
        // Only a 401 means the session is gone. A slow or failed network call keeps
        // a cached session rather than signing the user out.
        if (isUnauthorized(error) || !cached) {
          forgetSession();
          setUser(null);
        }
      })
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    ready,
    signIn: (nextToken, nextUser) => {
      window.localStorage.setItem(TOKEN_KEY, nextToken);
      cacheUser(nextUser);
      setUser(nextUser);
    },
    signOut: () => {
      // Tell the server first so the sign-out is logged; the token is read
      // synchronously by the request, so clearing it right after is safe.
      // A failure here must never block signing out.
      api.logout().catch(() => {});
      forgetSession();
      setUser(null);
      toast.success("Signed out");
      void navigate({ to: "/login" });
    },
    updateUser: (nextUser) =>
      setUser((current) => {
        if (!current) return current;
        const merged = { ...current, ...nextUser };
        cacheUser(merged);
        return merged;
      }),
    clearSession: () => {
      forgetSession();
      setUser(null);
      void navigate({ to: "/login" });
    },
    handleUnauthorized: () => {
      // Several requests can fail at once when a session expires; the toast id shows it only once.
      if (hasStoredSession()) toast.error("Your session has expired. Please sign in again.", { id: "session-expired" });
      forgetSession();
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