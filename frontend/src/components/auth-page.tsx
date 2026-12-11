import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import { Brand } from "./app-shell";
import { ErrorNote, PasswordField, panel } from "./resume-app";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "./ui/input-otp";
import { useAuth } from "../lib/auth";
import { api, type User } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";

const GOOGLE_CLIENT_ID = import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string | undefined;
const RESEND_SECONDS = 60;

type Mode = "login" | "register";
type Purpose = "signup" | "login";
type Session = { token: string; user: User };

const primaryButton =
  "h-10 w-full rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt";

function Spinner() {
  return (
    <span className="size-3 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { user, ready, signIn } = useAuth();
  const navigate = useNavigate();
  const [method, setMethod] = useState<"password" | "code">("password");
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [pendingCode, setPendingCode] = useState<{ email: string; purpose: Purpose } | null>(null);

  const passwordLogin = useApiAction(api.login, {
    success: (result) => `Welcome back${result.user.name ? `, ${result.user.name}` : ""}`,
  });
  const startSignup = useApiAction(api.register, {
    success: (result) => `We emailed a code to ${result.email}`,
  });
  const sendLoginCode = useApiAction(api.requestLoginCode, {
    success: (result) => `If ${result.email} has an account, a code is on its way`,
  });
  const google = useApiAction(api.googleSignIn, {
    success: (result) =>
      result.created
        ? "Account created. Welcome to Shortlist!"
        : `Welcome back${result.user.name ? `, ${result.user.name}` : ""}`,
  });

  useEffect(() => {
    if (ready && user) void navigate({ to: "/" });
  }, [navigate, ready, user]);

  const finish = (session: Session) => {
    signIn(session.token, session.user);
    void navigate({ to: "/" });
  };

  const passwordsMismatched =
    mode === "register" &&
    form.confirmPassword.length > 0 &&
    form.password !== form.confirmPassword;
  const busy =
    passwordLogin.loading || startSignup.loading || sendLoginCode.loading || google.loading;
  const error =
    mode === "register"
      ? startSignup.error
      : method === "password"
        ? passwordLogin.error
        : sendLoginCode.error;

  // Sending (or re-sending) a code. Throws so the code step can show its own error state.
  const sendCode = async () => {
    if (mode === "register") {
      const result = await startSignup.run({
        name: form.name,
        email: form.email,
        password: form.password,
      });
      setPendingCode({ email: result.email, purpose: "signup" });
    } else {
      const result = await sendLoginCode.run({ email: form.email });
      setPendingCode({ email: result.email, purpose: "login" });
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === "register" && form.password !== form.confirmPassword) return;
    try {
      if (mode === "login" && method === "password")
        finish(await passwordLogin.run({ email: form.email, password: form.password }));
      else await sendCode();
    } catch {
      /* surfaced inline */
    }
  };

  const onGoogleCredential = async (credential: string) => {
    try {
      finish(await google.run(credential));
    } catch {
      /* surfaced inline */
    }
  };

  const heading = pendingCode
    ? {
        eyebrow: "Check your inbox",
        title: "Enter your code",
        body: (
          <>
            We sent a 6-digit code to <span className="text-foreground">{pendingCode.email}</span>.
            It expires in 10 minutes.
          </>
        ),
      }
    : mode === "login"
      ? {
          eyebrow: "Welcome back",
          title: "Sign in to Shortlist",
          body: "Pick up where your last analysis left off.",
        }
      : {
          eyebrow: "Create your dossier",
          title: "Start with your resume",
          body: "Create an account to keep every analysis in one place.",
        };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <Brand />
        <div className={`${panel} mt-8 p-6 md:p-8`}>
          <div className="text-xs font-medium text-brass/80">{heading.eyebrow}</div>
          <h1 className="mt-2 font-display text-3xl">{heading.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{heading.body}</p>

          {pendingCode ? (
            <CodeStep
              email={pendingCode.email}
              purpose={pendingCode.purpose}
              onVerified={finish}
              onResend={sendCode}
              onBack={() => setPendingCode(null)}
            />
          ) : (
            <>
              {GOOGLE_CLIENT_ID && (
                <div className="mt-6">
                  <GoogleButton mode={mode} onCredential={onGoogleCredential} />
                  <ErrorNote message={google.error} />
                  <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="h-px flex-1 bg-white/10" />
                    or
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                </div>
              )}

              {mode === "login" && (
                <div
                  className={`${GOOGLE_CLIENT_ID ? "" : "mt-6"} grid grid-cols-2 gap-1 rounded-lg border border-white/[0.07] bg-white/[0.03] p-1 text-sm`}
                  role="tablist"
                  aria-label="Sign-in method"
                >
                  {(
                    [
                      ["password", "Password", KeyRound],
                      ["code", "Email code", Mail],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={method === value}
                      onClick={() => setMethod(value)}
                      className={`flex items-center justify-center gap-2 rounded-md px-3 py-1.5 transition-colors ${method === value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <form
                className={`${mode === "login" || GOOGLE_CLIENT_ID ? "mt-5" : "mt-6"} space-y-4`}
                onSubmit={submit}
              >
                {mode === "register" && (
                  <label className="block text-sm">
                    Name
                    <Input
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                      className="mt-2 border-border/70 bg-raise"
                      placeholder="Your name"
                      autoComplete="name"
                    />
                  </label>
                )}
                <label className="block text-sm">
                  Email
                  <Input
                    required
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    className="mt-2 border-border/70 bg-raise"
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                </label>
                {(mode === "register" || method === "password") && (
                  <div>
                    <PasswordField
                      label="Password"
                      value={form.password}
                      onChange={(value) => setForm({ ...form, password: value })}
                      placeholder={mode === "login" ? "Your password" : "At least 8 characters"}
                      minLength={mode === "login" ? undefined : 8}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                    />
                    {mode === "login" && (
                      <div className="mt-1.5 text-right">
                        <Link
                          to="/forgot-password"
                          search={form.email ? { email: form.email } : {}}
                          className="text-xs text-brass hover:text-brass-lt"
                        >
                          Forgot password?
                        </Link>
                      </div>
                    )}
                  </div>
                )}
                {mode === "register" && (
                  <div>
                    <PasswordField
                      label="Confirm password"
                      value={form.confirmPassword}
                      onChange={(value) => setForm({ ...form, confirmPassword: value })}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                    />
                    {passwordsMismatched && (
                      <p className="mt-1.5 text-xs text-destructive">Passwords don't match.</p>
                    )}
                  </div>
                )}
                {mode === "login" && method === "code" && (
                  <p className="text-xs text-muted-foreground">
                    We'll email you a 6-digit code. No password needed.
                  </p>
                )}
                <ErrorNote message={error} />
                <Button
                  type="submit"
                  disabled={busy || passwordsMismatched}
                  className={primaryButton}
                >
                  {busy ? (
                    <>
                      <Spinner />
                      {mode === "register"
                        ? "Sending code…"
                        : method === "password"
                          ? "Signing in…"
                          : "Sending code…"}
                    </>
                  ) : mode === "register" ? (
                    "Create account"
                  ) : method === "password" ? (
                    "Sign in"
                  ) : (
                    "Email me a code"
                  )}
                </Button>
              </form>
            </>
          )}

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "login" ? "New to Shortlist?" : "Already have an account?"}{" "}
            <Link
              className="text-brass hover:text-brass-lt"
              to={mode === "login" ? "/register" : "/login"}
            >
              {mode === "login" ? "Create one" : "Sign in"}
            </Link>
          </p>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            By continuing you agree to how we handle your data in the{" "}
            <Link className="text-brass hover:text-brass-lt" to="/privacy">
              privacy policy
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

function CodeStep({
  email,
  purpose,
  onVerified,
  onResend,
  onBack,
}: {
  email: string;
  purpose: Purpose;
  onVerified: (session: Session) => void;
  onResend: () => Promise<void>;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const verify = useApiAction(purpose === "signup" ? api.verifyRegistration : api.verifyLoginCode, {
    success: purpose === "signup" ? "Email confirmed. Welcome to Shortlist!" : "Signed in",
  });

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const submit = async (value = code) => {
    if (value.length !== 6 || verify.loading) return;
    try {
      onVerified(await verify.run({ email, code: value }));
    } catch {
      setCode("");
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await onResend();
      setCode("");
      setSecondsLeft(RESEND_SECONDS);
    } catch {
      /* the toast explains it */
    } finally {
      setResending(false);
    }
  };

  return (
    <form
      className="mt-6 space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex justify-center">
        <InputOTP
          maxLength={6}
          value={code}
          onChange={setCode}
          onComplete={(value: string) => void submit(value)}
          autoFocus
          inputMode="numeric"
          pattern="^[0-9]*$"
          aria-label="6-digit code"
          disabled={verify.loading}
        >
          <InputOTPGroup className="gap-2">
            {Array.from({ length: 6 }, (_, index) => (
              <InputOTPSlot
                key={index}
                index={index}
                className="size-11 rounded-lg border border-white/10 bg-raise text-lg font-semibold first:rounded-lg last:rounded-lg"
              />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      <ErrorNote message={verify.error} />
      <Button
        type="submit"
        disabled={code.length !== 6 || verify.loading}
        className={primaryButton}
      >
        {verify.loading ? (
          <>
            <Spinner />
            Checking…
          </>
        ) : purpose === "signup" ? (
          "Confirm email"
        ) : (
          "Sign in"
        )}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Use a different email
        </button>
        <button
          type="button"
          onClick={() => void resend()}
          disabled={secondsLeft > 0 || resending}
          className="text-brass hover:text-brass-lt disabled:text-muted-foreground"
        >
          {resending ? "Sending…" : secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}

/**
 * Forgot password: email a code, then enter it with a new password. Signed-out
 * users land here from the sign-in page; the same form is used in Settings to
 * add a password to a Google-only account.
 */
export function ForgotPasswordPage({ initialEmail = "" }: { initialEmail?: string }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const send = useApiAction(api.forgotPassword, {
    success: (result) => `If ${result.email} has an account, a code is on its way`,
  });

  const sendCode = async () => {
    const result = await send.run({ email });
    setSentTo(result.email);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <Brand />
        <div className={`${panel} mt-8 p-6 md:p-8`}>
          <div className="text-xs font-medium text-brass/80">{sentTo ? "Check your inbox" : "Forgot password"}</div>
          <h1 className="mt-2 font-display text-3xl">{sentTo ? "Set a new password" : "Reset your password"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {sentTo ? (
              <>
                If <span className="text-foreground">{sentTo}</span> has an account, we sent it a 6-digit code.
                It expires in 10 minutes.
              </>
            ) : (
              "Enter your account email and we'll send you a code to set a new password."
            )}
          </p>

          {sentTo ? (
            <ResetPasswordForm
              email={sentTo}
              onResend={sendCode}
              onBack={() => setSentTo(null)}
              onDone={(session) => {
                signIn(session.token, session.user);
                void navigate({ to: "/" });
              }}
            />
          ) : (
            <form
              className="mt-6 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                sendCode().catch(() => {});
              }}
            >
              <label className="block text-sm">
                Email
                <Input
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-2 border-border/70 bg-raise"
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoFocus
                />
              </label>
              <ErrorNote message={send.error} />
              <Button type="submit" disabled={send.loading} className={primaryButton}>
                {send.loading ? (
                  <>
                    <Spinner />
                    Sending code…
                  </>
                ) : (
                  "Email me a code"
                )}
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Remembered it?{" "}
            <Link className="text-brass hover:text-brass-lt" to="/login">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

/** The emailed code plus a new password. Calls onDone with the new session. */
export function ResetPasswordForm({
  email,
  onDone,
  onResend,
  onBack,
  backLabel = "Use a different email",
  submitLabel = "Set password and sign in",
}: {
  email: string;
  onDone: (session: Session) => void;
  onResend: () => Promise<void>;
  onBack: () => void;
  backLabel?: string;
  submitLabel?: string;
}) {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const reset = useApiAction(api.resetPassword, { success: "Password set" });
  const mismatched = confirm.length > 0 && password !== confirm;
  const ready = code.length === 6 && password.length >= 8 && password === confirm;

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || reset.loading) return;
    try {
      onDone(await reset.run({ email, code, password }));
    } catch {
      setCode("");
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await onResend();
      setCode("");
      setSecondsLeft(RESEND_SECONDS);
    } catch {
      /* the toast explains it */
    } finally {
      setResending(false);
    }
  };

  return (
    <form className="mt-6 space-y-4" onSubmit={submit}>
      <div>
        <div className="text-sm">Code</div>
        <div className="mt-2 flex justify-center sm:justify-start">
          <InputOTP
            maxLength={6}
            value={code}
            onChange={setCode}
            autoFocus
            inputMode="numeric"
            pattern="^[0-9]*$"
            aria-label="6-digit code"
            disabled={reset.loading}
          >
            <InputOTPGroup className="gap-2">
              {Array.from({ length: 6 }, (_, index) => (
                <InputOTPSlot
                  key={index}
                  index={index}
                  className="size-11 rounded-lg border border-white/10 bg-raise text-lg font-semibold first:rounded-lg last:rounded-lg"
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
      </div>
      <PasswordField
        label="New password"
        value={password}
        onChange={setPassword}
        placeholder="At least 8 characters"
        minLength={8}
        autoComplete="new-password"
      />
      <div>
        <PasswordField
          label="Confirm new password"
          value={confirm}
          onChange={setConfirm}
          placeholder="Re-enter the new password"
          autoComplete="new-password"
        />
        {mismatched && <p className="mt-1.5 text-xs text-destructive">Passwords don't match.</p>}
      </div>
      <ErrorNote message={reset.error} />
      <Button type="submit" disabled={!ready || reset.loading} className={primaryButton}>
        {reset.loading ? (
          <>
            <Spinner />
            Saving…
          </>
        ) : (
          submitLabel
        )}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          {backLabel}
        </button>
        <button
          type="button"
          onClick={() => void resend()}
          disabled={secondsLeft > 0 || resending}
          className="text-brass hover:text-brass-lt disabled:text-muted-foreground"
        >
          {resending ? "Sending…" : secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}

// --- Google Identity Services ---------------------------------------------------

type GoogleId = {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential: string }) => void;
    ux_mode?: "popup";
  }) => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
};

let googleScript: Promise<GoogleId> | null = null;

function loadGoogle(): Promise<GoogleId> {
  const existing = (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google
    ?.accounts?.id;
  if (existing) return Promise.resolve(existing);
  googleScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const id = (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google
        ?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error("Google sign-in did not load"));
    };
    script.onerror = () => {
      googleScript = null;
      reject(new Error("Google sign-in did not load"));
    };
    document.head.appendChild(script);
  });
  return googleScript;
}

function GoogleButton({
  mode,
  onCredential,
}: {
  mode: Mode;
  onCredential: (credential: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    loadGoogle()
      .then((google) => {
        if (cancelled || !container.current) return;
        google.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => callback.current(response.credential),
          ux_mode: "popup",
        });
        container.current.innerHTML = "";
        google.renderButton(container.current, {
          theme: "filled_black",
          size: "large",
          shape: "rectangular",
          text: mode === "login" ? "signin_with" : "signup_with",
          logo_alignment: "center",
          width: Math.min(400, container.current.offsetWidth || 320),
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  if (failed)
    return (
      <p className="text-center text-xs text-muted-foreground">
        Google sign-in couldn't load. Use email instead.
      </p>
    );
  return <div ref={container} className="flex min-h-10 w-full justify-center" />;
}
