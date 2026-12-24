import "server-only";
// The Search Console tab: every website of Site audit that has a Search Console property, read live from Google.
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { owned, type Viewer } from "@/lib/scope";
import { gscDays, gscTopQuery, loadLink } from "@/lib/site-audit/google";
import type { GscRow } from "@/lib/site-audit/types";
import { firstDay, windowed, type Range, type Windowed } from "./console-rules";
import { addDays } from "./google-rules";

export type SiteLine = { id: string; domain: string; owner: string; ownerName: string | null; property: string };
export type SiteResult = SiteLine & ({ data: Windowed; top: GscRow | null; error: "" } | { data: null; top: null; error: string });

/** The viewer's websites: with a property picked, and without. */
export async function listSites(viewer: Viewer): Promise<{ sites: SiteLine[]; without: SiteLine[] }> {
  const P = t.siteProjects;
  const all = await db.select({ id: P.id, domain: P.domain, owner: P.createdBy, ownerName: t.users.name, property: sql<string>`coalesce(${P.settings}->'google'->>'gscSite', '')` })
    .from(P).leftJoin(t.users, eq(t.users.id, P.createdBy)).where(and(owned(viewer, P.createdBy))).orderBy(P.domain).limit(500);
  return { sites: all.filter((s) => s.property), without: all.filter((s) => !s.property) };
}

const cache = new Map<string, { at: number; v: { data: Windowed; top: GscRow | null } }>();
const HOUR = 3_600_000;
/** Sites read in one go; more would run into the page's time limit. */
export const MOST_SITES = 60;

async function readSite(s: SiteLine, r: Range, today: string, fresh: boolean): Promise<SiteResult> {
  const key = `${s.id}|${s.property}|${r.days}|${r.from ?? ""}|${today}`, hit = cache.get(key);
  if (hit && !fresh && hit.at > Date.now() - HOUR) return { ...s, ...hit.v, error: "" };
  try {
    const [p] = await db.select({ linkId: sql<string | null>`${t.siteProjects.settings}->'google'->>'linkId'` }).from(t.siteProjects).where(eq(t.siteProjects.id, s.id)).limit(1);
    // the account must be the project owner's own, whoever is looking
    const link = p?.linkId ? await loadLink(p.linkId, s.owner) : null;
    if (!link) return { ...s, data: null, top: null, error: "Its Google account is not connected any more. Connect it again in the site's settings." };
    const data = windowed(await gscDays(link, s.property, firstDay(r, today), r.to ?? addDays(today, -1)), r, today);
    const top = data.now.impressions ? await gscTopQuery(link, s.property, data.from, data.to) : null;
    if (cache.size > 2000) cache.clear();
    cache.set(key, { at: Date.now(), v: { data, top } });
    return { ...s, data, top, error: "" };
  } catch (e) {
    return { ...s, data: null, top: null, error: (e as Error).message.slice(0, 300) || "Google could not be reached. Try again in a minute." };
  }
}

/** Reads the sites five at a time. */
export async function readSites(sites: SiteLine[], r: Range, today: string, fresh: boolean): Promise<SiteResult[]> {
  const todo = sites.slice(0, MOST_SITES), out: SiteResult[] = new Array(todo.length);
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { for (let i = next++; i < todo.length; i = next++) out[i] = await readSite(todo[i], r, today, fresh); }));
  return out;
}
