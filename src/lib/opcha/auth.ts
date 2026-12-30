// OP CHA — session auth. Server-side only. Cookie `opcha_session` carries an
// opaque token stored in OpSession; Firestore security rules (spec §10) are
// enforced here as role checks inside every API route.
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { db, ensureSchema } from "@/lib/db";
import { ApiError } from "./http";
import type { PublicUser, Role } from "./types";

export const SESSION_COOKIE = "opcha_session";
const SESSION_DAYS = 30;

export function toPublicUser(u: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  lang: string;
  active: boolean;
  team: string | null;
}): PublicUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role as Role,
    lang: (u.lang === "bn" || u.lang === "zh" ? u.lang : "en") as PublicUser["lang"],
    active: u.active,
    team: u.team,
  };
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sess = await db.opSession.findUnique({ where: { token }, include: { user: true } });
  if (!sess || sess.expiresAt < new Date()) return null;
  if (!sess.user.active) return null;
  return toPublicUser(sess.user);
}

/** Require a signed-in user, optionally with one of the given roles. */
export async function requireUser(roles?: Role[]): Promise<PublicUser> {
  await ensureSchema(); // additive OpLead columns guard (no-op after first run)
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "auth");
  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    throw new ApiError(403, "forbidden");
  }
  return user;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.opSession.create({ data: { token, userId, expiresAt } });
  const jar = await cookies();
  // Secure cookies are rejected over plain http://localhost, which breaks
  // local `next start` sessions. Only require Secure in production AND
  // when the app really is served over HTTPS (or explicitly forced).
  const secure =
    process.env.OPCHA_COOKIE_SECURE === "true" ||
    (process.env.NODE_ENV === "production" &&
      process.env.OPCHA_COOKIE_SECURE !== "false" &&
      (process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false));
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.opSession.deleteMany({ where: { token } });
  }
  jar.delete(SESSION_COOKIE);
}

/** Small user cache for name lookups inside list endpoints (~100 users). */
export async function usersLite(): Promise<Map<string, { name: string; role: string }>> {
  const users = await db.opUser.findMany({
    where: { active: true },
    select: { id: true, name: true, role: true },
  });
  return new Map(users.map((u) => [u.id, { name: u.name, role: u.role }]));
}
