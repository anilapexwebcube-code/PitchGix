import "server-only";
// Which businesses a list reads. Every GMB list shows the newest ones up to a limit, so it opens as fast for a user
// with 50,000 businesses as for one with 5; the others are found with the search or by their workspace.
import { and, desc, eq, notExists, or, sql, exists } from "drizzle-orm";
import { db, t } from "@/db";
import { countUpTo } from "@/lib/count";
import { owned, type Viewer } from "@/lib/scope";

export const PICK_MAX = 500;

export type Picked = {
  ids: string[];
  /** the viewer has more businesses than the limit: search and workspace were applied here, before cutting */
  capped: boolean;
  /** even the rows that match are more than the limit */
  more: boolean;
  /** all of the viewer's businesses, up to COUNT_CAP + 1 */
  total: number;
};

/** `always`: apply the search here even when everything fits (for lists that do not search by themselves). */
export async function pickClients(viewer: Viewer, o: { q?: string; workspace?: string; limit?: number; always?: boolean } = {}): Promise<Picked> {
  const G = t.gmbClients, I = t.gmbWorkspaceItems, limit = o.limit ?? PICK_MAX, mine = owned(viewer, G.createdBy);
  const like = `%${(o.q ?? "").replace(/[\\%_]/g, "\\$&")}%`;
  const inWs = (id?: string) => db.select({ one: sql`1` }).from(I).where(and(eq(I.clientId, G.id), id ? eq(I.workspaceId, id) : undefined));
  const narrow = and(mine,
    o.q ? or(sql`${G.name} ilike ${like}`, sql`${G.city} ilike ${like}`, sql`${G.address} ilike ${like}`) : undefined,
    !o.workspace ? undefined : o.workspace === "none" ? notExists(inWs()) : exists(inWs(o.workspace)));
  const newest = (where: typeof mine) => db.select({ id: G.id }).from(G).where(where).orderBy(desc(G.updatedAt)).limit(limit + 1);
  let rows = await newest(mine);
  const capped = rows.length > limit, total = capped ? await countUpTo(G, mine) : rows.length;
  if ((capped || o.always) && (o.q || o.workspace)) rows = await newest(narrow);
  return { ids: rows.slice(0, limit).map((r) => r.id), capped, more: rows.length > limit, total };
}
