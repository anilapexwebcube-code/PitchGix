"use server";
// Reviews inbox: everything the pages can do. Each action checks the tool, then that the user may open the
// business (or the review's business), before anything is read, written or sent to Google.
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { listingIds, listingIndex, sameListing } from "@/lib/gmb/business-match";
import { placeDetails } from "@/lib/gmb/places";
import { postImagePath } from "@/lib/gmb/reviews/image-link";
import { canBePost, dateFromAgo, fillTemplate, firstName, imageOf, originalText, postProblems, replyProblems, serviceNamed } from "@/lib/gmb/reviews/rules";
import { ensureInbox, loadClient, loadInbox, loadReview, profileOf, saveReviews, syncGoogle, type Client, type SaveResult } from "@/lib/gmb/reviews/store";
import { autoOf, BULK_MAX, REPLY_TONES, type PostImage } from "@/lib/gmb/reviews/types";
import { approveDraft, autopilot, closeDraft, emailWaiting, keepDraft, postReplyTo, postsTick } from "@/lib/gmb/reviews/work";
import { writePost, writeReply } from "@/lib/gmb/reviews/write";
import type { ExtResult } from "@/lib/gmb/extension";

type Out<T extends object = object> = Promise<({ ok: true } & T) | { ok: false; error: string }>;
const TOOL = "gmb_reviews";

/** Our own messages are plain words; anything else (database, driver) is logged, not shown. */
function fail(e: unknown): { ok: false; error: string } {
  unstable_rethrow(e);
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check what you typed." };
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 300 && !/sql|relation|column|constraint|violates|ECONN|duplicate key|failed query/i.test(m)) return { ok: false, error: m };
  console.error("[reviews]", e);
  return { ok: false, error: "That did not work. Try again." };
}
const refresh = () => revalidatePath("/gmb/reviews", "layout");

async function limit(u: Viewer, what: string, max: number, windowMin: number, words: string) {
  if (!(await consumeRateLimit(`reviews-${what}:${u.id}`, { max, windowMin, lockMin: windowMin }))) throw new Error(words);
}
const AI_LIMIT = (u: Viewer) => limit(u, "ai", 120, 60, "That is a lot of writing in an hour. Take a short break, then carry on.");

async function clientFor(id: string) {
  const u = await requireTool(TOOL);
  const c = await loadClient(u, id);
  if (!c) throw new Error("That business is not in your list any more. Reload the page.");
  return { u, c };
}
async function reviewFor(id: string) {
  const u = await requireTool(TOOL);
  const r = await loadReview(u, id);
  if (!r) throw new Error("That review is not in your list any more. Reload the page.");
  return { u, ...r };
}
const textOf = (v: unknown, max = 8000) => { if (typeof v !== "string") throw new Error("Write the text first."); return v.slice(0, max).trim(); };

// ---------- adding a business and reading reviews ----------

/** Adds a business picked from Google's suggestions, or finds the one that is already in the user's list. */
export async function addBusinessAction(placeId: string, name: string, address: string): Out<{ id: string; already: boolean }> {
  try {
    const u = await requireTool(TOOL);
    if (typeof placeId !== "string" || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new Error("Pick the business from the list.");
    await limit(u, "add", 30, 10, "That is a lot of businesses in a few minutes. Wait a little, then add more.");
    const p = await placeDetails(placeId, textOf(name, 200), textOf(address, 400));
    const mine = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl }).from(t.gmbClients).where(eq(t.gmbClients.createdBy, u.id)).limit(5000);
    const hit = listingIndex(mine.map((c) => ({ ...c, ids: listingIds(c) })))(listingIds({ name: p.name, placeId: p.placeId || placeId, mapsUrl: p.mapsUrl, cid: p.cid }));
    if (hit && (hit.ids.placeId || hit.ids.cid)) return { ok: true, id: hit.id, already: true };
    const [row] = await db.insert(t.gmbClients).values({ name: p.name.slice(0, 200), placeId: p.placeId || placeId, mapsUrl: p.mapsUrl, website: p.website, phone: p.phone, address: p.address, createdBy: u.id }).returning({ id: t.gmbClients.id });
    await audit(u.id, "gmb.client.create", { id: row.id });
    refresh();
    return { ok: true, id: row.id, already: false };
  } catch (e) { return fail(e); }
}

const summary = (r: SaveResult) => {
  const n = (x: number, one: string, many: string) => (x ? `${x} ${x === 1 ? one : many}` : "");
  return [n(r.added, "new review", "new reviews"), n(r.edited, "edited", "edited"), n(r.deleted, "deleted", "deleted"), n(r.replied, "answered on Google", "answered on Google")].filter(Boolean).join(", ") || "Nothing new.";
};

/** After a read: the autopilot looks at what is new, in the background. */
function thenAutopilot(c: Client) {
  after(async () => {
    try {
      const i = await loadInbox(c.id);
      if (!i) return;
      await autopilot(c, i, Date.now() + 35_000);
      await emailWaiting(c, i);
    } catch (e) { console.error("[reviews] after read", e); }
  });
}

/** Reads a connected profile's reviews again, all of them. */
export async function refreshAction(clientId: string): Out<{ message: string }> {
  try {
    const { u, c } = await clientFor(clientId);
    await limit(u, "read", 30, 10, "That is a lot of reading in a few minutes. Wait a little, then try again.");
    const p = await profileOf(c.id);
    if (!p) throw new Error("This business's Google profile is not connected.");
    const r = await syncGoogle(p, c.id, { full: true, deadline: Date.now() + 40_000 });
    await audit(u.id, "reviews.read", { business: c.id });
    thenAutopilot(c);
    refresh();
    return { ok: true, message: summary(r) };
  } catch (e) { refresh(); return fail(e); }
}

const Read = z.object({
  place: z.object({ name: z.string().max(300), cid: z.string().max(40).catch(""), rating: z.number().min(0).max(5).nullable().catch(null), reviews: z.number().int().min(0).max(10_000_000).nullable().catch(null) }),
  reviews: z.object({
    signedOut: z.boolean().catch(false), total: z.number().int().min(0).max(10_000_000).nullable().catch(null),
    list: z.array(z.object({
      id: z.string().min(4).max(300), author: z.string().max(200).catch(""), stars: z.number().int().min(1).max(5).nullable().catch(null), ago: z.string().max(60).catch(""),
      text: z.string().max(10_000).catch(""), replied: z.boolean().catch(false), reply: z.string().max(10_000).catch(""),
    })).max(500),
  }),
});

/** Saves what the PitchGix extension read from Google Maps in the user's own browser. */
export async function saveReadAction(clientId: string, result: Extract<ExtResult, { ok: true }>): Out<{ message: string }> {
  try {
    const { u, c } = await clientFor(clientId);
    await limit(u, "read", 60, 10, "That is a lot of reading in a few minutes. Wait a little, then try again.");
    if (await profileOf(c.id)) throw new Error("This business is connected to Google now. Press Refresh instead.");
    const v = Read.parse(result);
    const listing = listingIds(c);
    if (v.place.cid && listing.cid && !sameListing({ ...listing, placeId: "" }, { placeId: "", cid: v.place.cid, name: v.place.name })) throw new Error("Google Maps opened another business, so nothing was saved. Check the business's Maps link.");
    const total = v.reviews.total ?? v.place.reviews ?? null;
    if (!v.reviews.list.length && total) throw new Error("Google Maps did not show the reviews. Sign in to Google in this browser, then read again.");
    await ensureInbox(c.id, "extension");
    const complete = !v.reviews.signedOut && total != null && v.reviews.list.length >= total;
    const r = await saveReviews(c.id, "extension", v.reviews.list.map((x) => ({
      key: x.id, reviewer: x.author || "A Google user", photo: "", stars: x.stars ?? 0, comment: originalText(x.text).slice(0, 8000), at: dateFromAgo(x.ago), exact: false, updatedAt: null,
      reply: x.replied ? x.reply || "(A reply is on Google.)" : "", replyAt: null, replyState: x.replied ? "live" as const : "" as const, replyReason: "", replyUrl: "",
    })), complete);
    await db.update(t.gmbReviewInboxes).set({ lastReadAt: new Date(), lastError: "", averageRating: v.place.rating, total, ...(complete ? { fullReadAt: new Date() } : {}) }).where(eq(t.gmbReviewInboxes.clientId, c.id));
    await audit(u.id, "reviews.read", { business: c.id });
    thenAutopilot(c);
    refresh();
    return { ok: true, message: summary(r) };
  } catch (e) { return fail(e); }
}

// ---------- one reply ----------

/** Writes a reply for a review in the business's own tone. Nothing is posted. */
export async function draftAction(reviewId: string, previous: string): Out<{ text: string; riskFlags: string[] }> {
  try {
    const { u, review, client } = await reviewFor(reviewId);
    await AI_LIMIT(u);
    const i = await loadInbox(client.id);
    const w = await writeReply({ review, client, voice: autoOf(i?.auto), previous: textOf(previous ?? "", 4096), userId: u.id });
    return { ok: true, text: w.reply, riskFlags: w.riskFlags };
  } catch (e) { return fail(e); }
}

/** Posts (or replaces) the reply on Google, after the user read it and pressed Post. */
export async function postAction(reviewId: string, text: string): Out {
  try {
    const { u, review, client } = await reviewFor(reviewId);
    await limit(u, "post", 60, 10, "That is a lot of replies in a few minutes. Wait a little, then post again.");
    const p = await profileOf(client.id);
    if (!p) throw new Error("This business's Google profile is not connected, so the reply can't be posted from here.");
    await postReplyTo(p, review, textOf(text), false);
    await closeDraft(review.id, "posted");
    await audit(u.id, "reviews.reply", { business: client.id, review: review.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Without a connected profile: the user put the reply on Google by hand, so the review leaves "Needs reply". */
export async function markAction(reviewId: string, text: string): Out {
  try {
    const { u, review, client } = await reviewFor(reviewId);
    const clean = textOf(text), check = replyProblems(clean, review.reviewer);
    if (!check.ok) throw new Error(check.blocking[0]);
    await db.update(t.gmbReviews).set({ reply: clean, replyAt: new Date(), replyState: "marked", replyReason: "" }).where(eq(t.gmbReviews.id, review.id));
    await closeDraft(review.id, "posted");
    await audit(u.id, "reviews.marked", { business: client.id, review: review.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Takes back "I posted it". */
export async function unmarkAction(reviewId: string): Out {
  try {
    const { review } = await reviewFor(reviewId);
    if (review.replyState !== "marked") throw new Error("This reply is on Google. Edit it there.");
    await db.update(t.gmbReviews).set({ reply: "", replyAt: null, replyState: "" }).where(eq(t.gmbReviews.id, review.id));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- several at once ----------

export type BulkItem = { reviewId: string; text: string; note: string };

/** Writes a reply for each ticked review, from the review itself or from a template. Nothing is posted. */
export async function bulkWriteAction(clientId: string, reviewIds: string[], templateId: string | null): Out<{ items: BulkItem[] }> {
  try {
    const { u, c } = await clientFor(clientId);
    const ids = z.array(z.string().uuid()).min(1, "Tick a review first.").max(BULK_MAX, `Pick up to ${BULK_MAX} reviews at a time.`).parse(reviewIds);
    const rows = await db.select().from(t.gmbReviews).where(and(eq(t.gmbReviews.clientId, c.id), inArray(t.gmbReviews.id, ids), eq(t.gmbReviews.reply, "")));
    const order = ids.flatMap((id) => rows.find((r) => r.id === id) ?? []);
    if (templateId) {
      const [tpl] = isUuid(templateId) ? await db.select().from(t.gmbReplyTemplates).where(and(eq(t.gmbReplyTemplates.id, templateId), eq(t.gmbReplyTemplates.clientId, c.id))).limit(1) : [];
      if (!tpl) throw new Error("That template was deleted. Pick another one.");
      return { ok: true, items: order.map((r) => ({
        reviewId: r.id, text: fillTemplate(tpl.text, { first_name: firstName(r.reviewer), business_name: c.name, service: serviceNamed(r.comment, c.keywords), city: c.city }),
        note: tpl.stars.includes(r.stars) ? "" : `"${tpl.name}" is not meant for ${r.stars}-star reviews. Read this one before you post it.`,
      })) };
    }
    if (!(await consumeRateLimit(`reviews-bulk:${u.id}`, { max: 10, windowMin: 60, lockMin: 30 }))) throw new Error("That is a lot of writing in an hour. Take a short break, then carry on.");
    const voice = autoOf((await loadInbox(c.id))?.auto);
    const items: BulkItem[] = new Array(order.length);
    let next = 0, firstError = "";
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let k = next++; k < order.length; k = next++) {
        const r = order[k];
        try {
          const w = await writeReply({ review: r, client: c, voice, userId: u.id });
          items[k] = { reviewId: r.id, text: w.reply, note: w.riskFlags.length ? `Read this one with care: ${w.riskFlags.join(", ").toLowerCase()}.` : "" };
        } catch (e) { firstError ||= (e as Error).message; items[k] = { reviewId: r.id, text: "", note: "This reply could not be written." }; }
      }
    }));
    if (items.every((x) => !x.text)) throw new Error(firstError || "The replies could not be written.");
    return { ok: true, items };
  } catch (e) { return fail(e); }
}

const Items = z.array(z.object({ reviewId: z.string().uuid(), text: z.string().trim().min(1).max(8000) })).min(1, "Tick a reply first.").max(BULK_MAX);

/** Posts the replies the user read and ticked, one after the other. A review answered meanwhile is left alone. */
export async function bulkPostAction(clientId: string, list: { reviewId: string; text: string }[]): Out<{ results: { reviewId: string; error: string }[] }> {
  try {
    const { u, c } = await clientFor(clientId);
    const items = Items.parse(list);
    const p = await profileOf(c.id);
    if (!p) throw new Error("This business's Google profile is not connected, so the replies can't be posted from here.");
    await limit(u, "bulk-post", 10, 10, "That is a lot of replies in a few minutes. Wait a little, then post again.");
    const rows = await db.select().from(t.gmbReviews).where(and(eq(t.gmbReviews.clientId, c.id), inArray(t.gmbReviews.id, items.map((i) => i.reviewId))));
    const results: { reviewId: string; error: string }[] = [], stop = Date.now() + 45_000;
    for (const i of items) {
      const r = rows.find((x) => x.id === i.reviewId);
      let error = "";
      if (!r) error = "This review is gone.";
      else if (Date.now() > stop) error = "There was no time left for this one. Press Post again.";
      else try { await postReplyTo(p, r, i.text, true); await closeDraft(r.id, "posted"); } catch (e) { error = fail(e).error; }
      results.push({ reviewId: i.reviewId, error });
    }
    const n = results.filter((r) => !r.error).length;
    if (n) await audit(u.id, "reviews.bulk_reply", { business: c.id, count: n });
    refresh();
    return { ok: true, results };
  } catch (e) { return fail(e); }
}

/** Keeps the written replies on the waiting list, to post one by one later. */
export async function bulkKeepAction(clientId: string, list: { reviewId: string; text: string }[]): Out<{ kept: number }> {
  try {
    const { c } = await clientFor(clientId);
    const items = Items.parse(list);
    const rows = await db.select().from(t.gmbReviews).where(and(eq(t.gmbReviews.clientId, c.id), eq(t.gmbReviews.reply, ""), inArray(t.gmbReviews.id, items.map((i) => i.reviewId))));
    for (const r of rows) await keepDraft(r, items.find((i) => i.reviewId === r.id)!.text, "Kept by you for later.");
    refresh();
    return { ok: true, kept: rows.length };
  } catch (e) { return fail(e); }
}

// ---------- replies that wait ----------

async function draftFor(draftId: string) {
  const u = await requireTool(TOOL);
  const [d] = isUuid(draftId) ? await db.select({ d: t.gmbReviewDrafts }).from(t.gmbReviewDrafts).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewDrafts.clientId))
    .where(and(eq(t.gmbReviewDrafts.id, draftId), owned(u, t.gmbClients.createdBy))).limit(1) : [];
  if (!d) throw new Error("That reply is not in your list any more. Reload the page.");
  return { u, d: d.d };
}

export async function approveAction(draftId: string, text: string): Out {
  try {
    const { u, d } = await draftFor(draftId);
    await approveDraft(d.id, textOf(text));
    await audit(u.id, "reviews.reply", { business: d.clientId, review: d.reviewId });
    refresh();
    return { ok: true };
  } catch (e) { refresh(); return fail(e); }
}

export async function discardAction(draftId: string): Out {
  try {
    const { d } = await draftFor(draftId);
    await db.update(t.gmbReviewDrafts).set({ status: "discarded", decidedAt: new Date() }).where(and(eq(t.gmbReviewDrafts.id, d.id), eq(t.gmbReviewDrafts.status, "waiting")));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- autopilot ----------

const Auto = z.object({
  enabled: z.boolean(), floor: z.number().int().min(1).max(5), tone: z.enum(REPLY_TONES.map((x) => x.key) as ["friendly", ...("professional" | "formal" | "custom")[]]),
  toneNote: z.string().trim().max(300), language: z.enum(["auto", "en"]), approveBelow: z.boolean(), emailApproval: z.boolean(), emailMode: z.enum(["each", "daily"]),
  mailboxId: z.string().uuid().nullable(),
});

export async function saveAutopilotAction(clientId: string, input: z.input<typeof Auto>): Out {
  try {
    const { u, c } = await clientFor(clientId);
    const { mailboxId, ...a } = Auto.parse(input);
    if (a.tone === "custom" && a.toneNote.length < 5) throw new Error("Describe your tone in a few words, or pick another one.");
    if (mailboxId) {
      const [mb] = c.createdBy ? await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(eq(t.mailboxes.id, mailboxId), eq(t.mailboxes.ownerId, c.createdBy))).limit(1) : [];
      if (!mb) throw new Error("Pick a mailbox of the person this business belongs to.");
    }
    if (a.enabled && a.approveBelow && a.emailApproval && !mailboxId) throw new Error("Pick the mailbox the approval emails go out from.");
    const i = await ensureInbox(c.id, (await profileOf(c.id)) ? "google" : (await loadInbox(c.id))?.source ?? "extension");
    const was = autoOf(i.auto);
    await db.update(t.gmbReviewInboxes).set({ auto: a, mailboxId, autoSince: a.enabled ? (was.enabled && i.autoSince ? i.autoSince : new Date()) : null }).where(eq(t.gmbReviewInboxes.clientId, c.id));
    if (was.enabled !== a.enabled) await audit(u.id, "reviews.autopilot", { business: c.id, on: a.enabled });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- templates ----------

const Template = z.object({
  id: z.string().uuid().nullable(), name: z.string().trim().min(1, "Give the template a name.").max(60), stars: z.array(z.number().int().min(1).max(5)).min(1, "Pick at least one star rating.").max(5),
  text: z.string().trim().min(5, "Write the reply text.").max(1500, "Keep a template under 1,500 characters."),
});

export async function saveTemplateAction(clientId: string, input: z.input<typeof Template>): Out {
  try {
    const { c } = await clientFor(clientId);
    const { id, ...v } = Template.parse(input);
    const sample = replyProblems(fillTemplate(v.text, { first_name: "Sam", business_name: "Business", service: "service", city: "City" }));
    if (!sample.ok) throw new Error(sample.blocking[0]);
    const values = { ...v, stars: [...new Set(v.stars)].sort((a, b) => b - a), updatedAt: new Date() };
    if (id) {
      const done = await db.update(t.gmbReplyTemplates).set(values).where(and(eq(t.gmbReplyTemplates.id, id), eq(t.gmbReplyTemplates.clientId, c.id))).returning({ id: t.gmbReplyTemplates.id });
      if (!done.length) throw new Error("That template was deleted.");
    } else {
      if ((await db.$count(t.gmbReplyTemplates, eq(t.gmbReplyTemplates.clientId, c.id))) >= 50) throw new Error("A business can have up to 50 templates. Delete one first.");
      await db.insert(t.gmbReplyTemplates).values({ clientId: c.id, ...values });
    }
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteTemplateAction(clientId: string, id: string): Out {
  try {
    const { c } = await clientFor(clientId);
    if (!isUuid(id)) throw new Error("That template was deleted.");
    await db.delete(t.gmbReplyTemplates).where(and(eq(t.gmbReplyTemplates.id, id), eq(t.gmbReplyTemplates.clientId, c.id)));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- posts from reviews ----------

const linkOf = (c: Client) => (/^https?:\/\/[^\s]+$/i.test(c.website) ? c.website : "");

/** The words and the picture for a post about this review, and the days that already have one. */
export async function postPreviewAction(reviewId: string): Out<{ text: string; image: PostImage; imagePath: string; ctaUrl: string; service: string; byAi: boolean; taken: string[]; connected: boolean }> {
  try {
    const { u, review, client } = await reviewFor(reviewId);
    if (!canBePost(review)) throw new Error("Only a 4 or 5 star review with some words can become a post.");
    await AI_LIMIT(u);
    const image = imageOf(review, client.name);
    const [w, taken, p] = await Promise.all([
      writePost(review, client, u.id),
      db.select({ at: t.gmbPosts.scheduledAt }).from(t.gmbPosts).where(and(eq(t.gmbPosts.clientId, client.id), gte(t.gmbPosts.scheduledAt, new Date()))).limit(200),
      profileOf(client.id),
    ]);
    return { ok: true, ...w, image, imagePath: postImagePath(image), ctaUrl: linkOf(client), taken: taken.map((x) => x.at.toISOString()), connected: !!p };
  } catch (e) { return fail(e); }
}

const nameOf = (v: unknown) => { const s = textOf(v, 40); if (!s) throw new Error("Write the name for the picture."); return s; };

/** The picture again with another name on it. */
export async function postPictureAction(reviewId: string, name: string): Out<{ imagePath: string }> {
  try {
    const { review, client } = await reviewFor(reviewId);
    return { ok: true, imagePath: postImagePath(imageOf(review, client.name, nameOf(name))) };
  } catch (e) { return fail(e); }
}

export async function schedulePostAction(reviewId: string, input: { text: string; name: string; at: string }): Out {
  try {
    const { u, review, client } = await reviewFor(reviewId);
    if (!canBePost(review)) throw new Error("Only a 4 or 5 star review with some words can become a post.");
    const text = textOf(input.text, 4000), check = postProblems(text);
    if (!check.ok) throw new Error(check.blocking[0]);
    const at = new Date(input.at);
    if (Number.isNaN(at.getTime())) throw new Error("Pick a day and a time.");
    if (at.getTime() < Date.now() - 60_000) throw new Error("That time has passed. Pick a later one.");
    if (at.getTime() > Date.now() + 366 * 86_400_000) throw new Error("Pick a day within the next year.");
    if (await db.$count(t.gmbPosts, eq(t.gmbPosts.reviewId, review.id))) throw new Error("This review is already a post. Delete that post first to use the review again.");
    await db.insert(t.gmbPosts).values({ clientId: client.id, reviewId: review.id, createdBy: u.id, text, image: imageOf(review, client.name, nameOf(input.name)), ctaUrl: linkOf(client), scheduledAt: at });
    await audit(u.id, "reviews.post", { business: client.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

async function postFor(id: string) {
  const u = await requireTool(TOOL);
  const [r] = isUuid(id) ? await db.select({ p: t.gmbPosts }).from(t.gmbPosts).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbPosts.clientId)).where(and(eq(t.gmbPosts.id, id), owned(u, t.gmbClients.createdBy))).limit(1) : [];
  if (!r) throw new Error("That post was deleted.");
  return r.p;
}

/** Takes the post off the list. A post that is already on Google stays there. */
export async function deletePostAction(id: string): Out {
  try {
    const p = await postFor(id);
    if (p.status === "posting") throw new Error("This post is going up right now. Wait a minute.");
    await db.delete(t.gmbPosts).where(and(eq(t.gmbPosts.id, p.id), eq(t.gmbPosts.status, p.status)));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** The user put the post on Google by hand. */
export async function postDoneAction(id: string): Out {
  try {
    const p = await postFor(id);
    await db.update(t.gmbPosts).set({ status: "posted", postedAt: new Date(), error: "" }).where(and(eq(t.gmbPosts.id, p.id), inArray(t.gmbPosts.status, ["due", "failed", "scheduled"])));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Tries a post that did not go up again, now. */
export async function retryPostAction(id: string): Out<{ message: string }> {
  try {
    const p = await postFor(id);
    if (!(await profileOf(p.clientId))) throw new Error("This business's Google profile is not connected.");
    await db.update(t.gmbPosts).set({ status: "scheduled", scheduledAt: new Date(), error: "" }).where(and(eq(t.gmbPosts.id, p.id), inArray(t.gmbPosts.status, ["failed", "due"])));
    await postsTick(Date.now() + 30_000);
    const now = await postFor(id);
    refresh();
    if (now.status === "failed") throw new Error(now.error || "Google did not take the post.");
    return { ok: true, message: now.status === "posted" ? "The post is on Google." : "The post is waiting to go up." };
  } catch (e) { return fail(e); }
}
