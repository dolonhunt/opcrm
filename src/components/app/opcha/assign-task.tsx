"use client";
// OP CHA — AssignTaskScreen (admin): create a task for any active user
// (user picker sourced from GET /daily/overview?withUsers=1 so this screen
// never depends on the org module) and shows today's assignments
// (GET /tasks?date=today, filtered to source "assigned").
import { useCallback, useEffect, useState } from "react";
import { ClipboardPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { dhakaToday } from "@/lib/opcha/time";
import { TASK_CATEGORIES, type Paged, type Task, type UserLite } from "@/lib/opcha/types";
import { EmptyState, PriorityBadge, Section, SkeletonRows, TaskStatusBadge } from "./ui-bits";
import { apiErrText } from "./today";
import type { ScreenProps } from "./shared";

type TaskWithNames = Task & { assigneeName: string; assignedByName: string | null };
type PagedTasks = Paged<TaskWithNames>;

interface AssignForm {
  assigneeId: string;
  title: string;
  description: string;
  priority: number;
  category: string;
  dueDate: string;
}

const EMPTY_FORM: AssignForm = {
  assigneeId: "",
  title: "",
  description: "",
  priority: 2,
  category: "general",
  dueDate: "",
};

/* ---------------- module-scope subcomponents ---------------- */

function AssignedRow({ tk }: { tk: TaskWithNames }) {
  const { t, fmtDateTime } = useI18n();
  return (
    <li className="space-y-1.5 rounded-xl border p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug break-words">{tk.title}</p>
        <TaskStatusBadge status={tk.status} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityBadge priority={tk.priority} />
        <span className="text-xs text-muted-foreground">{tk.assigneeName}</span>
        <span className="text-[11px] text-muted-foreground/70">{fmtDateTime(tk.createdAt)}</span>
      </div>
    </li>
  );
}

/* ---------------- main screen ---------------- */

export function AssignTaskScreen({ user }: ScreenProps) {
  const { t } = useI18n();
  const today = dhakaToday();
  const [users, setUsers] = useState<UserLite[] | null>(null);
  const [recent, setRecent] = useState<TaskWithNames[] | null>(null);
  const [form, setForm] = useState<AssignForm>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const loadUsers = useCallback(
    () =>
      api<{ users?: UserLite[] }>("/daily/overview?withUsers=1")
        .then((res) => {
          setUsers(res.users ?? []);
        })
        .catch(() => {
          setUsers([]);
          toast.error(t("c.error"));
        }),
    [t]
  );

  const loadRecent = useCallback(
    () =>
      api<PagedTasks>(`/tasks?date=${today}&page=1`)
        .then((res) => {
          setRecent(res.items.filter((tk) => tk.source === "assigned"));
        })
        .catch(() => {
          setRecent([]);
          toast.error(t("c.error"));
        }),
    [t, today]
  );

  useEffect(() => {
    void loadUsers();
    void loadRecent();
  }, [loadUsers, loadRecent]);

  async function submit() {
    if (!form.assigneeId) {
      toast.error(t("assign.errUser"));
      return;
    }
    if (!form.title.trim()) {
      toast.error(t("assign.errTitle"));
      return;
    }
    setBusy(true);
    try {
      await api("/tasks/assign", {
        method: "POST",
        json: {
          assigneeId: form.assigneeId,
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          priority: form.priority,
          category: form.category,
          dueDate: form.dueDate || undefined,
        },
      });
      toast.success(t("assign.ok"));
      setForm({ ...EMPTY_FORM });
      await loadRecent();
    } catch (e) {
      toast.error(apiErrText(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-semibold tracking-tight">{t("nav.assignTask")}</h1>
        <span className="text-xs text-muted-foreground">{t(`role.${user.role}`)}</span>
      </div>

      {/* assignment form */}
      <Section title={t("assign.form")}>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="as-assignee">{t("task.fieldAssignee")}</Label>
            <Select value={form.assigneeId} onValueChange={(v) => setForm((f) => ({ ...f, assigneeId: v }))}>
              <SelectTrigger id="as-assignee" className="h-11 w-full">
                <SelectValue placeholder={t("c.selectUser")} />
              </SelectTrigger>
              <SelectContent>
                {(users ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name} · {t(`role.${u.role}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="as-title">{t("task.fieldTitle")}</Label>
            <Input
              id="as-title"
              className="h-11"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder={t("task.titlePh")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="as-desc">{t("task.fieldDesc")}</Label>
            <Textarea
              id="as-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder={t("task.descPh")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("task.fieldPriority")}</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              className="w-full"
              value={String(form.priority)}
              onValueChange={(v) => v && setForm((f) => ({ ...f, priority: Number(v) }))}
              aria-label={t("task.fieldPriority")}
            >
              {[1, 2, 3, 4].map((p) => (
                <ToggleGroupItem key={p} value={String(p)} className="h-11 flex-1" aria-label={t(`task.p${p}`)}>
                  P{p}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-cat">{t("task.fieldCategory")}</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                <SelectTrigger id="as-cat" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TASK_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`task.cat_${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-due">
                {t("task.fieldDue")} <span className="text-muted-foreground">({t("c.optional")})</span>
              </Label>
              <Input
                id="as-due"
                type="date"
                className="h-11"
                value={form.dueDate}
                min={today}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </div>
          </div>

          <Button type="button" className="h-11 w-full" disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardPlus className="h-4 w-4" />}
            {t("assign.submit")}
          </Button>
        </div>
      </Section>

      {/* today's assignments */}
      <Section title={t("assign.recent")}>
        {!recent ? (
          <SkeletonRows rows={3} />
        ) : recent.length === 0 ? (
          <EmptyState title={t("assign.recentEmpty")} />
        ) : (
          <ul className="max-h-96 space-y-2 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30">
            {recent.map((tk) => (
              <AssignedRow key={tk.id} tk={tk} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
