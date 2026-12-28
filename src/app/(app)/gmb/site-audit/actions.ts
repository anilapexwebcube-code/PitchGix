"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { dropLink, guardNewLink, ownLink } from "@/lib/share-links/store";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { FetchError, normalizeUrl } from "@/lib/gmb/safe-fetch";
import { resolveSite } from "@/lib/site-audit/crawl";
import { checkAiMentions } from "@/lib/site-audit/ai-mentions";
import { aiEnabled } from "@/lib/ai";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isAdmin } from "@/lib/scope";
import { listGaProperties, listGscSites, loadLink } from "@/lib/site-audit/google";
import { loadProject, startRun, stepRun } from "@/lib/site-audit/run";
import { DEFAULT_SETTINGS, RUNNING, type SiteSettings } from "@/lib/site-audit/types";
import type { ActionResult } from "@/components/forms";

const TOOL = "gmb_site_audit" as const;
const uuid = z.string().uuid();
const DEPTHS = [100, 500, 1500];
type Res<T> = ({ ok: true } & T) | { ok: false; error: string };

function plain(e: unknown, fallback: string): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message || fallback;
  if (e instanceof FetchError) return e.message;
  const m = e instanceof Error ? e.message : "";
  return m && !/^failed query/i.test(m) && !(e instanceof TypeError) ? m : fallback;
}

/** Step 1 of set-up: checks the address answers, follows its redirects and keeps an unfinished project. */
export async function addSite(input: string, replaceId?: string): Promise<Res<{ id: string; domain: string; startUrl: string; movedTo: string | null }>> {
  const u = await requireTool(TOOL);
  try {
    const typed = normalizeUrl(z.string().trim().min(3, "Type the website address.").max(200).parse(input));
    const domain = typed.hostname.toLowerCase().replace(/^www\./, "");
    const { url } = await resolveSite(typed.host);
    const movedTo = url.hostname.toLowerCase().replace(/^www\./, "") !== domain ? url.hostname : null;
    if (replaceId && uuid.safeParse(replaceId).success) {
      const old = await loadProject(replaceId, u);
      if (old) {
        const [ran] = await db.select({ id: t.siteRuns.id }).from(t.siteRuns).where(eq(t.siteRuns.projectId, old.id)).limit(1);
        if (!ran) {
          await db.update(t.siteProjects).set({ domain, startUrl: url.toString() }).where(eq(t.siteProjects.id, old.id));
          return { ok: true, id: old.id, domain, startUrl: url.toString(), movedTo };
        }
      }
    }
    const [p] = await db.insert(t.siteProjects).values({ createdBy: u.id, domain, startUrl: url.toString(), settings: { ...DEFAULT_SETTINGS } }).returning({ id: t.siteProjects.id });
    await audit(u.id, "site_audit.add", { id: p.id, domain });
    return { ok: true, id: p.id, domain, startUrl: url.toString(), movedTo };
  } catch (e) {
    return { ok: false, error: plain(e, "That site could not be reached. Check the address and try again.") };
  }
}

const Settings = z.object({
  businessName: z.string().trim().max(120),
  city: z.string().trim().max(80),
  region: z.string().trim().max(80),
  maxPages: z.number().int().min(20, "The page limit is 20 to 2,000.").max(2000, "The page limit is 20 to 2,000."),
  setupStep: z.enum(["", "business", "data", "depth", "review"]),
}).partial();

/** Saves set-up answers or settings. Applies from the next crawl. */
export async function saveSettings(id: string, patch: Partial<SiteSettings>): Promise<Res<object>> {
  const u = await requireTool(TOOL);
  try {
    const p = await loadProject(uuid.parse(id), u);
    if (!p) return { ok: false, error: "This site is not in your list." };
    const s = Settings.parse(patch);
    await db.update(t.siteProjects).set({ settings: { ...p.settings, ...s } }).where(eq(t.siteProjects.id, p.id));
    return { ok: true };
  } catch (e) { return { ok: false, error: plain(e, "Could not save. Try again.") }; }
}

/** The last step of set-up: saves the answers and starts the first crawl. */
export async function startAudit(id: string, answers: { businessName: string; city: string; region: string; maxPages: number }): Promise<Res<object>> {
  const u = await requireTool(TOOL);
  let projectId = "";
  try {
    const p = await loadProject(uuid.parse(id), u);
    if (!p) return { ok: false, error: "This site is not in your list." };
    const s = Settings.parse({ ...answers, setupStep: "" });
    if (!DEPTHS.includes(s.maxPages!)) s.maxPages = Math.min(2000, Math.max(20, s.maxPages ?? 500));
    const project = { ...p, settings: { ...p.settings, ...s } as SiteSettings };
    await db.update(t.siteProjects).set({ settings: project.settings }).where(eq(t.siteProjects.id, p.id));
    await startRun(project, u.id);
    await audit(u.id, "site_audit.crawl", { id: p.id });
    projectId = p.id;
  } catch (e) { return { ok: false, error: plain(e, "Could not start the audit. Try again.") }; }
  redirect(`/gmb/site-audit/${projectId}`);
}

/** Crawl again (from the list or the report). */
export async function crawlAgain(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await requireTool(TOOL);
    const p = await loadProject(uuid.parse(str(f, "id")), u);
    if (!p) throw new Error("This site is not in your list.");
    if (p.settings.setupStep) throw new Error("Finish the set-up first.");
    await startRun(p, u.id);
    await audit(u.id, "site_audit.crawl", { id: p.id });
    return "Crawl started. The report fills in as pages come back.";
  });
}

export async function removeSite(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await requireTool(TOOL);
    const p = await loadProject(uuid.parse(str(f, "id")), u);
    if (!p) throw new Error("This site is not in your list.");
    await db.delete(t.siteProjects).where(eq(t.siteProjects.id, p.id));
    await audit(u.id, "site_audit.remove", { id: p.id, domain: p.domain });
    return "Site removed.";
  });
}

/** Moves the running crawl along while its page is open, and says where it is. */
export async function stepSite(runId: string): Promise<{ status: string; phase: string; pagesCrawled: number; pagesQueued: number; error: string } | null> {
  const u = await requireTool(TOOL);
  const id = uuid.parse(runId);
  const [r] = await db.select({ projectId: t.siteRuns.projectId }).from(t.siteRuns).where(eq(t.siteRuns.id, id));
  if (!r || !(await loadProject(r.projectId, u))) return null;
  // 58 s of the page's 60: enough for the one-minute PageSpeed call (55 s timeout) when that phase comes up
  await stepRun(id, Date.now() + 58_000);
  const [now] = await db.select({ status: t.siteRuns.status, phase: t.siteRuns.phase, pagesCrawled: t.siteRuns.pagesCrawled, pagesQueued: t.siteRuns.pagesQueued, error: t.siteRuns.error }).from(t.siteRuns).where(eq(t.siteRuns.id, id));
  return now ?? null;
}

async function ownedRun(runId: string) {
  const u = await requireTool(TOOL);
  const [r] = await db.select().from(t.siteRuns).where(eq(t.siteRuns.id, uuid.parse(runId)));
  const p = r ? await loadProject(r.projectId, u) : null;
  if (!r || !p) throw new Error("This report is not in your list.");
  return { u, r, p };
}

/** Hide a finding on one page or the whole site, with a reason. The check still runs. */
export async function ignoreFinding(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { u, p } = await ownedRun(str(f, "run"));
    const code = z.string().regex(/^[A-Z0-9_]{3,40}$/).parse(str(f, "code"));
    const hash = str(f, "hash");
    const urlHash = hash ? z.string().regex(/^[a-f0-9]{16}$/).parse(hash) : null;
    const note = z.string().trim().max(300, "Keep the reason under 300 characters.").parse(str(f, "note"));
    await db.insert(t.siteIgnores).values({ projectId: p.id, code, urlHash, url: str(f, "url").slice(0, 500), note, createdBy: u.id });
    return urlHash ? "Ignored on this page. It stays ignored on future crawls." : "Ignored on every page of this site. It stays ignored on future crawls.";
  });
}

export async function stopIgnoring(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await requireTool(TOOL);
    const [ig] = await db.select().from(t.siteIgnores).where(eq(t.siteIgnores.id, uuid.parse(str(f, "id"))));
    if (!ig || !(await loadProject(ig.projectId, u))) throw new Error("Not found.");
    await db.delete(t.siteIgnores).where(eq(t.siteIgnores.id, ig.id));
    return "Showing it again from the next crawl.";
  });
}

/** Turns the read-only client report link on or off. */
export async function shareReport(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { u, r } = await ownedRun(str(f, "run"));
    if (str(f, "off") === "1") {
      await db.update(t.siteRuns).set({ shareToken: null }).where(eq(t.siteRuns.id, r.id));
      await dropLink(r.shareToken);
      await audit(u.id, "site_audit.share_off", { run: r.id });
      return "Link turned off.";
    }
    if (r.status !== "done") throw new Error("Share the report once the crawl has finished.");
    if (!r.shareToken) {
      const token = randomBytes(18).toString("base64url");
      await db.update(t.siteRuns).set({ shareToken: token }).where(eq(t.siteRuns.id, r.id));
      await guardNewLink(token, (await ownLink("site", r.id, u))?.ownerId ?? null);
    }
    await audit(u.id, "site_audit.share", { run: r.id });
    return "Client link ready.";
  });
}

/** Stops a crawl that is still running (it keeps what it read and is marked failed). */
export async function stopCrawl(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { r } = await ownedRun(str(f, "run"));
    await db.update(t.siteRuns).set({ status: "failed", error: "Stopped by you.", finishedAt: new Date(), leaseUntil: null })
      .where(and(eq(t.siteRuns.id, r.id), inArray(t.siteRuns.status, RUNNING)));
    return "Crawl stopped.";
  });
}

/** Asks ChatGPT five customer questions and records whether it names the business. Costs a few OpenAI calls, so it runs only on request. */
export async function checkAiMentionsAction(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { u, r, p } = await ownedRun(str(f, "run"));
    if (r.status !== "done") throw new Error("Run this once the crawl has finished.");
    if (!(await aiEnabled())) throw new Error("AI is off. An admin can add an OpenAI API key in Settings, under AI replies.");
    if (!p.settings.businessName.trim()) throw new Error("Add the business name in this audit's Settings first: that is the name we look for in the answers.");
    if (!(await consumeRateLimit(`site-ai-mentions:${u.id}`, { max: 10, windowMin: 60, lockMin: 60 }))) throw new Error("That is 10 checks this hour. Try again later.");
    const [home] = await db.select({ data: t.sitePages.data }).from(t.sitePages).where(and(eq(t.sitePages.runId, r.id), eq(t.sitePages.depth, 0))).limit(1);
    const about = [home?.data?.title, home?.data?.metaDescription, home?.data?.h1s?.[0]].filter(Boolean).join(" · ") || p.domain;
    const gsc = r.extras.gsc && "queries" in r.extras.gsc ? r.extras.gsc.queries.map((q) => q.key) : [];
    const result = await checkAiMentions({ userId: u.id, domain: p.domain, settings: p.settings, about, searches: gsc });
    // read again just before writing, so a crawl step running at the same time keeps its own extras
    const [now] = await db.select({ extras: t.siteRuns.extras }).from(t.siteRuns).where(eq(t.siteRuns.id, r.id));
    await db.update(t.siteRuns).set({ extras: { ...(now?.extras ?? r.extras), aiMentions: result } }).where(eq(t.siteRuns.id, r.id));
    const hits = result.questions.filter((q) => q.mentioned).length;
    return `Named in ${hits} of ${result.questions.length} answers.`;
  });
}

async function ownedProject(id: string) {
  const u = await requireTool(TOOL);
  const p = await loadProject(uuid.parse(id), u);
  if (!p) throw new Error("This audit is not in your list.");
  return { u, p };
}

/** Picks which Search Console property and GA4 property this audit reads, from the ones the linked account can see. */
export async function pickGoogle(id: string, gscSite: string, ga: string): Promise<Res<object>> {
  try {
    const { u, p } = await ownedProject(id);
    const g = p.settings.google;
    if (!g) throw new Error("Connect a Google account first.");
    const link = await loadLink(g.linkId, isAdmin(u) ? null : u.id);
    if (!link) throw new Error("That Google account is not yours. Connect your own.");
    // only what the account can really read: never a property typed in by hand
    if (gscSite && !(await listGscSites(link, p.domain)).includes(gscSite)) throw new Error("This Google account cannot read that Search Console property.");
    const prop = ga ? (await listGaProperties(link)).find((x) => x.id === ga) : undefined;
    if (ga && !prop) throw new Error("This Google account cannot read that Analytics property.");
    await db.update(t.siteProjects).set({ settings: { ...p.settings, google: { ...g, gscSite, gaProperty: prop?.id ?? "", gaName: prop?.name ?? "" } } }).where(eq(t.siteProjects.id, p.id));
    return { ok: true };
  } catch (e) { return { ok: false, error: plain(e, "Could not save. Try again.") }; }
}

export async function chooseGoogle(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const r = await pickGoogle(str(f, "id"), str(f, "gsc"), str(f, "ga"));
    if (!r.ok) throw new Error(r.error);
    return "Saved. The next crawl reads Search Console and Analytics.";
  });
}

export async function unlinkGoogle(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { u, p } = await ownedProject(str(f, "id"));
    const rest = { ...p.settings };
    delete rest.google;
    await db.update(t.siteProjects).set({ settings: rest }).where(eq(t.siteProjects.id, p.id));
    await audit(u.id, "site_audit.google_unlink", { project: p.id });
    return "Google disconnected from this audit. Past reports keep their data.";
  });
}

/** The searches to check rankings for with paid data (one per line, up to 10). */
export async function saveKeywords(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const { p } = await ownedProject(str(f, "id"));
    const keywords = [...new Set(str(f, "keywords").split(/\r?\n/).map((k) => k.trim().replace(/\s+/g, " ")).filter(Boolean))];
    if (keywords.length > 10) throw new Error("Up to 10 searches.");
    if (keywords.some((k) => k.length > 100)) throw new Error("Keep each search under 100 characters.");
    await db.update(t.siteProjects).set({ settings: { ...p.settings, keywords } }).where(eq(t.siteProjects.id, p.id));
    return "Saved.";
  });
}
