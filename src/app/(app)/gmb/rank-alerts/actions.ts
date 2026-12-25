"use server";
import { after } from "next/server";
import { redirect, unstable_rethrow } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { decrypt } from "@/lib/crypto";
import { isUuid } from "@/lib/scope";
import type { ActionResult } from "@/components/forms";
import { siteName, type MapRules } from "@/lib/gmb/rank/rules";
import { addKeywords, addTracker, keywordHistory, loadTracker, markAlerts, mustLoad, saveMapRules, saveRules, setTarget, suggest, type NewTracker, type RulesInput } from "@/lib/gmb/rank/store";
import type { Suggestion } from "@/lib/gmb/rank/search-console";
import { runTracker, slack } from "@/lib/gmb/rank/work";

const user = () => requireTool("gmb_rank_alerts");
type Failed = { ok: false; error: string };
/** For calls that give data back: a message a person can read, never a database error. */
function failed(e: unknown, fallback: string): Failed {
  unstable_rethrow(e);
  const known = e instanceof Error && !("severity" in e) && !/^failed query/i.test(e.message) && !(e instanceof TypeError);
  if (!known) console.error("[rank]", e);
  return { ok: false, error: known ? (e as Error).message : fallback };
}
/** Reads the history after the answer went out; the page asks again until it is there. */
const readSoon = (id: string) => after(() => runTracker(id, true).catch((e) => console.error("[rank] first read", id, e)));

export async function suggestAction(link: string, site: string, country: string, device: string): Promise<{ ok: true; list: Suggestion[] } | Failed> {
  const u = await user();
  try { return { ok: true, list: await suggest(u.id, String(link), String(site), String(country), String(device)) }; } catch (e) { return failed(e, "Search Console could not be read. Try again."); }
}

/** The same list for a website that is already followed, for "Add keywords". */
export async function moreAction(id: string): Promise<{ ok: true; list: Suggestion[] } | Failed> {
  const u = await user();
  try {
    const tr = await mustLoad(u, String(id));
    return { ok: true, list: await suggest(tr.ownerId, tr.linkId ?? "", tr.property, tr.country, tr.device) };
  } catch (e) { return failed(e, "Search Console could not be read. Try again."); }
}

export async function turnOn(x: NewTracker): Promise<{ ok: true; id: string } | Failed> {
  const u = await user();
  try {
    if (!Array.isArray(x?.keywords)) throw new Error("Pick at least one keyword.");
    const { id, keywords } = await addTracker(u.id, { ...x, link: String(x.link), site: String(x.site), country: String(x.country), device: String(x.device), threshold: Number(x.threshold) });
    await audit(u.id, "rank.add", { id, site: siteName(x.site), count: keywords });
    readSoon(id);
    return { ok: true, id };
  } catch (e) { return failed(e, "The alerts could not be turned on. Try again."); }
}

export async function addKeywordsAction(id: string, keywords: string[]): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id)), n = await addKeywords(tr, Array.isArray(keywords) ? keywords : []);
    await audit(u.id, "rank.keywords", { id: tr.id, site: siteName(tr.property), count: n });
    readSoon(tr.id);
    return `${n} ${n === 1 ? "keyword" : "keywords"} added. Reading the history now.`;
  });
}

export async function targetAction(id: string, keywordId: string, url: string): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    if (!isUuid(keywordId)) throw new Error("That keyword is not on the list any more.");
    await setTarget(await mustLoad(u, String(id)), keywordId, String(url).slice(0, 2000));
    return url.trim() ? "Target page saved." : "Target page removed.";
  });
}

export async function removeKeyword(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, str(f, "id")), keyword = str(f, "keyword");
    if (!isUuid(keyword)) throw new Error("That keyword is not on the list any more.");
    await db.delete(t.rankKeywords).where(and(eq(t.rankKeywords.id, keyword), eq(t.rankKeywords.trackerId, tr.id)));
    return "Keyword removed.";
  });
}

export async function removeTracker(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  const r = await run(async () => {
    const tr = await mustLoad(u, str(f, "id"));
    await db.delete(t.rankTrackers).where(eq(t.rankTrackers.id, tr.id));
    await audit(u.id, "rank.delete", { site: siteName(tr.property) });
  });
  // the page it was pressed on is gone
  if (r?.ok) redirect("/gmb/rank-alerts");
  return r;
}

export async function checkNow(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, str(f, "id"));
    if (!tr.error && tr.checkedAt && tr.checkedAt.getTime() > Date.now() - 2 * 60_000) return "This was read a moment ago. Google adds a new day once a day.";
    await runTracker(tr.id, true);
    const now = await loadTracker(u, tr.id);
    if (now?.error) throw new Error(now.error);
    return now?.latestDay && now.latestDay !== tr.latestDay ? "New numbers from Google." : "Google has not published a newer day yet.";
  });
}

/** Is the first read still going? Starts it again when nothing is working on it. */
export async function readingState(id: string): Promise<{ reading: boolean }> {
  const u = await user(), tr = await loadTracker(u, String(id));
  if (!tr) return { reading: false };
  const [open] = await db.select({ id: t.rankKeywords.id }).from(t.rankKeywords).where(and(eq(t.rankKeywords.trackerId, tr.id), isNull(t.rankKeywords.handledDay))).limit(1);
  if (open && !tr.error && tr.nextAt.getTime() <= Date.now()) after(() => runTracker(tr.id).catch((e) => console.error("[rank] first read", id, e)));
  return { reading: !!open && !tr.error };
}

export async function saveRulesAction(id: string, x: RulesInput): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id));
    await saveRules(tr, { ...x, threshold: Number(x?.threshold) });
    await audit(u.id, "rank.rules", { id: tr.id, site: siteName(tr.property) });
    return "Alert rules saved.";
  });
}

export async function testSlack(id: string): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id));
    if (!tr.slackEnc) throw new Error("Save the Slack webhook address first.");
    const problem = await slack(decrypt(tr.slackEnc), `This is a test from PitchGix. Rank alerts for ${siteName(tr.property)} will arrive here.`);
    if (problem) throw new Error(problem);
    return "Test sent. Look in your Slack channel.";
  });
}

export async function markAction(x: { id?: string; tracker?: string }, read: boolean): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await markAlerts(u, { id: x?.id && String(x.id), tracker: x?.tracker && String(x.tracker) }, read === true); });
}

export async function saveMapAction(id: string, x: MapRules): Promise<ActionResult> {
  const u = await requireTool("gmb_grid_scan");
  return run(async () => { await saveMapRules(u, String(id), x); await audit(u.id, "rank.map_rules", { id: String(id) }); return "Map alerts saved."; });
}

export async function historyAction(keywordId: string) {
  const u = await user();
  return keywordHistory(u, String(keywordId));
}
