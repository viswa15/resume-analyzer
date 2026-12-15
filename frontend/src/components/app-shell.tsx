import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Command as CommandPrimitive } from "cmdk";
import { BookOpen, Bot, MessageSquareHeart, BriefcaseBusiness, ChartLine, ClipboardList, FileText, History, LogOut, Settings, ShieldCheck, Mail, Menu, MessageCircle, Milestone, ScanSearch, Search, Upload, WandSparkles } from "lucide-react";
import { Button } from "./ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "./ui/sheet";
import { api, type ResumeListItem, type User } from "../lib/resume-api";
import { useAuth } from "../lib/auth";

// Launcher-style icon colours, cycled through lists so neighbouring rows never share a colour.
const TILES = ["bg-tile-red", "bg-tile-orange", "bg-tile-blue", "bg-tile-green", "bg-tile-purple", "bg-tile-sky"] as const;
export function tileColor(index: number) { return TILES[index % TILES.length]; }

type NavPath = "/" | "/jobs" | "/history" | "/applications" | "/insights" | "/roadmaps" | "/guide";

// One colour per destination, reused in the nav, the command palette and the mobile menu,
// so each page keeps the same identity everywhere it appears.
export const NAV_ITEMS: { to: NavPath; label: string; icon: React.ReactNode; tile: string }[] = [
  { to: "/", label: "Analysis", icon: <FileText />, tile: "bg-tile-red" },
  { to: "/jobs", label: "Jobs", icon: <BriefcaseBusiness />, tile: "bg-tile-orange" },
  { to: "/history", label: "History", icon: <History />, tile: "bg-tile-blue" },
  { to: "/applications", label: "Applications", icon: <ClipboardList />, tile: "bg-tile-green" },
  { to: "/insights", label: "Insights", icon: <ChartLine />, tile: "bg-tile-purple" },
  { to: "/roadmaps", label: "Roadmaps", icon: <Milestone />, tile: "bg-tile-sky" },
  { to: "/guide", label: "Guide", icon: <BookOpen />, tile: "bg-tile-gray" },
];

type ResumePath = "/resumes/$id" | "/resumes/$id/ats" | "/resumes/$id/match" | "/resumes/$id/tailor" | "/resumes/$id/cover-letter" | "/resumes/$id/jobs" | "/resumes/$id/chat";
const RESUME_ACTIONS: { to: ResumePath; label: string; icon: React.ReactNode; tile: string }[] = [
  { to: "/resumes/$id", label: "Open dossier", icon: <FileText />, tile: "bg-tile-red" },
  { to: "/resumes/$id/ats", label: "ATS check", icon: <ScanSearch />, tile: "bg-tile-blue" },
  { to: "/resumes/$id/match", label: "Match to a job description", icon: <BriefcaseBusiness />, tile: "bg-tile-green" },
  { to: "/resumes/$id/tailor", label: "Tailor resume for a role", icon: <WandSparkles />, tile: "bg-tile-purple" },
  { to: "/resumes/$id/cover-letter", label: "Draft a cover letter", icon: <Mail />, tile: "bg-tile-orange" },
  { to: "/resumes/$id/jobs", label: "Job matches for this resume", icon: <BriefcaseBusiness />, tile: "bg-tile-orange" },
  { to: "/resumes/$id/chat", label: "Ask the assistant", icon: <MessageCircle />, tile: "bg-tile-sky" },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-foreground">
      <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-brass to-ember text-[13px] font-bold text-primary-foreground shadow-[0_6px_20px_-6px_var(--color-brass)]">S</span>
      {!compact && <span className="text-[15px]">Shortlist</span>}
    </Link>
  );
}

function useShortcutLabel() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => { if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K"); }, []);
  return label;
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut, ready } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const askSignOut = () => setConfirmSignOut(true);
  useEffect(() => {
    if (ready && !user && location.pathname !== "/login" && location.pathname !== "/register") void navigate({ to: "/login" });
  }, [location.pathname, navigate, ready, user]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen((open) => !open); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!ready || (!user && location.pathname !== "/login" && location.pathname !== "/register")) return <div className="min-h-screen app-bg" />;
  if (!user) return <>{children}</>;
  return (
    <div className="min-h-screen app-bg text-foreground">
      <TopBar user={user} onSignOut={askSignOut} onOpenPalette={() => setPaletteOpen(true)} />
      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 md:py-10 lg:px-10">{children}</main>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onSignOut={askSignOut} />
      <AlertDialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
        <AlertDialogContent className="rounded-2xl border-white/10 bg-popover/95 backdrop-blur-xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of Shortlist?</AlertDialogTitle>
            <AlertDialogDescription>You'll need your password, an email code or Google to sign back in.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction onClick={signOut} className="bg-brass font-semibold text-primary-foreground hover:bg-brass-lt">Sign out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TopBar({ user, onSignOut, onOpenPalette }: { user: User; onSignOut: () => void; onOpenPalette: () => void }) {
  const shortcut = useShortcutLabel();
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/55 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-5 px-4 sm:px-6 lg:px-10">
        <Brand />
        <nav aria-label="Main" className="hidden items-center gap-0.5 text-sm lg:flex">
          {NAV_ITEMS.map((item) => (
            <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/" }} activeProps={{ className: "bg-white/[0.08] text-foreground" }} className="rounded-lg px-3 py-1.5 text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground">{item.label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onOpenPalette} className="hidden h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] pl-3 pr-2 text-sm text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground sm:flex" aria-label="Open command palette">
            <Search className="size-4" /><span className="pr-6">Search or jump to…</span><span className="kbd">{shortcut}</span>
          </button>
          <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground sm:hidden" onClick={onOpenPalette} aria-label="Open command palette"><Search /></Button>
          <AccountMenu user={user} onSignOut={onSignOut} />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}

function initials(user: User) { return (user.name || user.email).split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase(); }

function AccountMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const firstName = (user.name || "").split(" ")[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] pl-1 pr-2.5 text-sm transition-colors hover:bg-white/[0.08]" aria-label="Account menu">
          <span className="grid size-7 place-items-center rounded-md bg-gradient-to-br from-tile-purple to-tile-blue text-[11px] font-semibold text-white">{initials(user)}</span>
          {firstName && <span className="hidden max-w-24 truncate md:inline">{firstName}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl border-white/10 bg-popover/95 backdrop-blur-xl">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{user.name || "Your account"}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/settings"><Settings />Settings</Link></DropdownMenuItem>
        {user.isAdmin && <DropdownMenuItem asChild><Link to="/admin"><ShieldCheck />Admin</Link></DropdownMenuItem>}
        <DropdownMenuItem asChild><Link to="/guide"><BookOpen />Guide</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/feedback"><MessageSquareHeart />Give feedback</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={onSignOut}><LogOut />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Below lg the nav links don't fit in the bar, so they move into a slide-out list.
function MobileMenu() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground lg:hidden" aria-label="Open menu"><Menu className="size-5" /></Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-72 flex-col gap-6 border-white/10 bg-background/95 px-4 py-6 backdrop-blur-xl">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <SheetDescription className="sr-only">Pages</SheetDescription>
        <Brand />
        <nav className="flex flex-col gap-1 text-sm">
          {NAV_ITEMS.map((item) => (
            <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/" }} activeProps={{ className: "bg-white/[0.08] text-foreground" }} className="flex items-center gap-3 rounded-lg px-2 py-2 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
              <span className={`icon-tile ${item.tile}`}>{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

const itemClass = "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-foreground/90 outline-none data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-foreground";
const headingClass = "px-1 pt-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground";

function CommandPalette({ open, onOpenChange, onSignOut }: { open: boolean; onOpenChange: (open: boolean) => void; onSignOut: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const resumeId = pathname.match(/^\/resumes\/(\d+)/)?.[1];
  const [recent, setRecent] = useState<ResumeListItem[] | null>(null);
  useEffect(() => {
    if (open && recent === null) api.listResumes(1, 5, "").then((result) => setRecent(result.data)).catch(() => setRecent([]));
  }, [open, recent]);
  const run = (action: () => void) => { onOpenChange(false); action(); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-2xl border-white/10 bg-popover/90 p-0 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl [&>button]:hidden">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Jump to a page or run an action</DialogDescription>
        <CommandPrimitive loop>
          <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
            <Search className="size-4 text-muted-foreground" />
            <CommandPrimitive.Input autoFocus placeholder="Search pages, resumes and actions…" className="h-13 flex-1 bg-transparent py-4 text-[15px] outline-none placeholder:text-muted-foreground" />
          </div>
          <CommandPrimitive.List className="max-h-[360px] overflow-y-auto px-1.5 pb-2">
            <CommandPrimitive.Empty className="py-8 text-center text-sm text-muted-foreground">Nothing matches that.</CommandPrimitive.Empty>
            {resumeId && (
              <CommandPrimitive.Group heading="This resume" className={headingClass}>
                {RESUME_ACTIONS.map((action) => (
                  <CommandPrimitive.Item key={action.to} value={`resume ${action.label}`} onSelect={() => run(() => void navigate({ to: action.to, params: { id: resumeId } }))} className={itemClass}>
                    <span className={`icon-tile ${action.tile}`}>{action.icon}</span>{action.label}
                  </CommandPrimitive.Item>
                ))}
              </CommandPrimitive.Group>
            )}
            <CommandPrimitive.Group heading="Go to" className={headingClass}>
              {NAV_ITEMS.map((item) => (
                <CommandPrimitive.Item key={item.to} value={`go ${item.label}`} onSelect={() => run(() => void navigate({ to: item.to }))} className={itemClass}>
                  <span className={`icon-tile ${item.tile}`}>{item.icon}</span>{item.label}<span className="ml-auto text-xs text-muted-foreground">Page</span>
                </CommandPrimitive.Item>
              ))}
              <CommandPrimitive.Item value="new analysis upload resume" onSelect={() => run(() => void navigate({ to: "/" }))} className={itemClass}>
                <span className="icon-tile bg-tile-red"><Upload /></span>Analyze a new resume<span className="ml-auto text-xs text-muted-foreground">Command</span>
              </CommandPrimitive.Item>
            </CommandPrimitive.Group>
            {recent && recent.length > 0 && (
              <CommandPrimitive.Group heading="Recent resumes" className={headingClass}>
                {recent.map((item) => (
                  <CommandPrimitive.Item key={item.id} value={`resume ${item.id} ${item.name ?? ""} ${item.file_name}`} onSelect={() => run(() => void navigate({ to: "/resumes/$id", params: { id: String(item.id) } }))} className={itemClass}>
                    <span className="icon-tile bg-tile-gray"><FileText /></span>
                    <span className="min-w-0 flex-1 truncate">{item.name || item.file_name}</span>
                    {item.resume_rating != null && <span className="text-xs text-muted-foreground">{item.resume_rating}/10</span>}
                  </CommandPrimitive.Item>
                ))}
              </CommandPrimitive.Group>
            )}
            <CommandPrimitive.Group heading="Account" className={headingClass}>
              <CommandPrimitive.Item value="settings account password delete export data" onSelect={() => run(() => void navigate({ to: "/settings" }))} className={itemClass}>
                <span className="icon-tile bg-tile-gray"><Settings /></span>Settings
              </CommandPrimitive.Item>
              <CommandPrimitive.Item value="feedback rate review suggestion bug" onSelect={() => run(() => void navigate({ to: "/feedback" }))} className={itemClass}>
                <span className="icon-tile bg-tile-purple"><MessageSquareHeart /></span>Give feedback
              </CommandPrimitive.Item>
              {user?.isAdmin && (
                <CommandPrimitive.Item value="admin site overview users stats" onSelect={() => run(() => void navigate({ to: "/admin" }))} className={itemClass}>
                  <span className="icon-tile bg-tile-gray"><ShieldCheck /></span>Admin
                </CommandPrimitive.Item>
              )}
              <CommandPrimitive.Item value="sign out log out" onSelect={() => run(onSignOut)} className={itemClass}>
                <span className="icon-tile bg-tile-gray"><LogOut /></span>Sign out
              </CommandPrimitive.Item>
            </CommandPrimitive.Group>
          </CommandPrimitive.List>
        </CommandPrimitive>
        <div className="flex items-center gap-3 border-t border-white/[0.07] bg-black/20 px-4 py-2.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><Bot className="size-3.5" />Shortlist</span>
          <span className="ml-auto flex items-center gap-1.5">Open<span className="kbd">↵</span></span>
          <span className="h-3.5 w-px bg-white/10" />
          <span className="flex items-center gap-1.5">Close<span className="kbd">Esc</span></span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
