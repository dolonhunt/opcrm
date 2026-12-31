import { getSessionUser } from "@/lib/opcha/auth";
import { ensureOpSeed } from "@/lib/opcha/seed";
import { fail, ok } from "@/lib/opcha/http";

export async function GET() {
  try {
    // First boot on a fresh DB (e.g. a new Vercel deploy): make sure the
    // login roster exists so the operator can actually sign in.
    await ensureOpSeed();
    const user = await getSessionUser();
    if (!user) return ok({ user: null }, 401);
    return ok({ user });
  } catch (e) {
    return fail(e);
  }
}
