import "server-only";
// The rankings report for the client: what goes in, who may open it, and the short-lived signed address headless
// Chrome opens to make the PDF.
import { and, desc, eq, gte } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { sign, verify } from "@/lib/crypto";
import { isUuid } from "@/lib/scope";
import { reportBy } from "@/lib/report-brand/store";
import { linkOpen } from "@/lib/share-links/visit";
import { overviewOf, periodOf } from "./overview";
import { HISTORY, type Overview } from "./overview-rules";
import { addDays, countryName, siteName } from "./rules";
import { listNotes, loadTracker, trackerView } from "./store";
import { googleUpdates } from "./updates";
import type { Tracker } from "./work";

const T = t.rankTrackers, A = t.rankAlerts;

export const tokenOk = (x: string) => /^[A-Za-z0-9_-]{20,64}$/.test(x);
export async function trackerByToken(token: string): Promise<Tracker | null> {
  if (!tokenOk(token)) return null;
  const [tr] = await db.select().from(T).where(eq(T.shareToken, token)).limit(1);
  return tr ?? null;
}
export async function trackerById(id: string): Promise<Tracker | null> {
  const [tr] = isUuid(id) ? await db.select().from(T).where(eq(T.id, id)) : [];
  return tr ?? null;
}

/** The website a download may fetch: the owner's or an admin's, or with the client's link. */
export async function reportForDownload(url: URL): Promise<{ tr: Tracker; days: number } | null> {
  const days = periodOf(url.searchParams.get("days")), token = url.searchParams.get("token");
  if (token) {
    const tr = await trackerByToken(token);
    return tr && (await linkOpen(token)) && (await consumeRateLimit(`rank-share-file:${tr.id}`, { max: 20, windowMin: 60, lockMin: 60 })) ? { tr, days } : null;
  }
  const tr = await loadTracker(await requireTool("gmb_rank_alerts"), url.searchParams.get("site") ?? "");
  return tr && { tr, days };
}

const PURPOSE = "rank-pdf";
export function rankPrintLink(origin: string, id: string, days: number): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${origin}/r/rank-print/${id}?days=${days}&exp=${exp}&sig=${sign(`${id}.${days}.${exp}`, PURPOSE)}`;
}
export const rankPrintValid = (id: string, days: string, exp: string, sig: string) =>
  isUuid(id) && /^\d{1,3}$/.test(days) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${id}.${days}.${exp}`, PURPOSE, sig);

const titleOf = (tr: Tracker, business: string) => tr.name || business || siteName(tr.property);
export function rankFile(r: RankReport, ext: string) {
  const file = `Google rankings - ${r.title.replace(/[\\/:*?"<>|]/g, " ")} - ${r.to}.${ext}`;
  return `attachment; filename="${file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "")}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}

/** Everything the report says, for the page, the PDF and the Word file. */
export async function buildReport(tr: Tracker, days: number) {
  const [view, over, notes, updates, by] = await Promise.all([
    trackerView(tr), overviewOf(tr, days).then((r) => ({ data: r.data as Overview | null, error: r.stale }), (e: Error) => ({ data: null, error: e.message })), listNotes(tr.id), googleUpdates(), reportBy(tr.ownerId),
  ]);
  const to = over.data?.periods.now.to ?? view.latest ?? new Date().toISOString().slice(0, 10), from = addDays(to, 1 - days);
  const alerts = await db.select().from(A).where(and(eq(A.trackerId, tr.id), gte(A.day, from))).orderBy(desc(A.day), A.keyword).limit(40);
  return {
    title: titleOf(tr, view.business?.name ?? ""), site: siteName(tr.property), where: `${tr.country ? countryName(tr.country) : "Every country"}, ${tr.device ? tr.device.toLowerCase() : "all devices"}`,
    days, from, to, view, over: over.data, alerts, notes: notes.filter((n) => n.day >= from && n.day <= addDays(to, 7)), updates: updates.filter((u) => u.from <= to && (!u.to || u.to >= from) && u.from >= addDays(to, -HISTORY)),
    by, date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
  };
}
export type RankReport = Awaited<ReturnType<typeof buildReport>>;
