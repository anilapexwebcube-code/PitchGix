// Link Building campaigns in the database: save, load, launch, track and delete.
import "server-only";
import crypto from "node:crypto";
import { and, asc, count, desc, eq, ne, notInArray, sql, sum } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { LinkCampaignStatus, LinkRates } from "@/db/schema";
import { audit } from "@/lib/auth";
import { owned, type Viewer } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { ANCHORS, MODULES, campaignName, checkStrategy, summarise, type AnchorKind, type Mix, type ModuleKind, type Strategy, type Target, type Terms } from "@/app/(app)/campaigns/new/strategy-data";
import { checkBusiness, type BusinessSetup } from "@/app/(app)/campaigns/new/wizard-data";
import type { CampaignInput } from "./input";
import { imageType, measure } from "./images";
import { planLinks } from "./plan";

/** Something the person can act on, with the HTTP status that fits. */
export class LinkError extends Error {
  constructor(message: string, readonly status: number, readonly problems?: string[]) { super(message); this.name = "LinkError"; }
}
/** Who asks. A member sees and changes only their own campaigns; an admin sees everyone's. */
export type Actor = Viewer;
type Row = typeof t.linkCampaigns.$inferSelect;

export const note = (tx: Executor, campaignId: string, userId: string, kind: (typeof t.linkHistory.$inferInsert)["kind"], text: string) =>
  tx.insert(t.linkHistory).values({ campaignId, userId, kind, text });
/** The links of a campaign's own plan. Those added by hand are kept out of its progress, credits and planning. */
const planOf = (id: string) => and(eq(t.linkActivities.campaignId, id), eq(t.linkActivities.source, "plan"));
const links = (n: number) => `${n.toLocaleString("en")} link${n === 1 ? "" : "s"}`;
export const today = (timezone: string) => new Date().toLocaleDateString("en-CA", { timeZone: timezone || "UTC" });

// ---------- Credits ----------
export async function creditBalance(tx: Executor = db): Promise<number> {
  const [r] = await tx.select({ n: sum(t.linkCredits.amount) }).from(t.linkCredits);
  return Number(r?.n ?? 0);
}
/** Adds (+) or uses (-) credits. The lock makes two launches at once wait for each other, so the balance cannot go below 0. */
async function moveCredits(tx: Executor, amount: number, text: string, userId: string, campaignId?: string) {
  if (!amount) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('link_credits'))`);
  const balance = await creditBalance(tx);
  if (balance + amount < 0) throw new LinkError(campaignId ? `Not enough credits. ${-amount} are needed and ${balance} are left.` : `Only ${balance} credits are left to remove.`, 409);
  await tx.insert(t.linkCredits).values({ amount, note: text, userId, campaignId });
}
export async function addCredits(user: Actor, amount: number): Promise<number> {
  const left = await db.transaction(async (tx) => {
    await moveCredits(tx, amount, amount > 0 ? "Added by an admin" : "Removed by an admin", user.id);
    return creditBalance(tx);
  });
  await audit(user.id, "link.credits", { amount });
  return left;
}
export async function getTerms(): Promise<Terms> {
  const [s, balance] = await Promise.all([getSettings(), creditBalance()]);
  return { modules: s.linkRates, cities: s.linkCities, balance };
}

/** The terms one campaign is held to: once launched it keeps its rates, and its city while it has City Blog links there. */
export async function termsOf(c: { id: string; status: LinkCampaignStatus; rates: LinkRates | null; business: BusinessSetup }, now: Terms, tx: Executor = db): Promise<Terms> {
  if (c.status === "draft") return now;
  const inCity = await tx.$count(t.linkActivities, and(planOf(c.id), eq(t.linkActivities.kind, "city")));
  return { ...now, modules: c.rates ?? now.modules, cities: inCity ? [...now.cities, c.business.city] : now.cities };
}

// ---------- Save ----------
/** A campaign the viewer may see. */
export const visible = (user: Actor, id: string) => and(eq(t.linkCampaigns.id, id), owned(user, t.linkCampaigns.ownerId));
/** The row of a campaign the viewer may see, locked until the transaction ends. */
export async function lock(tx: Executor, id: string, user: Actor): Promise<Row> {
  const [c] = await tx.select().from(t.linkCampaigns).where(visible(user, id)).for("update");
  if (!c) throw new LinkError("This campaign no longer exists.", 404);
  return c;
}
function mustBeComplete(b: BusinessSetup, s: Strategy, terms: Terms) {
  const problems = [...(campaignName(s, b) ? [] : ["Enter a campaign name."]), ...Object.values(checkBusiness(b)), ...checkStrategy(s, b, terms).map((i) => i.text)];
  if (problems.length) throw new LinkError(`${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""}`, 422, problems);
}

/** Writes the months, pages, anchors and modules, in place of the ones there were. Gives the database id of each module line. */
async function writePlan(tx: Executor, campaignId: string, s: Strategy): Promise<Map<string, string>> {
  await tx.delete(t.linkTargets).where(eq(t.linkTargets.campaignId, campaignId));
  await tx.delete(t.linkMonths).where(eq(t.linkMonths.campaignId, campaignId));
  const uuid = () => crypto.randomUUID();
  const anchors: (typeof t.linkAnchors.$inferInsert)[] = [], modules: (typeof t.linkModules.$inferInsert)[] = [], lines = new Map<string, string>();
  const target = (x: Target, extra: { monthId?: string; name?: string; position: number }) => {
    const id = uuid();
    anchors.push(...ANCHORS.map(({ key }) => ({ targetId: id, type: key, percent: x.mix[key], keywords: x.keywords[key] })));
    return { id, campaignId, url: x.url, keywordsTyped: x.custom, keywordRound: x.round, ...extra };
  };
  const months = s.months.map((m, i) => ({ id: uuid(), campaignId, position: i + 1, dripDays: m.drip }));
  const main = s.months.map((m, i) => target(m.target, { monthId: months[i].id, position: i + 1 }));
  const pages = s.pages.map((p, i) => target(p.target, { name: p.name.trim(), position: i + 1 }));
  s.months.forEach((m, i) => m.lines.forEach((l, j) => {
    const id = uuid(), page = pages[s.pages.findIndex((p) => p.id === l.page)] ?? main[i];
    lines.set(l.id, id);
    modules.push({ id, campaignId, monthId: months[i].id, targetId: l.kind === "citation" ? null : page.id, position: j + 1, kind: l.kind, quantity: l.quantity, delayDays: l.delay });
  }));
  await tx.insert(t.linkMonths).values(months);
  await tx.insert(t.linkTargets).values([...main, ...pages]);
  await tx.insert(t.linkAnchors).values(anchors);
  if (modules.length) await tx.insert(t.linkModules).values(modules);
  return lines;
}

/** Plans every link again. Links that were posted stay as they are and fill a place of their month and module. */
async function replan(tx: Executor, id: string, s: Strategy, b: BusinessSetup, terms: Terms, start: string, lines: Map<string, string>) {
  const open = planLinks(s, b, terms, start);
  const posted = await tx.select().from(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "posted")));
  for (const p of posted) {
    const fits = (x: (typeof open)[number]) => x.month === p.month && x.kind === p.kind;
    let at = open.findIndex((x) => fits(x) && x.targetUrl === p.targetUrl && x.anchorText === p.anchorText);
    if (at < 0) at = open.findIndex(fits);
    if (at < 0) throw new LinkError(`Month ${p.month} already has ${links(posted.filter((x) => x.month === p.month && x.kind === p.kind).length)} posted for ${MODULES[p.kind].label}. Plan at least that many there.`, 409);
    await tx.update(t.linkActivities).set({ moduleId: lines.get(open[at].line) }).where(eq(t.linkActivities.id, p.id));
    open.splice(at, 1);
  }
  await tx.delete(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "planned")));
  const rows = open.map(({ line, ...x }) => ({ ...x, campaignId: id, moduleId: lines.get(line) }));
  for (let i = 0; i < rows.length; i += 500) await tx.insert(t.linkActivities).values(rows.slice(i, i + 500));
  return rows.length;
}

const columns = (b: BusinessSetup, s: Strategy, terms: Terms) => {
  const total = summarise(s, b, terms);
  return {
    name: campaignName(s, b) || "Untitled campaign", customName: s.name !== null, business: b, businessName: b.name.trim(), website: b.website.trim(), city: b.city.trim(),
    cityAsked: s.cityAnswer?.city ?? null, cityRequested: s.cityAnswer?.requested ?? false, durationMonths: s.months.length, links: total.links, credits: total.credits,
  };
};
export type Saved = { id: string; revision: number; status: LinkCampaignStatus; paid: number; balance: number };
const saved = async (tx: Executor, c: Row): Promise<Saved> => ({ id: c.id, revision: c.revision, status: c.status, paid: c.status === "draft" ? 0 : c.credits, balance: await creditBalance(tx) });

export async function createCampaign(user: Actor, { business: b, strategy: s }: CampaignInput): Promise<Saved> {
  const terms = await getTerms();
  return db.transaction(async (tx) => {
    const [c] = await tx.insert(t.linkCampaigns).values({ ...columns(b, s, terms), ownerId: user.id }).returning();
    await writePlan(tx, c.id, s);
    await note(tx, c.id, user.id, "created", "Draft created");
    return saved(tx, c);
  });
}

/** Saves a draft as it is. A launched campaign must stay complete; the credits of links added or taken away are settled. */
export async function updateCampaign(user: Actor, id: string, { business: b, strategy: s, media }: CampaignInput, revision: number): Promise<Saved> {
  const now = await getTerms();
  return db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    if (c.revision !== revision) throw new LinkError("Someone saved this campaign after you opened it. Reload the page to get the latest version.", 409);
    const terms = await termsOf(c, now, tx), next = columns(b, s, terms);
    let status = c.status, text = "Draft saved";
    if (c.status !== "draft") mustBeComplete(b, s, terms);
    const lines = await writePlan(tx, id, s);
    if (c.status !== "draft") {
      const left = await replan(tx, id, s, b, terms, c.startDate!, lines), more = next.credits - c.credits;
      await moveCredits(tx, -more, more > 0 ? `More links in "${next.name}"` : `Fewer links in "${next.name}"`, user.id, id);
      if (!left) status = "completed";
      else if (status === "completed") status = "active";
      text = `Changes saved${next.links !== c.links ? `: ${links(next.links)} instead of ${c.links}` : ""}`;
    }
    if (media) await tx.delete(t.linkMedia).where(and(eq(t.linkMedia.campaignId, id), media.length ? notInArray(t.linkMedia.id, media) : undefined, ne(t.linkMedia.kind, "link")));
    const [row] = await tx.update(t.linkCampaigns).set({ ...next, status, completedAt: status === "completed" ? c.completedAt ?? new Date() : null, revision: c.revision + 1, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, "saved", text);
    return saved(tx, row);
  });
}

// ---------- Launch and status ----------
export async function launchCampaign(user: Actor, id: string): Promise<Saved> {
  const [now, settings] = await Promise.all([getTerms(), getSettings()]);
  const done = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    if (c.status !== "draft") throw new LinkError("This campaign was already launched.", 409);
    const s = await readPlan(tx, c), b = c.business, start = today(settings.timezone);
    mustBeComplete(b, s, now);
    const next = columns(b, s, now), lines = new Map(s.months.flatMap((m) => m.lines.map((l) => [l.id, l.id])));
    await moveCredits(tx, -next.credits, `Launch of "${next.name}"`, user.id, id);
    await replan(tx, id, s, b, now, start, lines);
    const [row] = await tx.update(t.linkCampaigns).set({ ...next, status: "active", rates: now.modules, startDate: start, launchedAt: new Date(), revision: c.revision + 1, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, "launched", `Launched with ${links(next.links)} for ${next.credits.toLocaleString("en")} credits`);
    return saved(tx, row);
  });
  await audit(user.id, "link.launch", { id, credits: done.paid });
  return done;
}

export async function setCampaignStatus(user: Actor, id: string, to: "active" | "paused") {
  await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    if (c.status !== (to === "paused" ? "active" : "paused")) throw new LinkError(to === "paused" ? "Only an active campaign can be paused." : "Only a paused campaign can be resumed.", 409);
    await tx.update(t.linkCampaigns).set({ status: to, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id));
    await note(tx, id, user.id, to === "paused" ? "paused" : "resumed", to === "paused" ? "Paused" : "Resumed");
  });
}

/** Refuses the same page, target and anchor text twice in one campaign, whether planned or added by hand. */
export async function noDuplicate(tx: Executor, campaignId: string, x: { url: string; targetUrl: string; anchorText: string | null }, but: string | null) {
  const a = t.linkActivities, is = (column: unknown, value: string) => sql`rtrim(lower(${column}), '/') = rtrim(lower(${value}::text), '/')`;
  const n = await tx.$count(a, and(eq(a.campaignId, campaignId), is(a.postedUrl, x.url), is(a.targetUrl, x.targetUrl), is(sql`coalesce(${a.anchorText}, '')`, x.anchorText ?? ""), but ? ne(a.id, but) : undefined));
  if (n) throw new LinkError("This link is already in the campaign, with the same page, target and anchor text.", 409);
}
/** What a link loses when it is set back to planned. */
export const NOT_POSTED = { status: "planned" as const, postedUrl: null, postedAt: null, postedBy: null, health: null, pageCheck: null, checkedAt: null };
/** Marks a link as posted, or takes that back. The last one completes the campaign. */
export async function setLinkPosted(user: Actor, id: string, linkId: string, posted: boolean, url: string | null) {
  await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    const mine = and(eq(t.linkActivities.id, linkId), planOf(id));
    const [link] = await tx.select().from(t.linkActivities).where(mine);
    if (!link) throw new LinkError("This link is no longer in the plan. Reload the page.", 404);
    const was = link.status === "posted";
    if (posted && url) await noDuplicate(tx, id, { url, targetUrl: link.targetUrl, anchorText: link.anchorText }, linkId);
    await tx.update(t.linkActivities).set(posted ? { status: "posted", postedUrl: url, postedAt: link.postedAt ?? new Date(), postedBy: link.postedBy ?? user.id } : NOT_POSTED).where(mine);
    if (was !== posted) await settle(tx, c, user, link, posted);
  });
}
/** After a planned link was posted or set back: notes it, and completes or reopens the campaign. */
export async function settle(tx: Executor, c: Row, user: Actor, link: { kind: ModuleKind; month: number | null }, posted: boolean) {
  await note(tx, c.id, user.id, posted ? "posted" : "reopened", `${MODULES[link.kind].label} link of month ${link.month} ${posted ? "posted" : "set back to planned"}`);
  const left = await tx.$count(t.linkActivities, and(planOf(c.id), eq(t.linkActivities.status, "planned")));
  if (!left) {
    await tx.update(t.linkCampaigns).set({ status: "completed", completedAt: new Date(), updatedAt: new Date() }).where(eq(t.linkCampaigns.id, c.id));
    await note(tx, c.id, user.id, "completed", "All links are posted");
  } else if (c.status === "completed") await tx.update(t.linkCampaigns).set({ status: "active", completedAt: null, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, c.id));
}

/** Removes the campaign with its plan, links, images and history. Credits of links that were not posted come back. */
export async function deleteCampaign(user: Actor, id: string): Promise<{ returned: number }> {
  const gone = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    const left = await tx.select({ kind: t.linkActivities.kind, n: count() }).from(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "planned"))).groupBy(t.linkActivities.kind);
    const returned = left.reduce((n, x) => n + x.n * (c.rates?.[x.kind].credits ?? 0), 0);
    await moveCredits(tx, returned, `Links not posted in "${c.name}", which was deleted`, user.id, id);
    await tx.delete(t.linkCampaigns).where(eq(t.linkCampaigns.id, id));
    return { name: c.name, returned };
  });
  await audit(user.id, "link.delete", { id, ...gone });
  return { returned: gone.returned };
}

// ---------- Load ----------
async function readPlan(tx: Executor, c: Row): Promise<Strategy> {
  const of = <T extends { campaignId: unknown }>(x: T) => eq(x.campaignId as typeof t.linkMonths.campaignId, c.id);
  // one after another: a transaction has one connection
  const months = await tx.select().from(t.linkMonths).where(of(t.linkMonths)).orderBy(asc(t.linkMonths.position));
  const targets = await tx.select().from(t.linkTargets).where(of(t.linkTargets)).orderBy(asc(t.linkTargets.position));
  const modules = await tx.select().from(t.linkModules).where(of(t.linkModules)).orderBy(asc(t.linkModules.position));
  const anchors = await tx.select({ targetId: t.linkAnchors.targetId, type: t.linkAnchors.type, percent: t.linkAnchors.percent, keywords: t.linkAnchors.keywords }).from(t.linkAnchors).innerJoin(t.linkTargets, eq(t.linkTargets.id, t.linkAnchors.targetId)).where(eq(t.linkTargets.campaignId, c.id));
  const target = (x: (typeof targets)[number]): Target => {
    const mine = anchors.filter((a) => a.targetId === x.id), each = <T,>(get: (a: (typeof anchors)[number] | undefined) => T) => Object.fromEntries(ANCHORS.map((a) => [a.key, get(mine.find((m) => m.type === a.key))])) as Record<AnchorKind, T>;
    return { url: x.url, custom: x.keywordsTyped, round: x.keywordRound, keywords: each((a) => a?.keywords ?? []), mix: each((a) => a?.percent ?? 0) satisfies Mix };
  };
  const pages = targets.filter((x) => !x.monthId);
  return {
    name: c.customName ? c.name : null, active: months[0].id,
    months: months.map((m) => ({
      id: m.id, drip: m.dripDays, target: target(targets.find((x) => x.monthId === m.id)!),
      lines: modules.filter((x) => x.monthId === m.id).map((x) => ({ id: x.id, kind: x.kind, quantity: x.quantity, delay: x.delayDays, page: pages.find((p) => p.id === x.targetId)?.id ?? "main" })),
    })),
    pages: pages.map((p) => ({ id: p.id, name: p.name, target: target(p) })),
    cityAnswer: c.cityAsked === null ? null : { city: c.cityAsked, requested: c.cityRequested },
  };
}

export type SavedMedia = { id: string; kind: "logo" | "gallery" | "link"; name: string; size: number };
export type CampaignDetails = {
  id: string; revision: number; status: LinkCampaignStatus; name: string; business: BusinessSetup; strategy: Strategy; media: SavedMedia[];
  rates: LinkRates | null; links: number; credits: number; startDate: string | null; launchedAt: Date | null; completedAt: Date | null; createdAt: Date; updatedAt: Date;
};
export async function getCampaign(user: Actor, id: string): Promise<CampaignDetails | null> {
  // one snapshot, so a save in between cannot mix two versions
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(t.linkCampaigns).where(visible(user, id));
    if (!c) return null;
    const strategy = await readPlan(tx, c);
    const media = await tx.select({ id: t.linkMedia.id, kind: t.linkMedia.kind, name: t.linkMedia.name, size: t.linkMedia.size }).from(t.linkMedia).where(and(eq(t.linkMedia.campaignId, id), ne(t.linkMedia.kind, "link"))).orderBy(asc(t.linkMedia.createdAt));
    const { revision, status, name, business, rates, links, credits, startDate, launchedAt, completedAt, createdAt, updatedAt } = c;
    return { id, revision, status, name, business, strategy, media, rates, links, credits, startDate, launchedAt, completedAt, createdAt, updatedAt };
  }, { isolationLevel: "repeatable read" });
}

export type CampaignListItem = { id: string; name: string; status: LinkCampaignStatus; businessName: string; website: string; city: string; startDate: string | null; durationMonths: number; links: number; posted: number; overdue: number; credits: number; createdAt: Date };
export async function listCampaigns(user: Actor): Promise<CampaignListItem[]> {
  const day = today((await getSettings()).timezone), c = t.linkCampaigns, a = t.linkActivities;
  const progress = db.select({
    campaignId: a.campaignId,
    posted: sql<number>`count(*) filter (where ${a.status} = 'posted')`.mapWith(Number).as("posted"),
    overdue: sql<number>`count(*) filter (where ${a.status} = 'planned' and ${a.dueOn} < ${day})`.mapWith(Number).as("overdue"),
  }).from(a).where(eq(a.source, "plan")).groupBy(a.campaignId).as("progress");
  const rows = await db.select({
    id: c.id, name: c.name, status: c.status, businessName: c.businessName, website: c.website, city: c.city, startDate: c.startDate, durationMonths: c.durationMonths, links: c.links, credits: c.credits, createdAt: c.createdAt,
    posted: progress.posted, overdue: progress.overdue,
  }).from(c).leftJoin(progress, eq(progress.campaignId, c.id)).where(owned(user, c.ownerId)).orderBy(desc(c.createdAt));
  return rows.map((r) => ({ ...r, posted: r.posted ?? 0, overdue: r.overdue ?? 0 }));
}

export type LinkItem = { id: string; month: number | null; kind: ModuleKind; dueOn: string; targetUrl: string; anchorType: AnchorKind | null; anchorText: string | null; status: "planned" | "posted"; postedUrl: string | null };
/** Check with getCampaign() first that the viewer may see the campaign. */
export async function getLinks(id: string): Promise<LinkItem[]> {
  const a = t.linkActivities;
  return db.select({ id: a.id, month: a.month, kind: a.kind, dueOn: a.dueOn, targetUrl: a.targetUrl, anchorType: a.anchorType, anchorText: a.anchorText, status: a.status, postedUrl: a.postedUrl })
    .from(a).where(planOf(id)).orderBy(asc(a.dueOn), asc(a.kind), asc(a.id));
}
/** Check with getCampaign() first that the viewer may see the campaign. */
export async function getHistory(id: string, limit = 20) {
  const h = t.linkHistory;
  return db.select({ id: h.id, kind: h.kind, text: h.text, createdAt: h.createdAt, by: t.users.name }).from(h).leftJoin(t.users, eq(t.users.id, h.userId)).where(eq(h.campaignId, id)).orderBy(desc(h.id)).limit(limit);
}
/** Cities people asked for that City Blog still cannot reach. */
export async function requestedCities(open: string[]): Promise<string[]> {
  const rows = await db.selectDistinct({ city: t.linkCampaigns.cityAsked }).from(t.linkCampaigns).where(eq(t.linkCampaigns.cityRequested, true));
  const have = new Set(open.map((x) => x.toLowerCase()));
  return rows.flatMap((r) => (r.city && !have.has(r.city.trim().toLowerCase()) ? [r.city.trim()] : [])).sort();
}

// ---------- Images ----------
const MB = 1024 * 1024, MOST = { gallery: 10, link: 200 };
export const IMAGE_MAX = 5 * MB;
export async function addMedia(user: Actor, id: string, kind: SavedMedia["kind"], name: string, data: Buffer): Promise<SavedMedia> {
  const mime = imageType(data);
  if (!mime) throw new LinkError("Use a PNG, JPG or WebP image.", 415);
  if (data.length > IMAGE_MAX) throw new LinkError("An image can have up to 5 MB.", 413);
  return db.transaction(async (tx) => {
    await lock(tx, id, user);
    const mine = and(eq(t.linkMedia.campaignId, id), eq(t.linkMedia.kind, kind));
    if (kind === "logo") await tx.delete(t.linkMedia).where(mine);
    else if ((await tx.$count(t.linkMedia, mine)) >= MOST[kind]) throw new LinkError(kind === "gallery" ? `The gallery can have up to ${MOST.gallery} images.` : `A campaign can have up to ${MOST.link} images for links.`, 409);
    const [row] = await tx.insert(t.linkMedia).values({ campaignId: id, kind, name: name.slice(0, 200) || "image", mime, size: data.length, data, ...measure(data) }).returning({ id: t.linkMedia.id, kind: t.linkMedia.kind, name: t.linkMedia.name, size: t.linkMedia.size });
    return row;
  });
}
export async function readMedia(user: Actor, id: string, mediaId: string) {
  const [m] = await db.select({ mime: t.linkMedia.mime, data: t.linkMedia.data }).from(t.linkMedia).innerJoin(t.linkCampaigns, eq(t.linkCampaigns.id, t.linkMedia.campaignId)).where(and(eq(t.linkMedia.id, mediaId), visible(user, id)));
  return m ?? null;
}
