// OP CHA — single notice: mark-read (everyone) / admin edit / admin delete (task 2-c).
// PATCH  /api/opcha/notices/[id]
//   - any signed-in user: { markRead: true } → server stamps readBy[me.id]=now (idempotent).
//   - admin: { title?, body?, priority?, pinned?, expiresAt? } → edit + audit.
// DELETE /api/opcha/notices/[id] (admin) → { ok: true } + audit.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";
import type { Notice } from "@/lib/opcha/types";

type NoticeRow = NonNullable<Awaited<ReturnType<typeof db.opNotice.findUnique>>>;

interface DiffEntry {
  field: string;
  from: unknown;
  to: unknown;
}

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

async function serializeItem(n: NoticeRow, viewerId: string) {
  const lite = await usersLite();
  const readBy = parseReadBy(n.readBy);
  return {
    ...toNotice(n),
    createdByName: lite.get(n.createdById)?.name ?? "—",
    isRead: readBy[viewerId] != null,
    readCount: Object.keys(readBy).filter((uid) => lite.has(uid)).length,
    totalCount: lite.size,
  };
}

type Ctx = { params: Promise<{ id: string }> };

const isoDateTime = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "invalid date");

const PatchBody = z.object({
  markRead: z.literal(true).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  body: z.string().trim().min(1).max(4000).optional(),
  priority: z.enum(["normal", "high", "urgent"]).optional(),
  pinned: z.boolean().optional(),
  expiresAt: isoDateTime.nullish(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const me = await requireUser();
    const { id } = await ctx.params;
    const n = await db.opNotice.findUnique({ where: { id } });
    if (!n) throw new ApiError(404, "notfound");
    const body = PatchBody.parse(await readJson(req));

    const wantsEdit =
      body.title !== undefined ||
      body.body !== undefined ||
      body.priority !== undefined ||
      body.pinned !== undefined ||
      body.expiresAt !== undefined;
    if (wantsEdit && me.role !== "admin") throw new ApiError(403, "forbidden");

    const readBy = parseReadBy(n.readBy);
    const diff: DiffEntry[] = [];
    const data: {
      title?: string;
      body?: string;
      priority?: string;
      pinned?: boolean;
      expiresAt?: Date | null;
      readBy?: string;
    } = {};

    // mark-read: server timestamp only, idempotent, never trusts the client.
    if (body.markRead && readBy[me.id] == null) {
      readBy[me.id] = new Date().toISOString();
      data.readBy = JSON.stringify(readBy);
    }

    if (body.title !== undefined && body.title !== n.title) {
      diff.push({ field: "title", from: n.title, to: body.title });
      data.title = body.title;
    }
    if (body.body !== undefined && body.body !== n.body) {
      diff.push({ field: "body", from: n.body, to: body.body });
      data.body = body.body;
    }
    if (body.priority !== undefined && body.priority !== n.priority) {
      diff.push({ field: "priority", from: n.priority, to: body.priority });
      data.priority = body.priority;
    }
    if (body.pinned !== undefined && body.pinned !== n.pinned) {
      diff.push({ field: "pinned", from: n.pinned, to: body.pinned });
      data.pinned = body.pinned;
    }
    if (body.expiresAt !== undefined) {
      const next = body.expiresAt ? new Date(body.expiresAt) : null;
      const prev = n.expiresAt;
      const same =
        (next == null && prev == null) ||
        (next && prev && next.getTime() === prev.getTime());
      if (!same) {
        diff.push({
          field: "expiresAt",
          from: prev ? prev.toISOString() : null,
          to: next ? next.toISOString() : null,
        });
        data.expiresAt = next;
      }
    }

    if (Object.keys(data).length > 0) {
      await db.opNotice.update({ where: { id }, data });
      if (diff.length > 0) {
        await db.opAuditLog.create({
          data: {
            entity: "notice",
            entityId: id,
            action: "update",
            byId: me.id,
            diff: JSON.stringify(diff),
          },
        });
      }
    }

    const updated = await db.opNotice.findUnique({ where: { id } });
    return ok({ notice: await serializeItem(updated ?? n, me.id) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const me = await requireUser(["admin"]);
    const { id } = await ctx.params;
    const n = await db.opNotice.findUnique({ where: { id } });
    if (!n) throw new ApiError(404, "notfound");
    await db.opNotice.delete({ where: { id } });
    await db.opAuditLog.create({
      data: {
        entity: "notice",
        entityId: id,
        action: "delete",
        byId: me.id,
        diff: JSON.stringify([{ field: "title", from: n.title, to: null }]),
      },
    });
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
