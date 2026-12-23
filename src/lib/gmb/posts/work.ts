import "server-only";
// The work behind the Posts calendar: putting posts on Google when their time comes, and writing the plan's posts.
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { aiEnabled } from "@/lib/ai";
import { notify } from "@/lib/notify";
import { createLocalPost } from "../gbp-api";
import { withProfile } from "../gbp";
import { profileOf, type Client } from "../reviews/store";
import { checkPost, happeningProblems, momentOf, nextTopic, planTime, showDay } from "./rules";
import { dropLoosePhotos, loadPlan, picturePath, planQueue, savePhoto, siteUrl, type PlanRow, type PostRow } from "./store";
import { CTAS, needsLink } from "./types";
import { drawPostPicture, writeCalendarPost } from "./write";

const P = t.gmbPosts, L = t.gmbPostPlans;
/** Same record as audit() in lib/auth, which the worker (no Next.js) cannot import. */
const note = (userId: string | null, action: string, details: object) => db.insert(t.auditLog).values({ userId, action, details });
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

// ---------- putting posts up ----------

/** Puts posts whose time has come on Google. Without a connected profile the user is reminded to do it by hand. */
export async function postsTick(deadline: number, only?: string): Promise<void> {
  // stopped half way: Google may or may not have it, so a person looks instead of posting it twice
  await db.update(P).set({ status: "failed", postedAt: null, error: "PitchGix stopped while posting. Look at the profile on Google before you try again." })
    .where(and(eq(P.status, "posting"), lt(P.postedAt, sql`now() - interval '15 minutes'`)));
  const due = await db.select({ post: P, client: t.gmbClients, photo: { token: t.gmbPhotos.token } }).from(P).innerJoin(t.gmbClients, eq(t.gmbClients.id, P.clientId)).leftJoin(t.gmbPhotos, eq(t.gmbPhotos.id, P.photoId))
    .where(and(eq(P.status, "scheduled"), lte(P.scheduledAt, sql`now()`), only ? eq(P.id, only) : undefined)).orderBy(asc(P.scheduledAt)).limit(10);
  for (const { post: seen, client, photo } of due) {
    if (Date.now() > deadline) return;
    // what is posted is the row as it is claimed: an edit a second earlier is in it
    const [post] = await db.update(P).set({ status: "posting", postedAt: new Date() }).where(and(eq(P.id, seen.id), eq(P.status, "scheduled"), lte(P.scheduledAt, sql`now()`))).returning();
    if (!post) continue;
    const href = post.source === "review" ? `/gmb/reviews/${client.id}#posts` : `/gmb/posts/${client.id}`, to = [post.createdBy ?? client.createdBy];
    try {
      const p = await profileOf(client.id);
      if (!p) {
        await db.update(P).set({ status: "due", postedAt: null }).where(eq(P.id, post.id));
        await notify(to, { kind: "review", title: `Time to put up a post: ${client.name}`, body: "The Google profile is not connected. Copy the text, download the picture, and add the post on Google.", href });
        continue;
      }
      if (post.happening) {
        const [wrong] = happeningProblems(post.happening, { at: new Date(), tz: (await loadPlan(client.id))?.timezone ?? "UTC", business: client.name });
        if (wrong) throw new Error(wrong);
      }
      const path = picturePath(post, post.photoId === seen.photoId ? photo : await tokenOf(post.photoId)), button = CTAS.find((c) => c.key === post.cta)!;
      const r = await withProfile(p, (token, parent) => createLocalPost(token, parent, {
        text: post.text, imageUrl: path ? siteUrl(path) : undefined, button: button.google && (!needsLink(post.cta) || post.ctaUrl) ? { type: button.google, url: post.ctaUrl || undefined } : undefined, happening: post.happening,
      }));
      await db.update(P).set({ status: "posted", googleName: r.name ?? "", postedAt: new Date(), error: "" }).where(eq(P.id, post.id));
      await note(post.createdBy, post.source === "review" ? "reviews.post_sent" : "posts.sent", { business: client.id }).catch((e) => console.error("[posts] note", e));
    } catch (e) {
      await db.update(P).set({ status: "failed", postedAt: null, error: messageOf(e) }).where(eq(P.id, post.id));
      await notify(to, { kind: "review", title: `A post did not go up: ${client.name}`, body: messageOf(e), href });
    }
  }
}
async function tokenOf(id: string | null) {
  if (!id) return null;
  const [r] = await db.select({ token: t.gmbPhotos.token }).from(t.gmbPhotos).where(eq(t.gmbPhotos.id, id)).limit(1);
  return r ?? null;
}

// ---------- writing the plan ----------

/** The next of the business's own photos: the one used longest ago, never used ones first. */
async function nextOwnPhoto(clientId: string): Promise<string | null> {
  const F = t.gmbPhotos;
  const [r] = await db.select({ id: F.id }).from(F).where(and(eq(F.clientId, clientId), eq(F.library, true)))
    .orderBy(sql`(select max(coalesce(p.scheduled_at, p.created_at)) from ${P} p where p.photo_id = ${F.id}) asc nulls first`, asc(F.createdAt)).limit(1);
  return r?.id ?? null;
}

/**
 * Writes the post for the plan's next open day. Two runs never write the same day: the day is claimed with a row
 * first. `left` counts the days still open after this one.
 */
export async function fillNext(client: Client, plan: PlanRow, userId: string | null): Promise<{ wrote: PostRow | null; left: number }> {
  await db.delete(P).where(and(eq(P.clientId, client.id), eq(P.status, "writing"), lt(P.createdAt, sql`now() - interval '10 minutes'`)));
  const open = (await planQueue(plan)).filter((d) => d.state === "open");
  for (const { day } of open) {
    const at = momentOf(day, planTime(plan.hour), plan.timezone);
    if (!at) continue;
    const [slot] = await db.insert(P).values({ clientId: client.id, createdBy: client.createdBy, source: "plan", text: "", status: "writing", planDay: day, scheduledAt: at }).onConflictDoNothing().returning();
    if (!slot) continue;
    try {
      const recent = await db.select({ text: P.text, topic: P.topic }).from(P).where(and(eq(P.clientId, client.id), ne(P.status, "writing"))).orderBy(desc(P.createdAt)).limit(200);
      const topic = nextTopic(plan.topics, recent.map((r) => r.topic));
      const w = await writeCalendarPost({ client, topic: topic?.text ?? "", url: topic?.url ?? "", day: showDay(day), recent: recent.map((r) => r.text), userId });
      const site = /^https?:\/\/\S+$/i.test(client.website) ? client.website : "", link = topic?.url || (plan.cta === "learn_more" ? site : "");
      const photoId = plan.imageMode === "own" ? await nextOwnPhoto(client.id) : null;
      const [wrote] = await db.update(P).set({ text: w.text, topic: w.topic, photoId, pictureDue: plan.imageMode === "ai", cta: link ? "learn_more" : plan.cta === "call" ? "call" : "none", ctaUrl: link, status: plan.approve ? "draft" : "scheduled" })
        .where(and(eq(P.id, slot.id), eq(P.status, "writing"))).returning();
      return { wrote: wrote ?? null, left: open.filter((d) => d.day > day).length };
    } catch (e) {
      await db.delete(P).where(and(eq(P.id, slot.id), eq(P.status, "writing")));
      throw e;
    }
  }
  return { wrote: null, left: 0 };
}

/**
 * Makes the AI picture of a planned post. It is a step of its own because it takes up to 40 seconds. A picture that
 * does not work out is tried once: the post then goes without, and says why.
 */
export async function drawDuePicture(client: Client, postId: string, userId: string | null): Promise<void> {
  const [p] = await db.update(P).set({ pictureDue: false }).where(and(eq(P.id, postId), eq(P.clientId, client.id), eq(P.pictureDue, true), inArray(P.status, ["draft", "scheduled"]))).returning();
  if (!p) return;
  try {
    const photo = await savePhoto({ clientId: client.id, userId, data: await drawPostPicture({ client, text: p.text, topic: p.topic, userId }), source: "ai", library: false });
    await db.update(P).set({ photoId: photo.id }).where(and(eq(P.id, p.id), isNull(P.photoId), inArray(P.status, ["draft", "scheduled"])));
  } catch (e) {
    await db.update(P).set({ error: `No picture: ${messageOf(e)}` }).where(and(eq(P.id, p.id), eq(P.error, ""), inArray(P.status, ["draft", "scheduled"])));
  }
}

/** Called every few minutes: posts that are due, then a few open days of the plans that are on. */
export async function calendarTick(deadline: number): Promise<void> {
  await postsTick(deadline);
  await dropLoosePhotos().catch((e) => console.error("[posts] photos", e));
  if (!(await aiEnabled())) return;
  const plans = await db.select({ plan: L, client: t.gmbClients }).from(L).innerJoin(t.gmbClients, eq(t.gmbClients.id, L.clientId))
    .where(and(eq(L.enabled, true), or(isNull(L.nextFillAt), lte(L.nextFillAt, sql`now()`)))).orderBy(sql`${L.nextFillAt} asc nulls first`).limit(10);
  for (const { plan, client } of plans) {
    let wrote = 0;
    try {
      for (let left = 1; left > 0 && wrote < 3;) {
        if (Date.now() > deadline - 15_000) break;
        const r = await fillNext(client, plan, client.createdBy);
        if (r.wrote) wrote++;
        left = r.left;
        if (!left) await db.update(L).set({ nextFillAt: sql`now() + interval '6 hours'`, lastError: "" }).where(eq(L.clientId, client.id));
      }
    } catch (e) {
      console.error("[posts] plan", client.id, messageOf(e));
      await db.update(L).set({ nextFillAt: sql`now() + interval '1 hour'`, lastError: messageOf(e) }).where(eq(L.clientId, client.id));
    }
    if (wrote && plan.approve) {
      // one reminder until the user has looked at the waiting posts
      const href = `/gmb/posts/${client.id}`, N = t.notifications;
      const told = client.createdBy ? await db.$count(N, and(eq(N.userId, client.createdBy), eq(N.href, href), isNull(N.readAt), sql`${N.createdAt} > now() - interval '3 days'`)) : 1;
      if (!told) await notify([client.createdBy], { kind: "review", title: `Posts are waiting for you: ${client.name}`, body: "The plan wrote new posts. They go out after you approve them.", href });
    }
  }
}

/** Called every few minutes, with a whole minute at best: one AI picture that a planned post still needs. */
export async function pictureTick(deadline: number): Promise<void> {
  if (Date.now() > deadline - 44_000 || !(await aiEnabled())) return;
  const [x] = await db.select({ id: P.id, client: t.gmbClients }).from(P).innerJoin(t.gmbClients, eq(t.gmbClients.id, P.clientId))
    .where(and(eq(P.pictureDue, true), inArray(P.status, ["draft", "scheduled"]))).orderBy(asc(P.scheduledAt)).limit(1);
  if (x) await drawDuePicture(x.client, x.id, x.client.createdBy);
}

/** Approves waiting or sent-back posts, so they go out at their time. */
export async function approvePosts(clientId: string, ids: string[] | "all", business: string): Promise<{ done: number; skipped: number }> {
  const rows = await db.select().from(P).where(and(eq(P.clientId, clientId), eq(P.status, "draft"), isNotNull(P.scheduledAt), sql`${P.scheduledAt} > now()`, ids === "all" ? and(eq(P.source, "plan"), isNull(P.returnedAt)) : undefined));
  const list = ids === "all" ? rows : rows.filter((r) => ids.includes(r.id));
  const tz = list.some((r) => r.happening) ? (await loadPlan(clientId))?.timezone ?? "UTC" : "UTC";
  let done = 0;
  for (const r of list) {
    if (!checkPost(r.text, business).ok || (r.happening && happeningProblems(r.happening, { at: r.scheduledAt!, tz, business }).length)) continue;
    const [x] = await db.update(P).set({ status: "scheduled", error: "", returnedAt: null, returnReason: "" }).where(and(eq(P.id, r.id), eq(P.status, "draft"), sql`${P.scheduledAt} > now()`)).returning({ id: P.id });
    if (x) done++;
  }
  return { done, skipped: (ids === "all" ? list.length : ids.length) - done };
}
