// Link Building campaigns in the database: save, load, submit, approve, start, track and delete.
import "server-only";
import crypto from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, ne, notInArray, or, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { LinkCampaignStatus, LinkRates } from "@/db/schema";
import { audit } from "@/lib/audit-log";
import { adminIds, notify } from "@/lib/notify";
import { isAdmin, owned, type Viewer } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { ANCHORS, MODULES, campaignName, checkStrategy, summarise, type AnchorKind, type Mix, type ModuleKind, type Strategy, type Target, type Terms } from "./strategy-data";
import { checkBusiness, type BusinessSetup } from "./wizard-data";
import { HOUSE, LinkError, accountOf, addTo, linkBalance, returnCredits, today, spendCredits, type Short } from "./credit-accounts";
import type { CreditUnit } from "./credit-plan";
import type { CampaignInput } from "./input";
import { IMAGE_MAX, IMAGE_TOO_LARGE, imageType, measure } from "./images";
import { planLinks } from "./plan";
import { STATUS_LABEL, STEPS, campaignCode, canChange, launched, unsent, type Step } from "./status";

export { LinkError, today, type Short };
/** Who asks. A member sees only their own campaigns, and changes them until they are submitted or while an improvement is approved; an admin sees and changes everyone's. */
export type Actor = Viewer;
type Row = typeof t.linkCampaigns.$inferSelect;
/** The user a campaign belongs to: whoever created it. */
export type Creator = { id: string; name: string; email: string };

export const note = (tx: Executor, campaignId: string, userId: string, kind: (typeof t.linkHistory.$inferInsert)["kind"], text: string) =>
  tx.insert(t.linkHistory).values({ campaignId, userId, kind, text });
/** The links of a campaign's own plan. Those added by hand are kept out of its progress, credits and planning. */
const planOf = (id: string) => and(eq(t.linkActivities.campaignId, id), eq(t.linkActivities.source, "plan"));
const links = (n: number) => `${n.toLocaleString("en")} link${n === 1 ? "" : "s"}`;

// ---------- Credits ----------
/** Adds (+) or removes (-) credits of an account, without a payment. `text`: what the transaction says; its user can read it. */
export async function addCredits(user: Actor, accountId: string, amount: number, text: string, unit: CreditUnit): Promise<void> {
  adminOnly(user);
  await db.transaction((tx) => addTo(tx, accountId, { unit, kind: amount > 0 ? "topup" : "removal", amount, note: text || (amount > 0 ? "Added by an admin" : "Removed by an admin"), userId: user.id }));
  await audit(user.id, "link.credits", { amount, unit, account: accountId });
}
/** Prices, cities and the balance for the campaigns of a user, who pays for them. */
export async function getTerms(ownerId: string | null): Promise<Terms> {
  const [s, balance] = await Promise.all([getSettings(), accountOf(ownerId).then(linkBalance)]);
  return { modules: s.linkRates, cities: s.linkCities, balance };
}
/** The credits a campaign has used so far, less what came back. */
export const usedBy = async (id: string, tx: Executor = db) => Number((await tx.select({ n: sql<string>`coalesce(-sum(${t.linkCredits.amount}), 0)` }).from(t.linkCredits).where(eq(t.linkCredits.campaignId, id)))[0].n);

/** The terms one campaign is held to: once launched it keeps its rates, and its city while it has City Blog links there. */
export async function termsOf(c: { id: string; status: LinkCampaignStatus; rates: LinkRates | null; business: BusinessSetup }, now: Terms, tx: Executor = db): Promise<Terms> {
  if (!launched(c.status)) return now;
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
export const adminOnly = (user: Actor) => { if (!isAdmin(user)) throw new LinkError("Only an admin can do this.", 403); };
/** Did an admin approve an improvement the viewer asked for, which is not completed yet? The same rule as letsEdit(). */
const improving = async (tx: Executor, user: Actor, id: string) => {
  const r = t.linkRequests;
  return (await tx.$count(r, and(eq(r.campaignId, id), eq(r.userId, user.id), eq(r.kind, "improvement"), eq(r.status, "approved")))) > 0;
};
/** Its user sets a campaign up; once it is submitted they edit it only while an improvement they asked for is approved. */
async function mayEdit(tx: Executor, user: Actor, c: Row) {
  if (!canChange(c.status, isAdmin(user)) && !(await improving(tx, user, c.id))) throw new LinkError("This campaign was submitted. You can edit it once an admin approves your improvement request.", 403);
}
/** Once a campaign is submitted only an admin deletes it, whatever was approved. */
function mayDelete(user: Actor, c: Row) {
  if (!canChange(c.status, isAdmin(user))) throw new LinkError("This campaign was submitted, so only an admin can delete it now.", 403);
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
  // a title or image an admin already gave to a planned link moves to the same link of the new plan
  const same = (x: { month: number | null; kind: ModuleKind; targetUrl: string; anchorText: string | null }) => JSON.stringify([x.month, x.kind, x.targetUrl, x.anchorText]);
  const dressed = await tx.select().from(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "planned"), or(ne(t.linkActivities.title, ""), isNotNull(t.linkActivities.imageId)))).orderBy(asc(t.linkActivities.dueOn), asc(t.linkActivities.id));
  await tx.delete(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "planned")));
  const rows = open.map(({ line, ...x }) => {
    const at = dressed.findIndex((d) => same(d) === same(x)), [old] = at < 0 ? [] : dressed.splice(at, 1);
    return { ...x, campaignId: id, moduleId: lines.get(line), title: old?.title ?? "", imageId: old?.imageId ?? null };
  });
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
export type Saved = { id: string; revision: number; status: LinkCampaignStatus; paid: number };
const saved = async (tx: Executor, c: Row): Promise<Saved> => ({ id: c.id, revision: c.revision, status: c.status, paid: await usedBy(c.id, tx) });

/** Creates a draft owned by the teammate who created it, including an admin. */
export async function createCampaign(user: Actor, { business: b, strategy: s }: CampaignInput): Promise<Saved> {
  const terms = await getTerms(user.id);
  return db.transaction(async (tx) => {
    const [c] = await tx.insert(t.linkCampaigns).values({ ...columns(b, s, terms), ownerId: user.id }).returning();
    await writePlan(tx, c.id, s);
    await note(tx, c.id, user.id, "created", "Draft created");
    await log(tx, user, "link.create", c);
    return saved(tx, c);
  });
}

/** Notes in the audit log what was done to a campaign, and whose it was. It is kept when the campaign and its history are gone. */
export async function log(tx: Executor, user: Actor, action: string, c: Row, more: object = {}) {
  const [by] = c.ownerId ? await tx.select({ name: t.users.name }).from(t.users).where(eq(t.users.id, c.ownerId)) : [];
  await tx.insert(t.auditLog).values({ userId: user.id, action, details: { id: c.id, name: c.name, owner: by?.name ?? null, ...more } });
}

/** Tells people about a campaign, after the change is stored. The one who made it is left out. */
async function tell(user: Actor, to: (string | null)[], c: Row, title: string, body = "") {
  await notify(to.filter((id) => id !== user.id), { kind: "link_campaign", title, body, href: `/link-building/${c.id}` });
}
const askAdmins = async (user: Actor, c: Row) => tell(user, await adminIds(), c, `"${c.name}" is waiting for approval`, `${campaignCode(c.number)}, ${links(c.links)} over ${c.durationMonths} month${c.durationMonths === 1 ? "" : "s"}`);

/**
 * Saves a draft as it is. Once submitted, a campaign is changed by an admin, or by its user while an improvement is approved,
 * and it must stay complete. Links use their credits when they are published, so only for a campaign that was paid at its
 * start links added or taken away are settled.
 */
export async function updateCampaign(user: Actor, id: string, { business: b, strategy: s, media }: CampaignInput, revision: number): Promise<Saved> {
  const now = await getTerms(user.id);
  return db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    await mayEdit(tx, user, c);
    if (c.revision !== revision) throw new LinkError("Someone saved this campaign after you opened it. Reload the page to get the latest version.", 409);
    const terms = await termsOf(c, now, tx), next = columns(b, s, terms);
    let status = c.status, text = c.status === "draft" ? "Draft saved" : "Changes saved";
    if (!unsent(c.status)) mustBeComplete(b, s, terms);
    const lines = await writePlan(tx, id, s);
    if (launched(c.status)) {
      const before = await tx.$count(t.linkActivities, and(planOf(id), eq(t.linkActivities.status, "planned")));
      const left = await replan(tx, id, s, b, terms, c.startDate!, lines), more = next.credits - c.credits;
      if (c.prepaid) await settlePrepaid(tx, c, more, more > 0 ? `More links in "${next.name}"` : `Fewer links in "${next.name}"`, user.id);
      if (!left) status = "completed";
      else if (status === "completed" && left > before) status = "active"; // one completed early stays completed
      text = `Changes saved${next.links !== c.links ? `: ${links(next.links)} instead of ${c.links}` : ""}`;
    }
    if (media) await tx.delete(t.linkMedia).where(and(eq(t.linkMedia.campaignId, id), media.length ? notInArray(t.linkMedia.id, media) : undefined, inArray(t.linkMedia.kind, ["logo", "gallery"])));
    const [row] = await tx.update(t.linkCampaigns).set({ ...next, status, completedAt: status === "completed" ? c.completedAt ?? new Date() : null, revision: c.revision + 1, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, "saved", text);
    if (c.ownerId !== user.id || (!isAdmin(user) && !unsent(c.status))) await log(tx, user, "link.edit", row);
    return saved(tx, row);
  });
}

/** A campaign that was paid at its start, from the workspace's own credits: uses (+) or gives back (-) those of links that were added or taken away. */
async function settlePrepaid(tx: Executor, c: Row, credits: number, text: string, userId: string) {
  if (credits > 0) await spendCredits(tx, HOUSE, { unit: "link", amount: credits, note: text, ownerId: c.ownerId, userId, campaignId: c.id, ref: c.id });
  else if (credits) await addTo(tx, HOUSE, { unit: "link", kind: "refund", amount: -credits, note: text, ownerId: c.ownerId, userId, campaignId: c.id });
}

// ---------- Approval and status ----------
/** What a campaign that has not started needs for all of its links, and how many credits are missing for that. Null when it does not exist, or has started. */
export async function campaignNeeds(user: Actor, id: string): Promise<{ id: string; name: string; status: LinkCampaignStatus; credits: number; balance: number; missing: number; /** the account that pays for it */ account: string } | null> {
  const c = await getCampaign(user, id);
  if (!c || launched(c.status)) return null;
  const now = await getTerms(c.ownerId), { credits, missing } = summarise(c.strategy, c.business, now);
  return { id, name: c.name, status: c.status, credits, balance: now.balance, missing, account: await accountOf(c.ownerId) };
}
/** Sends a complete draft, or one that was rejected, to the admins. Making, submitting and starting a campaign is free: each link uses its credits when it is published. */
export async function submitCampaign(user: Actor, id: string): Promise<Saved> {
  const now = await getTerms(user.id);
  const [done, row] = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    if (!unsent(c.status)) throw new LinkError("This campaign was already submitted.", 409);
    const s = await readPlan(tx, c);
    mustBeComplete(c.business, s, now);

    const [row] = await tx.update(t.linkCampaigns).set({ ...columns(c.business, s, now), status: "submitted", submittedAt: new Date(), rejectReason: "", revision: c.revision + 1, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, "submitted", c.status === "rejected" ? "Submitted for approval again" : "Submitted for approval");
    await log(tx, user, "link.submit", row);
    return [await saved(tx, row), row] as const;
  });
  await askAdmins(user, row);
  return done;
}

const PAST: Record<Exclude<Step, "start">, { kind: Parameters<typeof note>[3]; text: string; told: string }> = {
  review: { kind: "review", text: "Review started", told: "is being reviewed" }, approve: { kind: "approved", text: "Approved", told: "was approved" }, reject: { kind: "rejected", text: "Rejected", told: "was rejected" },
  pause: { kind: "paused", text: "Paused", told: "was paused" }, resume: { kind: "resumed", text: "Resumed", told: "is active again" }, complete: { kind: "completed", text: "Completed", told: "was completed" },
};
/** Takes a campaign one step further: review, approve, reject, pause, resume or complete. Admins only. Starting it is launchCampaign(). */
export async function moveCampaign(user: Actor, id: string, step: Exclude<Step, "start">, reason = "") {
  adminOnly(user);
  const rule = STEPS[step], now = await getTerms(user.id);
  if (step === "reject" && !reason) throw new LinkError("Enter the reason. The user needs it to fix the campaign.", 400);
  const [row, why] = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user), left = await tx.$count(t.linkActivities, and(planOf(id), eq(t.linkActivities.status, "planned")));
    if (!rule.from.includes(c.status) || (c.status === "completed" && !left)) throw new LinkError(`A campaign that is ${STATUS_LABEL[c.status].toLowerCase()} cannot be changed like that. Reload the page.`, 409);
    if (step === "approve") mustBeComplete(c.business, await readPlan(tx, c), now);
    const judged = step === "review" || step === "approve" || step === "reject", early = step === "complete" && left ? ` with ${links(left)} not posted` : "", text = `${PAST[step].text}${early}${reason ? `: ${reason}` : ""}`;
    const [row] = await tx.update(t.linkCampaigns).set({ status: rule.to, updatedAt: new Date(), ...(judged && { reviewedBy: user.id, reviewedAt: new Date(), rejectReason: reason }), completedAt: step === "complete" ? new Date() : null }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, PAST[step].kind, text);
    await log(tx, user, `link.${step}`, row);
    return [row, reason] as const;
  });
  await tell(user, [row.ownerId], row, `"${row.name}" ${PAST[step].told}`, why);
}

/** Starts an approved campaign: gives every link its date. No credits are used yet. */
export async function launchCampaign(user: Actor, id: string): Promise<Saved> {
  if (!isAdmin(user)) throw new LinkError("An admin starts the campaign once it is approved. Reload the page to submit it for approval.", 403);
  const [now, settings] = await Promise.all([getTerms(user.id), getSettings()]);
  const [done, campaign] = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    if (c.status !== "approved") throw new LinkError(launched(c.status) ? "This campaign was already started." : "Approve the campaign before you start it.", 409);
    const s = await readPlan(tx, c), b = c.business, start = today(settings.timezone);
    mustBeComplete(b, s, now);
    const next = columns(b, s, now), lines = new Map(s.months.flatMap((m) => m.lines.map((l) => [l.id, l.id])));
    // rates or cities changed in Settings since it was saved: store the new cost, so the admin confirms that one
    if (next.credits !== c.credits || next.links !== c.links) {
      await tx.update(t.linkCampaigns).set({ links: next.links, credits: next.credits, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id));
      return [null, next] as const;
    }
    await replan(tx, id, s, b, now, start, lines);
    const [row] = await tx.update(t.linkCampaigns).set({ ...next, status: "active", rates: now.modules, startDate: start, launchedAt: new Date(), revision: c.revision + 1, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, id)).returning();
    await note(tx, id, user.id, "launched", `Started with ${links(next.links)}`);
    await log(tx, user, "link.start", row, { credits: next.credits });
    return [await saved(tx, row), row] as const;
  });
  if (!done) throw new LinkError(`The cost changed in Settings. This campaign now needs ${campaign.credits.toLocaleString("en")} credits for ${links(campaign.links)}. Reload the page, then start it again.`, 409);
  await tell(user, [campaign.ownerId], campaign, `"${campaign.name}" has started`, `${links(campaign.links)} are planned from today`);
  return done;
}

/** Refuses the same page, target and anchor text twice in one campaign, whether planned or added by hand. */
export async function noDuplicate(tx: Executor, campaignId: string, x: { url: string; targetUrl: string; anchorText: string | null }, but: string | null) {
  const a = t.linkActivities, is = (column: unknown, value: string) => sql`rtrim(lower(${column}), '/') = rtrim(lower(${value}::text), '/')`;
  const n = await tx.$count(a, and(eq(a.campaignId, campaignId), is(a.postedUrl, x.url), is(a.targetUrl, x.targetUrl), is(sql`coalesce(${a.anchorText}, '')`, x.anchorText ?? ""), but ? ne(a.id, but) : undefined));
  if (n) throw new LinkError("This link is already in the campaign, with the same page, target and anchor text.", 409);
}
/** What a link loses when it is set back to planned. */
export const NOT_POSTED = { status: "planned" as const, postedUrl: null, postedAt: null, postedBy: null, health: null, pageCheck: null, checkedAt: null, lostAt: null, proofId: null };
/** Deletes the proof image of a link: it shows a page that no longer counts. */
export const dropProof = async (tx: Executor, link: { proofId: string | null }) => { if (link.proofId) await tx.delete(t.linkMedia).where(eq(t.linkMedia.id, link.proofId)); };
/** Marks a link as posted at an address, which its user can open in My Links, or takes that back. Admins only. The last one completes the campaign. */
export async function setLinkPosted(user: Actor, id: string, linkId: string, posted: boolean, url: string | null) {
  adminOnly(user);
  if (posted && !url) throw new LinkError("Enter the address of the published page.", 400);
  const finished = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    const mine = and(eq(t.linkActivities.id, linkId), planOf(id));
    const [link] = await tx.select().from(t.linkActivities).where(mine);
    if (!link) throw new LinkError("This link is no longer in the plan. Reload the page.", 404);
    const was = link.status === "posted";
    if (posted && url) await noDuplicate(tx, id, { url, targetUrl: link.targetUrl, anchorText: link.anchorText }, linkId);
    // another page: what was checked, proved or marked as lost was the old one
    const moved = link.postedUrl !== url;
    await tx.update(t.linkActivities).set(posted ? { ...(moved && NOT_POSTED), status: "posted", postedUrl: url, postedAt: link.postedAt ?? new Date(), postedBy: link.postedBy ?? user.id } : NOT_POSTED).where(mine);
    if (moved) await dropProof(tx, link);
    if (posted && !was) await log(tx, user, "link.posted", c);
    return was !== posted && (await settle(tx, c, user, link, posted)) ? c : null;
  });
  if (finished) await tellFinished(user, finished);
}
export const tellFinished = (user: Actor, c: Row) => tell(user, [c.ownerId], c, `"${c.name}" was completed`, "All links are posted");
/** Pays for a planned link that was published, from the credits of its user, or gives them back when it is set back to planned. */
async function payLink(tx: Executor, c: Row, user: Actor, link: { id: string; kind: ModuleKind }, posted: boolean) {
  const label = `${MODULES[link.kind].label} link in "${c.name}"`, amount = c.rates?.[link.kind].credits ?? 0;
  if (c.prepaid) return;
  if (!posted) { await returnCredits(tx, link.id, `${label}, set back to planned`, user.id); return; }
  try { await spendCredits(tx, await accountOf(c.ownerId, tx), { unit: "link", amount, note: label, ownerId: c.ownerId, userId: user.id, campaignId: c.id, ref: link.id }); }
  catch (e) {
    if (e instanceof LinkError && e.short) throw new LinkError(`The user of this campaign has ${e.short.left.toLocaleString("en")} link building credits left and this link needs ${amount}. It waits until they buy credits, their next month starts, or you add some on the Credits page.`, 409, undefined, e.short);
    throw e;
  }
}
/** After a planned link was posted or set back: settles its credits, notes it, and completes or reopens the campaign. True when this completed it. */
export async function settle(tx: Executor, c: Row, user: Actor, link: { id: string; kind: ModuleKind; month: number | null }, posted: boolean): Promise<boolean> {
  await payLink(tx, c, user, link, posted);
  await note(tx, c.id, user.id, posted ? "posted" : "reopened", `${MODULES[link.kind].label} link of month ${link.month} ${posted ? "posted" : "set back to planned"}`);
  const left = await tx.$count(t.linkActivities, and(planOf(c.id), eq(t.linkActivities.status, "planned")));
  if (!left) {
    await tx.update(t.linkCampaigns).set({ status: "completed", completedAt: new Date(), updatedAt: new Date() }).where(eq(t.linkCampaigns.id, c.id));
    await note(tx, c.id, user.id, "completed", "All links are posted");
    return c.status !== "completed";
  }
  // set back in a campaign that had every link posted; one completed early stays completed
  if (c.status === "completed" && !posted && left === 1) await tx.update(t.linkCampaigns).set({ status: "active", completedAt: null, updatedAt: new Date() }).where(eq(t.linkCampaigns.id, c.id));
  return false;
}

/** Removes the campaign with its plan, links, images and history. Credits of published links stay used; those paid at the start for links that were not posted come back. */
export async function deleteCampaign(user: Actor, id: string): Promise<{ returned: number }> {
  const [returned, asked] = await db.transaction(async (tx) => {
    const c = await lock(tx, id, user);
    mayDelete(user, c);
    return erase(tx, user, c);
  });
  await tellErased(user, asked);
  return { returned };
}
type Asked = { userId: string | null; name: string };
/** Tells the users whose open requests ended with the campaign. */
export const tellErased = (user: Actor, asked: Asked[], but?: string | null) =>
  asked.length ? notify(asked.map((r) => r.userId).filter((x) => x !== user.id && x !== but), { kind: "link_campaign", title: `"${asked[0].name}" was deleted`, body: "Your open requests for this campaign are closed.", href: "/link-building" }) : undefined;
/** Deletes a locked campaign. Gives the credits that came back, and the requests that were still open. */
export async function erase(tx: Executor, user: Actor, c: Row): Promise<[returned: number, asked: Asked[]]> {
  const id = c.id, r = t.linkRequests;
  const left = await tx.select({ kind: t.linkActivities.kind, n: count() }).from(t.linkActivities).where(and(planOf(id), eq(t.linkActivities.status, "planned"))).groupBy(t.linkActivities.kind);
  const returned = c.prepaid ? left.reduce((n, x) => n + x.n * (c.rates?.[x.kind].credits ?? 0), 0) : 0;
  await settlePrepaid(tx, c, -returned, `Links not posted in "${c.name}", which was deleted`, user.id);
  // its requests stay: under the last name, and none of them open. An admin who deletes it grants a waiting deletion.
  await tx.update(r).set({ campaignName: c.name }).where(eq(r.campaignId, id));
  const ended = { decidedBy: user.id, decidedAt: new Date() };
  const granted = isAdmin(user) ? await tx.update(r).set({ ...ended, status: "approved" }).where(and(eq(r.campaignId, id), eq(r.kind, "deletion"), eq(r.status, "pending"))).returning({ userId: r.userId, name: r.campaignName }) : [];
  const closed = await tx.update(r).set({ ...ended, status: "closed" }).where(and(eq(r.campaignId, id), or(eq(r.status, "pending"), and(eq(r.status, "approved"), eq(r.kind, "improvement"))))).returning({ userId: r.userId, name: r.campaignName });
  await tx.delete(t.linkCampaigns).where(eq(t.linkCampaigns.id, id));
  await log(tx, user, "link.delete", c, { returned });
  return [returned, [...granted, ...closed]];
}

// ---------- Load ----------
/** The kind of an image where proof images are left out. */
export const imageKind = sql<SavedMedia["kind"]>`${t.linkMedia.kind}`;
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
  id: string; number: number; revision: number; status: LinkCampaignStatus; name: string; business: BusinessSetup; strategy: Strategy; media: SavedMedia[];
  /** for admins only; null when that user no longer exists */
  creator?: Creator | null;
  /** an improvement the viewer asked for is approved, so they may edit the submitted campaign */
  improving: boolean;
  ownerId: string | null; prepaid: boolean; /** credits used so far */ used: number;
  rates: LinkRates | null; links: number; credits: number; startDate: string | null; submittedAt: Date | null; reviewedAt: Date | null; rejectReason: string; launchedAt: Date | null; completedAt: Date | null; createdAt: Date; updatedAt: Date;
};
export async function getCampaign(user: Actor, id: string): Promise<CampaignDetails | null> {
  // one snapshot, so a save in between cannot mix two versions
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(t.linkCampaigns).where(visible(user, id));
    if (!c) return null;
    const strategy = await readPlan(tx, c);
    const media = await tx.select({ id: t.linkMedia.id, kind: imageKind, name: t.linkMedia.name, size: t.linkMedia.size }).from(t.linkMedia).where(and(eq(t.linkMedia.campaignId, id), inArray(t.linkMedia.kind, ["logo", "gallery"]))).orderBy(asc(t.linkMedia.createdAt));
    const [by] = isAdmin(user) && c.ownerId ? await tx.select({ id: t.users.id, name: t.users.name, email: t.users.email }).from(t.users).where(eq(t.users.id, c.ownerId)) : [];
    const used = await usedBy(id, tx), { ownerId, prepaid, number, revision, status, name, business, rates, links, credits, startDate, submittedAt, reviewedAt, rejectReason, launchedAt, completedAt, createdAt, updatedAt } = c;
    return { id, ownerId, prepaid, used, number, revision, status, name, business, strategy, media, ...(isAdmin(user) && { creator: by ?? null }), improving: await improving(tx, user, id), rates, links, credits, startDate, submittedAt, reviewedAt, rejectReason, launchedAt, completedAt, createdAt, updatedAt };
  }, { isolationLevel: "repeatable read" });
}

export type CampaignListItem = { id: string; number: number; name: string; status: LinkCampaignStatus; businessName: string; website: string; city: string; startDate: string | null; durationMonths: number; links: number; posted: number; overdue: number; credits: number; submittedAt: Date | null; createdAt: Date;
  /** what Business Setup says about reaching the business; "" where nothing was entered */
  contact: Record<"category" | "person" | "phone" | "email" | "address" | "rating" | "reviews", string>;
  /** for admins only; null when that user no longer exists */
  creator?: (Creator & { role: "admin" | "member"; active: boolean }) | null;
  /** for admins only: the creator's team */
  team?: string | null;
};
/** The campaigns the viewer may see, newest first. */
export async function listCampaigns(user: Actor): Promise<CampaignListItem[]> {
  const day = today((await getSettings()).timezone), c = t.linkCampaigns, a = t.linkActivities;
  const progress = db.select({
    campaignId: a.campaignId,
    posted: sql<number>`count(*) filter (where ${a.status} = 'posted')`.mapWith(Number).as("posted"),
    overdue: sql<number>`count(*) filter (where ${a.status} = 'planned' and ${a.dueOn} < ${day})`.mapWith(Number).as("overdue"),
  }).from(a).where(eq(a.source, "plan")).groupBy(a.campaignId).as("progress");
  const said = (k: keyof BusinessSetup) => sql<string>`coalesce(${c.business}->>${k}, '')`;
  const rows = await db.select({
    contact: { category: said("siteCategory"), person: said("contactName"), phone: said("phone"), email: said("email"), rating: said("rating"), reviews: said("reviewCount"),
      address: said("address"), region: said("region"), postcode: said("postcode"), country: said("country") },
    id: c.id, number: c.number, name: c.name, status: c.status, businessName: c.businessName, website: c.website, city: c.city, startDate: c.startDate, durationMonths: c.durationMonths, links: c.links, credits: c.credits, submittedAt: c.submittedAt, createdAt: c.createdAt,
    posted: progress.posted, overdue: progress.overdue, creator: { id: t.users.id, name: t.users.name, email: t.users.email, role: t.users.role, active: t.users.active }, team: t.teams.name,
  }).from(c).leftJoin(progress, eq(progress.campaignId, c.id)).leftJoin(t.users, eq(t.users.id, c.ownerId)).leftJoin(t.teams, eq(t.teams.id, t.users.teamId)).where(owned(user, c.ownerId)).orderBy(desc(c.createdAt));
  // an address from Google already names the city and the rest: add only what it lacks
  const whole = (parts: string[]) => parts.reduce((all, p) => (!p || all.toLowerCase().includes(p.toLowerCase()) ? all : all ? `${all}, ${p}` : p), "");
  return rows.map(({ creator, team, contact: { region, postcode, country, ...x }, ...r }) => ({ ...r, contact: { ...x, address: whole([x.address, r.city, region, postcode, country]) }, posted: r.posted ?? 0, overdue: r.overdue ?? 0, ...(isAdmin(user) && { creator, team }) }));
}

export type LinkItem = { id: string; month: number | null; kind: ModuleKind; dueOn: string; targetUrl: string; anchorType: AnchorKind | null; anchorText: string | null; status: "planned" | "posted"; postedUrl: string | null; lost: boolean };
/** The campaign's id if the viewer may see it, for its links and history. */
const seen = (user: Actor, id: string) => db.select({ id: t.linkCampaigns.id }).from(t.linkCampaigns).where(visible(user, id));
/** The planned links of a campaign; none if the viewer may not see it. */
export async function getLinks(user: Actor, id: string): Promise<LinkItem[]> {
  const a = t.linkActivities;
  return db.select({ id: a.id, month: a.month, kind: a.kind, dueOn: a.dueOn, targetUrl: a.targetUrl, anchorType: a.anchorType, anchorText: a.anchorText, status: a.status, postedUrl: a.postedUrl, lost: sql<boolean>`${a.lostAt} is not null` })
    .from(a).where(and(planOf(id), inArray(a.campaignId, seen(user, id)))).orderBy(asc(a.dueOn), asc(a.kind), asc(a.id));
}
/** What happened to a campaign, newest first; nothing if the viewer may not see it. */
export async function getHistory(user: Actor, id: string, limit = 20) {
  const h = t.linkHistory;
  return db.select({ id: h.id, kind: h.kind, text: h.text, createdAt: h.createdAt, by: t.users.name }).from(h).leftJoin(t.users, eq(t.users.id, h.userId)).where(inArray(h.campaignId, seen(user, id))).orderBy(desc(h.id)).limit(limit);
}
/** Cities people asked for that City Blog still cannot reach. */
export async function requestedCities(open: string[]): Promise<string[]> {
  const rows = await db.selectDistinct({ city: t.linkCampaigns.cityAsked }).from(t.linkCampaigns).where(eq(t.linkCampaigns.cityRequested, true));
  const have = new Set(open.map((x) => x.toLowerCase()));
  return rows.flatMap((r) => (r.city && !have.has(r.city.trim().toLowerCase()) ? [r.city.trim()] : [])).sort();
}

// ---------- Images ----------
const MOST = { gallery: 10, link: 200 };
/** Checks an uploaded image and measures it. */
export function readImage(name: string, data: Buffer) {
  const mime = imageType(data);
  if (!mime) throw new LinkError("Use a PNG, JPG or WebP image.", 415);
  if (data.length > IMAGE_MAX) throw new LinkError(IMAGE_TOO_LARGE, 413);
  return { name: name.slice(0, 200) || "image", mime, size: data.length, data, ...measure(data) };
}
/** Stores an image of the business setup, or one for links, which only admins add. */
export async function addMedia(user: Actor, id: string, kind: SavedMedia["kind"], name: string, data: Buffer): Promise<SavedMedia> {
  if (kind === "link") adminOnly(user);
  const image = readImage(name, data);
  return db.transaction(async (tx) => {
    await mayEdit(tx, user, await lock(tx, id, user));
    const mine = and(eq(t.linkMedia.campaignId, id), eq(t.linkMedia.kind, kind));
    if (kind === "logo") await tx.delete(t.linkMedia).where(mine);
    else if ((await tx.$count(t.linkMedia, mine)) >= MOST[kind]) throw new LinkError(kind === "gallery" ? `The gallery can have up to ${MOST.gallery} images.` : `A campaign can have up to ${MOST.link} images for links.`, 409);
    const [row] = await tx.insert(t.linkMedia).values({ campaignId: id, kind, ...image }).returning({ id: t.linkMedia.id, kind: imageKind, name: t.linkMedia.name, size: t.linkMedia.size });
    return row;
  });
}
export async function readMedia(user: Actor, id: string, mediaId: string) {
  const [m] = await db.select({ mime: t.linkMedia.mime, data: t.linkMedia.data }).from(t.linkMedia).innerJoin(t.linkCampaigns, eq(t.linkCampaigns.id, t.linkMedia.campaignId)).where(and(eq(t.linkMedia.id, mediaId), visible(user, id)));
  return m ?? null;
}
