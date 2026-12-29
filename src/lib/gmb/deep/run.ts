import "server-only";
// Starting and running a deep audit: a Business Profile audit and a grid scan of every keyword, plus the
// listings and websites of the rivals picked for the head-to-head. The page drives it one small step at a time.
import { and, asc, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { owned, type Viewer } from "@/lib/scope";
import { finishAudit, pendingSteps, runStep, stepsFor } from "../audits";
import { hasKeyword } from "../checks";
import { placeDetails, type PlaceDetails } from "../places";
import { checkWebsite } from "../site-check";
import { needAuditCredit, takeAuditCredit } from "../audit-credits";
import { startScan, stepScan, type Progress } from "../grid/run";
import type { GridConfig } from "../grid/types";
import type { ProfileEntry, StepName, WebsiteData } from "../types";
import { deepReport, type KeywordRun } from "./analysis";
import type { DeepGoal, DeepRival, RivalSite } from "./types";

export type Deep = typeof t.gmbDeepAudits.$inferSelect;

/** The deep audit with its client, audit and scan. Only the owner's (an admin sees every one). */
/** `viewer` null only for the PDF maker, after its signed link was checked. */
export async function loadDeep(id: string, viewer: Viewer | null) {
  const [deep] = await db.select().from(t.gmbDeepAudits).where(and(eq(t.gmbDeepAudits.id, id), viewer ? owned(viewer, t.gmbDeepAudits.createdBy) : undefined));
  if (!deep) return null;
  const [[client], [audit], [scan], results] = await Promise.all([
    db.select().from(t.gmbClients).where(eq(t.gmbClients.id, deep.clientId)),
    deep.auditId ? db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, deep.auditId)) : Promise.resolve([]),
    deep.scanId ? db.select().from(t.gridScans).where(eq(t.gridScans.id, deep.scanId)) : Promise.resolve([]),
    deep.scanId ? db.select().from(t.gridResults).where(eq(t.gridResults.scanId, deep.scanId)).orderBy(asc(t.gridResults.position)) : Promise.resolve([]),
  ]);
  if (!client) return null;
  return { deep, client, audit: audit ?? null, scan: scan ?? null, results };
}
export type LoadedDeep = NonNullable<Awaited<ReturnType<typeof loadDeep>>>;

/** A profile entry with only what Google showed; everything else "not measured" (the listing step fills the rest). */
export function mapsProfile(b: GridConfig["business"]): ProfileEntry {
  return {
    source: "maps", hasProfile: "yes", verified: "unknown", businessName: b.name, primaryCategory: b.category, additionalCategories: null,
    description: "", phone: "", websiteLink: b.website, address: b.address, hoursSet: "unknown", photos: null,
    rating: b.rating, reviews: b.reviews, stars: [null, null, null, null, null], reviewsLast30: null, unrepliedReviews: null,
    services: null, postsLast30: null, bookingLink: "unknown", readOn: new Date().toISOString().slice(0, 10), reviewInsights: null,
  };
}

export type NewDeep = { config: GridConfig; name: string; rivals: DeepRival[]; goal: DeepGoal; notes: string };

/** Creates the client (or reuses this user's one for the same listing), the audit, the scan and the deep audit. */
export async function createDeep(userId: string, n: NewDeep): Promise<string> {
  const b = n.config.business;
  const [found] = b.placeId
    ? await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.placeId, b.placeId), eq(t.gmbClients.createdBy, userId))).orderBy(desc(t.gmbClients.createdAt)).limit(1)
    : [];
  const client = found ?? (await db.insert(t.gmbClients).values({
    name: b.name, placeId: b.placeId, mapsUrl: b.mapsUrl, website: b.website, address: b.address,
    keywords: n.config.keywords.slice(0, 3), createdBy: userId,
  }).returning())[0];
  await needAuditCredit();
  // the scan first: it is the one that can be refused (not enough grid credits), and then nothing is left behind
  const scanId = await startScan(n.config, userId);
  const [done] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits).where(and(eq(t.gmbAudits.clientId, client.id), eq(t.gmbAudits.status, "done"))).limit(1);
  const website = client.website || b.website;
  const [audit] = await db.transaction(async (tx) => {
    await takeAuditCredit(tx, b.name, userId);
    return tx.insert(t.gmbAudits).values({
    clientId: client.id, kind: done ? "followup" : "first", website, keywords: n.config.keywords, profile: mapsProfile(b), createdBy: userId,
    // the audit's own 25-point grid is not needed: the deep audit scans every keyword on a full grid
    results: { grid: { ok: false, at: new Date().toISOString(), error: "Measured by the deep audit's rank grid of every keyword instead." } },
    }).returning({ id: t.gmbAudits.id });
  });
  const [deep] = await db.insert(t.gmbDeepAudits).values({
    clientId: client.id, auditId: audit.id, scanId, name: n.name, rivals: n.rivals, goal: n.goal, notes: n.notes, createdBy: userId,
  }).returning({ id: t.gmbDeepAudits.id });
  return deep.id;
}

/** What is left to do. */
export type DeepProgress = {
  checks: { steps: StepName[]; pending: StepName[] } | null;
  scan: Progress | null;
  rivals: { read: number; total: number };
  done: boolean;
};

function progressOf(l: LoadedDeep, scan: Progress | null): DeepProgress {
  const a = l.audit;
  const checks = a ? { steps: stepsFor(a), pending: a.status === "done" ? [] : pendingSteps(a) } : null;
  const rivals = { read: l.deep.rivals.filter((r) => r.read).length, total: l.deep.rivals.length };
  // on a turn without a scan step, the counts saved in the database
  const now: Progress | null = scan ?? (l.scan ? { status: l.scan.status, keywords: l.results.map((r) => ({ done: r.done, total: r.data.points.length })), wait: 0 } : null);
  const scanDone = !now || now.status === "done";
  return { checks, scan: now, rivals, done: (!a || a.status === "done") && scanDone && rivals.read >= rivals.total };
}

async function readRival(r: DeepRival, keywords: string[]): Promise<DeepRival> {
  if (!r.placeId) return { ...r, read: true, error: "Google gave no ID for this listing, so its details could not be read." };
  let p: PlaceDetails;
  try { p = await placeDetails(r.placeId, r.name, r.address); }
  catch (e) { return { ...r, read: true, error: (e as Error).message || "The listing could not be read." }; }
  const details = {
    categories: p.categories.slice(0, 12), hoursSet: p.hoursSet, hoursPerWeek: p.hoursPerWeek, description: p.description.length,
    attributes: p.attributes.filter((x) => x.on).length, website: p.website.slice(0, 500), phone: p.phone.slice(0, 40), claimable: p.claimable ?? null,
  };
  const out: DeepRival = { ...r, rating: p.rating ?? r.rating, reviews: p.reviews ?? r.reviews, photo: p.photo ?? r.photo, details, site: null, read: true };
  if (!p.website) return out;
  try {
    const w: WebsiteData = await checkWebsite(p.website, keywords, { ...emptyProfile, phone: p.phone, address: p.address }, p.name);
    const head = `${w.title} ${w.h1[0] ?? ""}`;
    const site: RivalSite = {
      https: w.https, title: w.title.slice(0, 200), h1: (w.h1[0] ?? "").slice(0, 200), words: w.words,
      localBusinessSchema: w.localBusinessSchema, keywordsInTitle: keywords.filter((k) => hasKeyword(head, k)).length,
    };
    return { ...out, site };
  } catch (e) {
    return { ...out, error: `Website: ${(e as Error).message || "it could not be read."}` };
  }
}
const emptyProfile: ProfileEntry = {
  source: "maps", hasProfile: "yes", verified: "unknown", businessName: "", primaryCategory: "", additionalCategories: null, description: "",
  phone: "", websiteLink: "", address: "", hoursSet: "unknown", photos: null, rating: null, reviews: null, stars: [null, null, null, null, null],
  reviewsLast30: null, unrepliedReviews: null, services: null, postsLast30: null, bookingLink: "unknown", readOn: "", reviewInsights: null,
};

/**
 * One small piece of work. `turn` lets the page take turns between the checks (audit steps, then the rivals)
 * and the scan, so the long scan does not wait for the checks or the other way round.
 */
export async function deepStep(id: string, viewer: Viewer, turn: "checks" | "scan"): Promise<DeepProgress | null> {
  const l = await loadDeep(id, viewer);
  if (!l) return null;
  const { deep, client, audit } = l;
  const checksLeft = (audit && audit.status !== "done") || deep.rivals.some((r) => !r.read);
  const scanLeft = l.scan?.status === "running";
  let scan: Progress | null = null;
  if (turn === "scan" && scanLeft || (!checksLeft && scanLeft)) {
    scan = await stepScan(l.scan!.id, 12_000);
  } else if (audit && audit.status !== "done") {
    const next = pendingSteps(audit)[0];
    if (next) await runStep(audit, client, next);
    const [fresh] = await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, audit.id));
    if (fresh && !pendingSteps(fresh).length) await finishAudit(audit.id);
  } else {
    const i = deep.rivals.findIndex((r) => !r.read);
    if (i >= 0) {
      const keywords = l.scan?.config.keywords ?? audit?.keywords ?? [];
      const rivals = [...deep.rivals];
      rivals[i] = await readRival(rivals[i], keywords);
      await db.update(t.gmbDeepAudits).set({ rivals }).where(eq(t.gmbDeepAudits.id, deep.id));
    }
  }
  const now = await loadDeep(id, viewer);
  if (!now) return null;
  const p = progressOf(now, scan);
  if (p.done && !now.deep.finishedAt) await db.update(t.gmbDeepAudits).set({ finishedAt: new Date() }).where(eq(t.gmbDeepAudits.id, deep.id));
  return p;
}

export const deepProgress = (l: LoadedDeep) => progressOf(l, null);

/** The report from what has been measured so far. */
export function reportOf(l: LoadedDeep) {
  const config = l.scan?.config;
  if (!config) return null;
  const results = (l.audit?.results ?? {}) as NonNullable<LoadedDeep["audit"]>["results"];
  const listing = results.listing?.ok ? results.listing.data : null;
  const runs: KeywordRun[] = l.results.map((r) => ({ keyword: r.keyword, data: r.data, done: r.avgRank != null }));
  // the listing read by the audit is fresher than what the search showed when the audit was set up
  const me = listing ? { ...config.business, rating: listing.rating ?? config.business.rating, reviews: listing.reviews ?? config.business.reviews } : config.business;
  return deepReport({
    me, config, runs, rivals: l.deep.rivals,
    audit: l.audit?.status === "done" ? l.audit.summary ?? null : null,
    myCategories: listing?.categories ?? (config.business.category ? [config.business.category] : []),
    mySite: results.website?.ok ? results.website.data : null,
    goal: l.deep.goal,
  });
}
