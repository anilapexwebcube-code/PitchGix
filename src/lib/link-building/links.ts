// My Links: every link of the Link Building campaigns in one place, with those added by hand, their page checks and images.
import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db, t } from "@/db";
import type { LinkCampaignStatus } from "@/db/schema";
import { ownersFrom, type Owners } from "@/lib/owners";
import { isAdmin, owned } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { MODULES, type ModuleKind } from "./strategy-data";
import { parseUrl } from "./wizard-data";
import { imageAdvice } from "./images";
import { checkPage, type Health, type PageCheck } from "./page-check";
import { LinkError, NOT_POSTED, adminOnly, dropProof, imageKind, lock, log, noDuplicate, note, readImage, settle, tellFinished, today, visible, type Actor, type Creator, type SavedMedia } from "./store";

const a = t.linkActivities, c = t.linkCampaigns, m = t.linkMedia, proof = alias(t.linkMedia, "proof");

// ---------- Filters ----------
const Filters = z.object({
  q: z.string().trim().max(200).catch(""),
  campaign: z.uuid().or(z.literal("")).catch(""),
  /** a user, or "none" for campaigns whose user no longer exists. A member only ever gets their own. */
  creator: z.guid().or(z.enum(["", "none"])).catch(""),
  type: z.enum(["", "citation", "niche", "city"]).catch(""),
  status: z.enum(["published", "planned", "lost", "attention", "all"]).catch("all"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type LinkFilters = z.infer<typeof Filters>;
/** Reads the filters of an address; `me` is whose links ?by=me asks for. A value that makes no sense falls back to its default. */
export const readFilters = (p: Record<string, unknown>, me = ""): LinkFilters => Filters.parse({ q: p.q, campaign: p.campaign, creator: p.by === "me" ? me : p.by, type: p.type, status: p.status, page: p.page });

const domainOf = sql<string>`lower(substring(${a.postedUrl} from '^[a-zA-Z]+://(?:www\\.)?([^/:?#]+)'))`;
const published = eq(a.status, "posted"), live = and(published, isNull(a.lostAt));
const attention = and(published, or(inArray(a.health, ["warning", "broken"]), isNull(a.postedUrl), isNotNull(a.lostAt)));

function matching(user: Actor, f: LinkFilters, leave: { type?: boolean; status?: boolean; creator?: boolean } = {}): SQL | undefined {
  const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`, has = (x: unknown) => sql`${x} ilike ${like}`;
  return and(
    owned(user, c.ownerId),
    f.q ? or(...[a.title, sql`${a.pageCheck}->>'title'`, a.postedUrl, a.targetUrl, a.anchorText, c.name].map(has)) : undefined,
    f.campaign ? eq(a.campaignId, f.campaign) : undefined,
    leave.creator ? undefined : f.creator === "none" ? isNull(c.ownerId) : f.creator ? eq(c.ownerId, f.creator) : undefined,
    f.type && !leave.type ? eq(a.kind, f.type) : undefined,
    leave.status || f.status === "all" ? undefined : f.status === "published" ? published : f.status === "planned" ? eq(a.status, "planned") : f.status === "lost" ? isNotNull(a.lostAt) : attention,
  );
}

// ---------- List ----------
export type MyLink = {
  id: string; campaignId: string; campaign: string; campaignStatus: LinkCampaignStatus; source: "plan" | "manual"; kind: ModuleKind; status: "planned" | "posted";
  /** for admins only; null when that user no longer exists */
  creator?: Creator | null;
  title: string; url: string | null; domain: string | null; targetUrl: string; anchorText: string | null;
  /** the day it was published, or is planned for */
  date: string; late: boolean;
  image: { id: string; name: string; alt: string } | null;
  /** published, but the page or the link is gone now */
  lost: boolean;
  /** the screenshot that shows the link */
  proofId: string | null; proofName: string | null;
  health: Health | null; check: PageCheck | null; checkedAt: Date | null;
};
export const PAGE_SIZE = 50;

async function rows(user: Actor, f: LinkFilters, limit: number, offset = 0): Promise<MyLink[]> {
  const tz = (await getSettings()).timezone || "UTC", day = today(tz);
  const found = await db.select({
    id: a.id, campaignId: a.campaignId, campaign: c.name, campaignStatus: c.status, source: a.source, kind: a.kind, status: a.status, title: a.title, url: a.postedUrl, domain: domainOf,
    targetUrl: a.targetUrl, anchorText: a.anchorText, dueOn: a.dueOn, postedAt: a.postedAt, health: a.health, check: a.pageCheck, checkedAt: a.checkedAt, imageId: m.id, imageName: m.name, imageAlt: m.alt, lost: sql<boolean>`${a.lostAt} is not null`, proofId: a.proofId, proofName: proof.name, creator: { id: t.users.id, name: t.users.name, email: t.users.email },
  }).from(a).innerJoin(c, eq(c.id, a.campaignId)).leftJoin(m, eq(m.id, a.imageId)).leftJoin(proof, eq(proof.id, a.proofId)).leftJoin(t.users, eq(t.users.id, c.ownerId)).where(matching(user, f))
    // published: newest first; planned: the next one first
    .orderBy(sql`${a.postedAt} desc nulls last`, asc(a.dueOn), asc(a.id)).limit(limit).offset(offset);
  return found.map(({ dueOn, postedAt, imageId, imageName, imageAlt, creator, ...r }) => ({
    ...r, ...(isAdmin(user) && { creator }), date: postedAt ? postedAt.toLocaleDateString("en-CA", { timeZone: tz }) : dueOn, late: r.status === "planned" && r.campaignStatus === "active" && dueOn < day,
    image: imageId ? { id: imageId, name: imageName ?? "", alt: imageAlt ?? "" } : null,
  }));
}

/** `live`: published and not lost; `domains`: the different websites of those. */
export type LinkStats = { live: number; lost: number; domains: number; thisMonth: number; checked: number; ok: number; attention: number };
export async function listLinks(user: Actor, f: LinkFilters) {
  const tz = (await getSettings()).timezone || "UTC", month = `${today(tz).slice(0, 7)}-01`;
  const n = (where: SQL | undefined) => sql<number>`count(*) filter (where ${where})`.mapWith(Number);
  const [kinds, [stats]] = await Promise.all([
    db.select({ kind: a.kind, n: count() }).from(a).innerJoin(c, eq(c.id, a.campaignId)).where(matching(user, f, { type: true })).groupBy(a.kind),
    // the figures follow the search, campaign and type, not the status tab
    db.select({
      live: n(live), lost: n(isNotNull(a.lostAt)), domains: sql<number>`count(distinct ${domainOf}) filter (where ${live})`.mapWith(Number),
      thisMonth: n(and(published, sql`${a.postedAt} >= (${month}::date::timestamp at time zone ${tz})`)),
      checked: n(isNotNull(a.health)), ok: n(eq(a.health, "ok")), attention: n(attention),
    }).from(a).innerJoin(c, eq(c.id, a.campaignId)).where(matching(user, f, { status: true })),
  ]);
  const counts = { citation: 0, niche: 0, city: 0, ...Object.fromEntries(kinds.map((k) => [k.kind, k.n])) } as Record<ModuleKind, number>;
  const all = counts.citation + counts.niche + counts.city, total = f.type ? counts[f.type] : all, pages = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = Math.min(f.page, pages);
  return { links: await rows(user, f, PAGE_SIZE, (page - 1) * PAGE_SIZE), total, page, pages, counts: { ...counts, all }, stats: stats as LinkStats };
}

/** Whose links the other filters find, for the "Added by" filter. Null for a member. */
export async function linkOwners(user: Actor & { name: string }, f: LinkFilters): Promise<Owners | null> {
  if (!isAdmin(user)) return null;
  const rows = await db.select({ id: c.ownerId, name: t.users.name, n: count() }).from(a).innerJoin(c, eq(c.id, a.campaignId)).leftJoin(t.users, eq(t.users.id, c.ownerId)).where(matching(user, f, { creator: true })).groupBy(c.ownerId, t.users.name);
  return ownersFrom(user, f.creator, rows);
}

export type CampaignChoice = { id: string; name: string; website: string; creator?: Creator | null };
export async function campaignChoices(user: Actor): Promise<CampaignChoice[]> {
  const found = await db.select({ id: c.id, name: c.name, website: c.website, creator: { id: t.users.id, name: t.users.name, email: t.users.email } })
    .from(c).leftJoin(t.users, eq(t.users.id, c.ownerId)).where(owned(user, c.ownerId)).orderBy(asc(c.name), desc(c.createdAt));
  return found.map(({ creator, ...x }) => ({ ...x, ...(isAdmin(user) && { creator }) }));
}

/** Quotes a value; text that a spreadsheet would run as a formula gets a leading apostrophe. */
const cell = (v: string | null) => {
  const s = v == null ? "" : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const HEALTH: Record<Health, string> = { ok: "OK", warning: "Warning", broken: "Broken" };
export const toCsv = (rows: (string | null)[][]) => "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const state = (l: MyLink) => (l.lost ? "Lost" : l.status === "posted" ? "Published" : "Planned");
export async function linksCsv(user: Actor, f: LinkFilters): Promise<string> {
  const head = ["Title", "Campaign", "Type", "Status", "Date", "Domain", "URL", "Links to", "Anchor text", "Added", "Image", "Image alt text", "Check", "Check notes", "Checked on", ...(isAdmin(user) ? ["Created by", "Creator email"] : [])];
  const lines = (await rows(user, f, 50_000)).map((l) => [
    l.title || l.check?.title || "", l.campaign, MODULES[l.kind].label, state(l), l.date, l.domain, l.url, l.targetUrl, l.anchorText, l.source === "plan" ? "From the plan" : "By hand",
    l.image?.name ?? "", l.image?.alt ?? "", l.health ? HEALTH[l.health] : "Not checked", l.check?.notes.join(" ") ?? "", l.checkedAt?.toISOString().slice(0, 10) ?? "",
    ...(isAdmin(user) ? [l.creator?.name ?? "", l.creator?.email ?? ""] : []),
  ]);
  return toCsv([head, ...lines]);
}
/** The lines of a campaign's report, the headings first: its links as they are now. */
export async function reportRows(user: Actor, campaign: { id: string; code: string; business: string }): Promise<string[][]> {
  const head = ["Campaign ID", "Campaign", "Business", "Link type", "Status", "Date", "Domain", "URL", "Links to", "Anchor text", "Added", "Verification", "Verification notes", "Verified on", "Proof"];
  return [head, ...(await rows(user, readFilters({ campaign: campaign.id, status: "all" }), 50_000)).map((l) => [
    campaign.code, l.campaign, campaign.business, MODULES[l.kind].label, l.lost ? "Lost" : l.status === "posted" ? "Live" : "Planned", l.date, l.domain ?? "", l.url ?? "", l.targetUrl, l.anchorText ?? "", l.source === "plan" ? "From the plan" : "By hand",
    l.health ? HEALTH[l.health] : "Not verified", l.check?.notes.join(" ") ?? "", l.checkedAt?.toISOString().slice(0, 10) ?? "", l.proofId ? "Yes" : "No",
  ])];
}

// ---------- Add and change, for admins only ----------
/** A link of a campaign the viewer may see. */
async function findLink(user: Actor, id: string) {
  const [x] = await db.select({ link: a }).from(a).innerJoin(c, eq(c.id, a.campaignId)).where(and(eq(a.id, id), owned(user, c.ownerId)));
  if (!x) throw new LinkError("This link no longer exists. Reload the page.", 404);
  return x.link;
}
const url = z.string().trim().max(2_000).refine((u) => !!parseUrl(u), "Enter a full link, starting with https://");
export const LinkInput = z.object({
  kind: z.enum(["citation", "niche", "city"]), posted: z.boolean(), title: z.string().trim().max(300), url: url.or(z.literal("")), targetUrl: url, anchorText: z.string().trim().max(200),
  date: z.iso.date(), imageId: z.uuid().nullable(),
});
export type LinkInput = z.infer<typeof LinkInput>;
export const NewLink = LinkInput.extend({ campaignId: z.uuid() });

/**
 * Adds a link by hand, or changes one. A link of a campaign's plan keeps its type, target page, anchor text and planned
 * day, because those are set in the campaign.
 */
export async function saveLink(user: Actor, x: LinkInput, where: { campaignId: string } | { id: string }): Promise<{ id: string }> {
  adminOnly(user);
  const tz = (await getSettings()).timezone || "UTC";
  if (x.posted && !x.url) throw new LinkError("Enter the address of the published page.", 400);
  if (x.posted && x.date > today(tz)) throw new LinkError("A published link cannot have a date in the future.", 400);
  const campaignId = "campaignId" in where ? where.campaignId : (await findLink(user, where.id)).campaignId;
  const [saved, finished] = await db.transaction(async (tx) => {
    const campaign = await lock(tx, campaignId, user), id = "id" in where ? where.id : null;
    const [old] = id ? await tx.select().from(a).where(eq(a.id, id)) : [];
    if (id && !old) throw new LinkError("This link no longer exists. Reload the page.", 404);
    if (x.imageId && !(await tx.$count(m, and(eq(m.id, x.imageId), eq(m.campaignId, campaignId), ne(m.kind, "proof"))))) throw new LinkError("This image does not belong to the campaign.", 400);
    const plan = old?.source === "plan";
    const about = plan ? { kind: old.kind, targetUrl: old.targetUrl, anchorText: old.anchorText, dueOn: old.dueOn } : { kind: x.kind, targetUrl: x.targetUrl, anchorText: x.anchorText || null, dueOn: x.date };
    if (x.posted) await noDuplicate(tx, campaignId, { url: x.url, targetUrl: about.targetUrl, anchorText: about.anchorText }, id);
    const same = old?.postedAt && old.postedAt.toLocaleDateString("en-CA", { timeZone: tz }) === x.date;
    // what the last check saw no longer counts once the page or what it should hold changes
    const checked = old && old.postedUrl === x.url && old.targetUrl === about.targetUrl && old.anchorText === about.anchorText && old.kind === about.kind;
    // another page: the old one's proof and "lost" mark do not belong to it
    const moved = old && old.postedUrl !== x.url;
    const values = {
      ...about, title: x.title, imageId: x.imageId,
      ...(x.posted
        ? { status: "posted" as const, postedUrl: x.url, postedAt: same ? old.postedAt : sql`(${x.date}::date + time '12:00') at time zone ${tz}`, postedBy: old?.postedBy ?? user.id, ...(checked ? {} : { health: null, pageCheck: null, checkedAt: null }), ...(moved && { lostAt: null, proofId: null }) }
        : NOT_POSTED),
    };
    if (old) {
      await tx.update(a).set(values).where(eq(a.id, old.id));
      if (moved || !x.posted) await dropProof(tx, old);
      if (x.posted && old.status !== "posted") await log(tx, user, "link.posted", campaign);
      if (plan && (old.status === "posted") !== x.posted) return [{ id: old.id }, (await settle(tx, campaign, user, old, x.posted)) ? campaign : null] as const;
      if (!plan) await note(tx, campaignId, user.id, "edited", `${MODULES[x.kind].label} link added by hand was changed`);
      return [{ id: old.id }, null] as const;
    }
    const [row] = await tx.insert(a).values({ ...values, campaignId, source: "manual" }).returning({ id: a.id });
    await note(tx, campaignId, user.id, "added", `${MODULES[x.kind].label} link added by hand`);
    await log(tx, user, "link.added", campaign);
    return [row, null] as const;
  });
  if (finished) await tellFinished(user, finished);
  return saved;
}

export async function removeLink(user: Actor, id: string) {
  adminOnly(user);
  const link = await findLink(user, id);
  if (link.source === "plan") throw new LinkError("This link belongs to the campaign's plan. Set it back to planned, or change the plan in the campaign.", 409);
  await db.transaction(async (tx) => {
    await lock(tx, link.campaignId, user);
    await tx.delete(a).where(eq(a.id, id));
    await dropProof(tx, link);
    await note(tx, link.campaignId, user.id, "removed", `${MODULES[link.kind].label} link added by hand was removed`);
  });
}

/** Marks a published link as lost, or as live again. It keeps its place in the campaign's progress. */
export async function setLinkLost(user: Actor, id: string, lost: boolean) {
  adminOnly(user);
  const link = await findLink(user, id);
  await db.transaction(async (tx) => {
    await lock(tx, link.campaignId, user);
    const r = await tx.update(a).set({ lostAt: lost ? new Date() : null }).where(and(eq(a.id, id), published, lost ? isNull(a.lostAt) : isNotNull(a.lostAt))).returning({ id: a.id });
    if (!r.length) throw new LinkError(lost ? "Only a live link can be marked as lost." : "This link is not marked as lost.", 409);
    await note(tx, link.campaignId, user.id, lost ? "lost" : "live", `${MODULES[link.kind].label} link marked as ${lost ? "lost" : "live again"}: ${link.postedUrl ?? link.targetUrl}`);
  });
}
/** Stores a screenshot that shows the published link, in place of an earlier one; null removes it. */
export async function setLinkProof(user: Actor, id: string, file: { name: string; data: Buffer } | null) {
  adminOnly(user);
  const image = file && readImage(file.name, file.data), { campaignId } = await findLink(user, id);
  await db.transaction(async (tx) => {
    await lock(tx, campaignId, user);
    const [link] = await tx.select().from(a).where(eq(a.id, id));
    if (!link || link.status !== "posted") throw new LinkError("Add the proof once the link is published.", 409);
    if (image) {
      const [row] = await tx.insert(m).values({ campaignId, kind: "proof", ...image }).returning({ id: m.id });
      await tx.update(a).set({ proofId: row.id }).where(eq(a.id, id));
    }
    await dropProof(tx, link);
    await note(tx, campaignId, user.id, "proof", `Proof ${image ? "uploaded for" : "removed from"} the ${MODULES[link.kind].label} link${link.postedUrl ? ` ${link.postedUrl}` : ""}`);
  });
}

/** Opens the published page and stores what it found. */
export async function checkLink(user: Actor, id: string): Promise<{ health: Health; notes: string[] }> {
  adminOnly(user);
  const link = await findLink(user, id);
  if (!link.postedUrl) throw new LinkError("Add the address of the published page first.", 409);
  const { check, health } = await checkPage(link.postedUrl, link.targetUrl, link.anchorText, link.kind);
  // not when someone changed the address meanwhile
  await db.update(a).set({ health, pageCheck: check, checkedAt: new Date() }).where(and(eq(a.id, id), eq(a.postedUrl, link.postedUrl)));
  return { health, notes: check.notes };
}

// ---------- Images ----------
export type CampaignImage = SavedMedia & {
  campaignId: string; campaign: string; mime: string; width: number; height: number; alt: string; createdAt: Date;
  links: { id: string; title: string; url: string | null; status: "planned" | "posted" }[]; advice: string[];
};
export async function listImages(user: Actor, campaign = ""): Promise<CampaignImage[]> {
  const mine = and(ne(m.kind, "proof"), campaign ? eq(m.campaignId, campaign) : undefined, owned(user, c.ownerId));
  const [images, used] = await Promise.all([
    db.select({ id: m.id, kind: imageKind, name: m.name, size: m.size, mime: m.mime, width: m.width, height: m.height, alt: m.alt, sha256: m.sha256, createdAt: m.createdAt, campaignId: m.campaignId, campaign: c.name })
      .from(m).innerJoin(c, eq(c.id, m.campaignId)).where(mine).orderBy(desc(m.createdAt), asc(m.id)),
    db.select({ id: a.id, imageId: a.imageId, title: sql<string>`coalesce(nullif(${a.title}, ''), nullif(${a.pageCheck}->>'title', ''), ${a.postedUrl}, ${a.targetUrl})`, url: a.postedUrl, status: a.status })
      .from(a).innerJoin(c, eq(c.id, a.campaignId)).where(and(isNotNull(a.imageId), campaign ? eq(a.campaignId, campaign) : undefined, owned(user, c.ownerId))).orderBy(asc(a.dueOn)),
  ]);
  const same = Map.groupBy(images, (i) => `${i.campaignId} ${i.sha256}`), by = Map.groupBy(used, (u) => u.imageId);
  return images.map(({ sha256, ...i }) => {
    const links = (by.get(i.id) ?? []).map(({ id, title, url, status }) => ({ id, title, url, status })), size = { width: i.width ?? 0, height: i.height ?? 0 };
    return { ...i, ...size, links, advice: imageAdvice({ ...i, ...size, copies: same.get(`${i.campaignId} ${sha256}`)!.length - 1, links: links.length }) };
  });
}
/** The campaign, if the viewer may see it. */
const mine = (user: Actor, id: string) => inArray(m.campaignId, db.select({ id: c.id }).from(c).where(visible(user, id)));
/** The images a link of this campaign can use. */
export const campaignImages = (user: Actor, id: string) => db.select({ id: m.id, kind: imageKind, name: m.name, size: m.size, alt: m.alt }).from(m).innerJoin(c, eq(c.id, m.campaignId)).where(and(visible(user, id), ne(m.kind, "proof"))).orderBy(asc(m.createdAt), asc(m.id));

export async function setImageAlt(user: Actor, id: string, mediaId: string, alt: string) {
  adminOnly(user);
  const r = await db.update(m).set({ alt }).where(and(eq(m.id, mediaId), mine(user, id))).returning({ id: m.id });
  if (!r.length) throw new LinkError("This image no longer exists. Reload the page.", 404);
}
/** Removes an image added on My Links. The logo and gallery are changed in the campaign's Business Setup. */
export async function removeImage(user: Actor, id: string, mediaId: string) {
  adminOnly(user);
  const r = await db.delete(m).where(and(eq(m.id, mediaId), mine(user, id), eq(m.kind, "link"))).returning({ id: m.id });
  if (r.length) return;
  if (await db.$count(m, and(eq(m.id, mediaId), mine(user, id), inArray(m.kind, ["logo", "gallery"])))) throw new LinkError("Change the logo and gallery in the campaign's Business Setup.", 409);
  throw new LinkError("This image no longer exists. Reload the page.", 404);
}
