// OP CHA — user admin updates (org module, task 2-c).
// PATCH /api/opcha/users/[id] (admin) → { role?, active?, team?, name?, phone?, lang? }
//   role/active changes always appear in the audit diff; admins cannot
//   deactivate their own account (422 cannot_deactivate_self).
import { db } from "@/lib/db";
import { requireUser, toPublicUser } from "@/lib/opcha/auth";
import { hashPassword } from "@/lib/opcha/hash";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };

interface DiffEntry {
  field: string;
  from: unknown;
  to: unknown;
}

const optStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const PatchBody = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(["admin", "sales"]).optional(),
  active: z.boolean().optional(),
  team: optStr(40).optional(),
  phone: optStr(30).optional(),
  lang: z.enum(["en", "bn", "zh"]).optional(),
  // operation lead can hand out a new password (e.g. a forgotten one)
  password: z.string().min(8).max(72).optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const me = await requireUser(["admin"]);
    const { id } = await ctx.params;
    const target = await db.opUser.findUnique({ where: { id } });
    if (!target) throw new ApiError(404, "notfound");
    const body = PatchBody.parse(await readJson(req));

    if (body.active === false && id === me.id) {
      throw new ApiError(422, "cannot_deactivate_self");
    }

    const diff: DiffEntry[] = [];
    const data: {
      name?: string;
      role?: string;
      active?: boolean;
      team?: string | null;
      phone?: string | null;
      lang?: string;
      passwordHash?: string;
    } = {};

    if (body.name !== undefined && body.name !== target.name) {
      diff.push({ field: "name", from: target.name, to: body.name });
      data.name = body.name;
    }
    if (body.role !== undefined && body.role !== target.role) {
      diff.push({ field: "role", from: target.role, to: body.role });
      data.role = body.role;
    }
    if (body.active !== undefined && body.active !== target.active) {
      diff.push({ field: "active", from: target.active, to: body.active });
      data.active = body.active;
    }
    if (body.team !== undefined && body.team !== target.team) {
      diff.push({ field: "team", from: target.team, to: body.team });
      data.team = body.team;
    }
    if (body.phone !== undefined && body.phone !== target.phone) {
      diff.push({ field: "phone", from: target.phone, to: body.phone });
      data.phone = body.phone;
    }
    if (body.lang !== undefined && body.lang !== target.lang) {
      diff.push({ field: "lang", from: target.lang, to: body.lang });
      data.lang = body.lang;
    }
    if (body.password !== undefined) {
      diff.push({ field: "password", from: "••••", to: "••••" });
      data.passwordHash = hashPassword(body.password);
    }

    let user = target;
    if (Object.keys(data).length > 0) {
      user = await db.opUser.update({ where: { id }, data });
      await db.opAuditLog.create({
        data: {
          entity: "user",
          entityId: id,
          action: "update",
          byId: me.id,
          diff: JSON.stringify(diff),
        },
      });
    }
    return ok({ user: toPublicUser(user) });
  } catch (e) {
    return fail(e);
  }
}
