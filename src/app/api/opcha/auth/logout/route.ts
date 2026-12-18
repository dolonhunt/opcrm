import { destroySession } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";

export async function POST() {
  try {
    await destroySession();
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
