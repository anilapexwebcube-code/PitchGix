// The Users table and the user search of the "Viewing" picker. Admins only: every function asks for the admin first.
import "server-only";
import { cache } from "react";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { CurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/scope";
import type { Dir } from "@/lib/sort";
import { refreshUserStats } from "./stats";

const adminOnly = (viewer: Pick<CurrentUser, "role">) => { if (viewer.role !== "admin") throw new Error("Only an admin can do this."); };
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** Users whose name or email has these letters, by name. */
export async function findUsers(viewer: Pick<CurrentUser, "role">, q: string, limit = 20) {
  adminOnly(viewer);
  const term = q.trim().slice(0, 100);
  const r = await db.execute<{ id: string; name: string; email: string }>(sql`
    SELECT id, name, email FROM users ${term ? sql`WHERE name ILIKE ${like(term)} OR email ILIKE ${like(term)}` : sql``}
    ORDER BY lower(name), id LIMIT ${limit + 1}`);
  return { people: r.rows.slice(0, limit), more: r.rows.length > limit };
}

export const USERS_PAGE = 25;
/** An address's sort key → the column. */
const SORT = {
  name: sql`lower(u.name)`, role: sql`u.role`, businesses: sql`coalesce(s.businesses, 0)`, checks: sql`coalesce(s.checks, 0)`,
  contacts: sql`coalesce(s.contacts, 0)`, campaigns: sql`coalesce(s.campaigns, 0)`, waiting: sql`coalesce(s.waiting, 0)`, active: sql`coalesce(s.last_active_at, u.last_login_at)`,
};
export const USER_SORTS = Object.keys(SORT) as (keyof typeof SORT)[];

export type UserRow = {
  id: string; name: string; email: string; role: "admin" | "member"; active: boolean; team_id: string | null; team: string | null; created_at: string | Date;
  businesses: number | null; checks: number | null; contacts: number | null; campaigns: number | null; waiting: number | null; last_active_at: string | Date | null; counted_at: string | Date | null;
};
export type UserFilter = { q?: string; role?: string; status?: string; team?: string; waiting?: boolean; sort: keyof typeof SORT; dir: Dir; page: number };

export async function listUsers(viewer: Pick<CurrentUser, "role">, f: UserFilter) {
  adminOnly(viewer);
  const q = f.q?.trim().slice(0, 100);
  const where = sql.join([
    sql`true`,
    ...(q ? [sql`(u.name ILIKE ${like(q)} OR u.email ILIKE ${like(q)})`] : []),
    ...(f.role === "admin" || f.role === "member" ? [sql`u.role = ${f.role}`] : []),
    ...(f.status === "active" ? [sql`u.active`] : f.status === "disabled" ? [sql`NOT u.active`] : []),
    ...(f.team === "none" ? [sql`u.team_id IS NULL`] : isUuid(f.team) ? [sql`u.team_id = ${f.team}`] : []),
    ...(f.waiting ? [sql`s.waiting > 0`] : []),
  ], sql` AND `);
  const from = sql`FROM users u LEFT JOIN user_stats s ON s.user_id = u.id`;
  const read = () => db.execute<UserRow>(sql`
    SELECT u.id, u.name, u.email, u.role, u.active, u.team_id, t.name AS team, u.created_at,
      s.businesses, s.checks, s.contacts, s.campaigns, s.waiting, coalesce(s.last_active_at, u.last_login_at) AS last_active_at, s.counted_at
    ${from} LEFT JOIN teams t ON t.id = u.team_id WHERE ${where}
    ORDER BY ${SORT[f.sort]} ${sql.raw(f.dir === "asc" ? "ASC" : "DESC")} NULLS LAST, lower(u.name), u.id
    LIMIT ${USERS_PAGE} OFFSET ${(f.page - 1) * USERS_PAGE}`);
  const [rows, total] = await Promise.all([read(), db.execute<{ n: number; all: number }>(sql`SELECT count(*) FILTER (WHERE ${where})::int AS n, count(*)::int AS all ${from}`)]);
  // the users on the screen are counted again when their numbers are old; a slow count finishes in the background
  const old = rows.rows.filter((u) => !u.counted_at || Date.now() - new Date(u.counted_at).getTime() > 2 * 60_000).map((u) => u.id);
  if (old.length) {
    const work = refreshUserStats(old).then(() => true, (e) => { console.error("[users] count", e); return false; });
    after(() => work);
    if (await Promise.race([work, new Promise<false>((r) => setTimeout(() => r(false), 1500))])) return { rows: (await read()).rows, total: total.rows[0].n, all: total.rows[0].all };
  }
  return { rows: rows.rows, total: total.rows[0].n, all: total.rows[0].all };
}

export type UserProfile = UserRow & { two_step: boolean; last_login_at: string | Date | null };

/** One user with their numbers, for the user page; null when there is no such user. */
export async function loadUser(viewer: Pick<CurrentUser, "role">, id: string): Promise<UserProfile | null> {
  adminOnly(viewer);
  return userOf(id);
}

/** The same for a hover card: the last counted numbers at once, counted again behind the answer when they are old. */
export async function glanceUser(viewer: Pick<CurrentUser, "role">, id: string): Promise<UserProfile | null> {
  adminOnly(viewer);
  if (!isUuid(id)) return null;
  const u = await readUser(id);
  if (u && !u.counted_at) return userOf(id);
  if (u && Date.now() - new Date(u.counted_at!).getTime() > 10 * 60_000) after(() => refreshUserStats([id]).catch((e) => console.error("[users] count", e)));
  return u;
}

const readUser = async (id: string) => (await db.execute<UserProfile>(sql`
    SELECT u.id, u.name, u.email, u.role, u.active, u.team_id, t.name AS team, u.created_at, u.last_login_at, u.totp_enabled_at IS NOT NULL AS two_step,
      s.businesses, s.checks, s.contacts, s.campaigns, s.waiting, coalesce(s.last_active_at, u.last_login_at) AS last_active_at, s.counted_at
    FROM users u LEFT JOIN user_stats s ON s.user_id = u.id LEFT JOIN teams t ON t.id = u.team_id WHERE u.id = ${id}`)).rows[0] ?? null;

// both halves of the user page ask for the user: read and counted once
const userOf = cache(async (id: string): Promise<UserProfile | null> => {
  if (!isUuid(id)) return null;
  const u = await readUser(id);
  if (!u || (u.counted_at && Date.now() - new Date(u.counted_at).getTime() < 60_000)) return u;
  const work = refreshUserStats([id]).then(() => true, (e) => { console.error("[users] count", e); return false; });
  after(() => work);
  return (await Promise.race([work, new Promise<false>((r) => setTimeout(() => r(false), 1500))])) ? readUser(id) : u;
});
