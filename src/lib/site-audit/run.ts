import "server-only";
// Moves site audit runs along: discover, read pages a few at a time, then measure the site and run every check.
// Called by the open report page (fast) and by the cron tick (so a crawl finishes with the page closed).
import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { owned, type Viewer } from "@/lib/scope";
import { notify } from "@/lib/notify";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { checkAiAccess, checkSpeed } from "@/lib/gmb/site-check";
import { checkImages, checkSecurity, discover, nextQueued, readPage, bareHost, type CrawlTarget } from "./crawl";
import { robotsRules } from "./parse";
import { analyse } from "./checks";
import { loadLink, readGa, readGsc } from "./google";
import { marketEnabled, readMarket } from "./market";
import { RUNNING, type PageData, type RunExtras } from "./types";

const LEASE_MS = 70_000;
const PARALLEL = 3;

export type SiteRun = typeof t.siteRuns.$inferSelect;
export type SiteProject = typeof t.siteProjects.$inferSelect;

async function claim(id: string): Promise<SiteRun | null> {
  const [run] = await db.update(t.siteRuns).set({ leaseUntil: new Date(Date.now() + LEASE_MS) })
    .where(and(eq(t.siteRuns.id, id), inArray(t.siteRuns.status, RUNNING), or(isNull(t.siteRuns.leaseUntil), lte(t.siteRuns.leaseUntil, new Date()))))
    .returning();
  return run ?? null;
}
const release = (id: string) => db.update(t.siteRuns).set({ leaseUntil: null }).where(eq(t.siteRuns.id, id));

async function fail(run: SiteRun, project: SiteProject, error: string) {
  await db.update(t.siteRuns).set({ status: "failed", error: error.slice(0, 300), finishedAt: new Date(), leaseUntil: null }).where(eq(t.siteRuns.id, run.id));
  await notify([run.createdBy], { kind: "site_audit", title: `Site audit stopped: ${project.domain}`, body: error.slice(0, 160), href: `/gmb/site-audit/${project.id}` });
}

async function pageKey(): Promise<string> {
  const enc = (await getSettings()).pagespeedKeyEnc;
  if (!enc) return "";
  try { return decrypt(enc); } catch { return ""; }
}

/** Does as much of one run as fits before `deadline` (ms). Returns false when another worker holds it or it is finished. */
export async function stepRun(id: string, deadline: number): Promise<boolean> {
  const run = await claim(id);
  if (!run) return false;
  const [project] = await db.select().from(t.siteProjects).where(eq(t.siteProjects.id, run.projectId));
  if (!project) { await db.delete(t.siteRuns).where(eq(t.siteRuns.id, id)); return false; }
  try {
    const start = new URL(project.startUrl);
    if (run.status === "queued" || run.status === "discovering") {
      await db.update(t.siteRuns).set({ status: "discovering" }).where(eq(t.siteRuns.id, id));
      const d = await discover(id, start, run.maxPages);
      const extras: RunExtras = { ...run.extras, ...d.extras, startUrl: start.toString() };
      await db.update(t.siteRuns).set({ status: "reading", extras, leaseUntil: new Date(Date.now() + LEASE_MS) }).where(eq(t.siteRuns.id, id));
      return true;
    }
    if (run.status === "reading") {
      // robots.txt again from the stored copy is not kept, so read the rules once per step (small file, cached by the site)
      const rules = await rulesFor(start);
      const target: CrawlTarget = { origin: start, host: start.hostname, rules };
      let crawled = run.pagesCrawled;
      while (deadline - Date.now() > 9_000) {
        const capReached = crawled >= run.maxPages;
        if (capReached) break;
        const batch = await nextQueued(id, Math.min(PARALLEL * 2, run.maxPages - crawled));
        if (!batch.length) break;
        for (let i = 0; i < batch.length; i += PARALLEL) {
          await Promise.all(batch.slice(i, i + PARALLEL).map((p) => readPage(id, p, target, crawled + batch.length >= run.maxPages * 3)));
          await new Promise((r) => setTimeout(r, 250)); // a few requests a second at most
        }
        crawled += batch.length;
        const [{ queued }] = await db.select({ queued: count() }).from(t.sitePages).where(and(eq(t.sitePages.runId, id), eq(t.sitePages.done, false)));
        await db.update(t.siteRuns).set({ pagesCrawled: crawled, pagesQueued: queued, leaseUntil: new Date(Date.now() + LEASE_MS) }).where(eq(t.siteRuns.id, id));
      }
      const [{ queued }] = await db.select({ queued: count() }).from(t.sitePages).where(and(eq(t.sitePages.runId, id), eq(t.sitePages.done, false)));
      if (!queued || crawled >= run.maxPages) {
        // the home page must have answered, or there is nothing to audit
        const [home] = await db.select({ data: t.sitePages.data }).from(t.sitePages).where(and(eq(t.sitePages.runId, id), eq(t.sitePages.depth, 0))).limit(1);
        const h = home?.data;
        if (!h || h.status === null && !h.blocked) { await fail(run, project, h?.error ? `The home page could not be read: ${h.error}` : "The home page could not be read."); return false; }
        await db.update(t.siteRuns).set({ status: "analysing", phase: "site", truncated: queued > 0, pagesCrawled: crawled, pagesQueued: queued }).where(eq(t.siteRuns.id, id));
      }
      return true;
    }
    if (run.status === "analysing") {
      const extras: RunExtras = { ...run.extras };
      if (run.phase === "site") {
        const [sec, ai] = await Promise.all([checkSecurity(start).catch((e) => ({ https: start.protocol === "https:", httpRedirects: null, certDaysLeft: null, headers: {}, error: (e as Error).message })), aiAccess(start)]);
        extras.security = sec; extras.ai = ai;
        await db.update(t.siteRuns).set({ extras, phase: "speed" }).where(eq(t.siteRuns.id, id));
        return true;
      }
      if (run.phase === "speed") {
        // PageSpeed needs up to a minute: the open report page gives it that. With the page closed for half an hour, the report goes on without it.
        if (deadline - Date.now() < 56_000) {
          if (Date.now() - run.createdAt.getTime() < 30 * 60_000) return false;
          extras.speed = { skipped: true };
          await db.update(t.siteRuns).set({ extras, phase: "images" }).where(eq(t.siteRuns.id, id));
          return true;
        }
        try {
          const s = await checkSpeed(start.toString(), "mobile", await pageKey());
          extras.speed = { performance: s.performance ?? 0, lcp: s.lcpMs, cls: s.cls, tbt: s.tbtMs, ttfb: null, field: false };
        } catch (e) { extras.speed = { error: (e as Error).message }; }
        await db.update(t.siteRuns).set({ extras, phase: "images" }).where(eq(t.siteRuns.id, id));
        return true;
      }
      if (run.phase === "images") {
        const pages = await db.select({ url: t.sitePages.url, data: t.sitePages.data }).from(t.sitePages).where(and(eq(t.sitePages.runId, id), eq(t.sitePages.done, true))).limit(200);
        extras.brokenImages = await checkImages(pages);
        await db.update(t.siteRuns).set({ extras, phase: "google" }).where(eq(t.siteRuns.id, id));
        return true;
      }
      if (run.phase === "google") {
        // Search Console and Analytics, when a Google account is linked to this audit
        const g = project.settings.google;
        if (g && (g.gscSite || g.gaProperty)) {
          if (deadline - Date.now() < 35_000) return false;
          const link = await loadLink(g.linkId, null);
          if (!link) extras.gsc = { error: "The linked Google account was removed. Connect it again in Settings." };
          else {
            if (g.gscSite) {
              const keyPages = await db.select({ url: t.sitePages.url }).from(t.sitePages)
                .where(and(eq(t.sitePages.runId, id), eq(t.sitePages.done, true), lte(t.sitePages.depth, 1), sql`(${t.sitePages.data}->>'status')::int = 200`))
                .orderBy(asc(t.sitePages.depth)).limit(10);
              extras.gsc = await readGsc(link, g.gscSite, keyPages.map((p) => p.url)).catch((e) => ({ error: (e as Error).message }));
            }
            if (g.gaProperty) extras.ga = await readGa(link, g.gaProperty, g.gaName).catch((e) => ({ error: (e as Error).message }));
          }
        }
        await db.update(t.siteRuns).set({ extras, phase: "market" }).where(eq(t.siteRuns.id, id));
        return true;
      }
      if (run.phase === "market") {
        // paid backlinks and rankings, only when a provider is set up
        if (marketEnabled()) {
          if (deadline - Date.now() < 40_000) return false;
          const gscTop = extras.gsc && "queries" in extras.gsc ? extras.gsc.queries.slice(0, 5).map((q) => q.key) : [];
          const keywords = project.settings.keywords?.length ? project.settings.keywords : gscTop;
          extras.market = await readMarket(project.domain, keywords).catch((e) => ({ error: (e as Error).message }));
        }
        await db.update(t.siteRuns).set({ extras, phase: "checks" }).where(eq(t.siteRuns.id, id));
        return true;
      }
      // "checks": every finding, the grades, the health score and the change since the last finished crawl
      const pages = await db.select({ url: t.sitePages.url, hash: t.sitePages.hash, depth: t.sitePages.depth, inSitemap: t.sitePages.inSitemap, foundOn: t.sitePages.foundOn, data: t.sitePages.data })
        .from(t.sitePages).where(and(eq(t.sitePages.runId, id), eq(t.sitePages.done, true)));
      const ignores = await db.select().from(t.siteIgnores).where(eq(t.siteIgnores.projectId, project.id));
      const a = analyse({ pages, extras, truncated: run.truncated, start, ignores });
      const [prev] = await db.select().from(t.siteRuns)
        .where(and(eq(t.siteRuns.projectId, project.id), eq(t.siteRuns.status, "done"), ne(t.siteRuns.id, id))).orderBy(desc(t.siteRuns.finishedAt)).limit(1);
      const delta = prev ? deltaOf(prev, a.findings) : null;
      await db.update(t.siteRuns).set({
        status: "done", phase: "", score: a.score, findings: a.findings, summary: a.summary, extras: { ...extras, internalLinks: a.internalLinks },
        delta, finishedAt: new Date(), leaseUntil: null,
      }).where(eq(t.siteRuns.id, id));
      await notify([run.createdBy], { kind: "site_audit", title: `Site audit ready: ${project.domain}`, body: a.score === null ? "The report is ready." : `Health ${a.score}/100 · ${a.findings.length} kinds of problem found.`, href: `/gmb/site-audit/${project.id}` });
      return false;
    }
    return false;
  } catch (e) {
    console.error("[site audit] step", id, e);
    await db.update(t.siteRuns).set({ error: (e as Error).message.slice(0, 300) }).where(eq(t.siteRuns.id, id));
    return false;
  } finally {
    await release(id).catch(() => undefined);
  }
}

async function rulesFor(start: URL) {
  const { safeGet } = await import("@/lib/gmb/safe-fetch");
  const { CRAWLER_UA } = await import("./crawl");
  try {
    const r = await safeGet(new URL("/robots.txt", start), { ua: CRAWLER_UA, timeoutMs: 8000, maxBytes: 500_000 });
    return robotsRules(r.status === 200 && !/<html/i.test(r.body.slice(0, 400)) ? r.body : "", "googlebot");
  } catch { return robotsRules("", "googlebot"); }
}

async function aiAccess(start: URL): Promise<NonNullable<RunExtras["ai"]>> {
  try {
    const a = await checkAiAccess(start.toString());
    let llmsTxt = false;
    try {
      const { safeGet } = await import("@/lib/gmb/safe-fetch");
      const r = await safeGet(new URL("/llms.txt", start), { timeoutMs: 6000, maxBytes: 50_000 });
      llmsTxt = r.status === 200 && !/<html/i.test(r.body.slice(0, 300));
    } catch { llmsTxt = false; }
    return { open: a.crawlers.filter((c) => c.canRead).length, total: a.crawlers.length, blocked: a.crawlers.filter((c) => !c.canRead).map((c) => `${c.name}: ${c.note}`), llmsTxt };
  } catch (e) { return { error: (e as Error).message }; }
}

function deltaOf(prev: SiteRun, now: { code: string; urls: { hash: string }[]; count: number }[]) {
  const before = new Map(prev.findings.map((f) => [f.code, new Set(f.urls.map((u) => u.hash))]));
  const after = new Map(now.map((f) => [f.code, new Set(f.urls.map((u) => u.hash))]));
  const fixedByCode: Record<string, number> = {}, newByCode: Record<string, number> = {};
  const newKeys: string[] = [];
  for (const [code, hs] of before) { const a = after.get(code); const n = [...hs].filter((h) => !a?.has(h)).length; if (n) fixedByCode[code] = n; }
  for (const [code, hs] of after) { const b = before.get(code); const fresh = [...hs].filter((h) => !b?.has(h)); if (fresh.length) { newByCode[code] = fresh.length; newKeys.push(...fresh.slice(0, 200).map((h) => `${code}|${h}`)); } }
  return { prevRunId: prev.id, prevScore: prev.score, prevFinishedAt: (prev.finishedAt ?? prev.createdAt).toISOString(), fixedByCode, newByCode, newKeys };
}

/** The cron tick: moves every running crawl along in the time it has. */
export async function siteAuditTick(deadline: number): Promise<void> {
  const done = new Set<string>();
  while (deadline - Date.now() > 9_000) {
    const [next] = await db.select({ id: t.siteRuns.id }).from(t.siteRuns)
      .where(and(inArray(t.siteRuns.status, RUNNING), or(isNull(t.siteRuns.leaseUntil), lte(t.siteRuns.leaseUntil, new Date())), sql`${t.siteRuns.id} not in (${sql.join([...done, "00000000-0000-0000-0000-000000000000"].map((x) => sql`${x}::uuid`), sql`, `)})`))
      .orderBy(asc(t.siteRuns.createdAt)).limit(1);
    if (!next) return;
    if (!(await stepRun(next.id, deadline))) done.add(next.id);
  }
}

// ---------- reading ----------

export async function loadProject(id: string, viewer: Viewer) {
  const [project] = await db.select().from(t.siteProjects).where(and(eq(t.siteProjects.id, id), owned(viewer, t.siteProjects.createdBy)));
  return project ?? null;
}

export async function latestRuns(projectIds: string[]) {
  if (!projectIds.length) return new Map<string, SiteRun>();
  const rows = await db.selectDistinctOn([t.siteRuns.projectId]).from(t.siteRuns)
    .where(inArray(t.siteRuns.projectId, projectIds)).orderBy(t.siteRuns.projectId, desc(t.siteRuns.createdAt));
  return new Map(rows.map((r) => [r.projectId, r]));
}

export async function runHistory(projectId: string) {
  return db.select({ id: t.siteRuns.id, score: t.siteRuns.score, at: t.siteRuns.finishedAt }).from(t.siteRuns)
    .where(and(eq(t.siteRuns.projectId, projectId), eq(t.siteRuns.status, "done"))).orderBy(asc(t.siteRuns.finishedAt)).limit(30);
}

export async function runPages(runId: string) {
  return db.select({ url: t.sitePages.url, hash: t.sitePages.hash, depth: t.sitePages.depth, inSitemap: t.sitePages.inSitemap, foundOn: t.sitePages.foundOn, data: t.sitePages.data })
    .from(t.sitePages).where(and(eq(t.sitePages.runId, runId), eq(t.sitePages.done, true))).orderBy(sql`${t.sitePages.depth} asc nulls last`, asc(t.sitePages.url));
}

export type RunPage = Awaited<ReturnType<typeof runPages>>[number] & { data: PageData | null };

/** Starts a crawl of the project's site with its current page limit. */
export async function startRun(project: SiteProject, userId: string): Promise<string> {
  const [running] = await db.select({ id: t.siteRuns.id }).from(t.siteRuns).where(and(eq(t.siteRuns.projectId, project.id), inArray(t.siteRuns.status, RUNNING))).limit(1);
  if (running) return running.id;
  const [run] = await db.insert(t.siteRuns).values({ projectId: project.id, createdBy: userId, maxPages: project.settings.maxPages }).returning({ id: t.siteRuns.id });
  return run.id;
}

export const sameSite = (a: string, b: string) => bareHost(a) === bareHost(b);
