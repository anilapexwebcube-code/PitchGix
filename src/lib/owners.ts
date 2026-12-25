// "Whose data am I looking at?" for admins. An admin starts with their own data in every tool, and can look at one
// user's or everyone's with ?by=. A member only ever sees their own: ownersFor() gives them null, and byOwner()
// falls back to the normal ownership filter, whatever the address says.
//
// Nothing here counts or lists the users: with thousands of them, only the names on the screen are read.
import "server-only";
import { cache } from "react";
import { eq, inArray, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, t } from "@/db";
import { isAdmin, isUuid, owned, type Viewer } from "./scope";

/** Rows whose user was deleted. */
export const REMOVED_USER = "A removed user";

export type Owners = {
  /** the user whose data shows, or "" for everyone's */
  by: string;
  /** the same as it is written in the address; "" for what the page starts with */
  param: string;
  /** everyone's data shows: each row then says whose it is */
  all: boolean;
  /** another user's data, or everyone's */
  other: boolean;
  /** what the page shows without a choice */
  start: "mine" | "all";
  me: string;
  /** the picked user's name */
  name: string;
  names: Map<string, string>;
  /** Known for the picked user, and for the ids given to nameOwners(). */
  nameOf: (id: string | null | undefined) => string;
};

const nameById = cache(async (id: string) => (await db.select({ name: t.users.name }).from(t.users).where(eq(t.users.id, id)).limit(1))[0]?.name);

/** The admin's choice (?by=me, ?by=all or ?by=<user id>). Null for a member. An unknown user counts as no choice. */
export async function ownersFor(viewer: Viewer & { name: string }, rawBy: unknown, start: "mine" | "all" = "mine"): Promise<Owners | null> {
  if (!isAdmin(viewer)) return null;
  const raw = typeof rawBy === "string" ? rawBy : "";
  let by = raw === "me" || raw === viewer.id ? viewer.id : raw === "all" ? "" : start === "mine" ? viewer.id : "", name = viewer.name;
  if (isUuid(raw) && raw !== viewer.id) {
    const found = await nameById(raw);
    if (found !== undefined) { by = raw; name = found; }
  }
  const names = new Map([[viewer.id, viewer.name], ...(by ? [[by, name] as const] : [])]);
  return {
    by, all: !by, other: by !== viewer.id, start, me: viewer.id, name: by ? name : "", names,
    param: !by ? (start === "all" ? "" : "all") : by === viewer.id ? (start === "mine" ? "" : "me") : by,
    nameOf: (id) => (id ? names.get(id) : undefined) ?? REMOVED_USER,
  };
}

/** Reads the names behind the given ids, once, so nameOf() knows them. Nothing to do while one user is picked. */
export async function nameOwners(owners: Owners | null, ids: (string | null)[]) {
  if (!owners?.all) return;
  for (const [id, name] of await userNames(ids.filter((id) => id && !owners.names.has(id)))) owners.names.set(id, name);
}

/**
 * The rows to show, as a viewer: a member themself; an admin who looks at one user gets exactly what that user
 * would, which also lets the database use the indexes by user; an admin who looks at everyone stays an admin.
 */
export const viewAs = (viewer: Viewer, owners: Owners | null): Viewer => (isAdmin(viewer) && owners?.by ? { id: owners.by, role: "member" } : { id: viewer.id, role: viewer.role });

/** The same as a filter on an owner column. */
export const byOwner = (viewer: Viewer, owners: Owners | null, column: AnyPgColumn): SQL | undefined => owned(viewAs(viewer, owners), column);

/** Names of the given users. */
export async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const clean = [...new Set(ids.filter((x): x is string => !!x))];
  if (!clean.length) return new Map();
  return new Map((await db.select({ id: t.users.id, name: t.users.name }).from(t.users).where(inArray(t.users.id, clean))).map((u) => [u.id, u.name]));
}
