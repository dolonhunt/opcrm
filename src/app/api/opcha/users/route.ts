// OP CHA — users admin: list + create (org module, task 2-c).
// GET  /api/opcha/users (admin) → { items: PublicUser[] } sorted by role then name,
//      inactive users included.
// POST /api/opcha/users (admin) → create user (scrypt hash); duplicate email → 409.
import { db } from "@/lib/db";
import { requireUser, toPublicUser } from "@/lib/opcha/auth";
import { hashPassword } from "@/lib/opcha/hash";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { ROLES, type Role } from "@/lib/opcha/types";
import { z } from "zod";

const ROLE_ORDER: Role[] = ROLES; // admin, member, ops, sales, viewer

export async function GET() {
  try {
    await requireUser(["admin"]);
    const rows = await db.opUser.findMany();
    rows.sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role as Role) - ROLE_ORDER.indexOf(b.role as Role) ||
        a.name.localeCompare(b.name)
    );
    return ok({ items: rows.map(toPublicUser) });
  } catch (e) {
    return fail(e);
  }
}

/** optional nullable string; empty string normalises to null. */
const optStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const CreateBody = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
  role: z.enum(["admin", "member", "ops", "sales", "viewer"]),
  lang: z.enum(["en", "bn", "zh"]).default("en"),
  team: optStr(40),
  phone: optStr(30),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]);
    const body = CreateBody.parse(await readJson(req));
    const existing = await db.opUser.findUnique({ where: { email: body.email } });
    if (existing) throw new ApiError(409, "duplicate");
    const user = await db.opUser.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash: hashPassword(body.password),
        role: body.role,
        lang: body.lang,
        active: true,
        team: body.team,
        phone: body.phone,
      },
    });
    await db.opAuditLog.create({
      data: {
        entity: "user",
        entityId: user.id,
        action: "create",
        byId: me.id,
        diff: JSON.stringify([
          { field: "name", from: null, to: user.name },
          { field: "email", from: null, to: user.email },
          { field: "role", from: null, to: user.role },
        ]),
      },
    });
    return ok({ user: toPublicUser(user) });
  } catch (e) {
    return fail(e);
  }
}
