// Browser error tracking with Sentry. Only active when VITE_SENTRY_DSN is set
// at build time, and only in the browser. The SDK is loaded lazily so it
// never lands in the first page load or in server rendering.
type SentryModule = typeof import("@sentry/react");

let sentry: Promise<SentryModule | null> | null = null;

export function initSentry() {
  if (sentry || typeof window === "undefined") return;
  const dsn = import.meta.env["VITE_SENTRY_DSN"] as string | undefined;
  if (!dsn) {
    sentry = Promise.resolve(null);
    return;
  }
  sentry = import("@sentry/react").then((Sentry) => {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      integrations: [Sentry.browserTracingIntegration()],
      tracesSampleRate: 0.1,
      // The browser SDK sends no IP address or cookies by default; users are
      // identified by id only (setSentryUser).
    });
    return Sentry;
  });
}

export function reportError(error: unknown) {
  void sentry?.then((Sentry) => Sentry?.captureException(error));
}

export function setSentryUser(id: string | number | null) {
  void sentry?.then((Sentry) => Sentry?.setUser(id == null ? null : { id: String(id) }));
}
