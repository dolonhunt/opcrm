// OP CHA module 2-b — POST /api/opcha/leads/assign: ops/admin bulk owner
// assignment, either to one user or round-robin across a list of sales users.
// Writes one OpAuditLog entry per reassigned lead (action reassign_owner).
// The GET handler is a small addition owned by this module: it returns the
// active user list (id/name/role) needed by the host/owner selects in the
// leads UI; name lookups already leak via list responses, so this is safe.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";

const Body = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(200),
    ownerId: z.string().min(1).optional(),
    roundRobin: z.array(z.string().min(1)).min(1).optional(),
  })
  .refine((b) => Boolean(b.ownerId) || Boolean(b.roundRobin?.length), {
    message: "ownerId or roundRobin required",
  });

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]); // boss-only assignment (simplified model)
    const body = Body.parse(await readJson(req));

    const targets = body.roundRobin?.length ? body.roundRobin : body.ownerId ? [body.ownerId] : [];
    if (targets.length === 0) throw new ApiError(422, "invalid");
    const users = await db.opUser.findMany({
      where: { id: { in: targets }, active: true },
      select: { id: true },
    });
    const validTargets = users.map((u) => u.id);
    if (validTargets.length === 0) throw new ApiError(422, "invalid");

    let updated = 0;
    for (let i = 0; i < body.ids.length; i++) {
      const lead = await db.opLead.findUnique({ where: { id: body.ids[i] } });
      if (!lead) continue;
      const newOwnerId = body.roundRobin?.length
        ? validTargets[i % validTargets.length]
        : validTargets[0];
      if (lead.ownerId === newOwnerId) continue;
      await db.opLead.update({ where: { id: lead.id }, data: { ownerId: newOwnerId } });
      await db.opAuditLog.create({
        data: {
          entity: "lead",
          entityId: lead.id,
          action: "reassign_owner",
          byId: me.id,
          diff: JSON.stringify([{ field: "ownerId", from: lead.ownerId, to: newOwnerId }]),
        },
      });
      updated++;
    }
    return ok({ updated });
  } catch (e) {
    return fail(e);
  }
}

export async function GET() {
  try {
    await requireUser(["admin", "ops", "sales"]);
    const users = await db.opUser.findMany({
      where: { active: true },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    });
    return ok({ users });
  } catch (e) {
    return fail(e);
  }
}
