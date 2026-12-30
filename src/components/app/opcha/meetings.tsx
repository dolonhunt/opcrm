"use client";
// OP CHA — meetings screen (org module, task 2-c): list, detail with
// notes/decisions editing (admin), action items + convert-to-task, create dialog.
import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, CheckCircle2, ChevronLeft, Loader2, ListTodo, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { api, ApiClientError } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { ActionItem, Meeting, Paged, PublicUser, Task } from "@/lib/opcha/types";
import { Badge, EmptyState, PageBar, Section, SkeletonRows } from "./ui-bits";
import type { ScreenProps } from "./shared";

interface MeetingListItem extends Meeting {
  attendeeNames: string[];
}

interface ActionItemDTO extends ActionItem {
  ownerName: string | null;
}

interface MeetingDetailDTO extends Omit<Meeting, "actionItems"> {
  attendeeNames: string[];
  actionItems: ActionItemDTO[];
}

const NONE = "__none__";
const SCROLLBOX =
  "max-h-56 overflow-y-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 dark:[&::-webkit-scrollbar-thumb]:bg-slate-600";

/** toast that maps ApiClientError.code → i18n key, falling back to c.error. */
function toastApiError(e: unknown, t: (k: string) => string) {
  const code = e instanceof ApiClientError ? e.code : "";
  const msg = code ? t(`err.${code}`) : "";
  toast.error(!code || msg === `err.${code}` ? t("c.error") : msg);
}

/** datetime-local value ("YYYY-MM-DDTHH:mm") → ISO in Dhaka local time. */
function dhakaIsoFromLocal(v: string): string {
  return v.length === 16 ? `${v}:00+06:00` : `${v}+06:00`;
}

export function MeetingsScreen({ user }: ScreenProps) {
  const { t } = useI18n();
  const isAdmin = user.role === "admin";
  const [list, setList] = useState<Paged<MeetingListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(
    async (p: number) => {
      try {
        const res = await api<Paged<MeetingListItem>>(`/meetings?page=${p}`);
        setList(res);
        setPage(p);
      } catch (e) {
        toastApiError(e, t);
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  useEffect(() => {
    if (!isAdmin) return;
    api<{ items: PublicUser[] }>("/users")
      .then((d) => setUsers(d.items.filter((u) => u.active)))
      .catch(() => {});
  }, [isAdmin]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold">{t("nav.meetings")}</h1>
        {isAdmin ? (
          <Button className="h-11" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("meet.new")}
          </Button>
        ) : null}
      </div>

      {openId ? (
        <MeetingDetail
          key={openId}
          id={openId}
          user={user}
          users={users}
          onBack={() => setOpenId(null)}
          onChanged={() => void load(page)}
        />
      ) : loading ? (
        <SkeletonRows rows={4} />
      ) : !list || list.items.length === 0 ? (
        <EmptyState title={t("meet.empty")} hint={t("meet.emptyHint")} icon={CalendarPlus} />
      ) : (
        <div className="space-y-3">
          {list.items.map((m) => (
            <MeetingCard key={m.id} m={m} onOpen={() => setOpenId(m.id)} />
          ))}
          <PageBar
            page={page}
            total={list.total}
            pageSize={list.pageSize}
            onPage={(p) => {
              setLoading(true);
              void load(p);
            }}
          />
        </div>
      )}

      {createOpen ? (
        <CreateMeetingDialog
          users={users}
          onClose={() => setCreateOpen(false)}
          onCreated={() => void load(1)}
        />
      ) : null}
    </div>
  );
}

function MeetingCard({ m, onOpen }: { m: MeetingListItem; onOpen: () => void }) {
  const { t, fmtDateTime } = useI18n();
  return (
    <button type="button" className="block w-full text-left focus-visible:outline-none" onClick={onOpen}>
      <Card className="p-4 transition-colors hover:bg-muted/50">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{m.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{fmtDateTime(m.date)}</p>
          </div>
          <Badge tone="teal" className="shrink-0">
            {t("meet.aiCount", { n: m.actionItems.length })}
          </Badge>
        </div>
        {m.attendeeNames.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {m.attendeeNames.map((name, i) => (
              <span
                key={`${name}-${i}`}
                className="rounded-full border bg-muted/60 px-2 py-0.5 text-[11px] leading-4 text-muted-foreground"
              >
                {name}
              </span>
            ))}
          </div>
        ) : null}
      </Card>
    </button>
  );
}

function MeetingDetail({
  id,
  user,
  users,
  onBack,
  onChanged,
}: {
  id: string;
  user: PublicUser;
  users: PublicUser[];
  onBack: () => void;
  onChanged: () => void;
}) {
  const { t, fmtDateTime, fmtDate } = useI18n();
  const isAdmin = user.role === "admin";
  const [meeting, setMeeting] = useState<MeetingDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState("");
  const [decisions, setDecisions] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // add action item form
  const [aiText, setAiText] = useState("");
  const [aiOwner, setAiOwner] = useState("");
  const [aiDue, setAiDue] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  // convert dialog
  const [convIndex, setConvIndex] = useState<number | null>(null);
  const [convAssignee, setConvAssignee] = useState("");
  const [convDue, setConvDue] = useState("");
  const [convBusy, setConvBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ meeting: MeetingDetailDTO }>(`/meetings/${id}`);
      setMeeting(res.meeting);
      setNotes(res.meeting.notes ?? "");
      setDecisions(res.meeting.decisions ?? "");
      setDirty(false);
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveNotes() {
    if (!meeting) return;
    setSaving(true);
    try {
      const res = await api<{ meeting: MeetingDetailDTO }>(`/meetings/${id}`, {
        method: "PATCH",
        json: { notes: notes || null, decisions: decisions || null },
      });
      setMeeting(res.meeting);
      setNotes(res.meeting.notes ?? "");
      setDecisions(res.meeting.decisions ?? "");
      setDirty(false);
      toast.success(t("meet.updated"));
      onChanged();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  async function addActionItem() {
    if (!meeting || !aiText.trim()) return;
    setAiBusy(true);
    try {
      const items = meeting.actionItems.map((it) => ({
        text: it.text,
        ownerId: it.ownerId,
        due: it.due,
        taskId: it.taskId,
      }));
      items.push({ text: aiText.trim(), ownerId: aiOwner || null, due: aiDue || null, taskId: null });
      const res = await api<{ meeting: MeetingDetailDTO }>(`/meetings/${id}`, {
        method: "PATCH",
        json: { actionItems: items },
      });
      setMeeting(res.meeting);
      setAiText("");
      setAiOwner("");
      setAiDue("");
      toast.success(t("meet.aiAdded"));
      onChanged();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setAiBusy(false);
    }
  }

  async function convert() {
    if (convIndex == null || !convAssignee) return;
    setConvBusy(true);
    try {
      const res = await api<{ meeting: MeetingDetailDTO; task?: Task }>(`/meetings/${id}`, {
        method: "PATCH",
        json: {
          action: { type: "convert", index: convIndex, assigneeId: convAssignee, due: convDue || null },
        },
      });
      setMeeting(res.meeting);
      toast.success(t("meet.convertDone"));
      setConvIndex(null);
      setConvAssignee("");
      setConvDue("");
      onChanged();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setConvBusy(false);
    }
  }

  if (loading || !meeting) {
    return <SkeletonRows rows={5} />;
  }

  const convItem = convIndex != null ? meeting.actionItems[convIndex] : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          onClick={onBack}
          aria-label={t("c.back")}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Button>
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold">{meeting.title}</h2>
          <p className="text-xs text-muted-foreground">{fmtDateTime(meeting.date)}</p>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("meet.attendees")}
        </p>
        {meeting.attendeeNames.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {meeting.attendeeNames.map((name, i) => (
              <span
                key={`${name}-${i}`}
                className="rounded-full border bg-muted/60 px-2 py-0.5 text-[11px] leading-4 text-muted-foreground"
              >
                {name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">—</p>
        )}
      </div>

      <Section title={t("meet.agenda")}>
        <p className="whitespace-pre-wrap text-sm">{meeting.agenda || t("meet.noAgenda")}</p>
      </Section>

      {isAdmin ? (
        <Section title={`${t("meet.notes")} / ${t("meet.decisions")}`}>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="mt-notes">{t("meet.notes")}</Label>
              <Textarea
                id="mt-notes"
                className="min-h-20"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-decisions">{t("meet.decisions")}</Label>
              <Textarea
                id="mt-decisions"
                className="min-h-20"
                value={decisions}
                onChange={(e) => {
                  setDecisions(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <Button className="h-11 w-full sm:w-auto" disabled={!dirty || saving} onClick={() => void saveNotes()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t("c.save")}
            </Button>
          </div>
        </Section>
      ) : (
        <>
          <Section title={t("meet.notes")}>
            <p className="whitespace-pre-wrap text-sm">{meeting.notes || t("meet.noNotes")}</p>
          </Section>
          <Section title={t("meet.decisions")}>
            <p className="whitespace-pre-wrap text-sm">{meeting.decisions || t("meet.noDecisions")}</p>
          </Section>
        </>
      )}

      <Section title={t("meet.actionItems")}>
        {meeting.actionItems.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("meet.noAi")}</p>
        ) : (
          <ul className="space-y-2">
            {meeting.actionItems.map((it, i) => (
              <li key={i} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium">{it.text}</p>
                  {it.taskId ? (
                    <Badge tone="emerald" className="shrink-0">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      {t("meet.converted")}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("meet.owner")}: <span className="font-medium">{it.ownerName ?? t("meet.unassigned")}</span>
                  {it.due ? ` · ${t("meet.due")}: ${fmtDate(it.due)}` : ""}
                </p>
                {isAdmin && !it.taskId ? (
                  <Button
                    variant="outline"
                    className="mt-2 h-9 gap-1.5 text-xs"
                    onClick={() => {
                      setConvIndex(i);
                      setConvAssignee(it.ownerId ?? "");
                      setConvDue(it.due ?? "");
                    }}
                  >
                    <ListTodo className="h-3.5 w-3.5" aria-hidden />
                    {t("meet.convert")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {isAdmin ? (
          <div className="mt-3 space-y-2 rounded-lg border border-dashed p-3">
            <Input
              placeholder={t("meet.aiTextPh")}
              className="h-11"
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
              aria-label={t("meet.aiTextPh")}
            />
            <div className="flex flex-wrap gap-2">
              <Select value={aiOwner || NONE} onValueChange={(v) => setAiOwner(v === NONE ? "" : v)}>
                <SelectTrigger className="h-11 min-w-40 flex-1" aria-label={t("meet.owner")}>
                  <SelectValue placeholder={t("meet.unassigned")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("meet.unassigned")}</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} · {t(`role.${u.role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                className="h-11 w-40"
                value={aiDue}
                onChange={(e) => setAiDue(e.target.value)}
                aria-label={t("meet.due")}
              />
              <Button className="h-11" disabled={!aiText.trim() || aiBusy} onClick={() => void addActionItem()}>
                {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {t("meet.addAi")}
              </Button>
            </div>
          </div>
        ) : null}
      </Section>

      <Dialog open={convIndex != null} onOpenChange={(o) => !o && setConvIndex(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("meet.convertTitle")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {convItem ? <p className="rounded-lg bg-muted p-3 text-sm font-medium">{convItem.text}</p> : null}
            <div className="space-y-1.5">
              <Label>{t("meet.assignee")}</Label>
              <Select value={convAssignee || NONE} onValueChange={(v) => setConvAssignee(v === NONE ? "" : v)}>
                <SelectTrigger className="h-11 w-full" aria-label={t("meet.assignee")}>
                  <SelectValue placeholder={t("c.selectUser")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("c.selectUser")}</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} · {t(`role.${u.role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-conv-due">{t("meet.due")}</Label>
              <Input
                id="mt-conv-due"
                type="date"
                className="h-11"
                value={convDue}
                onChange={(e) => setConvDue(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConvIndex(null)}>
              {t("c.cancel")}
            </Button>
            <Button className="h-11" disabled={!convAssignee || convBusy} onClick={() => void convert()}>
              {convBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t("meet.convert")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateMeetingDialog({
  users,
  onClose,
  onCreated,
}: {
  users: PublicUser[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [dt, setDt] = useState("");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [agenda, setAgenda] = useState("");
  const [busy, setBusy] = useState(false);
  const picked = Object.entries(sel).filter(([, v]) => v).map(([k]) => k);

  function toggle(id: string) {
    setSel((s) => ({ ...s, [id]: !s[id] }));
  }

  async function submit() {
    if (!title.trim() || !dt) return;
    setBusy(true);
    try {
      await api("/meetings", {
        method: "POST",
        json: {
          title: title.trim(),
          date: dhakaIsoFromLocal(dt),
          attendees: picked,
          agenda: agenda.trim() || null,
        },
      });
      toast.success(t("meet.created"));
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
          <DialogTitle>{t("meet.new")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="mt-title">{t("meet.titleLabel")}</Label>
            <Input
              id="mt-title"
              className="h-11"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-dt">{t("meet.datetime")}</Label>
            <Input
              id="mt-dt"
              type="datetime-local"
              className="h-11"
              value={dt}
              onChange={(e) => setDt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("meet.attendees")}</Label>
            <div className={`rounded-lg border p-1 ${SCROLLBOX}`}>
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-muted/60"
                  onClick={() => toggle(u.id)}
                >
                  <Checkbox
                    checked={!!sel[u.id]}
                    onClick={(e) => e.stopPropagation()}
                    onCheckedChange={() => toggle(u.id)}
                    aria-label={u.name}
                  />
                  <span className="flex-1 text-sm">{u.name}</span>
                  <span className="text-xs text-muted-foreground">{t(`role.${u.role}`)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-agenda">{t("meet.agenda")}</Label>
            <Textarea
              id="mt-agenda"
              className="min-h-20"
              placeholder={t("meet.agendaPh")}
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>
            {t("c.cancel")}
          </Button>
          <Button className="h-11" disabled={!title.trim() || !dt || busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t("meet.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
