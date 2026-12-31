"use client";
// OP CHA — users admin screen (org module, task 2-c): user cards with inline
// role Select + active Switch (PATCH), a password-reset dialog and a
// create-user dialog.
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, ApiClientError } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { Lang } from "@/lib/opcha/i18n/core";
import { ROLES, type PublicUser, type Role } from "@/lib/opcha/types";
import { Badge, EmptyState, SkeletonRows } from "./ui-bits";
import type { ScreenProps } from "./shared";

const ROLE_TONE: Record<Role, "emerald" | "amber"> = {
  admin: "emerald",
  sales: "amber",
};

const LANG_LABEL: Record<Lang, string> = { en: "English", bn: "বাংলা", zh: "中文" };

/** toast that maps ApiClientError.code → i18n key, falling back to c.error. */
function toastApiError(e: unknown, t: (k: string) => string) {
  const code = e instanceof ApiClientError ? e.code : "";
  const msg = code ? t(`err.${code}`) : "";
  toast.error(!code || msg === `err.${code}` ? t("c.error") : msg);
}

export function UsersScreen({ user }: ScreenProps) {
  const { t } = useI18n();
  const [users, setUsers] = useState<PublicUser[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: PublicUser[] }>("/users");
      setUsers(d.items);
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(id: string, payload: Record<string, unknown>) {
    setBusyId(id);
    try {
      const d = await api<{ user: PublicUser }>(`/users/${id}`, { method: "PATCH", json: payload });
      setUsers((arr) => {
        if (!arr) return arr;
        const next = arr.map((x) => (x.id === id ? d.user : x));
        // keep the server-side "role then name" ordering locally
        next.sort(
          (a, b) =>
            ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name)
        );
        return next;
      });
      toast.success(t("user.updated"));
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold">{t("nav.users")}</h1>
        <Button className="h-11" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden />
          {t("user.new")}
        </Button>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : !users || users.length === 0 ? (
        <EmptyState title={t("user.empty")} icon={UserPlus} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {users.map((u) => (
            <UserRow
              key={u.id}
              u={u}
              me={user}
              busy={busyId === u.id}
              onPatch={(payload) => void patch(u.id, payload)}
            />
          ))}
        </div>
      )}

      {createOpen ? (
        <CreateUserDialog onClose={() => setCreateOpen(false)} onCreated={() => void load()} />
      ) : null}
    </div>
  );
}

function UserRow({
  u,
  me,
  busy,
  onPatch,
}: {
  u: PublicUser;
  me: PublicUser;
  busy: boolean;
  onPatch: (payload: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const own = u.id === me.id;
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
            {u.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {u.name}
              {own ? (
                <Badge tone="emerald" className="ml-1.5">
                  {t("user.you")}
                </Badge>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{u.email}</p>
          </div>
        </div>
        <Badge tone={ROLE_TONE[u.role]} className="shrink-0">
          {t(`role.${u.role}`)}
        </Badge>
      </div>

      {(u.team || u.phone) && (
        <p className="mt-2 truncate text-xs text-muted-foreground">
          {[u.team, u.phone].filter(Boolean).join(" · ")}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <Select
          value={u.role}
          onValueChange={(r) => onPatch({ role: r })}
          disabled={own || busy}
        >
          <SelectTrigger className="h-11 min-w-0 flex-1" aria-label={t("c.role")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {t(`role.${r}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex shrink-0 items-center gap-1.5">
          <Switch
            id={`active-${u.id}`}
            checked={u.active}
            disabled={own || busy}
            onCheckedChange={(v) => onPatch({ active: v })}
            aria-label={u.active ? t("c.active") : t("c.inactive")}
          />
          <Label htmlFor={`active-${u.id}`} className="cursor-default text-xs text-muted-foreground">
            {u.active ? t("c.active") : t("c.inactive")}
          </Label>
        </div>
        {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : null}
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label={t("user.resetPw")}
          title={t("user.resetPw")}
          onClick={() => {
            setPw("");
            setPwOpen(true);
          }}
        >
          <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden />
        </Button>
      </div>

      {/* reset password (operation lead hands out logins) */}
      <Dialog open={pwOpen} onOpenChange={setPwOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {t("user.resetPw")} · {u.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor={`pw-${u.id}`}>{t("user.newPw")}</Label>
              <Input
                id={`pw-${u.id}`}
                type="text"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                className="mt-1.5 h-11"
                placeholder="••••••••"
                autoComplete="off"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">{t("user.pwRule")}</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => setPwOpen(false)}
            >
              {t("c.cancel")}
            </Button>
            <Button
              className="h-11"
              disabled={pw.length < 8 || pwBusy}
              onClick={() => {
                setPwBusy(true);
                onPatch({ password: pw });
                setPwBusy(false);
                setPwOpen(false);
              }}
            >
              {pwBusy ? t("c.loading") : t("c.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CreateUserDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("sales");
  const [lang, setLang] = useState<Lang>("en");
  const [team, setTeam] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim() || !email.trim() || password.length < 8) return;
    setBusy(true);
    try {
      await api("/users", {
        method: "POST",
        json: {
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          lang,
          team: team.trim() || null,
          phone: phone.trim() || null,
        },
      });
      toast.success(t("user.created"));
      onCreated();
      onClose();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("user.new")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nu-name">{t("user.name")}</Label>
            <Input id="nu-name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-email">{t("c.email")}</Label>
            <Input
              id="nu-email"
              type="email"
              inputMode="email"
              className="h-11"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-pw">{t("c.password")}</Label>
            <Input
              id="nu-pw"
              type="password"
              className="h-11"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("user.pwHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-role">{t("c.role")}</Label>
            <Select value={role} onValueChange={(r) => setRole(r as Role)}>
              <SelectTrigger id="nu-role" className="h-11 w-full" aria-label={t("c.role")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`role.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("user.roleHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-lang">{t("c.language")}</Label>
            <Select value={lang} onValueChange={(v) => setLang(v as Lang)}>
              <SelectTrigger id="nu-lang" className="h-11 w-full" aria-label={t("c.language")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["en", "bn", "zh"] as Lang[]).map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANG_LABEL[l]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-team">{t("c.team")}</Label>
            <Input id="nu-team" className="h-11" value={team} onChange={(e) => setTeam(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-phone">{t("c.phone")}</Label>
            <Input
              id="nu-phone"
              type="tel"
              inputMode="tel"
              className="h-11"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>
            {t("c.cancel")}
          </Button>
          <Button
            className="h-11"
            disabled={!name.trim() || !email.trim() || password.length < 8 || busy}
            onClick={() => void submit()}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t("user.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
