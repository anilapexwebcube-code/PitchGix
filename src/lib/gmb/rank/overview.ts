import "server-only";
// The whole-website report of one tracker: read from Google, kept for six hours, and shown from the last read when
// Google cannot be reached.
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { inspectUrl, loadLink } from "@/lib/site-audit/google";
import { PERIODS, areaWordsOf, brandWordsOf, type Overview, type Row } from "./overview-rules";
import { siteName } from "./rules";
import { latestDay, pageSearches, readOverview } from "./search-console";
import type { Tracker } from "./work";

const R = t.rankReads, KEEP_H = 6;
/** Raise it when the shape of Overview changes: older reads are then read again. */
const SHAPE = 1;

export const periodOf = (raw: unknown) => PERIODS.find((d) => String(d) === String(raw)) ?? 28;

/** The words of a website: what the user saved, or suggestions from its address and its business. */
export async function wordsOf(tr: Tracker) {
  const [c] = tr.clientId && (!tr.brandWords || !tr.areaWords) ? await db.select({ name: t.gmbClients.name, city: t.gmbClients.city, address: t.gmbClients.address }).from(t.gmbClients).where(eq(t.gmbClients.id, tr.clientId)) : [];
  return {
    brand: tr.brandWords ?? brandWordsOf(siteName(tr.property), c ? [c.name] : []), brandSuggested: !tr.brandWords,
    area: tr.areaWords ?? areaWordsOf(c ? [c.city, c.address] : []), areaSuggested: !tr.areaWords,
  };
}

async function linkOf(tr: Tracker) {
  const link = tr.linkId ? await loadLink(tr.linkId, tr.ownerId) : null;
  if (!link) throw new Error("Its Google account is not connected any more. Connect Search Console again.");
  return link;
}

export type Read = { data: Overview; readAt: string; /** why it is an older read; "" = fresh */ stale: string };
export async function overviewOf(tr: Tracker, days: number): Promise<Read> {
  const words = await wordsOf(tr), key = JSON.stringify([SHAPE, tr.property, tr.country, tr.device, words.brand, words.area]);
  const [had] = await db.select().from(R).where(and(eq(R.trackerId, tr.id), eq(R.days, days)));
  const same = had?.key === key;
  if (same && had.readAt.getTime() > Date.now() - KEEP_H * 3_600_000) return { data: had.data, readAt: had.readAt.toISOString(), stale: "" };
  try {
    const link = await linkOf(tr), latest = await latestDay(link, tr.property, new Date().toISOString().slice(0, 10));
    const data = await readOverview(link, tr.property, tr, latest, days, words), readAt = new Date();
    await db.insert(R).values({ trackerId: tr.id, days, key, data, readAt }).onConflictDoUpdate({ target: [R.trackerId, R.days], set: { key, data, readAt } });
    return { data, readAt: readAt.toISOString(), stale: "" };
  } catch (e) {
    const known = e instanceof Error && !("severity" in e) && !/^failed query/i.test(e.message);
    if (!known) console.error("[rank] overview", tr.id, e);
    const why = known ? (e as Error).message.slice(0, 400) : "The report could not be read. Try again in a minute.";
    if (!same) throw new Error(why, { cause: e });
    return { data: had.data, readAt: had.readAt.toISOString(), stale: why };
  }
}

/** For "click a page to see its searches". */
export async function searchesOfPage(tr: Tracker, page: string, days: number): Promise<Row[]> {
  const { data } = await overviewOf(tr, periodOf(days));
  // only pages the report names: this is not a door to ask Google anything
  if (!data.pages.some((p) => p.key === page)) throw new Error("That page is not in this report.");
  return pageSearches(await linkOf(tr), tr.property, tr, page, data.periods.now.from, data.periods.now.to);
}

export type Indexed = { url: string; state: "in" | "out" | "unknown"; text: string; lastCrawl: string; /** the page Google shows instead; "" = this one */ instead: string };
/** Is this page in Google's index? */
export async function inIndex(tr: Tracker, url: string): Promise<Indexed> {
  const x = await inspectUrl(await linkOf(tr), tr.property, url);
  return {
    url, state: x.verdict === "PASS" ? "in" : x.verdict === "FAIL" || x.verdict === "NEUTRAL" ? "out" : "unknown", text: x.coverage, lastCrawl: x.lastCrawl.slice(0, 10),
    instead: x.googleCanonical && x.googleCanonical !== url ? x.googleCanonical : "",
  };
}
