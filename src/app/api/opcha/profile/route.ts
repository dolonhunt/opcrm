import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";

const Body = z.object({
  name: z.string().min(2).max(80).optional(),
  phone: z.string().max(30).nullish(),
  lang: z.enum(["en", "bn", "zh"]).optional(),
});

export async function PATCH(req: Request) {
  try {
    const me = await requireUser();
    const body = Body.parse(await readJson(req));
    const user = await db.opUser.update({
      where: { id: me.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.phone !== undefined ? { phone: body.phone ?? null } : {}),
        ...(body.lang !== undefined ? { lang: body.lang } : {}),
      },
    });
    return ok({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        lang: user.lang,
        active: user.active,
        team: user.team,
      },
    });
  } catch (e) {
    return fail(e);
  }
}
