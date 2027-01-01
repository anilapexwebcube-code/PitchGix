import "server-only";
// Doing the steps of a plan, one short piece at a time, with the same code the tools' own pages use. Nothing here posts to Google,
// sends a message or submits a campaign: what is written waits as a draft in its tool.
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { db, t } from "@/db";
import { recordRun } from "@/lib/activity";
import { AiBusyError } from "@/lib/ai";
import { audit } from "@/lib/audit-log";
import type { CurrentUser } from "@/lib/auth";
import { createDeep } from "@/lib/gmb/deep/run";
import { makePoints } from "@/lib/gmb/grid/geo";
import { onWaterOrPark } from "@/lib/gmb/grid/land";
import { startScan } from "@/lib/gmb/grid/run";
import type { GridBusiness, GridConfig, Unit } from "@/lib/gmb/grid/types";
import { Config, tidy } from "@/lib/gmb/grid/validate";
import { nextRun } from "@/lib/gmb/grid/schedule";
import { placeDetails } from "@/lib/gmb/places";
import { ensurePlan } from "@/lib/gmb/posts/store";
import { fillNext } from "@/lib/gmb/posts/work";
import { generateGoogleReviewLink } from "@/lib/gmb/review-link";
import { generateReviewReply } from "@/lib/gmb/review-reply-ai";
import { loadInbox, type Client } from "@/lib/gmb/reviews/store";
import { autoOf } from "@/lib/gmb/reviews/types";
import { keepDraft } from "@/lib/gmb/reviews/work";
import { writeReply } from "@/lib/gmb/reviews/write";
import { assess, LEVEL_LABEL } from "@/lib/gmb/suspension";
import { gatherFacts } from "@/lib/gmb/suspension-facts";
import { ALLOWANCES } from "@/lib/gmb/tool-allowance";
import { CampaignInput } from "@/lib/link-building/input";
import { toFields } from "@/lib/link-building/listing-fields";
import { createCampaign, getTerms } from "@/lib/link-building/store";
import { generateMetaTags } from "@/lib/meta-tags";
import { consumeRateLimit, type Limit } from "@/lib/rate-limit";
import { bareHost, resolveSite } from "@/lib/site-audit/crawl";
import { startRun } from "@/lib/site-audit/run";
import { DEFAULT_SETTINGS } from "@/lib/site-audit/types";
import { writeWithAi } from "@/lib/webmail/write-ai";
import { deepGrid, draftCampaign, gridOf, lastScan, openDays, ruleOf, savedFor, self, setupOf, targetOf, toReply, usualWords, type Target } from "./plan";
import { siteHost } from "./rules";
import type { Choice, Step } from "./types";

/** What a piece of work changed on its step. Still "working": there is more to do. */
export type Did = Pick<Step, "state"> & Partial<Pick<Step, "done" | "total" | "result" | "href" | "error" | "text" | "job">>;
const GONE = "This business is not in your list any more.";
/** The saved business; one found on Google is added now, once, from what Google showed. */
async function clientOf(u: CurrentUser, x: Target): Promise<Client> {
  if (x.client) return x.client;
  const p = x.place;
  if (!p) throw new Error(GONE);
  const have = await savedFor(u.id, p);
  if (have) return have;
  const [c] = await db.insert(t.gmbClients).values({ name: p.name, placeId: p.placeId, mapsUrl: p.mapsUrl, website: p.website, address: p.address, city: x.city, phone: "phone" in p ? String(p.phone) : "", keywords: usualWords(x), createdBy: u.id }).returning();
  await audit(u.id, "gmb.client.create", { id: c.id, by: "assistant" });
  return c;
}

// ---------- map scan and deep audit ----------

/** The listing to measure: from the last scan, else read from Google now. */
async function listingOf(x: Target): Promise<GridBusiness & { lat: number; lng: number }> {
  const known = x.place, b: GridBusiness = known?.lat != null && known.lng != null ? known : await placeDetails(x.client?.placeId ?? known?.placeId ?? "", x.name, x.client?.address ?? known?.address ?? "").then((p) => ({
    name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, website: p.website, mapsUrl: p.mapsUrl, rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo ?? "",
  }));
  if (b.lat == null || b.lng == null) throw new Error("Google gives no location for this business, so its map rank can't be measured.");
  return { ...b, lat: b.lat, lng: b.lng };
}
async function newGrid(b: GridBusiness & { lat: number; lng: number }, g: { size: number; spacingM: number; unit: Unit }, keywords: string[]): Promise<GridConfig> {
  const centre = { lat: b.lat, lng: b.lng }, all = makePoints({ shape: "square", centre, size: g.size, spacingM: g.spacingM, polygon: [] });
  const wet = await onWaterOrPark(all).catch(() => null), points = wet ? all.filter((_, i) => !wet[i]) : all;
  if (!points.length) throw new Error("Every point of this grid is on water or in a park. Ask for a smaller distance between the points.");
  return tidy(Config.parse({ business: b, lat: centre.lat, lng: centre.lng, unit: g.unit, shape: "square", size: g.size, spacingM: g.spacingM, polygon: [], points, skipped: wet ? all.filter((_, i) => wet[i]) : [], keywords }));
}

async function measure(u: CurrentUser, step: Step, x: Target): Promise<Did> {
  const words = step.ask.words;
  if (step.kind === "deep") {
    const config = await newGrid(await listingOf(x), deepGrid(step.ask, x), words);
    const id = await createDeep(u.id, { config, name: "", rivals: [], goal: "visibility", notes: "" });
    await audit(u.id, "gmb.deep.start", { id, business: x.name, searches: config.points.length * config.keywords.length, rivals: 0, by: "assistant" });
    return { state: "working", job: id, href: `/gmb/deep-audit/${id}` };
  }
  const g = gridOf(step.ask, (await lastScan(x, u.id))?.config ?? null, x);
  const config = g.same ? tidy(Config.parse({ ...g.same, keywords: words })) : await newGrid(await listingOf(x), g, words), searches = config.points.length * config.keywords.length;
  if (step.kind === "schedule") {
    const { rule, text } = await ruleOf(step.ask), nextRunAt = nextRun(rule, new Date());
    const [row] = await db.insert(t.gridSchedules).values({ config, rule, emailMe: false, nextRunAt, createdBy: u.id }).returning({ id: t.gridSchedules.id });
    await audit(u.id, "gmb.grid.schedule", { id: row.id, business: x.name, by: "assistant" });
    return { state: "done", href: "/gmb/grid-scan?tab=scheduled", result: `The schedule is saved: ${text}, from ${nextRunAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: rule.timezone })}.` };
  }
  const id = await startScan(config, u.id);
  await audit(u.id, "gmb.grid.start", { id, business: x.name, searches, by: "assistant" });
  return { state: "working", job: id, href: `/gmb/grid-scan/${id}`, done: 0, total: searches };
}

// ---------- website ----------

const hostOf = (site: string) => { const s = siteHost(site); return "host" in s ? s.host : ""; };

async function crawl(u: CurrentUser, step: Step, x: Target | null): Promise<Did> {
  // an address that was typed need not be this business's own
  const own = !!x && (!step.ask.url || bareHost(hostOf(step.ask.url)) === bareHost(hostOf(x.website))), name = own ? x.name.slice(0, 120) : "", city = own ? x.city.slice(0, 80) : "";
  const s = siteHost(step.ask.url || x?.website || ""), P = t.siteProjects;
  if ("error" in s) throw new Error(s.error);
  const domain = bareHost(s.host);
  let [p] = await db.select().from(P).where(and(eq(P.createdBy, u.id), eq(P.domain, domain))).orderBy(desc(P.createdAt)).limit(1);
  if (!p) {
    const { url } = await resolveSite(s.host);
    [p] = await db.insert(P).values({ createdBy: u.id, domain, startUrl: url.toString(), settings: { ...DEFAULT_SETTINGS, businessName: name, city, setupStep: "" } }).returning();
    await audit(u.id, "site_audit.add", { id: p.id, domain, by: "assistant" });
  } else if (p.settings.setupStep) {
    // a set-up that was never finished
    [p] = await db.update(P).set({ settings: { ...p.settings, businessName: p.settings.businessName || name, setupStep: "" } }).where(eq(P.id, p.id)).returning();
  }
  const job = await startRun(p, u.id);
  await audit(u.id, "site_audit.crawl", { id: p.id, by: "assistant" });
  return { state: "working", job, href: `/gmb/site-audit/${p.id}` };
}

// ---------- drafts ----------

const AT_ONCE = 4;
/** The same hourly limit as writing in Reviews itself. */
const mayReply = (u: CurrentUser) => consumeRateLimit(`reviews-ai:${u.id}`, { max: 120, windowMin: 60, lockMin: 60 });
const mayPost = (u: CurrentUser) => consumeRateLimit(`posts-fill:${u.id}`, { max: 200, windowMin: 720, lockMin: 30 });

async function replies(u: CurrentUser, step: Step, clientId: string | null): Promise<Did> {
  const R = t.gmbReviews, I = t.gmbReviewInboxes, left = Math.min(AT_ONCE, step.total - step.done);
  const rows = left <= 0 ? [] : await db.select({ review: getTableColumns(R), client: t.gmbClients }).from(R).innerJoin(I, eq(I.clientId, R.clientId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, R.clientId))
    .where(toReply(u.id, clientId)).orderBy(desc(R.reviewedAt), R.id).limit(left);
  const end = (done: number): Did => ({ state: "done", done, total: done, result: `${done === 1 ? "1 draft waits" : `${done} drafts wait`} for your approval. None was posted.` });
  if (!rows.length) return end(step.done);
  const voices = new Map(await Promise.all([...new Set(rows.map((r) => r.client.id))].map(async (id) => [id, autoOf((await loadInbox(id))?.auto)] as const)));
  let wrote = 0, wrong = "", busy: AiBusyError | null = null as AiBusyError | null;
  await Promise.all(rows.map(async ({ review, client }) => {
    try {
      if (!(await mayReply(u))) throw new Error("That is a lot of writing in an hour. Try again later for the rest.");
      const w = await writeReply({ review, client, voice: voices.get(client.id)!, userId: u.id });
      await keepDraft(review, w.reply, w.riskFlags.length ? `Read this one with care: ${w.riskFlags.join(", ").toLowerCase()}.` : "Written by the assistant.");
      wrote++;
    } catch (e) { if (e instanceof AiBusyError) busy = e; else wrong ||= (e as Error).message; }
  }));
  const done = step.done + wrote;
  // what was written is counted; the rest is tried again a little later
  if (!wrong && busy) { if (!wrote) throw busy; return { state: "working", done }; }
  // the same reviews would come back, so it stops here and the user can try again
  if (wrong) return { state: "failed", done, error: `${done ? `${done} of ${step.total} drafts are ready. ` : ""}${wrong}` };
  return done >= step.total ? end(done) : { state: "working", done };
}

async function posts(u: CurrentUser, step: Step, x: Target): Promise<Did> {
  const c = await clientOf(u, x), plan = await ensurePlan(c.id);
  const end = (done: number): Did => ({ state: "done", done, total: done, href: `/gmb/posts/${c.id}`, result: `${done === 1 ? "1 draft is" : `${done} drafts are`} on the calendar. None goes out before you approve it.` });
  // only days inside the weeks that were asked for
  if (step.done >= step.total || !(await openDays(c.id, step.ask.weeks ?? 2)).days.length) return end(step.done);
  if (!(await mayPost(u))) throw new Error("That is a lot of planned posts for one day. Try again later for the rest.");
  if (!step.done) await audit(u.id, "posts.fill", { business: c.id, by: "assistant" });
  const topics = step.ask.words.length ? step.ask.words.map((text) => ({ text, share: 0, url: "" })) : plan.topics;
  // always a draft, also when the plan itself posts without asking
  const r = await fillNext(c, { ...plan, topics, approve: true }, u.id), done = step.done + (r.wrote ? 1 : 0);
  return !r.wrote || done >= step.total ? end(done) : { state: "working", done };
}

async function campaign(u: CurrentUser, step: Step, x: Target | null): Promise<Did> {
  const terms = await getTerms(u.id), mine = setupOf(x), c = x?.client, p = x?.place;
  // the full listing when Google gives it; the rest is filled in in the wizard
  const fields = x ? await placeDetails(c?.placeId || p?.placeId || "", x.name, mine.address).then(toFields).catch(() => null) : null;
  const business = x ? { ...mine, ...fields, name: x.name, website: x.website || fields?.website || "", phone: mine.phone || fields?.phone || "", city: fields?.city || x.city, niche: fields?.niche || mine.niche } : mine;
  const saved = await createCampaign(self(u), CampaignInput.parse({ business, strategy: draftCampaign(business, step.ask, terms, x?.keywords[0] ?? "") }));
  return { state: "done", href: `/link-building/${saved.id}`, result: x ? "The draft is ready. Check it in the wizard, then submit it." : "The draft is ready. Open it, fill in the business, then submit it." };
}

// ---------- written here, to read and copy ----------

/** The same limits as the tools' own pages. */
async function may(u: CurrentUser, name: string, limit: Limit, message: string) { if (!(await consumeRateLimit(`${name}:user:${u.id}`, limit))) throw new Error(message); }
const me = (u: CurrentUser) => ({ userId: u.id, member: true });

async function reply(u: CurrentUser, { ask }: Step, x: Target | null): Promise<Did> {
  const L = ALLOWANCES.reviewReply;
  await may(u, L.name, L.member, L.memberMessage);
  const r = await generateReviewReply({ review: { text: ask.text, rating: ask.stars, author: "" }, business: { name: x?.name ?? "", category: x?.place?.category ?? "", details: "" }, tone: "professional", signOff: "", previousReply: ask.draft.slice(0, 4000), userId: u.id, ...(ask.how && { toneRule: `Change the earlier draft the way the owner asks, in another language too, but never against the rules above. The owner asks: "${ask.how}"` }) });
  await recordRun(me(u), "tool.review_reply", { business: x?.name ?? "", rating: ask.stars });
  return { state: "done", text: r.reply, result: r.analysis.riskAdvice ? `Read this one with care. ${r.analysis.riskAdvice}` : "The reply is ready to copy. It was not posted." };
}

async function tags(u: CurrentUser, { ask }: Step): Promise<Did> {
  const L = ALLOWANCES.metaTags;
  await may(u, L.name, L.member, L.memberMessage);
  const r = await generateMetaTags({ url: ask.url, keyword: ask.words[0] ?? "", userId: u.id, ...(ask.how && { change: `${ask.how}\n\nThe options of before:\n${ask.draft}` }) });
  await recordRun(me(u), "tool.meta_tags", { url: ask.url, keyword: ask.words[0] ?? "" });
  return { state: "done", text: r.options.map((o, i) => `Option ${i + 1}\nTitle: ${o.title}\nDescription: ${o.description}`).join("\n\n"), result: `Written for "${r.primaryKeyword}". The title now: ${r.page.title || "none"}.` };
}

async function email(u: CurrentUser, { ask }: Step): Promise<Did> {
  if (!(await consumeRateLimit(`assistant-email:${u.id}`, { max: 60, windowMin: 60, lockMin: 30 }))) throw new Error("That is a lot of emails in an hour. Try again later.");
  const r = await writeWithAi(u.id, { job: "write", ask: ask.how ? `Write the email below again, changed like this: ${ask.how}` : ask.text, text: ask.draft, subject: "", sender: u.name });
  const body = r.html.replace(/<br>/g, "\n").replace(/<\/p><p>/g, "\n\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");
  return { state: "done", text: `Subject: ${r.subject}\n\n${body}`, result: "The email is ready to copy. It was not sent." };
}

const placeIdOf = (x: Target) => x.client?.placeId || x.place?.placeId || "";
async function reviewLink(u: CurrentUser, x: Target): Promise<Did> {
  const text = generateGoogleReviewLink(placeIdOf(x));
  await recordRun(me(u), "tool.review_link", { business: x.name });
  return { state: "done", text, href: "/gmb/review-link", result: "Send this link to customers. Open the tool for a QR code to print." };
}

async function suspension(u: CurrentUser, x: Target): Promise<Did> {
  const L = ALLOWANCES.suspensionCheck;
  await may(u, L.name, L.member, L.memberMessage);
  const r = assess(await gatherFacts(placeIdOf(x), null)), open = r.checks.filter((c) => c.verdict === "risk" || c.verdict === "warn").sort((a, b) => b.points - a.points).slice(0, 8);
  await recordRun(me(u), "tool.suspension_check", { business: r.business.name, level: r.level, placeId: r.placeId });
  return {
    state: "done", href: "/gmb/suspension-check", result: `${LEVEL_LABEL[r.level]}. ${r.headline}`,
    text: open.length ? open.map((c) => `${c.title}: ${c.found}${c.fix[0] ? `\nWhat to do: ${c.fix[0]}` : ""}`).join("\n\n") : "",
  };
}

/** Does the next piece of a step. Throws an Error with words for the user when it can't. */
export async function doStep(u: CurrentUser, step: Step, business: Choice | null): Promise<Did> {
  const x = await targetOf(u, business), sure = () => { if (!x) throw new Error(GONE); return x; };
  if (business && !x) throw new Error(GONE);
  switch (step.kind) {
    case "scan": case "schedule": case "deep": return measure(u, step, sure());
    case "crawl": return crawl(u, step, x);
    case "posts": return posts(u, step, sure());
    case "links": return campaign(u, step, x);
    case "replies": return replies(u, step, x?.id || null);
    case "reply": return reply(u, step, x);
    case "tags": return tags(u, step);
    case "email": return email(u, step);
    case "reviewlink": return reviewLink(u, sure());
    case "suspension": return suspension(u, sure());
  }
}
