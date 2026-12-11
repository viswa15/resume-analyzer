import { useEffect, useState } from "react";
import { Download, KeyRound, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppLayout, ErrorNote, LoadingState, PageHeader, PasswordField, panel, quietButton } from "./resume-app";
import { ResetPasswordForm } from "./auth-page";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";
import { useAuth } from "../lib/auth";
import { api, type Account } from "../lib/resume-api";
import { useApiAction } from "../lib/use-api-action";

const primaryButton = "rounded-lg bg-brass font-semibold text-primary-foreground hover:bg-brass-lt";

function Section({ title, description, children, danger = false }: { title: string; description?: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <section className={`${panel} p-5 md:p-6 ${danger ? "border-destructive/30" : ""}`}>
      <h2 className={`font-display text-lg ${danger ? "text-destructive" : ""}`}>{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const timeOf = (iso: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export function SettingsPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const load = useApiAction(api.getAccount);

  const refresh = () => load.run().then(setAccount).catch(() => {});
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AppLayout>
      <PageHeader eyebrow="Account" title="Settings" description="Your profile, how you sign in, today's AI usage and your data." />
      <div className="mt-6 grid max-w-3xl gap-4">
        {!account ? (
          load.error ? <ErrorNote message={load.error} /> : <LoadingState label="Loading your account…" />
        ) : (
          <>
            <ProfileSection account={account} onSaved={setAccount} />
            <SignInSection account={account} onChanged={refresh} />
            <UsageSection account={account} />
            <DataSection />
            <DeleteSection account={account} />
          </>
        )}
      </div>
    </AppLayout>
  );
}

function ProfileSection({ account, onSaved }: { account: Account; onSaved: (account: Account) => void }) {
  const { updateUser } = useAuth();
  const [name, setName] = useState(account.name ?? "");
  const save = useApiAction(api.updateProfile, { success: "Name saved" });
  const unchanged = name.trim() === (account.name ?? "") || !name.trim();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const next = await save.run({ name: name.trim() });
      onSaved(next);
      updateUser(next);
    } catch { /* surfaced inline */ }
  };

  return (
    <Section title="Profile">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Name
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={255} className="mt-2 border-border/70 bg-raise" autoComplete="name" />
        </label>
        <label className="block text-sm">
          Email
          <Input value={account.email} readOnly disabled className="mt-2 border-border/70 bg-raise" />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={unchanged || save.loading} className={primaryButton}>{save.loading ? "Saving…" : "Save name"}</Button>
          <span className="text-xs text-muted-foreground">Your email can't be changed, since it's how you sign in.</span>
        </div>
        <div className="sm:col-span-2"><ErrorNote message={save.error} /></div>
      </form>
    </Section>
  );
}

function SignInSection({ account, onChanged }: { account: Account; onChanged: () => void }) {
  return (
    <Section title="Sign-in methods" description="Ways you can get into this account.">
      <div className="divide-y divide-white/[0.06]">
        <div className="pb-4">
          {account.hasPassword ? <ChangePassword /> : <AddPassword email={account.email} onDone={onChanged} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 text-sm">
          <div>
            <div className="font-medium">Google</div>
            <div className="text-muted-foreground">
              {account.hasGoogle ? "Linked. You can sign in with Google." : `Not linked yet. Choosing "Continue with Google" with ${account.email} links it.`}
            </div>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs ${account.hasGoogle ? "bg-tile-green/20 text-foreground" : "bg-white/[0.06] text-muted-foreground"}`}>{account.hasGoogle ? "Linked" : "Not linked"}</span>
        </div>
        <div className="pt-4 text-sm text-muted-foreground">You can also always sign in with a 6-digit code emailed to {account.email}.</div>
      </div>
    </Section>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const change = useApiAction(api.changePassword, { success: "Password changed" });
  const mismatched = form.confirm.length > 0 && form.next !== form.confirm;
  const ready = form.current && form.next.length >= 8 && form.next === form.confirm;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    try {
      await change.run({ currentPassword: form.current, newPassword: form.next });
      setForm({ current: "", next: "", confirm: "" });
      setOpen(false);
    } catch { /* surfaced inline */ }
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          <div className="font-medium">Password</div>
          <div className="text-muted-foreground">Set. Forgot it? Sign out and use "Forgot password?".</div>
        </div>
        <Button variant="outline" className={quietButton} onClick={() => setOpen(true)}><KeyRound />Change password</Button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="font-medium text-sm">Change password</div>
      <PasswordField label="Current password" value={form.current} onChange={(value) => setForm({ ...form, current: value })} placeholder="Your current password" autoComplete="current-password" />
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordField label="New password" value={form.next} onChange={(value) => setForm({ ...form, next: value })} placeholder="At least 8 characters" minLength={8} autoComplete="new-password" />
        <div>
          <PasswordField label="Confirm new password" value={form.confirm} onChange={(value) => setForm({ ...form, confirm: value })} placeholder="Re-enter it" autoComplete="new-password" />
          {mismatched && <p className="mt-1.5 text-xs text-destructive">Passwords don't match.</p>}
        </div>
      </div>
      <ErrorNote message={change.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={!ready || change.loading} className={primaryButton}>{change.loading ? "Saving…" : "Change password"}</Button>
        <Button type="button" variant="outline" className={quietButton} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

// Accounts made with Google or an email code have no password. Adding one goes
// through an emailed code, so a session alone can't attach a password.
function AddPassword({ email, onDone }: { email: string; onDone: () => void }) {
  const { signIn } = useAuth();
  const [sent, setSent] = useState(false);
  const send = useApiAction(api.forgotPassword, { success: `We emailed a code to ${email}` });
  const sendCode = async () => { await send.run({ email }); setSent(true); };

  if (!sent) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          <div className="font-medium">Password</div>
          <div className="text-muted-foreground">Not set. Add one to sign in with your email and a password.</div>
        </div>
        <Button variant="outline" className={quietButton} disabled={send.loading} onClick={() => sendCode().catch(() => {})}><KeyRound />{send.loading ? "Sending code…" : "Add a password"}</Button>
      </div>
    );
  }
  return (
    <div>
      <div className="text-sm font-medium">Add a password</div>
      <p className="mt-1 text-sm text-muted-foreground">Enter the 6-digit code we sent to {email}, then choose a password.</p>
      <ResetPasswordForm
        email={email}
        onResend={sendCode}
        onBack={() => setSent(false)}
        backLabel="Cancel"
        submitLabel="Set password"
        onDone={(session) => { signIn(session.token, session.user); setSent(false); onDone(); }}
      />
    </div>
  );
}

function UsageSection({ account }: { account: Account }) {
  const { used, limit, resetsAt } = account.usage;
  const share = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <Section title="Today's AI usage" description="Analyses, JD matches, tailoring, cover letters, rewrites and assistant replies each count as one. Failed requests don't count.">
      {limit === null ? (
        <p className="text-sm text-muted-foreground"><span className="font-display text-2xl text-foreground">{used}</span> AI actions today. No daily limit on this account.</p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <div><span className="font-display text-3xl">{used}</span><span className="text-muted-foreground"> of {limit} used</span></div>
            <div className="text-xs text-muted-foreground">Resets at {timeOf(resetsAt)}</div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label="AI actions used today">
            <div className="h-full rounded-full bg-brass transition-[width]" style={{ width: `${share}%` }} />
          </div>
          {used >= limit && <p className="mt-3 text-sm text-muted-foreground">You've used today's allowance. Everything that doesn't call the AI (history, jobs, applications, ATS check) still works.</p>}
        </>
      )}
    </Section>
  );
}

function DataSection() {
  const download = useApiAction(api.exportData, { success: "Your data is downloading" });
  const run = async () => {
    try {
      const { blob, fileName } = await download.run();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch { /* toast explains it */ }
  };
  return (
    <Section title="Your data" description="One JSON file with your account, every resume and its analysis, chats, applications, JD matches and saved searches.">
      <Button variant="outline" className={quietButton} disabled={download.loading} onClick={() => void run()}><Download />{download.loading ? "Preparing…" : "Download my data"}</Button>
    </Section>
  );
}

function DeleteSection({ account }: { account: Account }) {
  const { clearSession } = useAuth();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const remove = useApiAction(api.deleteAccount);
  const matches = typed.trim().toLowerCase() === account.email.toLowerCase();

  const confirm = async () => {
    try {
      await remove.run({ confirmEmail: typed.trim().toLowerCase() });
      toast.success("Your account and everything in it has been deleted.");
      clearSession();
    } catch { /* surfaced inline */ }
  };

  return (
    <Section title="Delete account" description="Deletes your account, every resume and analysis, chats, applications, matches and saved searches. This can't be undone." danger>
      <Button variant="outline" className="rounded-lg border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20" onClick={() => setOpen(true)}><Trash2 />Delete my account</Button>
      <AlertDialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setTyped(""); }}>
        <AlertDialogContent className="rounded-2xl border-white/10 bg-popover/95 backdrop-blur-xl sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your Shortlist account?</AlertDialogTitle>
            <AlertDialogDescription>Everything goes, right away. Download your data first if you want a copy. Type <span className="text-foreground">{account.email}</span> to confirm.</AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={account.email} autoComplete="off" className="border-border/70 bg-raise" aria-label="Type your email to confirm" />
          <ErrorNote message={remove.error} />
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my account</AlertDialogCancel>
            <Button disabled={!matches || remove.loading} onClick={() => void confirm()} className="rounded-lg bg-destructive font-semibold text-white hover:bg-destructive/90">{remove.loading ? "Deleting…" : "Delete forever"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
