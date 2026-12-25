import "server-only";
// Workspaces: a user's own groups of businesses. Shown as chips on All businesses, Birdeye view and Reviews.
// A business can only be in a workspace of the user it belongs to; an admin sees every user's.
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { COUNT_CAP, countText } from "@/lib/count";
import { byOwner, type Owners } from "@/lib/owners";
import { isAdmin, isUuid, owned, type Viewer } from "@/lib/scope";
import { WORKSPACE_MAX, type Workspace } from "./types";

const W = t.gmbWorkspaces, I = t.gmbWorkspaceItems;
export const NO_WORKSPACE = "none";

export type Workspaces = {
  list: Workspace[];
  /** business id → workspace id */
  of: Map<string, string>;
  /** the picked workspace's id, NO_WORKSPACE, or "" for all */
  picked: string;
};

/** Of one user: while an admin looks at everyone's businesses there are no workspaces, only when a user is picked. */
export async function loadWorkspaces(viewer: Viewer, owners: Owners | null, raw: unknown): Promise<Workspaces> {
  if (owners?.all) return { list: [], of: new Map(), picked: "" };
  const mine = byOwner(viewer, owners, W.ownerId);
  const [list, items] = await Promise.all([
    db.select({ id: W.id, name: W.name, ownerId: W.ownerId, ownerName: t.users.name }).from(W).innerJoin(t.users, eq(t.users.id, W.ownerId)).where(mine).orderBy(sql`lower(${W.name})`).limit(500),
    db.select({ clientId: I.clientId, workspaceId: I.workspaceId }).from(I).innerJoin(W, eq(W.id, I.workspaceId)).where(mine),
  ]);
  const count = new Map<string, number>();
  for (const i of items) count.set(i.workspaceId, (count.get(i.workspaceId) ?? 0) + 1);
  const picked = raw === NO_WORKSPACE && list.length ? NO_WORKSPACE : list.find((w) => w.id === raw)?.id ?? "";
  return { list: list.map((w) => ({ ...w, count: count.get(w.id) ?? 0 })), of: new Map(items.map((i) => [i.clientId, i.workspaceId])), picked };
}

/** The rows of the picked workspace. */
export const inWorkspace = <T extends { id: string }>(rows: T[], ws: Workspaces): T[] =>
  (!ws.picked ? rows : rows.filter((r) => (ws.of.get(r.id) ?? NO_WORKSPACE) === ws.picked));

/**
 * The numbers on the workspace chips. `capped`: the list holds only part of the user's businesses, so the numbers come
 * from the database; otherwise they count the rows on the page.
 */
export function chipCounts(ws: Workspaces, rows: { id: string }[], capped: boolean, total: number) {
  const n = (id: string) => (capped ? ws.list.find((w) => w.id === id)?.count ?? 0 : rows.filter((r) => ws.of.get(r.id) === id).length);
  const list = ws.list.map((w) => ({ ...w, shown: n(w.id) }));
  if (!capped) return { list, all: String(rows.length), none: String(rows.filter((r) => !ws.of.has(r.id)).length) };
  const rest = Math.max(0, total - list.reduce((a, w) => a + w.shown, 0));
  return { list, all: countText(total), none: total > COUNT_CAP ? `${rest.toLocaleString("en-US")}+` : countText(rest) };
}

function cleanName(raw: string) {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 2) throw new Error("Give the workspace a name of at least 2 letters.");
  if (name.length > WORKSPACE_MAX) throw new Error(`Keep the name under ${WORKSPACE_MAX} letters.`);
  return name;
}
const taken = (e: unknown): never => {
  if (/gmb_workspaces_owner_name_idx/.test(String((e as { cause?: unknown }).cause ?? "") + String(e))) throw new Error("There is already a workspace with that name.");
  throw e;
};

export async function addWorkspace(viewer: Viewer, name: string) {
  const clean = cleanName(name);
  if ((await db.$count(W, eq(W.ownerId, viewer.id))) >= 100) throw new Error("100 workspaces is the most one user can have.");
  await db.insert(W).values({ ownerId: viewer.id, name: clean }).catch(taken);
}

export async function renameWorkspace(viewer: Viewer, id: string, name: string) {
  const clean = cleanName(name);
  if (!isUuid(id)) throw new Error("That workspace no longer exists.");
  const r = await db.update(W).set({ name: clean }).where(and(eq(W.id, id), owned(viewer, W.ownerId))).returning({ id: W.id }).catch(taken);
  if (!r?.length) throw new Error("That workspace no longer exists.");
}

/** Its businesses stay, in no workspace. */
export async function deleteWorkspace(viewer: Viewer, id: string): Promise<string> {
  const r = isUuid(id) ? await db.delete(W).where(and(eq(W.id, id), owned(viewer, W.ownerId))).returning({ name: W.name }) : [];
  if (!r.length) throw new Error("That workspace no longer exists.");
  return r[0].name;
}

/** Puts a business in a workspace, or in none with an empty id. */
export async function moveBusiness(viewer: Viewer, clientId: string, workspaceId: string) {
  const [b] = isUuid(clientId) ? await db.select({ owner: t.gmbClients.createdBy }).from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(viewer, t.gmbClients.createdBy))).limit(1) : [];
  if (!b) throw new Error("That business no longer exists.");
  if (!workspaceId) { await db.delete(I).where(eq(I.clientId, clientId)); return; }
  // the business's owner's workspaces only, also for an admin: nobody else would see it there
  const [w] = isUuid(workspaceId) && b.owner ? await db.select({ id: W.id }).from(W).where(and(eq(W.id, workspaceId), eq(W.ownerId, b.owner))).limit(1) : [];
  if (!w) throw new Error(isAdmin(viewer) ? "Pick a workspace of the user this business belongs to." : "That workspace no longer exists.");
  await db.insert(I).values({ clientId, workspaceId: w.id }).onConflictDoUpdate({ target: I.clientId, set: { workspaceId: w.id } });
}
