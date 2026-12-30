"use client";
// OP CHA — app shell: role-aware navigation, mobile bottom tabs + desktop
// sidebar, header with language switcher and account entry.
import { useState } from "react";
import {
  BarChart3,
  CalendarCheck,
  ClipboardList,
  ClipboardPlus,
  Ellipsis,
  FileText,
  Globe,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Megaphone,
  Presentation,
  Upload,
  User,
  Users,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { PublicUser, Role } from "@/lib/opcha/types";

import { OpchaNavCtx, type ViewKey } from "./nav";

import { TodayScreen } from "./today";
import { MyTasksScreen } from "./my-tasks";
import { AssignTaskScreen } from "./assign-task";
import { TeamProgressScreen } from "./team-progress";
import { LeadsScreen } from "./leads";
import { PipelineScreen } from "./pipeline";
import { SalesHomeScreen } from "./sales-home";
import { UploadScreen } from "./upload-leads";
import { LeadDashScreen } from "./lead-dashboard";
import { AdminDashScreen } from "./admin-dashboard";
import { ReportsScreen } from "./reports";
import { MeetingsScreen } from "./meetings";
import { NoticesScreen } from "./notices";
import { UsersScreen } from "./users";
import { ProfileScreen } from "./profile";

interface NavItem {
  key: ViewKey;
  labelKey: string;
  icon: typeof LayoutDashboard;
}

const SCREENS: Partial<Record<ViewKey, (p: { user: PublicUser }) => React.ReactElement>> = {
  today: TodayScreen,
  "my-tasks": MyTasksScreen,
  "sales-home": SalesHomeScreen,
  leads: LeadsScreen,
  pipeline: PipelineScreen,
  upload: UploadScreen,
  "lead-dash": LeadDashScreen,
  "admin-dash": AdminDashScreen,
  team: TeamProgressScreen,
  "assign-task": AssignTaskScreen,
  reports: ReportsScreen,
  meetings: MeetingsScreen,
  notices: NoticesScreen,
  users: UsersScreen,
  profile: ProfileScreen,
};

const I: Record<string, typeof LayoutDashboard> = {
  today: CalendarCheck,
  "my-tasks": ListChecks,
  "sales-home": LayoutDashboard,
  leads: Users,
  pipeline: Workflow,
  upload: Upload,
  "lead-dash": BarChart3,
  "admin-dash": LayoutDashboard,
  team: Users,
  "assign-task": ClipboardPlus,
  reports: FileText,
  meetings: Presentation,
  notices: Megaphone,
  users: ClipboardList,
  profile: User,
};

const L: Record<ViewKey, string> = {
  today: "nav.today",
  "my-tasks": "nav.myTasks",
  "sales-home": "nav.home",
  leads: "nav.leads",
  pipeline: "nav.pipeline",
  upload: "nav.upload",
  "lead-dash": "nav.leadDash",
  "admin-dash": "nav.dashboard",
  team: "nav.team",
  "assign-task": "nav.assignTask",
  reports: "nav.reports",
  meetings: "nav.meetings",
  notices: "nav.notices",
  users: "nav.users",
  profile: "nav.profile",
};

const NAV: Record<Role, { tabs: ViewKey[]; more: ViewKey[] }> = {
  member: {
    tabs: ["today", "my-tasks", "notices", "meetings", "profile"],
    more: [],
  },
  sales: {
    // Sales reps live on their own book: home, their ASSIGNED leads, notices.
    tabs: ["sales-home", "leads", "notices", "profile"],
    more: ["pipeline", "meetings"],
  },
  ops: {
    tabs: ["pipeline", "leads", "upload", "notices"],
    more: ["lead-dash", "meetings", "profile"],
  },
  admin: {
    // Operation lead: the pipeline board IS the dashboard — every lead,
    // every stage, every rep, first contact to close.
    tabs: ["pipeline", "leads", "team", "profile"],
    more: ["admin-dash", "lead-dash", "upload", "assign-task", "reports", "meetings", "notices", "users"],
  },
  viewer: {
    tabs: ["pipeline", "lead-dash", "reports", "notices", "profile"],
    more: [],
  },
};

function defaultView(role: Role): ViewKey {
  switch (role) {
    case "member":
      return "today";
    case "sales":
      return "sales-home";
    case "ops":
      return "pipeline";
    default:
      // admin/viewer land on the pipeline board
      return "pipeline";
  }
}

const LANG_LABEL: Record<string, string> = { en: "English", bn: "বাংলা", zh: "中文" };

function NavButton({
  item,
  active,
  onSelect,
}: {
  item: NavItem;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors ${
        active ? "text-emerald-700" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Icon className="h-5 w-5" aria-hidden />
      {t(item.labelKey)}
    </button>
  );
}

export function OpchaShell({
  user,
  onAuth,
}: {
  user: PublicUser;
  onAuth: (u: PublicUser | null) => void;
}) {
  const { t, lang, setLang } = useI18n();
  const isMobile = useIsMobile();
  const [view, setView] = useState<ViewKey>(defaultView(user.role));
  const [moreOpen, setMoreOpen] = useState(false);
  const [leadId, setLeadId] = useState<string | null>(null);
  const nav = NAV[user.role];
  const navValue = {
    go: (v: ViewKey, params?: { leadId?: string }) => {
      setView(v);
      if (params?.leadId) setLeadId(params.leadId);
    },
    leadId,
    clearLeadId: () => setLeadId(null),
  };
  const allItems: NavItem[] = [...nav.tabs, ...nav.more].map((k) => ({
    key: k,
    labelKey: L[k],
    icon: I[k],
  }));
  const tabItems = nav.tabs.map((k) => ({ key: k, labelKey: L[k], icon: I[k] }));
  const hasMore = nav.more.length > 0 && isMobile;

  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    onAuth(null);
  }

  const Screen = SCREENS[view] ?? ProfileScreen;

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      {/* header */}
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 sm:px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
            OC
          </div>
          <div className="hidden flex-col leading-tight sm:flex">
            <span className="text-sm font-bold tracking-tight">{t("app.name")}</span>
            <span className="text-[11px] text-muted-foreground">{t("app.tagline")}</span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2">
                  <Globe className="h-4 w-4" aria-hidden />
                  <span className="hidden text-xs sm:inline">{LANG_LABEL[lang]}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {(["en", "bn", "zh"] as const).map((l) => (
                  <DropdownMenuItem key={l} onClick={() => setLang(l)} aria-label={LANG_LABEL[l]}>
                    {LANG_LABEL[l]}
                    {l === lang ? <span className="ml-2 text-emerald-600">✓</span> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="sm" className="h-9 gap-2 px-2" onClick={() => setView("profile")}>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
                {user.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="hidden text-xs sm:inline">{user.name}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground"
              onClick={() => void logout()}
              aria-label={t("c.logout")}
              title={t("c.logout")}
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* desktop sidebar */}
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-56 shrink-0 flex-col gap-1 border-r bg-background px-3 py-4 lg:flex">
          {allItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setView(item.key)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-600/10 text-emerald-700"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4.5 w-4.5" aria-hidden />
                {t(item.labelKey)}
              </button>
            );
          })}
        </aside>

        {/* main */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 pb-28 sm:px-5 lg:pb-8">
          <OpchaNavCtx.Provider value={navValue}>
            <div aria-live="polite" className="sr-only">
              {t(L[view])}
            </div>
            <Screen user={user} />
          </OpchaNavCtx.Provider>
        </main>
      </div>

      {/* mobile bottom tabs */}
      {isMobile ? (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur">
          <div className="mx-auto grid max-w-5xl grid-cols-[repeat(auto-fit,minmax(64px,1fr))] px-2 pb-[env(safe-area-inset-bottom)]">
            {tabItems.map((item) => (
              <NavButton
                key={item.key}
                item={item}
                active={view === item.key}
                onSelect={() => setView(item.key)}
              />
            ))}
            {hasMore ? (
              <NavButton
                item={{ key: "more" as ViewKey, labelKey: "nav.more", icon: Ellipsis }}
                active={false}
                onSelect={() => setMoreOpen(true)}
              />
            ) : null}
          </div>
        </nav>
      ) : null}

      {/* mobile "more" sheet */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]">
          <SheetTitle className="pb-1">{t("nav.more")}</SheetTitle>
          <div className="grid grid-cols-2 gap-2 pt-2">
            {nav.more.map((k) => {
              const Icon = I[k];
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setView(k);
                    setMoreOpen(false);
                  }}
                  className="flex min-h-[56px] items-center gap-3 rounded-xl border bg-background px-4 text-sm font-medium"
                >
                  <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />
                  {t(L[k])}
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
