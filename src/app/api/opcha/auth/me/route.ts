import { getSessionUser } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return ok({ user: null }, 401);
    return ok({ user });
  } catch (e) {
    return fail(e);
  }
}
