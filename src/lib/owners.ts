// "Who added this?" for admins. An admin sees every user's data, so each list tells them whose it is and
// can be narrowed to one user with ?by=. A member only ever sees their own data: ownersOf() gives them null,
// and byOwner() falls back to the normal ownership filter, whatever the address says.
import "server-only";
import { eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, t } from "@/db";
import { isAdmin, owned, type Viewer } from "./scope";

/** Rows whose user was deleted. */
export const NO_OWNER = "none";
export const REMOVED_USER = "A removed user";

export type Owner = { id: string; name: string; you: boolean; count: number };
export type Owners = {
  list: Owner[];
  total: number;
  /** the picked user's id, NO_OWNER, or "" for everyone */
  by: string;
  /** the same as it is written in the address ("me" for the admin) */
  param: string;
  nameOf: (id: string | null | undefined) => string;
};

/** The filter's state from a count per user. You come first, then the others by name. */
export function ownersFrom(viewer: Viewer & { name: string }, rawBy: unknown, counts: { id: string | null; name: string | null; n: number }[]): Owners | null {
  if (!isAdmin(viewer)) return null;
  const list = counts.map((c) => ({ id: c.id ?? NO_OWNER, name: c.name ?? REMOVED_USER, you: c.id === viewer.id, count: c.n }));
  if (!list.some((o) => o.you)) list.push({ id: viewer.id, name: viewer.name, you: true, count: 0 });
  list.sort((a, b) => Number(b.you) - Number(a.you) || Number(a.id === NO_OWNER) - Number(b.id === NO_OWNER) || a.name.localeCompare(b.name));
  const raw = typeof rawBy === "string" ? rawBy : "";
  const wanted = raw === "me" ? viewer.id : raw;
  const by = list.some((o) => o.id === wanted) ? wanted : "";
  const names = new Map(list.map((o) => [o.id, o.name]));
  return { list, total: list.reduce((a, o) => a + o.count, 0), by, param: by === viewer.id ? "me" : by, nameOf: (id) => names.get(id ?? NO_OWNER) ?? REMOVED_USER };
}

/** The users who have rows in a table, with how many each has. Null for a member (one query, admins only). */
export async function ownersOf(viewer: Viewer & { name: string }, rawBy: unknown, table: PgTable, column: AnyPgColumn, where?: SQL): Promise<Owners | null> {
  if (!isAdmin(viewer)) return null;
  const rows = await db.select({ id: sql<string | null>`${column}`, name: t.users.name, n: sql<number>`count(*)::int` })
    .from(table).leftJoin(t.users, eq(t.users.id, column)).where(where).groupBy(column, t.users.name);
  return ownersFrom(viewer, rawBy, rows);
}

/** The rows to show: a member's own; an admin's picked user, or everyone's. */
export function byOwner(viewer: Viewer, owners: Owners | null, column: AnyPgColumn): SQL | undefined {
  if (!isAdmin(viewer)) return owned(viewer, column);
  if (!owners?.by) return undefined;
  return owners.by === NO_OWNER ? isNull(column) : eq(column, owners.by);
}

/** Names of the given users, for a line on one item's own page. */
export async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const clean = [...new Set(ids.filter((x): x is string => !!x))];
  if (!clean.length) return new Map();
  return new Map((await db.select({ id: t.users.id, name: t.users.name }).from(t.users).where(inArray(t.users.id, clean))).map((u) => [u.id, u.name]));
}

/** The count per user of rows already loaded, for ownersFrom(). */
export function countOwners<T>(rows: T[], of: (row: T) => { id: string | null; name: string | null }) {
  const m = new Map<string | null, { id: string | null; name: string | null; n: number }>();
  for (const r of rows) { const o = of(r); m.set(o.id, { ...o, n: (m.get(o.id)?.n ?? 0) + 1 }); }
  return [...m.values()];
}

/** The rows of the picked user. */
export const ownedBy = <T,>(rows: T[], owners: Owners | null, idOf: (row: T) => string | null) =>
  (owners?.by ? rows.filter((r) => (idOf(r) ?? NO_OWNER) === owners.by) : rows);
