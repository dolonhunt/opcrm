import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { hashPassword, verifyPassword } from "@/lib/opcha/hash";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";

const Body = z.object({
  current: z.string().min(1),
  next: z.string().min(8).max(100),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser();
    const body = Body.parse(await readJson(req));
    const user = await db.opUser.findUniqueOrThrow({ where: { id: me.id } });
    if (!verifyPassword(body.current, user.passwordHash)) {
      throw new ApiError(400, "wrong_password");
    }
    await db.opUser.update({
      where: { id: me.id },
      data: { passwordHash: hashPassword(body.next) },
    });
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
