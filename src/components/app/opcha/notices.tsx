"use client";
// OP CHA — notice board screen (org module, task 2-c): pinned/priority-sorted
// list, inline accordion expand with automatic mark-read, admin create/delete
// and read receipts (reader names + times derived from readBy + users list).
import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  ChevronDown,
  Loader2,
  Megaphone,
  Pin,
  Plus,
  Trash2,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { api, ApiClientError } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { Notice, NoticePriority, PublicUser } from "@/lib/opcha/types";
import { Badge, EmptyState, SkeletonRows } from "./ui-bits";
import type { ScreenProps } from "./shared";

interface NoticeItem extends Notice {
  createdByName: string;
  isRead: boolean;
  readCount: number;
  totalCount: number;
}

const PRIO_TONE: Record<NoticePriority, "rose" | "amber" | "slate"> = {
  urgent: "rose",
  high: "amber",
  normal: "slate",
};

/** toast that maps ApiClientError.code → i18n key, falling back to c.error. */
function toastApiError(e: unknown, t: (k: string) => string) {
  const code = e instanceof ApiClientError ? e.code : "";
  const msg = code ? t(`err.${code}`) : "";
  toast.error(!code || msg === `err.${code}` ? t("c.error") : msg);
}

export function NoticesScreen({ user }: ScreenProps) {
  const { t, fmtDate, fmtDateTime } = useI18n();
  const isAdmin = user.role === "admin";
  const [items, setItems] = useState<NoticeItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [readersOpen, setReadersOpen] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [userMap, setUserMap] = useState<Map<string, PublicUser>>(new Map());

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: NoticeItem[] }>("/notices");
      setItems(d.items);
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // admin: reader names for read receipts (readBy ids → users)
  useEffect(() => {
    if (!isAdmin) return;
    api<{ items: PublicUser[] }>("/users")
      .then((d) => setUserMap(new Map(d.items.map((u) => [u.id, u]))))
      .catch(() => {});
  }, [isAdmin]);

  function toggleExpand(n: NoticeItem) {
    const next = expanded === n.id ? null : n.id;
    setExpanded(next);
    if (next === n.id && !n.isRead) {
      // optimistic unread-dot removal, then confirm with the server stamp
      setItems((arr) => (arr ? arr.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) : arr));
      api<{ notice: NoticeItem }>(`/notices/${n.id}`, { method: "PATCH", json: { markRead: true } })
        .then((d) => {
          setItems((arr) => (arr ? arr.map((x) => (x.id === n.id ? d.notice : x)) : arr));
        })
        .catch(() => {
          setItems((arr) => (arr ? arr.map((x) => (x.id === n.id ? { ...x, isRead: false } : x)) : arr));
        });
    }
  }

  async function del(id: string) {
    try {
      await api(`/notices/${id}`, { method: "DELETE" });
      toast.success(t("notice.deleted"));
      setItems((arr) => (arr ? arr.filter((x) => x.id !== id) : arr));
      setExpanded((e) => (e === id ? null : e));
      setReadersOpen((e) => (e === id ? null : e));
    } catch (e) {
      toastApiError(e, t);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold">{t("nav.notices")}</h1>
        {isAdmin ? (
          <Button className="h-11" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("notice.new")}
          </Button>
        ) : null}
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : !items || items.length === 0 ? (
        <EmptyState title={t("notice.empty")} hint={t("notice.emptyHint")} icon={Megaphone} />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id} className="p-4">
              <button
                type="button"
                className="w-full text-left focus-visible:outline-none"
                onClick={() => toggleExpand(n)}
                aria-expanded={expanded === n.id}
              >
                <div className="flex items-start gap-2">
                  {!n.isRead ? (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
                  ) : (
                    <span className="mt-1.5 h-2 w-2 shrink-0" aria-hidden />
                  )}
                  {n.pinned ? (
                    <Pin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-label={t("notice.pinned")} />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{n.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {n.createdByName} · {fmtDateTime(n.createdAt)}
                    </p>
                  </div>
                  <Badge tone={PRIO_TONE[n.priority]} className="shrink-0">
                    {t(`notice.p_${n.priority}`)}
                  </Badge>
                  <ChevronDown
                    className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                      expanded === n.id ? "rotate-180" : ""
                    }`}
                    aria-hidden
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {!n.isRead ? <span className="sr-only">{t("notice.unread")} · </span> : null}
                    {t("notice.readBy", { n: n.readCount, t: n.totalCount })}
                  </span>
                  {n.expiresAt ? (
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                      {t("notice.expires", { date: fmtDate(n.expiresAt) })}
                    </span>
                  ) : null}
                </div>
              </button>

              {expanded === n.id ? (
                <div className="mt-3 space-y-3 border-t pt-3">
                  <p className="whitespace-pre-wrap text-sm">{n.body}</p>

                  {isAdmin ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" className="h-11 gap-1.5 text-rose-700 dark:text-rose-400">
                            <Trash2 className="h-4 w-4" aria-hidden />
                            {t("c.delete")}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t("notice.deleteConfirm")}</AlertDialogTitle>
                            <AlertDialogDescription>{t("notice.deleteHint")}</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="h-11">{t("c.cancel")}</AlertDialogCancel>
                            <AlertDialogAction className="h-11" onClick={() => void del(n.id)}>
                              {t("c.delete")}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>

                      <button
                        type="button"
                        className="flex min-h-11 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        onClick={() => setReadersOpen(readersOpen === n.id ? null : n.id)}
                        aria-expanded={readersOpen === n.id}
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            readersOpen === n.id ? "rotate-180" : ""
                          }`}
                          aria-hidden
                        />
                        {t("notice.readers")}
                      </button>
                    </div>
                  ) : null}

                  {isAdmin && readersOpen === n.id ? (
                    <ul className="space-y-1 rounded-lg bg-muted/50 p-2 text-xs">
                      {Object.entries(n.readBy)
                        .filter(([uid]) => userMap.has(uid))
                        .sort((a, b) => (a[1] < b[1] ? 1 : -1))
                        .map(([uid, at]) => (
                          <li key={uid} className="flex items-center justify-between gap-2">
                            <span className="font-medium">{userMap.get(uid)?.name}</span>
                            <span className="text-muted-foreground">{fmtDateTime(at)}</span>
                          </li>
                        ))}
                      {Object.keys(n.readBy).length === 0 ? (
                        <li className="text-muted-foreground">—</li>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}

      {createOpen ? (
        <CreateNoticeDialog onClose={() => setCreateOpen(false)} onCreated={() => void load()} />
      ) : null}
    </div>
  );
}

function CreateNoticeDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<NoticePriority>("normal");
  const [pinned, setPinned] = useState(false);
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      await api("/notices", {
        method: "POST",
        json: {
          title: title.trim(),
          body: body.trim(),
          priority,
          pinned,
          expiresAt: expiresOn ? `${expiresOn}T23:59:59+06:00` : null,
        },
      });
      toast.success(t("notice.created"));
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
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("notice.new")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nt-title">{t("notice.titleLabel")}</Label>
            <Input id="nt-title" className="h-11" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-body">{t("notice.body")}</Label>
            <Textarea
              id="nt-body"
              className="min-h-28"
              placeholder={t("notice.bodyPh")}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-prio">{t("notice.priority")}</Label>
            <Select value={priority} onValueChange={(v) => setPriority(v as NoticePriority)}>
              <SelectTrigger id="nt-prio" className="h-11 w-full" aria-label={t("notice.priority")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="normal">{t("notice.p_normal")}</SelectItem>
                <SelectItem value="high">{t("notice.p_high")}</SelectItem>
                <SelectItem value="urgent">{t("notice.p_urgent")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <Label htmlFor="nt-pin" className="text-sm">
              {t("notice.pin")}
            </Label>
            <Switch id="nt-pin" checked={pinned} onCheckedChange={setPinned} aria-label={t("notice.pin")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-exp">{t("notice.expiry")}</Label>
            <Input id="nt-exp" type="date" className="h-11" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>
            {t("c.cancel")}
          </Button>
          <Button className="h-11" disabled={!title.trim() || !body.trim() || busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t("notice.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
