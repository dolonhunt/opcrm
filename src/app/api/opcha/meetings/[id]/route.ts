// OP CHA — meeting detail, update and action-item → task conversion (task 2-c).
// GET   /api/opcha/meetings/[id]  → { meeting: Meeting & { attendeeNames, actionItems & ownerName } }
// PATCH /api/opcha/meetings/[id]  → admin: notes/decisions/actionItems replace, or
//         action { type:"convert", index, assigneeId, due? } → creates an OpTask
//         (source "meeting") and stamps the action item's taskId. Audit on every change.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { dhakaToday, isValidDateStr } from "@/lib/opcha/time";
import { z } from "zod";
import type { ActionItem, FailReason, Meeting, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";

type MeetingRow = NonNullable<Awaited<ReturnType<typeof db.opMeeting.findUnique>>>;
type TaskRow = NonNullable<Awaited<ReturnType<typeof db.opTask.findUnique>>>;

interface DiffEntry {
  field: string;
  from: unknown;
  to: unknown;
}

function parseAttendees(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseActionItems(raw: string): ActionItem[] {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.map((it) => ({
      text: typeof it?.text === "string" ? it.text : "",
      ownerId: typeof it?.ownerId === "string" ? it.ownerId : null,
      due: typeof it?.due === "string" ? it.due : null,
      taskId: typeof it?.taskId === "string" ? it.taskId : null,
    }));
  } catch {
    return [];
  }
}

function toMeeting(m: MeetingRow): Meeting {
  return {
    id: m.id,
    title: m.title,
    date: m.date.toISOString(),
    attendees: parseAttendees(m.attendees),
    agenda: m.agenda,
    notes: m.notes,
    decisions: m.decisions,
    actionItems: parseActionItems(m.actionItems),
    createdById: m.createdById,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

function toTask(t: TaskRow): Task {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    assigneeId: t.assigneeId,
    assignedById: t.assignedById,
    source: t.source as TaskSource,
    priority: t.priority,
    dueDate: t.dueDate,
    date: t.date,
    category: t.category,
    status: t.status as TaskStatus,
    progress: t.progress,
    note: t.note,
    failReason: t.failReason as FailReason,
    failNote: t.failNote,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireUser();
    const { id } = await ctx.params;
    const m = await db.opMeeting.findUnique({ where: { id } });
    if (!m) throw new ApiError(404, "notfound");
    const lite = await usersLite();
    const attendees = parseAttendees(m.attendees);
    const items = parseActionItems(m.actionItems);
    return ok({
      meeting: {
        ...toMeeting(m),
        attendeeNames: attendees.map((aid) => lite.get(aid)?.name ?? "—"),
        actionItems: items.map((it) => ({
          ...it,
          ownerName: it.ownerId ? lite.get(it.ownerId)?.name ?? null : null,
        })),
      },
    });
  } catch (e) {
    return fail(e);
  }
}

const isoDate = z.string().refine((v) => isValidDateStr(v), "expected YYYY-MM-DD");

const ActionItemIn = z.object({
  text: z.string().trim().min(1).max(300),
  ownerId: z.string().min(1).nullish(),
  due: isoDate.nullish(),
  taskId: z.string().min(1).nullish(),
});

const ConvertIn = z.object({
  type: z.literal("convert"),
  index: z.number().int().min(0),
  assigneeId: z.string().min(1),
  due: isoDate.nullish(),
});

const PatchBody = z.object({
  notes: z.string().max(5000).nullish(),
  decisions: z.string().max(5000).nullish(),
  actionItems: z.array(ActionItemIn).max(100).optional(),
  action: ConvertIn.optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const me = await requireUser(["admin"]);
    const { id } = await ctx.params;
    const m = await db.opMeeting.findUnique({ where: { id } });
    if (!m) throw new ApiError(404, "notfound");
    const body = PatchBody.parse(await readJson(req));

    const items = parseActionItems(m.actionItems);
    const diff: DiffEntry[] = [];
    const data: { notes?: string | null; decisions?: string | null; actionItems?: string } = {};

    if (body.notes !== undefined && body.notes !== m.notes) {
      diff.push({ field: "notes", from: m.notes, to: body.notes ?? null });
      data.notes = body.notes ? body.notes : null;
    }
    if (body.decisions !== undefined && body.decisions !== m.decisions) {
      diff.push({ field: "decisions", from: m.decisions, to: body.decisions ?? null });
      data.decisions = body.decisions ? body.decisions : null;
    }
    if (body.actionItems !== undefined) {
      const replaced = body.actionItems.map((it) => ({
        text: it.text,
        ownerId: it.ownerId ?? null,
        due: it.due ?? null,
        taskId: it.taskId ?? null,
      }));
      diff.push({ field: "actionItems", from: items.length, to: replaced.length });
      data.actionItems = JSON.stringify(replaced);
      items.length = 0;
      items.push(...replaced);
    }
    let taskRow: TaskRow | null = null;
    if (body.action) {
      const { index, assigneeId, due } = body.action;
      if (index >= items.length) {
        throw new ApiError(422, "invalid", "action item index out of range");
      }
      const item = items[index];
      if (item.taskId) throw new ApiError(422, "already_converted");
      const assignee = await db.opUser.findUnique({ where: { id: assigneeId } });
      if (!assignee || !assignee.active) {
        throw new ApiError(422, "invalid", "assignee must be an active user");
      }
      taskRow = await db.opTask.create({
        data: {
          title: item.text,
          assigneeId,
          assignedById: me.id,
          source: "meeting",
          priority: 2,
          date: dhakaToday(),
          dueDate: item.due ?? due ?? null,
          category: "general",
          status: "planned",
          progress: 0,
        },
      });
      items[index] = { ...item, taskId: taskRow.id };
      diff.push({ field: `actionItems[${index}].taskId`, from: null, to: taskRow.id });
      data.actionItems = JSON.stringify(items);
    }

    // idempotent: an empty (no-op) patch just returns the current meeting.
    const hasChanges = Object.keys(data).length > 0;
    const updated = hasChanges ? await db.opMeeting.update({ where: { id }, data }) : m;
    if (hasChanges) {
      await db.opAuditLog.create({
        data: {
          entity: "meeting",
          entityId: id,
          action: taskRow ? "convert_action_item" : "update",
          byId: me.id,
          diff: JSON.stringify(diff),
        },
      });
    }

    const lite = await usersLite();
    const attendees = parseAttendees(updated.attendees);
    const finalItems = parseActionItems(updated.actionItems);
    return ok({
      meeting: {
        ...toMeeting(updated),
        attendeeNames: attendees.map((aid) => lite.get(aid)?.name ?? "—"),
        actionItems: finalItems.map((it) => ({
          ...it,
          ownerName: it.ownerId ? lite.get(it.ownerId)?.name ?? null : null,
        })),
      },
      ...(taskRow ? { task: toTask(taskRow) } : {}),
    });
  } catch (e) {
    return fail(e);
  }
}
