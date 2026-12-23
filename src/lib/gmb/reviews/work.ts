import "server-only";
// Reviews inbox: the work. Posting a reply, the replies that wait for a person, the autopilot, the approval
// emails and the scheduled posts.
//
// What keeps it safe:
//  - the autopilot answers only reviews that came in after it was switched on, and only when the reply is clean:
//    no risk flags (injury, money, legal, ...), no rule broken. Everything else waits for a person.
//  - a waiting reply is claimed in the database before it is posted, so it can never go out twice, and Google is
//    asked first whether somebody answered in the meantime.
//  - a link in an email only opens a page; the reply is posted when the person presses the button there.
import { and, asc, count, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { db, t } from "@/db";
import { aiEnabled } from "@/lib/ai";
import { sign, verify } from "@/lib/crypto";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { createLocalPost, gbpEnabled, getReview, replyToReview } from "../gbp-api";
import { withProfile, type LinkedProfile } from "../gbp";
import { postImageUrl } from "./image-link";
import { holdReason, replyProblems } from "./rules";
import { ensureInbox, fromGoogle, profileOf, syncGoogle, type Client, type Inbox, type ReviewRow } from "./store";
import { autoOf } from "./types";
import { writeOptions, writeReply } from "./write";

/** Same record as audit() in lib/auth, which the worker (no Next.js) cannot import. */
const note = (userId: string | null, action: string, details: object) => db.insert(t.auditLog).values({ userId, action, details });

const base = () => env.appUrl.replace(/\/$/, "");

// ---------- posting a reply ----------

/**
 * Posts a reply on Google and notes it on the saved review. `onlyIfUnanswered` (queue, bulk, autopilot): a review
 * that got a reply in the meantime is left as it is.
 */
export async function postReplyTo(p: LinkedProfile, review: ReviewRow, text: string, onlyIfUnanswered: boolean): Promise<void> {
  const clean = text.trim(), check = replyProblems(clean, review.reviewer);
  if (!check.ok) throw new Error(check.blocking[0]);
  if (!review.key.startsWith(`${p.account}/${p.location}/reviews/`)) throw new Error("This review was read from Google Maps, not from the connected profile. Press Refresh, then reply to it there.");
  const answer = await withProfile(p, async (token) => {
    if (onlyIfUnanswered) {
      const now = fromGoogle(await getReview(token, review.key));
      if (now.reply) return { taken: now };
    }
    return { done: await replyToReview(token, review.key, clean) };
  });
  if ("taken" in answer && answer.taken) {
    const n = answer.taken;
    await db.update(t.gmbReviews).set({ reply: n.reply, replyAt: n.replyAt, replyState: n.replyState, replyReason: n.replyReason }).where(eq(t.gmbReviews.id, review.id));
    await closeDraft(review.id, "answered");
    throw new Error("Somebody already answered this review on Google, so it was left as it is.");
  }
  // Google checks a reply before customers see it; the next read says whether it went live
  await db.update(t.gmbReviews).set({ reply: clean, replyAt: new Date(), replyState: "pending", replyReason: "" }).where(eq(t.gmbReviews.id, review.id));
}

/** The review was answered: its waiting reply is done with. */
export async function closeDraft(reviewId: string, status: "posted" | "answered" | "discarded") {
  await db.update(t.gmbReviewDrafts).set({ status, decidedAt: new Date(), error: "" }).where(and(eq(t.gmbReviewDrafts.reviewId, reviewId), inArray(t.gmbReviewDrafts.status, ["waiting", "posting"])));
}

/** Posts a waiting reply (from the app or the email's page). The claim makes sure it goes out once. */
export async function approveDraft(draftId: string, text: string): Promise<{ business: string; reviewId: string; clientId: string }> {
  const [d] = await db.update(t.gmbReviewDrafts).set({ status: "posting", error: "", decidedAt: new Date() })
    .where(and(eq(t.gmbReviewDrafts.id, draftId), eq(t.gmbReviewDrafts.status, "waiting"))).returning();
  if (!d) throw new Error("This reply was already dealt with.");
  const back = (error: string) => db.update(t.gmbReviewDrafts).set({ status: "waiting", error: error.slice(0, 300), decidedAt: null }).where(and(eq(t.gmbReviewDrafts.id, d.id), eq(t.gmbReviewDrafts.status, "posting")));
  try {
    const [r] = await db.select({ review: t.gmbReviews, name: t.gmbClients.name }).from(t.gmbReviews).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviews.clientId)).where(eq(t.gmbReviews.id, d.reviewId)).limit(1);
    if (!r) throw new Error("That review is gone.");
    const p = await profileOf(d.clientId);
    if (!p) throw new Error("This business's Google profile is not connected, so the reply can't be posted from here.");
    await postReplyTo(p, r.review, text, true);
    await closeDraft(r.review.id, "posted");
    return { business: r.name, reviewId: r.review.id, clientId: d.clientId };
  } catch (e) { await back((e as Error).message); throw e; }
}

/** Puts a written reply on the waiting list (bulk replies kept for later, or an extension business). */
export async function keepDraft(review: ReviewRow, text: string, reason: string) {
  await db.insert(t.gmbReviewDrafts).values({ reviewId: review.id, clientId: review.clientId, status: "waiting", options: [text], reason, auto: false })
    .onConflictDoUpdate({ target: t.gmbReviewDrafts.reviewId, set: { status: "waiting", options: [text], reason, error: "", auto: false, decidedAt: null }, setWhere: sql`${t.gmbReviewDrafts.status} not in ('writing', 'posting')` });
}

// ---------- autopilot ----------

/** Replies the autopilot writes for one business in a day; the rest wait for the next day. */
const DAILY_REPLIES = 40;

/** Reviews that came in after the switch-on, have no reply and were not looked at yet. */
async function newForAutopilot(i: Inbox, limit: number) {
  if (!i.autoSince) return [];
  const [today] = await db.select({ n: count() }).from(t.gmbReviewDrafts).where(and(eq(t.gmbReviewDrafts.clientId, i.clientId), eq(t.gmbReviewDrafts.auto, true), gte(t.gmbReviewDrafts.createdAt, sql`now() - interval '1 day'`)));
  const room = Math.min(limit, DAILY_REPLIES - today.n);
  if (room <= 0) return [];
  return db.select({ review: t.gmbReviews }).from(t.gmbReviews).leftJoin(t.gmbReviewDrafts, eq(t.gmbReviewDrafts.reviewId, t.gmbReviews.id))
    .where(and(
      eq(t.gmbReviews.clientId, i.clientId), eq(t.gmbReviews.source, i.source), eq(t.gmbReviews.reply, ""), isNull(t.gmbReviews.deletedAt), isNull(t.gmbReviewDrafts.id),
      gte(t.gmbReviews.firstSeenAt, i.autoSince),
      // written after the switch-on too: a first full read brings old reviews in as "new" (a day's grace for Maps' rounded dates)
      gte(t.gmbReviews.reviewedAt, sql`${i.autoSince.toISOString()}::timestamptz - interval '1 day'`),
    )).orderBy(asc(t.gmbReviews.reviewedAt)).limit(room);
}

/** Writes (and, when it may, posts) replies for one business's new reviews. Returns how many were handled. */
export async function autopilot(client: Client, i: Inbox, deadline: number): Promise<number> {
  const a = autoOf(i.auto);
  if (!a.enabled || !(await aiEnabled())) return 0;
  const todo = await newForAutopilot(i, 10);
  if (!todo.length) return 0;
  const p = await profileOf(client.id);
  let done = 0;
  const held: string[] = [];
  for (const { review } of todo) {
    if (Date.now() > deadline) break;
    const [d] = await db.insert(t.gmbReviewDrafts).values({ reviewId: review.id, clientId: client.id, status: "writing" }).onConflictDoNothing().returning({ id: t.gmbReviewDrafts.id });
    if (!d) continue;
    done++;
    const wait = async (set: { options?: string[]; reason: string; error?: string }) => {
      const [w] = await db.update(t.gmbReviewDrafts).set({ status: "waiting", ...set }).where(and(eq(t.gmbReviewDrafts.id, d.id), inArray(t.gmbReviewDrafts.status, ["writing", "posting"]))).returning({ id: t.gmbReviewDrafts.id });
      if (w) held.push(review.reviewer || "A customer");
    };
    try {
      const o = { review, client, voice: a, userId: client.createdBy };
      const under = review.stars < a.floor && a.approveBelow;
      const w = under && p && a.emailApproval ? await writeOptions(o) : await writeReply(o).then((x) => ({ options: [x.reply], riskFlags: x.riskFlags }));
      const reason = holdReason({ stars: review.stars, floor: a.floor, approveBelow: a.approveBelow, connected: !!p, riskFlags: w.riskFlags, reply: w.options[0], reviewer: review.reviewer });
      if (reason || !p) { await wait({ options: w.options, reason }); continue; }
      await db.update(t.gmbReviewDrafts).set({ status: "posting", options: w.options }).where(eq(t.gmbReviewDrafts.id, d.id));
      try {
        await postReplyTo(p, review, w.options[0], true);
        await closeDraft(review.id, "posted");
        await note(client.createdBy, "reviews.auto_reply", { business: client.id, review: review.id });
      } catch (e) { await wait({ reason: "It could not be posted on its own.", error: (e as Error).message.slice(0, 300) }); }
    } catch (e) { await wait({ reason: "The reply could not be written. Write it yourself, or press Write again.", error: (e as Error).message.slice(0, 300) }); }
  }
  if (held.length) await notify([client.createdBy], { kind: "review", title: held.length === 1 ? `A reply waits for you: ${client.name}` : `${held.length} replies wait for you: ${client.name}`, body: `Reviews from ${held.slice(0, 3).join(", ")}${held.length > 3 ? " and others" : ""}.`, href: `/gmb/reviews/${client.id}#queue` });
  return done;
}

// ---------- approval emails ----------

const LINK_DAYS = 7;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function approvalLink(draftId: string, option: number, expires = Date.now() + LINK_DAYS * 86_400_000) {
  const p = Buffer.from(JSON.stringify([draftId, option, expires])).toString("base64url");
  return `${base()}/r/review-reply/${p}.${sign(p, "review-approval")}`;
}

export type Approval = { draft: typeof t.gmbReviewDrafts.$inferSelect; review: ReviewRow; business: string; ownerId: string | null; option: number };
/** What an approval link is for, or null when it is wrong or older than 7 days. */
export async function readApproval(token: string): Promise<Approval | null> {
  const [p, s] = token.split(".");
  if (!p || !s || p.length > 300 || !verify(p, "review-approval", s)) return null;
  let v: [string, number, number];
  try { v = JSON.parse(Buffer.from(p, "base64url").toString("utf8")); } catch { return null; }
  if (!Array.isArray(v) || v[2] < Date.now()) return null;
  // the link was mailed to the business's owner: it ends when their account is switched off
  const [r] = await db.select({ draft: t.gmbReviewDrafts, review: t.gmbReviews, business: t.gmbClients.name, ownerId: t.gmbClients.createdBy }).from(t.gmbReviewDrafts)
    .innerJoin(t.gmbReviews, eq(t.gmbReviews.id, t.gmbReviewDrafts.reviewId)).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewDrafts.clientId))
    .innerJoin(t.users, and(eq(t.users.id, t.gmbClients.createdBy), eq(t.users.active, true)))
    .where(eq(t.gmbReviewDrafts.id, v[0])).limit(1);
  return r ? { ...r, option: Math.max(0, Math.min(v[1], r.draft.options.length - 1)) } : null;
}

type Waiting = { d: typeof t.gmbReviewDrafts.$inferSelect; r: ReviewRow };

function mailOf(client: Client, list: Waiting[]) {
  const stars = (n: number) => "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
  const blocks = list.map(({ d, r }) => {
    const name = r.reviewer || "A Google user", words = r.comment || "Rating only, no written comment.";
    const options = d.options.map((text, i) => ({ text, href: approvalLink(d.id, i) }));
    return {
      html: `<div style="border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin:0 0 16px"><p style="margin:0"><span style="color:#d97706">${stars(r.stars)}</span> <b>${esc(name)}</b></p><p style="margin:6px 0 14px;white-space:pre-line;color:#334155">${esc(words.slice(0, 1500))}</p>${options.map((o, i) => `<div style="background:#f1f5f9;border-radius:10px;padding:12px;margin:0 0 10px"><p style="margin:0 0 10px;white-space:pre-line">${esc(o.text)}</p><a href="${esc(o.href)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:9px 14px;border-radius:8px">Use reply ${i + 1}</a></div>`).join("")}</div>`,
      text: [`${r.stars} stars, ${name}`, words, "", ...options.flatMap((o, i) => [`Reply ${i + 1}:`, o.text, `Use it: ${o.href}`, ""])].join("\n"),
    };
  });
  const one = list.length === 1;
  const subject = one ? `Reply to approve: ${list[0].r.reviewer || "a customer"}'s ${list[0].r.stars}-star review of ${client.name}` : `${list.length} replies to approve: ${client.name}`;
  const intro = one ? `A new review of ${client.name} needs your OK before a reply goes out.` : `${list.length} reviews of ${client.name} need your OK before a reply goes out.`;
  const end = `Each button opens a page where you can change the words and post the reply on Google. The links work for ${LINK_DAYS} days.`;
  const inbox = `${base()}/gmb/reviews/${client.id}#queue`;
  return {
    subject,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:600px"><p>${esc(intro)}</p>${blocks.map((b) => b.html).join("")}<p style="color:#475569;font-size:13px">${esc(end)}</p><p style="font-size:13px"><a href="${esc(inbox)}" style="color:#006cd9">Open the inbox in PitchGix</a></p></div>`,
    text: [intro, "", ...blocks.map((b) => b.text), end, "", `Inbox: ${inbox}`].join("\n"),
  };
}

/** Emails the business's owner the replies that wait and were not emailed yet: each on its own, or once a day at about 8am. */
export async function emailWaiting(client: Client, i: Inbox): Promise<number> {
  const a = autoOf(i.auto);
  if (!a.enabled || !a.approveBelow || !a.emailApproval || !i.mailboxId || !client.createdBy) return 0;
  const daily = a.emailMode === "daily";
  if (daily) {
    const now = DateTime.now().setZone((await getSettings()).timezone || "UTC");
    if (now.hour < 8 || (i.digestAt && DateTime.fromJSDate(i.digestAt).setZone(now.zone).hasSame(now, "day"))) return 0;
  }
  const list = await db.select({ d: t.gmbReviewDrafts, r: t.gmbReviews }).from(t.gmbReviewDrafts).innerJoin(t.gmbReviews, eq(t.gmbReviews.id, t.gmbReviewDrafts.reviewId))
    .where(and(eq(t.gmbReviewDrafts.clientId, client.id), eq(t.gmbReviewDrafts.status, "waiting"), eq(t.gmbReviewDrafts.auto, true), sql`jsonb_array_length(${t.gmbReviewDrafts.options}) > 0`, daily ? undefined : isNull(t.gmbReviewDrafts.emailedAt)))
    .orderBy(asc(t.gmbReviewDrafts.createdAt)).limit(20);
  if (!list.length || !(await profileOf(client.id))) return 0;
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, i.mailboxId), eq(t.mailboxes.ownerId, client.createdBy), eq(t.mailboxes.status, "active"))).limit(1);
  const [u] = await db.select({ email: t.users.email, name: t.users.name }).from(t.users).where(and(eq(t.users.id, client.createdBy), eq(t.users.active, true))).limit(1);
  if (!mb || !u) return 0;
  // marked first: a mail server that is slow to answer must not get the same email twice
  if (daily) await db.update(t.gmbReviewInboxes).set({ digestAt: new Date() }).where(eq(t.gmbReviewInboxes.clientId, client.id));
  await db.update(t.gmbReviewDrafts).set({ emailedAt: new Date() }).where(inArray(t.gmbReviewDrafts.id, list.map((x) => x.d.id)));
  for (const part of daily ? [list] : list.map((x) => [x])) {
    const m = mailOf(client, part);
    try {
      await sendMail(mb, { from: { name: mb.fromName || "PitchGix", email: mb.email }, to: { name: u.name, email: u.email }, replyTo: mb.replyTo, ...m, messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {} });
    } catch (e) {
      const why = `The approval email could not be sent: ${(e as Error).message}`.slice(0, 300);
      await db.update(t.gmbReviewDrafts).set({ error: why }).where(inArray(t.gmbReviewDrafts.id, part.map((x) => x.d.id)));
    }
  }
  return list.length;
}

// ---------- posts ----------

/** Puts up the posts whose time has come. Without a connected profile the user is told to put it up by hand. */
export async function postsTick(deadline: number): Promise<void> {
  // stopped half way: Google may or may not have it, so a person looks instead of posting it twice
  await db.update(t.gmbPosts).set({ status: "failed", postedAt: null, error: "PitchGix stopped while posting. Look at the profile on Google before you try again." })
    .where(and(eq(t.gmbPosts.status, "posting"), lt(t.gmbPosts.postedAt, sql`now() - interval '15 minutes'`)));
  const due = await db.select({ post: t.gmbPosts, client: t.gmbClients }).from(t.gmbPosts).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbPosts.clientId))
    .where(and(eq(t.gmbPosts.status, "scheduled"), lte(t.gmbPosts.scheduledAt, sql`now()`))).orderBy(asc(t.gmbPosts.scheduledAt)).limit(10);
  for (const { post, client } of due) {
    if (Date.now() > deadline) return;
    const [mine] = await db.update(t.gmbPosts).set({ status: "posting", postedAt: new Date() }).where(and(eq(t.gmbPosts.id, post.id), eq(t.gmbPosts.status, "scheduled"))).returning({ id: t.gmbPosts.id });
    if (!mine) continue;
    const href = `/gmb/reviews/${client.id}#posts`, to = [post.createdBy ?? client.createdBy];
    const p = await profileOf(client.id);
    if (!p) {
      await db.update(t.gmbPosts).set({ status: "due", postedAt: null }).where(eq(t.gmbPosts.id, post.id));
      await notify(to, { kind: "review", title: `Time to put up a post: ${client.name}`, body: "The Google profile is not connected. Copy the text, download the picture, and add the post on Google.", href });
      continue;
    }
    try {
      const r = await withProfile(p, (token, parent) => createLocalPost(token, parent, { text: post.text, imageUrl: postImageUrl(post.image), linkUrl: post.ctaUrl || undefined }));
      await db.update(t.gmbPosts).set({ status: "posted", googleName: r.name ?? "", postedAt: new Date(), error: "" }).where(eq(t.gmbPosts.id, post.id));
      await note(post.createdBy, "reviews.post_sent", { business: client.id });
    } catch (e) {
      await db.update(t.gmbPosts).set({ status: "failed", postedAt: null, error: (e as Error).message.slice(0, 300) }).where(eq(t.gmbPosts.id, post.id));
      await notify(to, { kind: "review", title: `A post did not go up: ${client.name}`, body: (e as Error).message, href });
    }
  }
}

// ---------- the regular run ----------

const EVERY_MIN = 20;

/** Called every few minutes (cron and worker): reads connected profiles, answers what is new, emails, posts. */
export async function reviewsTick(deadline: number): Promise<void> {
  // a run that was stopped while writing or posting: a person decides (posting again could answer twice)
  await db.update(t.gmbReviewDrafts).set({ status: "waiting", reason: "PitchGix stopped half way. Check the review on Google first." })
    .where(and(inArray(t.gmbReviewDrafts.status, ["writing", "posting"]), sql`coalesce(${t.gmbReviewDrafts.decidedAt}, ${t.gmbReviewDrafts.createdAt}) < now() - interval '15 minutes'`));
  await postsTick(deadline).catch((e) => console.error("[reviews] posts", e));
  if (!gbpEnabled()) return;
  // a newly connected profile starts being read on its own
  const fresh = await db.select({ id: t.gbpLocations.clientId }).from(t.gbpLocations).leftJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, t.gbpLocations.clientId))
    .where(and(isNull(t.gbpLocations.removedAt), isNotNull(t.gbpLocations.clientId), or(isNull(t.gmbReviewInboxes.clientId), eq(t.gmbReviewInboxes.source, "extension")))).limit(20);
  for (const f of fresh) await ensureInbox(f.id!, "google");
  const due = await db.select({ client: t.gmbClients }).from(t.gmbReviewInboxes).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewInboxes.clientId))
    .innerJoin(t.gbpLocations, and(eq(t.gbpLocations.clientId, t.gmbReviewInboxes.clientId), isNull(t.gbpLocations.removedAt)))
    .where(and(eq(t.gmbReviewInboxes.source, "google"), or(isNull(t.gmbReviewInboxes.lastReadAt), lt(t.gmbReviewInboxes.lastReadAt, sql`now() - make_interval(mins => ${EVERY_MIN})`))))
    .orderBy(sql`${t.gmbReviewInboxes.lastReadAt} asc nulls first`).limit(10);
  for (const { client } of due) {
    if (Date.now() > deadline - 5_000) return;
    try {
      const p = await profileOf(client.id);
      if (!p) continue;
      await syncGoogle(p, client.id, { deadline: deadline - 5_000 });
    } catch (e) { console.error("[reviews] read", client.id, e instanceof Error ? e.message : e); }
  }
  const on = await db.select({ client: t.gmbClients, inbox: t.gmbReviewInboxes }).from(t.gmbReviewInboxes).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewInboxes.clientId))
    .where(and(eq(t.gmbReviewInboxes.source, "google"), sql`${t.gmbReviewInboxes.auto}->>'enabled' = 'true'`)).orderBy(sql`random()`).limit(30);
  for (const { client, inbox } of on) {
    if (Date.now() > deadline - 5_000) return;
    await autopilot(client, inbox, deadline).catch((e) => console.error("[reviews] autopilot", client.id, e));
    await emailWaiting(client, inbox).catch((e) => console.error("[reviews] email", client.id, e));
  }
}

