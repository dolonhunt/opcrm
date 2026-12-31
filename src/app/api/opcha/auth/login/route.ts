import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/opcha/hash";
import { createSession, toPublicUser } from "@/lib/opcha/auth";
import { ensureOpSeed } from "@/lib/opcha/seed";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    await ensureOpSeed(); // fresh DB → create the demo roster first
    const body = Body.parse(await readJson(req));
    const user = await db.opUser.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !user.active || !verifyPassword(body.password, user.passwordHash)) {
      throw new ApiError(401, "invalid");
    }
    await createSession(user.id);
    return ok({ user: toPublicUser(user) });
  } catch (e) {
    return fail(e);
  }
}
