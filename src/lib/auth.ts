// Sessions: a random token in an httpOnly cookie; the database keeps only its SHA-256.
import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { and, eq, gt, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, t } from "@/db";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";

export const SESSION_COOKIE = "om_session";
const SESSION_DAYS = 14;

export type CurrentUser = { id: string; email: string; name: string; role: "admin" | "member" };

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

export async function createSession(userId: string) {
  const token = randomToken();
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(t.sessions).values({
    id: sha256(token), userId, expiresAt,
    ip: (h.get("x-forwarded-for") || "").split(",")[0].trim() || null,
    userAgent: (h.get("user-agent") || "").slice(0, 300) || null,
  });
  await db.update(t.users).set({ lastLoginAt: new Date() }).where(eq(t.users.id, userId));
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(t.sessions).where(eq(t.sessions.id, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Reads the cookie, so call it inside a <Suspense> boundary. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // request-time from here on: lets pages read the clock (session expiry, "today" counts, ...)
  await io();
  if (!token) return null;
  const rows = await db
    .select({ id: t.users.id, email: t.users.email, name: t.users.name, role: t.users.role, active: t.users.active })
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .where(and(eq(t.sessions.id, sha256(token)), gt(t.sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0];
  if (!u || !u.active) return null;
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireUser();
  if (u.role !== "admin") throw new Error("Only an admin can do this.");
  return u;
}

export async function userCount(): Promise<number> {
  const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.users);
  return r[0]?.n ?? 0;
}

export async function audit(userId: string | null, action: string, details?: unknown) {
  await db.insert(t.auditLog).values({ userId, action, details: (details ?? null) as never });
}
