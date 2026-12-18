// OP CHA — PATCH/DELETE /api/opcha/tasks/[id]
// PATCH { status?, progress?, note?, failReason?, failNote? } — assignee or
// admin. Enforces: partial/not_done requires failReason + failNote (≤140
// chars) → 422 "fail_reason_required"; done forces progress (default 100).
// DELETE — admin only → { ok: true } (audit-logged).
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { FAIL_REASONS } from "@/lib/opcha/types";
import type { FailReason, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";
import { z } from "zod";

const Body = z.object({
  status: z.enum(["planned", "done", "partial", "not_done"]).optional(),
  progress: z.number().int().min(0).max(100).optional(),
  note: z.string().max(500).optional(),
  failReason: z.string().optional(),
  failNote: z.string().optional(),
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

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireUser();
    const { id } = await ctx.params;
    const body = Body.parse(await readJson(req));

    const task = await db.opTask.findUnique({ where: { id } });
    if (!task) throw new ApiError(404, "not_found");
    if (me.role !== "admin" && task.assigneeId !== me.id) throw new ApiError(403, "forbidden");

    if (body.failReason !== undefined) {
      const r = body.failReason.trim();
      if (!r || !(FAIL_REASONS as string[]).includes(r)) throw new ApiError(422, "invalid");
    }
    if (body.failNote !== undefined && body.failNote.trim().length > 140) {
      throw new ApiError(422, "fail_reason_required");
    }

    if (body.status === "partial" || body.status === "not_done") {
      const reason = (body.failReason ?? task.failReason ?? "").trim();
      const note = (body.failNote ?? task.failNote ?? "").trim();
      if (!reason || !note || note.length > 140 || !(FAIL_REASONS as string[]).includes(reason)) {
        throw new ApiError(422, "fail_reason_required");
      }
    }

    const progress =
      body.status === "done"
        ? body.progress ?? 100
        : body.status === "not_done"
          ? body.progress ?? 0
          : body.progress ?? task.progress;

    const data: {
      status?: string;
      progress?: number;
      note?: string | null;
      failReason?: string | null;
      failNote?: string | null;
    } = {};
    if (body.status !== undefined) data.status = body.status;
    if (body.progress !== undefined || body.status !== undefined) data.progress = progress;
    if (body.note !== undefined) data.note = body.note.trim() || null;
    if (body.status === "done") {
      data.failReason = null;
      data.failNote = null;
    } else {
      if (body.failReason !== undefined) data.failReason = body.failReason.trim() || null;
      if (body.failNote !== undefined) data.failNote = body.failNote.trim() || null;
    }

    const row = await db.opTask.update({ where: { id }, data });
    return ok({ task: taskOut(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireUser(["admin"]);
    const { id } = await ctx.params;
    const task = await db.opTask.findUnique({ where: { id } });
    if (!task) throw new ApiError(404, "not_found");

    await db.$transaction([
      db.opTask.delete({ where: { id } }),
      db.opAuditLog.create({
        data: {
          entity: "task",
          entityId: id,
          action: "delete",
          byId: me.id,
          diff: JSON.stringify([{ field: "title", from: task.title, to: null }]),
        },
      }),
    ]);

    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
