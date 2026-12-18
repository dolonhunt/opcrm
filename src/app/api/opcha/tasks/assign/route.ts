// OP CHA — POST /api/opcha/tasks/assign (admin only)
// Assign a task to a user: creates the OpTask (source "assigned",
// assignedById = me, date = dueDate ?? today) and records an OpAuditLog entry
// (entity "task", action "assign"). Toast-ready response: { task }.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { dhakaToday } from "@/lib/opcha/time";
import type { FailReason, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";
import { z } from "zod";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const Body = z.object({
  assigneeId: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  priority: z.number().int().min(1).max(4),
  dueDate: z
    .string()
    .regex(DATE_RE)
    .optional(),
  category: z.string().min(1).max(40).optional(),
});

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string;
  assignedById: string | null;
  source: string;
  priority: number;
  dueDate: string | null;
  date: string;
  category: string;
  status: string;
  progress: number;
  note: string | null;
  failReason: string | null;
  failNote: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function taskOut(t: TaskRow): Task {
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
    failReason: t.failReason as FailReason | null,
    failNote: t.failNote,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]);
    const body = Body.parse(await readJson(req));
    const title = body.title.trim();
    if (!title) throw new ApiError(422, "invalid");

    const assignee = await db.opUser.findUnique({ where: { id: body.assigneeId } });
    if (!assignee || !assignee.active) throw new ApiError(422, "invalid_assignee");

    const date = body.dueDate ?? dhakaToday();

    const row = await db.opTask.create({
      data: {
        title,
        description: body.description?.trim() || null,
        assigneeId: assignee.id,
        assignedById: me.id,
        source: "assigned",
        priority: body.priority,
        dueDate: body.dueDate ?? date,
        date,
        category: body.category ?? "general",
        status: "planned",
        progress: 0,
      },
    });

    await db.opAuditLog.create({
      data: {
        entity: "task",
        entityId: row.id,
        action: "assign",
        byId: me.id,
        diff: JSON.stringify([
          { field: "assigneeId", from: null, to: assignee.id },
          { field: "title", from: null, to: title },
          { field: "priority", from: null, to: String(body.priority) },
          { field: "date", from: null, to: date },
        ]),
      },
    });

    return ok({ task: taskOut(row) }, 201);
  } catch (e) {
    return fail(e);
  }
}
