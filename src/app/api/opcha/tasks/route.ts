// OP CHA — /api/opcha/tasks
// GET  ?date=&userId=&page=  → Paged<Task & {assigneeName, assignedByName}>
//      Members/sales see only their own tasks (userId ignored); admin/ops/
//      viewer see any user or everyone. Default date = today; sorted by
//      priority asc, then createdAt asc.
// POST { assigneeId?, title, description?, priority, dueDate?, category?, source? }
//      member/sales create their own task (source "self", date = today);
//      admin/ops may create for anyone (source "assigned", date = dueDate ?? today).
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { dhakaToday, isValidDateStr } from "@/lib/opcha/time";
import { PAGE_SIZE } from "@/lib/opcha/types";
import type { FailReason, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";
import { z } from "zod";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const PostBody = z.object({
  assigneeId: z.string().min(1).optional(),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  priority: z.number().int().min(1).max(4),
  dueDate: z
    .string()
    .regex(DATE_RE)
    .optional(),
  category: z.string().min(1).max(40).optional(),
  source: z.enum(["self", "assigned", "unplanned", "meeting"]).optional(),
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

export async function GET(req: Request) {
  try {
    const me = await requireUser();
    const url = new URL(req.url);

    const dateParam = url.searchParams.get("date");
    if (dateParam !== null && !isValidDateStr(dateParam)) throw new ApiError(422, "invalid");
    const date = dateParam ?? dhakaToday();

    const pageRaw = Number(url.searchParams.get("page"));
    const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

    const userIdParam = url.searchParams.get("userId") ?? "";
    const scoped = me.role === "member" || me.role === "sales";
    const where = {
      date,
      ...(scoped || userIdParam ? { assigneeId: scoped ? me.id : userIdParam } : {}),
    };

    const [rows, total] = await Promise.all([
      db.opTask.findMany({
        where,
        orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      db.opTask.count({ where }),
    ]);

    const lite = await usersLite();
    const items = rows.map((r) => ({
      ...taskOut(r),
      assigneeName: lite.get(r.assigneeId)?.name ?? "—",
      assignedByName: r.assignedById ? (lite.get(r.assignedById)?.name ?? null) : null,
    }));

    return ok({ items, total, page, pageSize: PAGE_SIZE });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const me = await requireUser();
    if (me.role === "viewer") throw new ApiError(403, "forbidden");
    const body = PostBody.parse(await readJson(req));
    const title = body.title.trim();
    if (!title) throw new ApiError(422, "invalid");

    const today = dhakaToday();
    const canAssign = me.role === "admin" || me.role === "ops";
    const forOther = canAssign && !!body.assigneeId && body.assigneeId !== me.id;

    let assigneeId = me.id;
    let source: string = "self";
    let date = today;
    let assignedById: string | null = null;

    if (forOther) {
      const assignee = await db.opUser.findUnique({ where: { id: body.assigneeId! } });
      if (!assignee || !assignee.active) throw new ApiError(422, "invalid_assignee");
      assigneeId = assignee.id;
      source = body.source === "meeting" ? "meeting" : "assigned";
      date = body.dueDate ?? today;
      assignedById = me.id;
    } else {
      source = "self";
    }

    const row = await db.opTask.create({
      data: {
        title,
        description: body.description?.trim() || null,
        assigneeId,
        assignedById,
        source,
        priority: body.priority,
        dueDate: body.dueDate ?? date,
        date,
        category: body.category ?? "general",
        status: "planned",
        progress: 0,
      },
    });

    return ok({ task: taskOut(row) }, 201);
  } catch (e) {
    return fail(e);
  }
}
