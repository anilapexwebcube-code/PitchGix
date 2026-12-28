"use server";
import { after } from "next/server";
import { redirect, unstable_rethrow } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import type { LinkInfo } from "@/lib/share-links/rules";
import { linkInfo } from "@/lib/share-links/store";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { decrypt } from "@/lib/crypto";
import { isUuid } from "@/lib/scope";
import type { ActionResult } from "@/components/forms";
import { siteName, type MapRules } from "@/lib/gmb/rank/rules";
import {
  addKeywords, addNote, addTracker, deleteKeywords, deleteTrackers, keywordHistory, listNotes, loadTracker, mapLines, markAlerts, mustLoad, pauseSlack, removeNote, removeSlack, saveMapRules, saveRules, saveSettings, saveSlack,
  saveWords, setEmail, setShare, setTarget, suggest, tagKeywords, tagTrackers, type NewTracker, type RulesInput, type SettingsInput, type SlackInput,
} from "@/lib/gmb/rank/store";
import { inIndex, searchesOfPage, type Indexed } from "@/lib/gmb/rank/overview";
import type { Row } from "@/lib/gmb/rank/overview-rules";
import { googleUpdates } from "@/lib/gmb/rank/updates";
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

/** The keywords of a business's map scans, to follow them on the website too. */
export async function mapKeywordsAction(clientId: string): Promise<{ ok: true; list: string[] } | Failed> {
  const u = await user();
  try { return { ok: true, list: isUuid(clientId) ? [...(await mapLines(u.id, clientId)).values()].map((m) => m.keyword) : [] }; } catch (e) { return failed(e, "The map scans could not be read. Try again."); }
}

export async function tagKeywordsAction(id: string, ids: string[], add: string[], drop: string[]): Promise<ActionResult> {
  const u = await user();
  return run(async () => { const n = await tagKeywords(await mustLoad(u, String(id)), ids, add, drop); return `Tags changed on ${n} ${n === 1 ? "keyword" : "keywords"}.`; });
}
export async function deleteKeywordsAction(id: string, ids: string[]): Promise<ActionResult> {
  const u = await user();
  return run(async () => { const n = await deleteKeywords(await mustLoad(u, String(id)), ids); return `${n} ${n === 1 ? "keyword" : "keywords"} removed.`; });
}
export async function tagSitesAction(ids: string[], add: string[], drop: string[]): Promise<ActionResult> {
  const u = await user();
  return run(async () => { const n = await tagTrackers(u, ids, add, drop); return `Tags changed on ${n} ${n === 1 ? "website" : "websites"}.`; });
}
export async function deleteSitesAction(ids: string[]): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const gone = await deleteTrackers(u, ids);
    for (const site of gone) await audit(u.id, "rank.delete", { site });
    return `${gone.length} ${gone.length === 1 ? "website" : "websites"} deleted.`;
  });
}

export async function noteAction(id: string, day: string, text: string): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id));
    await addNote(tr, u.id, String(day), String(text));
    await audit(u.id, "rank.note", { id: tr.id, site: siteName(tr.property) });
    return "Note saved.";
  });
}
export async function removeNoteAction(id: string, noteId: string): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id));
    if (await removeNote(tr, String(noteId))) await audit(u.id, "rank.note_delete", { id: tr.id, site: siteName(tr.property) });
    return "Note deleted.";
  });
}

export async function pageSearchesAction(id: string, page: string, days: number): Promise<{ ok: true; list: Row[] } | Failed> {
  const u = await user();
  try { return { ok: true, list: await searchesOfPage(await mustLoad(u, String(id)), String(page), Number(days)) }; } catch (e) { return failed(e, "Google could not be read. Try again."); }
}

/** Asks Google whether the keyword's target page, or else the page it shows, is in its index. */
export async function indexAction(id: string, keywordId: string): Promise<({ ok: true } & Indexed) | Failed> {
  const u = await user();
  try {
    const tr = await mustLoad(u, String(id)), k = await keywordHistory(u, String(keywordId));
    if (!k || k.tracker !== tr.id) throw new Error("That keyword is not on the list any more.");
    const page = k.target || k.days.findLast((d) => d.pages.length)?.pages[0].page;
    if (!page) throw new Error("There is no page to check yet. Set the target page first.");
    return { ok: true, ...(await inIndex(tr, page)) };
  } catch (e) { return failed(e, "Google could not be asked. Try again."); }
}

export async function saveSettingsAction(id: string, x: SettingsInput): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const tr = await mustLoad(u, String(id));
    await saveSettings(tr, x);
    await audit(u.id, "rank.settings", { id: tr.id, site: siteName(tr.property) });
    return "Settings saved.";
  });
}
export async function wordsAction(id: string, kind: "brand" | "area", words: string[] | null): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await saveWords(await mustLoad(u, String(id)), kind === "area" ? "area" : "brand", words); return "Words saved. Counting the searches again."; });
}
export async function shareAction(id: string, on: boolean): Promise<{ ok: true; link: LinkInfo | null } | Failed> {
  const u = await user();
  try {
    const tr = await mustLoad(u, String(id)), token = await setShare(tr, on === true);
    await audit(u.id, on ? "rank.share" : "rank.unshare", { id: tr.id, site: siteName(tr.property) });
    return { ok: true, link: await linkInfo("rank", token, tr.name || siteName(tr.property), tr.ownerId) };
  } catch (e) { return failed(e, "The link could not be changed. Try again."); }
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

// Slack channels and the email switch are each user's own: an admin cannot open another user's.
export async function saveSlackAction(id: string, x: SlackInput): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const name = await saveSlack(u.id, String(id), x);
    await audit(u.id, id ? "rank.slack_change" : "rank.slack_add", { name });
    return id ? "Channel saved." : "Channel added.";
  });
}
export async function slackDo(id: string, what: "test" | "pause" | "resume" | "delete"): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    if (what === "delete") {
      const name = await removeSlack(u.id, String(id));
      if (name) await audit(u.id, "rank.slack_delete", { name });
      return "Channel deleted.";
    }
    if (what !== "test") {
      const name = await pauseSlack(u.id, String(id), what === "pause");
      if (name) await audit(u.id, what === "pause" ? "rank.slack_pause" : "rank.slack_resume", { name });
      return what === "pause" ? "Paused. Nothing goes to this channel." : "On again.";
    }
    const [c] = isUuid(id) ? await db.select().from(t.rankSlack).where(and(eq(t.rankSlack.id, id), eq(t.rankSlack.ownerId, u.id))) : [];
    if (!c) throw new Error("That channel is not in your list any more.");
    const problem = await slack(decrypt(c.hookEnc), "This is a test from PitchGix. Your rank alerts will arrive here.");
    if (problem) throw new Error(problem);
    return "Test sent. Look in your Slack channel.";
  });
}
export async function emailAction(on: boolean): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await setEmail(u.id, on === true); return on ? "Rank alert emails are on." : "No rank alert email goes to you any more."; });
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
  const u = await user(), k = await keywordHistory(u, String(keywordId));
  if (!k) return null;
  const [notes, updates] = await Promise.all([listNotes(k.tracker), googleUpdates()]);
  return { ...k, notes, updates };
}
