import "server-only";
// Personal access tokens for the PitchGix browser extension. Only a SHA-256 hash is stored.
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { randomToken, sha256 } from "./crypto";
import { getSettings } from "./settings";
import { toolsFor } from "./auth";
import type { ToolKey } from "./tools";

export const MAX_TOKENS = 5;

export async function createToken(userId: string, name: string): Promise<string> {
  const live = await db.select({ id: t.apiTokens.id }).from(t.apiTokens).where(and(eq(t.apiTokens.userId, userId), isNull(t.apiTokens.revokedAt)));
  if (live.length >= MAX_TOKENS) throw new Error(`You already have ${MAX_TOKENS} tokens. Revoke one you no longer use first.`);
  const token = "pgx_" + randomToken(24);
  await db.insert(t.apiTokens).values({ userId, name: name.trim().slice(0, 60) || "Browser extension", tokenHash: sha256(token), prefix: token.slice(0, 10) });
  return token;
}

/** Stops every browser extension of this user: part of "signed out everywhere" and of a password change. */
export async function revokeTokens(userId: string): Promise<number> {
  const r = await db.update(t.apiTokens).set({ revokedAt: new Date() })
    .where(and(eq(t.apiTokens.userId, userId), isNull(t.apiTokens.revokedAt))).returning({ id: t.apiTokens.id });
  return r.length;
}

export type TokenUser = { id: string; name: string; email: string; role: "admin" | "member"; tools: ToolKey[] };

/** Tools the extension serves: Reply Desk (outreach) and the Google Maps tools (Business Profile audit). */
export const EXTENSION_TOOLS: ToolKey[] = ["outreach", "gmb_audit"];

/** The user behind an "Authorization: Bearer pgx_..." header who may use one of `need`, or null. */
export async function userFromToken(req: Request, need: ToolKey[] = ["outreach"]): Promise<TokenUser | null> {
  const m = /^Bearer\s+(pgx_[A-Za-z0-9_-]{20,80})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const [row] = await db.select({ tokenId: t.apiTokens.id, lastUsedAt: t.apiTokens.lastUsedAt, u: t.users, teamTools: t.teams.tools })
    .from(t.apiTokens).innerJoin(t.users, eq(t.users.id, t.apiTokens.userId))
    .leftJoin(t.teams, eq(t.teams.id, t.users.teamId))
    .where(and(eq(t.apiTokens.tokenHash, sha256(m[1])), isNull(t.apiTokens.revokedAt))).limit(1);
  if (!row || !row.u.active) return null;
  const tools = toolsFor(row.u.role, row.teamTools);
  if (!need.some((k) => tools.includes(k))) return null;
  // the workspace rule "everyone uses two-step sign-in" also applies to tokens
  if ((await getSettings()).require2fa && !row.u.totpEnabledAt) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(t.apiTokens).set({ lastUsedAt: new Date() }).where(eq(t.apiTokens.id, row.tokenId));
  }
  return { id: row.u.id, name: row.u.name, email: row.u.email, role: row.u.role, tools };
}

/** At most `max` extension questions per user in 10 minutes. */
export async function underAskLimit(userId: string, max = 40): Promise<boolean> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.deskQueries)
    .where(and(eq(t.deskQueries.userId, userId), eq(t.deskQueries.source, "extension"), gt(t.deskQueries.createdAt, sql`now() - interval '10 minutes'`)));
  return (r?.n ?? 0) < max;
}
