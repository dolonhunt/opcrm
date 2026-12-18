// OP CHA — notice board list + create (org module, task 2-c).
// GET  /api/opcha/notices → { items: (Notice & { createdByName, isRead, readCount, totalCount })[] }
//      expired notices filtered out; sort pinned desc → priority desc → createdAt desc.
// POST /api/opcha/notices → admin create + audit.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";
import type { Notice } from "@/lib/opcha/types";

type NoticeRow = NonNullable<Awaited<ReturnType<typeof db.opNotice.findUnique>>>;

function parseReadBy(raw: string): Record<string, string> {
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const out: Record<string, string> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (typeof val === "string") out[k] = val;
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

function toNotice(n: NoticeRow): Notice {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    priority: (n.priority as Notice["priority"]) ?? "normal",
    pinned: n.pinned,
    expiresAt: n.expiresAt ? n.expiresAt.toISOString() : null,
    readBy: parseReadBy(n.readBy),
    createdById: n.createdById,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

const PRIORITY_W: Record<string, number> = { urgent: 3, high: 2, normal: 1 };

export async function GET() {
  try {
    const me = await requireUser();
    const lite = await usersLite();
    const now = new Date();
    const rows = await db.opNotice.findMany({
      where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    });
    rows.sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        (PRIORITY_W[b.priority] ?? 1) - (PRIORITY_W[a.priority] ?? 1) ||
        b.createdAt.getTime() - a.createdAt.getTime()
    );
    const items = rows.map((n) => {
      const readBy = parseReadBy(n.readBy);
      return {
        ...toNotice(n),
        createdByName: lite.get(n.createdById)?.name ?? "—",
        isRead: readBy[me.id] != null,
        readCount: Object.keys(readBy).filter((uid) => lite.has(uid)).length,
        totalCount: lite.size,
      };
    });
    return ok({ items });
  } catch (e) {
    return fail(e);
  }
}

const CreateBody = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(1).max(4000),
  priority: z.enum(["normal", "high", "urgent"]).default("normal"),
  pinned: z.boolean().default(false),
  expiresAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "invalid date")
    .nullish(),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]);
    const body = CreateBody.parse(await readJson(req));
    const lite = await usersLite();
    const notice = await db.opNotice.create({
      data: {
        title: body.title,
        body: body.body,
        priority: body.priority,
        pinned: body.pinned,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        readBy: "{}",
        createdById: me.id,
      },
    });
    await db.opAuditLog.create({
      data: {
        entity: "notice",
        entityId: notice.id,
        action: "create",
        byId: me.id,
        diff: JSON.stringify([
          { field: "title", from: null, to: notice.title },
          { field: "priority", from: null, to: notice.priority },
        ]),
      },
    });
    return ok({
      notice: {
        ...toNotice(notice),
        createdByName: me.name,
        isRead: false,
        readCount: 0,
        totalCount: lite.size,
      },
    });
  } catch (e) {
    return fail(e);
  }
}
