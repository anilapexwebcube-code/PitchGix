// Sessions: a random token in an httpOnly "__Host-" cookie; the database keeps only its SHA-256.
// A session ends after 7 days, after 24 hours without use, on sign-out, on a password change
// (other devices), or when an admin disables / resets the user.
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { io } from "next/cache";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, t } from "@/db";
import { randomToken, sha256, sign, verify } from "./crypto";
import { env } from "./env";
import { getSettings } from "./settings";
import { CLEAR_COOKIE, MFA_COOKIE, PATH_HEADER, SESSION_COOKIE } from "./session-cookie";
import { ALL_TOOLS, homeFor, isToolKey, type ToolKey } from "./tools";

export { SESSION_COOKIE };
const SESSION_DAYS = 7;
const IDLE_HOURS = 24;
const MFA_MINUTES = 5;

export type CurrentUser = {
  id: string; email: string; name: string; role: "admin" | "member";
  totpEnabled: boolean; sessionId: string;
  /** The tools this user may open: every tool for an admin, else their team's. */
  tools: ToolKey[]; teamId: string | null; teamName: string | null;
};

/** Admins get every tool; a member gets their team's tools (none without a team). */
export function toolsFor(role: "admin" | "member", teamTools: readonly string[] | null | undefined): ToolKey[] {
  if (role === "admin") return [...ALL_TOOLS];
  return (teamTools ?? []).filter(isToolKey);
}

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

// Compared against when the email is unknown, so a wrong email takes as long as a wrong password
// (the response time does not tell which accounts exist).
let dummy: Promise<string> | null = null;
export async function checkPasswordOrDummy(p: string, h: string | undefined) {
  if (h) return checkPassword(p, h);
  dummy ??= bcrypt.hash(randomToken(), 12);
  await checkPassword(p, await dummy);
  return false;
}

/** Password rules for every new password. */
export const passwordSchema = z.string()
  .min(12, "Use at least 12 characters")
  .max(128, "Use at most 128 characters")
  .refine((p) => new Set(p).size >= 5, "Use a less repetitive password")
  .refine((p) => !/^(password|qwerty|letmein|welcome|admin|pitchgix)/i.test(p), "That password is too easy to guess");

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || null;
}

export async function createSession(userId: string) {
  const token = randomToken();
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(t.sessions).values({
    id: sha256(token), userId, expiresAt,
    ip: await clientIp(),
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
  jar.set(SESSION_COOKIE, "", CLEAR_COOKIE);
}

/** Signs out every other device of this user (keeps the given session). */
export async function revokeOtherSessions(userId: string, keepSessionId: string) {
  await db.delete(t.sessions).where(and(eq(t.sessions.userId, userId), ne(t.sessions.id, keepSessionId)));
}

/** The signed-in user, or null. Reads the cookie, so call it inside a <Suspense> boundary. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // request-time from here on: lets pages read the clock (session expiry, "today" counts, ...)
  await io();
  if (!token) return null;
  const sid = sha256(token);
  const now = new Date();
  const rows = await db
    .select({
      id: t.users.id, email: t.users.email, name: t.users.name, role: t.users.role, active: t.users.active,
      totpEnabledAt: t.users.totpEnabledAt, lastSeenAt: t.sessions.lastSeenAt,
      teamId: t.teams.id, teamName: t.teams.name, teamTools: t.teams.tools,
    })
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .leftJoin(t.teams, eq(t.teams.id, t.users.teamId))
    .where(and(
      eq(t.sessions.id, sid), gt(t.sessions.expiresAt, now),
      gt(t.sessions.lastSeenAt, new Date(now.getTime() - IDLE_HOURS * 3600_000)),
    ))
    .limit(1);
  const u = rows[0];
  if (!u || !u.active) return null;
  // keep the idle timer fresh, at most one write per 5 minutes, after the response is sent
  if (now.getTime() - u.lastSeenAt.getTime() > 5 * 60_000) {
    after(() => db.update(t.sessions).set({ lastSeenAt: new Date() }).where(eq(t.sessions.id, sid)));
  }
  return {
    id: u.id, email: u.email, name: u.name, role: u.role, totpEnabled: !!u.totpEnabledAt, sessionId: sid,
    tools: toolsFor(u.role, u.teamTools), teamId: u.teamId, teamName: u.teamName,
  };
});

/**
 * The signed-in user, or a redirect to /session-ended, which clears the old cookie and shows the
 * landing page (from the dashboard) or sign-in (from any other page). When the workspace requires two-step sign-in,
 * a user without it is sent to set it up first (`allowNo2fa` for the setup page itself).
 */
export async function requireUser(opts: { allowNo2fa?: boolean } = {}): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect(`/session-ended?next=${encodeURIComponent((await headers()).get(PATH_HEADER) || "/")}`);
  if (!opts.allowNo2fa && !u.totpEnabled && (await getSettings()).require2fa) redirect("/account?required=2fa");
  return u;
}

/**
 * The signed-in user who may open `tool`. Anyone else goes to the page they can use
 * (their first tool, or the "no tools yet" page), so pages and server actions are both covered.
 */
export async function requireTool(tool: ToolKey): Promise<CurrentUser> {
  const u = await requireUser();
  if (!u.tools.includes(tool)) redirect(homeFor(u.tools));
  return u;
}

/** Like requireTool, for a page any of `tools` opens (the browser extension page). */
export async function requireAnyTool(tools: ToolKey[]): Promise<CurrentUser> {
  const u = await requireUser();
  if (!tools.some((k) => u.tools.includes(k))) redirect(homeFor(u.tools));
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireUser();
  if (u.role !== "admin") throw new Error("Only an admin can do this.");
  return u;
}

// ---------- password ok, two-step code pending ----------

export async function setMfaPending(userId: string, next: string) {
  const payload = Buffer.from(JSON.stringify({ u: userId, n: next, e: Date.now() + MFA_MINUTES * 60_000 })).toString("base64url");
  (await cookies()).set(MFA_COOKIE, `${payload}.${sign(payload, "mfa")}`, {
    httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", maxAge: MFA_MINUTES * 60,
  });
}

export async function readMfaPending(): Promise<{ userId: string; next: string } | null> {
  const raw = (await cookies()).get(MFA_COOKIE)?.value || "";
  const [payload, sig] = raw.split(".");
  if (!payload || !verify(payload, "mfa", sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u: string; n: string; e: number };
    return p.e > Date.now() ? { userId: p.u, next: p.n } : null;
  } catch {
    return null;
  }
}

export async function clearMfaPending() {
  (await cookies()).set(MFA_COOKIE, "", CLEAR_COOKIE);
}

export async function userCount(): Promise<number> {
  const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.users);
  return r[0]?.n ?? 0;
}

export async function audit(userId: string | null, action: string, details?: unknown) {
  await db.insert(t.auditLog).values({ userId, action, details: (details ?? null) as never });
}
