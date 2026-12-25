import "server-only";
// Reviews inbox: saving what was read (from the connected Google profile or by the browser extension) and
// the lists the pages show. A member only ever reaches reviews of businesses they own; an admin everyone's.
import { and, count, desc, eq, exists, gt, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { COUNT_CAP } from "@/lib/count";
import { pickClients } from "@/lib/gmb/pick";
import { listingIds } from "../business-match";
import { gbpEnabled, listReviews, STARS, type GbpReview } from "../gbp-api";
import { linkedProfile, withProfile, type LinkedProfile } from "../gbp";
import { postImageUrl } from "./image-link";
import { addVersion, originalText, wasEdited } from "./rules";
import { PAGE_SIZE, type DraftItem, type PostItem, type ReplyState, type ReviewBusiness, type ReviewItem, type ReviewSource, type Show } from "./types";

export type Client = typeof t.gmbClients.$inferSelect;
export type Inbox = typeof t.gmbReviewInboxes.$inferSelect;
export type ReviewRow = typeof t.gmbReviews.$inferSelect;

/** Only the reviews of the source the business reads from now: after a profile is connected, Google's copy counts. */
const current = eq(t.gmbReviews.source, t.gmbReviewInboxes.source);
const UNANSWERED = and(eq(t.gmbReviews.reply, ""), isNull(t.gmbReviews.deletedAt))!;

// ---------- the business ----------

export async function loadClient(viewer: Viewer, clientId: string): Promise<Client | null> {
  if (!isUuid(clientId)) return null;
  const [c] = await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(viewer, t.gmbClients.createdBy))).limit(1);
  return c ?? null;
}

/** The listing's address for people (`google`) and for the extension (`read`). */
export function listingLinks(c: Pick<Client, "name" | "placeId" | "mapsUrl">) {
  const ids = listingIds(c);
  if (ids.cid) return { google: `https://www.google.com/maps?cid=${ids.cid}`, read: `https://www.google.com/maps?cid=${ids.cid}&hl=en` };
  if (ids.placeId) {
    const u = `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(ids.placeId)}`;
    return { google: u, read: `${u}&hl=en` };
  }
  return { google: c.mapsUrl || null, read: c.mapsUrl || null };
}

/** The profile replies go through, or null when it is not connected (or Google access is off). */
export async function profileOf(clientId: string): Promise<LinkedProfile | null> {
  // the caller has already checked that the viewer may open this business
  return gbpEnabled() ? linkedProfile({ id: "", role: "admin" }, clientId) : null;
}

export async function connectedIds(ids: string[]): Promise<Set<string>> {
  if (!ids.length || !gbpEnabled()) return new Set();
  const rows = await db.select({ id: t.gbpLocations.clientId }).from(t.gbpLocations).where(and(inArray(t.gbpLocations.clientId, ids), isNull(t.gbpLocations.removedAt)));
  return new Set(rows.map((r) => r.id!));
}

const businessOf = (c: Pick<Client, "id" | "name" | "placeId" | "mapsUrl">, connected: Set<string>): ReviewBusiness => {
  const l = listingLinks(c);
  return { id: c.id, name: c.name, connected: connected.has(c.id), googleUrl: l.google, readUrl: l.read };
};
export const businessFor = async (c: Client): Promise<ReviewBusiness> => businessOf(c, await connectedIds([c.id]));

// ---------- saving what was read ----------

export type Incoming = {
  key: string; reviewer: string; photo: string; stars: number; comment: string; at: Date | null; exact: boolean; updatedAt: Date | null;
  reply: string; replyAt: Date | null; replyState: ReplyState; replyReason: string; replyUrl: string;
};

const VIOLATION = (v?: string) => (v ? v.replace(/_UNSPECIFIED$/, "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "");
const dateOf = (s?: string) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };

/** A review from the API in our shape. */
export function fromGoogle(r: GbpReview): Incoming {
  const state = r.reviewReply?.reviewReplyState;
  return {
    key: r.name, reviewer: r.reviewer?.isAnonymous ? "A Google user" : (r.reviewer?.displayName || "A Google user").slice(0, 120),
    photo: r.reviewer?.profilePhotoUrl?.startsWith("https://") ? r.reviewer.profilePhotoUrl.slice(0, 500) : "",
    stars: STARS[r.starRating] ?? 0, comment: originalText(r.comment ?? "").slice(0, 8000), at: dateOf(r.createTime), exact: true, updatedAt: dateOf(r.updateTime),
    reply: (r.reviewReply?.comment ?? "").slice(0, 8000), replyAt: dateOf(r.reviewReply?.updateTime),
    replyState: r.reviewReply?.comment ? (state === "REJECTED" ? "rejected" : state === "PENDING" ? "pending" : "live") : "",
    replyReason: state === "REJECTED" ? VIOLATION(r.reviewReply?.policyViolation) : "",
    replyUrl: r.reviewReplyUrl?.startsWith("https://") ? r.reviewReplyUrl.slice(0, 1000) : "",
  };
}

export type SaveResult = { added: number; edited: number; deleted: number; replied: number; changed: number };

/**
 * Saves reviews just read. New ones are added; a changed one keeps its older version; with `complete` (every
 * review was read) the ones that are gone are marked deleted, never removed.
 */
export async function saveReviews(clientId: string, source: ReviewSource, list: Incoming[], complete: boolean): Promise<SaveResult> {
  const out: SaveResult = { added: 0, edited: 0, deleted: 0, replied: 0, changed: 0 };
  const byKey = new Map(list.map((r) => [r.key, r]));
  const keys = [...byKey.keys()], now = new Date();
  const mine = and(eq(t.gmbReviews.clientId, clientId), eq(t.gmbReviews.source, source));
  const old = new Map<string, ReviewRow>();
  for (let i = 0; i < keys.length; i += 500) {
    for (const r of await db.select().from(t.gmbReviews).where(and(mine, inArray(t.gmbReviews.key, keys.slice(i, i + 500))))) old.set(r.key, r);
  }
  const fresh = [...byKey.values()].filter((r) => !old.has(r.key));
  for (let i = 0; i < fresh.length; i += 200) {
    const rows = await db.insert(t.gmbReviews).values(fresh.slice(i, i + 200).map((r) => ({
      clientId, source, key: r.key, reviewer: r.reviewer, photo: r.photo, stars: r.stars, comment: r.comment, reviewedAt: r.at, dateExact: r.exact,
      googleUpdatedAt: r.updatedAt, reply: r.reply, replyAt: r.replyAt, replyState: r.replyState, replyReason: r.replyReason, replyUrl: r.replyUrl,
    }))).onConflictDoNothing().returning({ id: t.gmbReviews.id });
    out.added += rows.length;
  }
  const answered: string[] = [], untouched: string[] = [];
  for (const [key, o] of old) {
    const r = byKey.get(key)!;
    const set: Partial<typeof t.gmbReviews.$inferInsert> = {};
    if (wasEdited(o, r, source === "extension")) {
      Object.assign(set, { stars: r.stars, comment: r.comment, history: addVersion(o.history, { stars: o.stars, comment: o.comment, at: (o.editedAt ?? o.reviewedAt)?.toISOString() ?? null }), editedAt: r.updatedAt ?? now });
      out.edited++;
    } else if (r.comment.length > o.comment.length) set.comment = r.comment;
    // a reply seen on Google wins. One that is missing there is dropped only for a connected profile, and not
    // in the first minutes after posting, when Google may not show it yet. "Marked as replied" stays.
    if (r.reply) {
      if (r.reply !== o.reply || r.replyState !== o.replyState || r.replyReason !== o.replyReason) Object.assign(set, { reply: r.reply, replyAt: r.replyAt ?? o.replyAt, replyState: r.replyState, replyReason: r.replyReason });
      if (!o.reply) { answered.push(o.id); out.replied++; }
    } else if (o.reply && source === "google" && (o.replyAt?.getTime() ?? 0) < now.getTime() - 15 * 60_000) Object.assign(set, { reply: "", replyAt: null, replyState: "", replyReason: "" });
    if (r.reviewer && r.reviewer !== o.reviewer) set.reviewer = r.reviewer;
    if (r.photo && r.photo !== o.photo) set.photo = r.photo;
    if (r.replyUrl && r.replyUrl !== o.replyUrl) set.replyUrl = r.replyUrl;
    if (!o.reviewedAt && r.at) Object.assign(set, { reviewedAt: r.at, dateExact: r.exact });
    if (o.deletedAt) set.deletedAt = null;
    if (Object.keys(set).length) {
      out.changed++;
      await db.update(t.gmbReviews).set({ ...set, googleUpdatedAt: r.updatedAt, lastSeenAt: now }).where(eq(t.gmbReviews.id, o.id));
    } else untouched.push(o.id);
  }
  for (let i = 0; i < untouched.length; i += 500) await db.update(t.gmbReviews).set({ lastSeenAt: now }).where(inArray(t.gmbReviews.id, untouched.slice(i, i + 500)));
  // answered on Google in the meantime: the waiting reply is no longer needed
  if (answered.length) await db.update(t.gmbReviewDrafts).set({ status: "answered", decidedAt: now }).where(and(inArray(t.gmbReviewDrafts.reviewId, answered), eq(t.gmbReviewDrafts.status, "waiting")));
  if (complete) {
    const gone = await db.update(t.gmbReviews).set({ deletedAt: now })
      .where(and(mine, isNull(t.gmbReviews.deletedAt), keys.length ? notInArray(t.gmbReviews.key, keys) : undefined)).returning({ id: t.gmbReviews.id });
    out.deleted = gone.length;
    if (gone.length) await db.update(t.gmbReviewDrafts).set({ status: "discarded", decidedAt: now }).where(and(inArray(t.gmbReviewDrafts.reviewId, gone.map((g) => g.id)), eq(t.gmbReviewDrafts.status, "waiting")));
  }
  return out;
}

export async function loadInbox(clientId: string): Promise<Inbox | null> {
  const [i] = await db.select().from(t.gmbReviewInboxes).where(eq(t.gmbReviewInboxes.clientId, clientId)).limit(1);
  return i ?? null;
}

/** The business's inbox row, made (or moved to the other source) when needed. */
export async function ensureInbox(clientId: string, source: ReviewSource): Promise<Inbox> {
  const [i] = await db.insert(t.gmbReviewInboxes).values({ clientId, source }).onConflictDoNothing().returning();
  if (i) return i;
  const [moved] = await db.update(t.gmbReviewInboxes).set({
    source, averageRating: null, total: null, lastReadAt: null, fullReadAt: null, lastError: "", trackingSince: new Date(),
    // the other source's copy is new to us: do not let the autopilot take old reviews for new ones
    autoSince: sql`case when ${t.gmbReviewInboxes.autoSince} is null then null else now() end`,
  }).where(and(eq(t.gmbReviewInboxes.clientId, clientId), ne(t.gmbReviewInboxes.source, source))).returning();
  return moved ?? (await loadInbox(clientId))!;
}

const FULL_EVERY = 20 * 3_600_000;
const MAX_PAGES = 100;

/**
 * Reads a connected profile's reviews. Usually only the newest pages (Google sorts by last change); once a day,
 * and on Refresh, all of them, which is the only way to see that one was deleted.
 */
export async function syncGoogle(p: LinkedProfile, clientId: string, o: { full?: boolean; deadline: number }): Promise<SaveResult & { read: number }> {
  const inbox = await ensureInbox(clientId, "google");
  const full = o.full || !inbox.fullReadAt || inbox.fullReadAt.getTime() < Date.now() - FULL_EVERY;
  const all: Incoming[] = [];
  let page = "", average: number | null = null, total: number | null = null, finished = false;
  try {
    await withProfile(p, async (token, parent) => {
      for (let i = 0; i < MAX_PAGES; i++) {
        const r = await listReviews(token, parent, page);
        average = r.averageRating ?? average; total = r.totalReviewCount ?? total;
        const rows = (r.reviews ?? []).map(fromGoogle);
        all.push(...rows);
        page = r.nextPageToken ?? "";
        if (!page) { finished = true; break; }
        if (Date.now() > o.deadline) break;
        if (!full && rows.length) {
          const last = rows[rows.length - 1];
          const [known] = await db.select({ at: t.gmbReviews.googleUpdatedAt }).from(t.gmbReviews)
            .where(and(eq(t.gmbReviews.clientId, clientId), eq(t.gmbReviews.source, "google"), eq(t.gmbReviews.key, last.key))).limit(1);
          if (known && known.at?.getTime() === last.updatedAt?.getTime()) break;
        }
      }
    });
  } catch (e) {
    await db.update(t.gmbReviewInboxes).set({ lastReadAt: new Date(), lastError: (e as Error).message.slice(0, 300) }).where(eq(t.gmbReviewInboxes.clientId, clientId));
    throw e;
  }
  // "complete" only when Google's own count agrees: a short answer must never look like deleted reviews
  const complete = finished && (total == null ? all.length > 0 : all.length >= total);
  const saved = await saveReviews(clientId, "google", all, complete);
  await db.update(t.gmbReviewInboxes).set({
    lastReadAt: new Date(), lastError: "", ...(average != null ? { averageRating: average } : {}), total: total ?? (finished ? all.length : inbox.total), ...(finished ? { fullReadAt: new Date() } : {}),
  }).where(eq(t.gmbReviewInboxes.clientId, clientId));
  return { ...saved, read: all.length };
}

// ---------- lists for the pages ----------

const has = (extra: SQL) => exists(db.select({ one: sql`1` }).from(t.gmbPosts).where(and(eq(t.gmbPosts.reviewId, t.gmbReviews.id), extra)));

function filterOf(show: Show): SQL | undefined {
  switch (show) {
    case "needs": return UNANSWERED;
    case "five": return and(eq(t.gmbReviews.stars, 5), isNull(t.gmbReviews.deletedAt));
    case "low": return and(gt(t.gmbReviews.stars, 0), sql`${t.gmbReviews.stars} <= 3`, isNull(t.gmbReviews.deletedAt));
    case "edited": return and(isNotNull(t.gmbReviews.editedAt), isNull(t.gmbReviews.deletedAt));
    case "deleted": return isNotNull(t.gmbReviews.deletedAt);
    default: return isNull(t.gmbReviews.deletedAt);
  }
}

export type FeedFilter = { show: Show; business?: string; /** only these businesses: the picked workspace */ within?: string[]; stars?: number; q?: string; page: number };

const whereOf = (viewer: Viewer, f: Omit<FeedFilter, "page">) => and(
  current, owned(viewer, t.gmbClients.createdBy), filterOf(f.show),
  f.business && isUuid(f.business) ? eq(t.gmbReviews.clientId, f.business) : undefined,
  f.within ? inArray(t.gmbReviews.clientId, f.within) : undefined,
  f.stars ? eq(t.gmbReviews.stars, f.stars) : undefined,
  f.q ? or(sql`${t.gmbReviews.comment} ilike ${`%${f.q.replace(/[\\%_]/g, "\\$&")}%`}`, sql`${t.gmbReviews.reviewer} ilike ${`%${f.q.replace(/[\\%_]/g, "\\$&")}%`}`) : undefined,
);

const item = (r: ReviewRow, hasPost: boolean): ReviewItem => ({
  id: r.id, clientId: r.clientId, reviewer: r.reviewer || "A Google user", photo: r.photo, stars: r.stars, comment: r.comment,
  at: r.reviewedAt?.toISOString() ?? null, exact: r.dateExact,
  reply: r.reply ? { text: r.reply, at: r.replyAt?.toISOString() ?? null, state: r.replyState, reason: r.replyReason } : null,
  replyUrl: r.replyUrl, history: r.history, editedAt: r.editedAt?.toISOString() ?? null, deletedAt: r.deletedAt?.toISOString() ?? null, hasPost,
});

/** One page of reviews, newest first, with the business of each. */
export async function listReviewItems(viewer: Viewer, f: FeedFilter) {
  const where = whereOf(viewer, f);
  const from = () => db.select({ r: t.gmbReviews, c: t.gmbClients, post: sql<boolean>`${has(sql`true`)}` }).from(t.gmbReviews)
    .innerJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, t.gmbReviews.clientId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviews.clientId));
  const [rows, [n]] = await Promise.all([
    from().where(where).orderBy(sql`${t.gmbReviews.reviewedAt} desc nulls last`, desc(t.gmbReviews.id)).limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(db.select({ one: sql`1`.as("one") }).from(t.gmbReviews).innerJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, t.gmbReviews.clientId))
      .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviews.clientId)).where(where).limit(COUNT_CAP + 1).as("c")),
  ]);
  const connected = await connectedIds([...new Set(rows.map((x) => x.c.id))]);
  return { total: n.n, items: rows.map((x) => ({ review: item(x.r, x.post), business: businessOf(x.c, connected), ownerId: x.c.createdBy })) };
}

/** Every matching review for the CSV file (up to 20,000). */
export async function exportReviews(viewer: Viewer, f: Omit<FeedFilter, "page">) {
  return db.select({ r: t.gmbReviews, business: t.gmbClients.name }).from(t.gmbReviews)
    .innerJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, t.gmbReviews.clientId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviews.clientId))
    .where(whereOf(viewer, f)).orderBy(sql`${t.gmbReviews.reviewedAt} desc nulls last`).limit(20_000);
}

export type BusinessLine = ReviewBusiness & {
  ownerId: string | null; source: ReviewSource | null; saved: number; unanswered: number; waiting: number; total: number | null; rating: number | null; lastReadAt: string | null; error: string; autopilot: boolean;
};

/** Every business the viewer may open, with its review counts; read or not. */
export async function listReviewBusinesses(viewer: Viewer, o: { q?: string; workspace?: string } = {}): Promise<{ list: BusinessLine[]; capped: boolean; more: boolean; total: number }> {
  const { ids, ...page } = await pickClients(viewer, { ...o, always: !!o.q });
  if (!ids.length) return { list: [], ...page };
  const rows = await db.select({
    c: t.gmbClients, i: t.gmbReviewInboxes,
    saved: sql<number>`(select count(*)::int from ${t.gmbReviews} r where r.client_id = ${t.gmbClients.id} and r.source = ${t.gmbReviewInboxes.source} and r.deleted_at is null)`,
    unanswered: sql<number>`(select count(*)::int from ${t.gmbReviews} r where r.client_id = ${t.gmbClients.id} and r.source = ${t.gmbReviewInboxes.source} and r.deleted_at is null and r.reply = '')`,
    waiting: sql<number>`(select count(*)::int from ${t.gmbReviewDrafts} d where d.client_id = ${t.gmbClients.id} and d.status = 'waiting')`,
  }).from(t.gmbClients).leftJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, t.gmbClients.id))
    .where(inArray(t.gmbClients.id, ids)).orderBy(sql`lower(${t.gmbClients.name})`);
  const connected = await connectedIds(rows.map((r) => r.c.id));
  const list = rows.map(({ c, i, ...n }) => ({
    ...businessOf(c, connected), ...n, ownerId: c.createdBy, source: i?.source ?? null, total: i?.total ?? null, rating: i?.averageRating ?? null,
    lastReadAt: i?.lastReadAt?.toISOString() ?? null, error: i?.lastError ?? "", autopilot: !!i?.auto.enabled,
  }));
  return { list, ...page };
}

/** The numbers beside one business's reviews. */
export async function inboxStats(clientId: string) {
  const mine = and(eq(t.gmbReviews.clientId, clientId), current, isNull(t.gmbReviews.deletedAt));
  const join = eq(t.gmbReviewInboxes.clientId, t.gmbReviews.clientId);
  const [[n], months] = await Promise.all([
    db.select({
      saved: count(), replied: sql<number>`count(*) filter (where ${t.gmbReviews.reply} <> '')::int`, average: sql<number | null>`avg(nullif(${t.gmbReviews.stars}, 0))::float`,
      five: sql<number>`count(*) filter (where ${t.gmbReviews.stars} = 5)::int`, four: sql<number>`count(*) filter (where ${t.gmbReviews.stars} = 4)::int`,
      three: sql<number>`count(*) filter (where ${t.gmbReviews.stars} = 3)::int`, two: sql<number>`count(*) filter (where ${t.gmbReviews.stars} = 2)::int`, one: sql<number>`count(*) filter (where ${t.gmbReviews.stars} = 1)::int`,
    }).from(t.gmbReviews).innerJoin(t.gmbReviewInboxes, join).where(mine),
    db.select({ month: sql<string>`to_char(${t.gmbReviews.reviewedAt} at time zone 'UTC', 'YYYY-MM')`, n: sql<number>`count(*)::int` })
      .from(t.gmbReviews).innerJoin(t.gmbReviewInboxes, join).where(and(mine, sql`${t.gmbReviews.reviewedAt} > now() - interval '7 months'`)).groupBy(sql`1`),
  ]);
  return { ...n, months };
}

/** Replies that wait for a person. */
export async function waitingDrafts(viewer: Viewer, clientId?: string, limit = 50): Promise<DraftItem[]> {
  const rows = await db.select({ d: t.gmbReviewDrafts, r: t.gmbReviews, c: t.gmbClients }).from(t.gmbReviewDrafts)
    .innerJoin(t.gmbReviews, eq(t.gmbReviews.id, t.gmbReviewDrafts.reviewId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewDrafts.clientId))
    .where(and(eq(t.gmbReviewDrafts.status, "waiting"), owned(viewer, t.gmbClients.createdBy), clientId ? eq(t.gmbReviewDrafts.clientId, clientId) : undefined))
    .orderBy(desc(t.gmbReviewDrafts.createdAt)).limit(limit);
  const connected = await connectedIds([...new Set(rows.map((x) => x.c.id))]);
  return rows.map(({ d, r, c }) => ({
    id: d.id, reviewId: r.id, business: businessOf(c, connected), reviewer: r.reviewer || "A Google user", stars: r.stars, comment: r.comment,
    at: r.reviewedAt?.toISOString() ?? null, options: d.options, reason: d.reason, error: d.error,
  }));
}

/** The posts made from this business's reviews. The Posts calendar shows them too, with all the others. */
export async function listPosts(clientId: string): Promise<PostItem[]> {
  const rows = await db.select().from(t.gmbPosts).where(and(eq(t.gmbPosts.clientId, clientId), eq(t.gmbPosts.source, "review"), isNotNull(t.gmbPosts.image))).orderBy(sql`${t.gmbPosts.scheduledAt} desc nulls first`).limit(50);
  return rows.flatMap((p) => (p.image ? [{
    id: p.id, text: p.text, image: p.image, imageUrl: postImageUrl(p.image), ctaUrl: p.ctaUrl, scheduledAt: (p.scheduledAt ?? p.createdAt).toISOString(), status: p.status, error: p.error, postedAt: p.postedAt?.toISOString() ?? null,
  }] : []));
}

/** A review the viewer may work on, with its business. */
export async function loadReview(viewer: Viewer, reviewId: string): Promise<{ review: ReviewRow; client: Client } | null> {
  if (!isUuid(reviewId)) return null;
  const [r] = await db.select({ review: t.gmbReviews, client: t.gmbClients }).from(t.gmbReviews).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviews.clientId))
    .where(and(eq(t.gmbReviews.id, reviewId), owned(viewer, t.gmbClients.createdBy))).limit(1);
  return r ?? null;
}
