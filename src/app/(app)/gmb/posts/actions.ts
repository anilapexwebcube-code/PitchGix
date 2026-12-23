"use server";
// Posts calendar: everything the pages can do. Each action checks the tool, then that the user may open the business.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { isEmail } from "@/lib/import-map";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isUuid, type Viewer } from "@/lib/scope";
import { addBusiness } from "@/lib/gmb/add-business";
import { isZone } from "@/lib/gmb/asks/rules";
import { withProfile } from "@/lib/gmb/gbp";
import { deleteLocalPost, fetchDailyMetrics, listLocalPosts } from "@/lib/gmb/gbp-api";
import { approvalUrl, emailApproval, latestApproval, makeApproval } from "@/lib/gmb/posts/approval";
import { fromGooglePosts } from "@/lib/gmb/posts/google";
import { busiestDays, checkPost, cleanHappening, cleanTopics, dayIn, isMonth, happeningProblems, momentOf, planDays, sameHappening, webLink } from "@/lib/gmb/posts/rules";
import { copyGooglePhotos, ensurePlan, loadPost, photoOf, savePhoto, toJpeg } from "@/lib/gmb/posts/store";
import { CTAS, TOPICS_MAX, isCta, needsLink, type GooglePost, type PhotoItem, type Plan, type PostInput, type SaveMode } from "@/lib/gmb/posts/types";
import { approvePosts, drawDuePicture, fillNext, postsTick } from "@/lib/gmb/posts/work";
import { drawPostPicture, suggestTopics, writeCalendarPost } from "@/lib/gmb/posts/write";
import { loadClient, profileOf } from "@/lib/gmb/reviews/store";

type Out<T extends object = object> = Promise<({ ok: true } & T) | { ok: false; error: string }>;
const TOOL = "gmb_posts";
const P = t.gmbPosts, L = t.gmbPostPlans, F = t.gmbPhotos;

/** Our own messages are plain words; anything else (database, driver) is logged, not shown. */
function fail(e: unknown): { ok: false; error: string } {
  unstable_rethrow(e);
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check what you typed." };
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 400 && !/sql|relation|column|constraint|violates|ECONN|duplicate key|failed query/i.test(m)) return { ok: false, error: m };
  console.error("[posts]", e);
  return { ok: false, error: "That did not work. Try again." };
}
const refresh = () => revalidatePath("/gmb/posts", "layout");
async function limit(u: Viewer, what: string, max: number, windowMin: number, words: string) {
  if (!(await consumeRateLimit(`posts-${what}:${u.id}`, { max, windowMin, lockMin: Math.min(windowMin, 30) }))) throw new Error(words);
}
const aiLimit = (u: Viewer) => limit(u, "ai", 120, 60, "That is a lot of AI writing in an hour. Take a short break, then carry on.");
async function clientFor(id: string) {
  const u = await requireTool(TOOL);
  const c = await loadClient(u, id);
  if (!c) throw new Error("That business is not in your list any more. Reload the page.");
  return { u, c, plan: await ensurePlan(c.id) };
}
async function postFor(id: string) {
  const u = await requireTool(TOOL);
  const r = await loadPost(u, id);
  if (!r) throw new Error("That post was deleted. Reload the page.");
  return { u, ...r };
}
async function connected(clientId: string) {
  const p = await profileOf(clientId);
  if (!p) throw new Error("This business's Google profile is not connected.");
  return p;
}
const textOf = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, max).trim() : "");

/** Adds a business picked from Google's suggestions, or finds the one that is already in the user's list. */
export async function addBusinessAction(placeId: string, name: string, address: string): Out<{ id: string; already: boolean }> {
  try {
    const u = await requireTool(TOOL);
    await limit(u, "add", 30, 10, "That is a lot of businesses in a few minutes. Wait a little, then add more.");
    const r = await addBusiness(u, placeId, textOf(name, 200), textOf(address, 400));
    refresh();
    return { ok: true, ...r };
  } catch (e) { return fail(e); }
}

// ---------- one post ----------

const SOON_MS = 5 * 60_000;

/** Saves a post as a draft, for a day, or puts it on Google right away. */
export async function savePostAction(clientId: string, input: PostInput, mode: SaveMode): Out<{ message: string }> {
  try {
    const { u, c, plan } = await clientFor(clientId);
    const old = input.id ? (await postFor(input.id)).post : null;
    if (old && old.clientId !== c.id) throw new Error("That post was deleted. Reload the page.");
    if (old && !["draft", "scheduled", "due", "failed"].includes(old.status)) throw new Error("This post is already on Google, so it cannot be changed here.");
    const text = textOf(input.text, 4000), happening = cleanHappening(input.happening), cta = isCta(input.cta) && happening?.kind !== "offer" ? input.cta : "none";
    if (!text) throw new Error("Write the post first.");
    if (mode !== "draft") { const check = checkPost(text, c.name); if (!check.ok) throw new Error(check.blocking[0]); }
    const link = needsLink(cta) ? webLink(textOf(input.ctaUrl, 1500)) : "";
    if (needsLink(cta) && !link && (mode !== "draft" || textOf(input.ctaUrl, 1500))) throw new Error(`The “${CTAS.find((x) => x.key === cta)!.label}” button needs a full web address.`);
    const review = input.picture === "review", photo = !review && input.picture ? await photoOf(c.id, String(input.picture)) : null;
    if (review && !old?.image) throw new Error("The picture is gone. Pick another one.");
    if (!review && input.picture && !photo) throw new Error("That photo was deleted. Pick another one.");
    let at = input.day ? momentOf(textOf(input.day, 10), textOf(input.time, 5) || "10:00", plan.timezone) : null;
    if (input.day && !at) throw new Error("Pick a real day and time.");
    if (at && at.getTime() > Date.now() + 366 * 86_400_000) throw new Error("Pick a day within the next year.");
    if (mode === "schedule") {
      if (!at) throw new Error("Pick a day and a time.");
      if (at.getTime() < Date.now() + SOON_MS) throw new Error("Pick a time at least 5 minutes from now.");
    }
    if (mode === "now") { await connected(c.id); at = new Date(); }
    if (happening) {
      const [wrong] = mode === "draft" ? [] : happeningProblems(happening, { at: at!, tz: plan.timezone, business: c.name });
      if (wrong) throw new Error(wrong);
      happening.link = webLink(happening.link) ?? happening.link;
    }
    const image = review ? old!.image : null, photoId = photo?.id ?? null;
    const same = !!old && old.text === text && old.cta === cta && old.ctaUrl === (link ?? "") && old.photoId === photoId && !!old.image === !!image && sameHappening(old.happening, happening);
    const values = {
      text, topic: textOf(input.topic, 120), cta, ctaUrl: link ?? "", image, photoId, happening, pictureDue: false, scheduledAt: mode === "now" ? sql`now()` : at, status: mode === "draft" ? "draft" as const : "scheduled" as const, error: "",
      // the client approved these words: other words need a new look
      ...(same ? {} : { approvedAt: null }), ...(same && mode === "draft" ? {} : { returnedAt: null, returnReason: "" }),
    };
    let id = old?.id;
    if (old) {
      const done = await db.update(P).set(values).where(and(eq(P.id, old.id), inArray(P.status, ["draft", "scheduled", "due", "failed"]))).returning({ id: P.id });
      if (!done.length) throw new Error("This post is going up right now. Reload the page in a minute.");
    } else {
      await limit(u, "new", 120, 60, "That is a lot of posts in an hour. Take a short break, then carry on.");
      [{ id }] = await db.insert(P).values({ clientId: c.id, createdBy: u.id, source: "manual", ...values }).returning({ id: P.id });
    }
    await audit(u.id, mode === "now" ? "posts.publish" : mode === "schedule" ? "posts.schedule" : "posts.draft", { business: c.id });
    if (mode === "now") {
      const message = await putUp(id!);
      return { ok: true, message };
    }
    refresh();
    return { ok: true, message: mode === "draft" ? "Draft saved." : "The post is on the calendar." };
  } catch (e) { refresh(); return fail(e); }
}

/** Runs the poster for one post and says how it went. */
async function putUp(id: string): Promise<string> {
  await postsTick(Date.now() + 40_000, id);
  const { post } = await postFor(id);
  refresh();
  if (post.status === "failed") throw new Error(post.error || "Google did not take the post.");
  return post.status === "posted" ? "The post is on Google." : "The post is waiting to go up.";
}

/** Puts a saved post on Google now. */
export async function publishPostAction(id: string): Out<{ message: string }> {
  try {
    const { u, post, client } = await postFor(id);
    await connected(client.id);
    const check = checkPost(post.text, client.name);
    if (!check.ok) throw new Error(check.blocking[0]);
    if (post.happening) { const [wrong] = happeningProblems(post.happening, { at: new Date(), tz: (await ensurePlan(client.id)).timezone, business: client.name }); if (wrong) throw new Error(wrong); }
    const [x] = await db.update(P).set({ status: "scheduled", scheduledAt: sql`now()`, error: "", returnedAt: null, returnReason: "" }).where(and(eq(P.id, post.id), inArray(P.status, ["draft", "scheduled", "due", "failed"]))).returning({ id: P.id });
    if (!x) throw new Error("This post is already going up.");
    await audit(u.id, "posts.publish", { business: client.id });
    return { ok: true, message: await putUp(post.id) };
  } catch (e) { return fail(e); }
}

/** The user put the post on Google by hand. */
export async function postedByHandAction(id: string): Out {
  try {
    const { post } = await postFor(id);
    await db.update(P).set({ status: "posted", postedAt: new Date(), error: "" }).where(and(eq(P.id, post.id), inArray(P.status, ["due", "failed", "scheduled", "draft"])));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Takes a post off the calendar. A day of the plan stays empty, so the plan does not write it again. */
export async function deletePostAction(id: string): Out {
  try {
    const { u, post, client } = await postFor(id);
    if (post.status === "posting" || post.status === "writing") throw new Error("This post is being worked on right now. Wait a minute.");
    const [gone] = await db.delete(P).where(and(eq(P.id, post.id), eq(P.status, post.status))).returning({ day: P.planDay });
    if (gone?.day && gone.day > dayIn(new Date(), "UTC")) await setDay(client.id, gone.day, true);
    await audit(u.id, "posts.delete", { business: client.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function approvePostsAction(clientId: string, ids: string[] | "all"): Out<{ done: number; skipped: number }> {
  try {
    const { u, c } = await clientFor(clientId);
    const r = await approvePosts(c.id, ids === "all" ? "all" : (Array.isArray(ids) ? ids : []).filter(isUuid).slice(0, 200), c.name);
    if (!r.done) throw new Error("Nothing was approved. The day may have passed, or a post still needs a change: open it and look.");
    await audit(u.id, "posts.approve", { business: c.id, count: r.done });
    refresh();
    return { ok: true, ...r };
  } catch (e) { return fail(e); }
}

export async function writePostAction(clientId: string, o: { topic: string; url: string; day: string; happening?: unknown }): Out<{ text: string; topic: string }> {
  try {
    const { u, c } = await clientFor(clientId);
    await aiLimit(u);
    const recent = await db.select({ text: P.text }).from(P).where(and(eq(P.clientId, c.id), ne(P.status, "writing"))).orderBy(sql`${P.createdAt} desc`).limit(12);
    return { ok: true, ...(await writeCalendarPost({ client: c, topic: textOf(o?.topic, 200), url: webLink(textOf(o?.url, 1500)) ?? "", day: textOf(o?.day, 10), recent: recent.map((r) => r.text), userId: u.id, happening: cleanHappening(o?.happening) })) };
  } catch (e) { return fail(e); }
}

// ---------- pictures ----------

export async function uploadPhotoAction(clientId: string, form: FormData): Out<{ photo: PhotoItem }> {
  try {
    const { u, c } = await clientFor(clientId);
    await limit(u, "photo", 150, 60, "That is a lot of photos in an hour. Take a short break, then add more.");
    const file = form.get("photo");
    if (!(file instanceof File) || !file.size) throw new Error("Pick a photo first.");
    if (file.size > 5_000_000) throw new Error("This photo is too large. Pick one under 5 MB.");
    const photo = await savePhoto({ clientId: c.id, userId: u.id, data: await toJpeg(Buffer.from(await file.arrayBuffer())), source: "upload", library: form.get("library") === "1" });
    if (photo.library) refresh();
    return { ok: true, photo };
  } catch (e) { return fail(e); }
}

export async function drawPictureAction(clientId: string, o: { text: string; topic: string }): Out<{ photo: PhotoItem }> {
  try {
    const { u, c } = await clientFor(clientId);
    const text = textOf(o?.text, 1500), topic = textOf(o?.topic, 200);
    if (text.length + topic.length < 5) throw new Error("Write the post or a topic first, so the picture fits it.");
    await aiLimit(u);
    const photo = await savePhoto({ clientId: c.id, userId: u.id, data: await drawPostPicture({ client: c, text, topic, userId: u.id }), source: "ai", library: false });
    await audit(u.id, "posts.picture", { business: c.id });
    return { ok: true, photo };
  } catch (e) { return fail(e); }
}

/** Takes a photo out of the business's own photos. Posts that use it keep it. */
export async function deletePhotoAction(clientId: string, id: string): Out {
  try {
    const { c } = await clientFor(clientId);
    if (isUuid(id)) await db.update(F).set({ library: false }).where(and(eq(F.id, id), eq(F.clientId, c.id)));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function copyGooglePhotosAction(clientId: string): Out<{ added: number; left: number }> {
  try {
    const { u, c } = await clientFor(clientId);
    const p = await connected(c.id);
    await limit(u, "gphotos", 20, 60, "Wait a little before you copy photos again.");
    const r = await copyGooglePhotos(p, c.id, u.id, Date.now() + 40_000);
    refresh();
    return { ok: true, ...r };
  } catch (e) { return fail(e); }
}

// ---------- auto posting ----------

const PlanForm = z.object({
  timezone: z.string().refine(isZone, "Pick a time zone from the list."),
  days: z.array(z.number().int().min(1).max(7)).min(1, "Pick at least one day.").max(7),
  monthly: z.boolean(), hour: z.number().int().min(0).max(23),
  topics: z.array(z.object({ text: z.string().max(400), share: z.number().min(0).max(1000), url: z.string().max(1500) })).max(TOPICS_MAX, `A plan holds up to ${TOPICS_MAX} topics.`),
  imageMode: z.enum(["none", "ai", "own"]), cta: z.enum(["none", "learn_more", "call"]), approve: z.boolean(),
});

/** Saves the plan. The first time also switches it on. */
export async function savePlanAction(clientId: string, input: Omit<Plan, "enabled">): Out<{ on: boolean }> {
  try {
    const { u, c, plan } = await clientFor(clientId);
    const v = PlanForm.parse(input);
    if (v.monthly) v.days = [Math.min(...v.days)];
    if (v.cta === "learn_more" && !webLink(c.website) && !v.topics.some((x) => x.url)) throw new Error("This business has no website saved, so a “Learn more” button has nowhere to go. Give the topics links, or pick another button.");
    if (v.imageMode === "own" && !(await db.$count(F, and(eq(F.clientId, c.id), eq(F.library, true))))) throw new Error("Add at least one photo first, or pick another choice for pictures.");
    await db.update(L).set({ ...v, topics: cleanTopics(v.topics), days: [...new Set(v.days)].sort(), saved: true, enabled: plan.saved ? plan.enabled : true, nextFillAt: null, lastError: "" }).where(eq(L.clientId, c.id));
    await audit(u.id, "posts.plan", { business: c.id });
    refresh();
    return { ok: true, on: plan.saved ? plan.enabled : true };
  } catch (e) { return fail(e); }
}

export async function saveZoneAction(clientId: string, timezone: string): Out {
  try {
    const { c } = await clientFor(clientId);
    if (typeof timezone !== "string" || !isZone(timezone)) throw new Error("Pick a time zone from the list.");
    await db.update(L).set({ timezone, nextFillAt: null }).where(eq(L.clientId, c.id));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function switchPlanAction(clientId: string, on: boolean): Out {
  try {
    const { u, c, plan } = await clientFor(clientId);
    if (on && !plan.saved) throw new Error("Set the plan up first.");
    await db.update(L).set({ enabled: !!on, nextFillAt: null, lastError: "" }).where(eq(L.clientId, c.id));
    await audit(u.id, "posts.plan_switch", { business: c.id, on: !!on });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

async function setDay(clientId: string, day: string, out: boolean) {
  // old days are dropped on the way, so the list stays short
  await db.update(L).set({
    skipped: sql`(select coalesce(jsonb_agg(distinct d), '[]'::jsonb) from jsonb_array_elements_text(${L.skipped} || ${out ? sql`jsonb_build_array(${day}::text)` : sql`'[]'::jsonb`}) d where d >= to_char(now() - interval '2 days', 'YYYY-MM-DD') ${out ? sql`` : sql`and d <> ${day}`})`,
    ...(out ? {} : { nextFillAt: null }),
  }).where(eq(L.clientId, clientId));
}

/** Takes an open day out of the plan, or puts it back. */
export async function planDayAction(clientId: string, day: string, out: boolean): Out {
  try {
    const { c, plan } = await clientFor(clientId);
    if (!planDays(plan).includes(String(day))) throw new Error("That day is not in the plan any more. Reload the page.");
    await setDay(c.id, day, !!out);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Writes the next open day of the plan. The page calls it until nothing is left, and shows how far it is. */
export async function fillNextAction(clientId: string, first: boolean): Out<{ left: number; wrote: boolean; picture: string }> {
  try {
    const { u, c, plan } = await clientFor(clientId);
    if (!plan.saved) throw new Error("Set the plan up first.");
    await limit(u, "fill", 200, 720, "That is a lot of planned posts for one day. The plan writes the rest on its own.");
    if (first) await audit(u.id, "posts.fill", { business: c.id });
    const r = await fillNext(c, plan, u.id);
    refresh();
    return { ok: true, left: r.left, wrote: !!r.wrote, picture: r.wrote?.pictureDue ? r.wrote.id : "" };
  } catch (e) { return fail(e); }
}
export async function planPictureAction(clientId: string, postId: string): Out {
  try {
    const { u, c } = await clientFor(clientId);
    if (isUuid(postId)) await drawDuePicture(c, postId, u.id);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function suggestTopicsAction(clientId: string, have: string[]): Out<{ topics: string[]; from: string[] }> {
  try {
    const { u, c } = await clientFor(clientId);
    await aiLimit(u);
    return { ok: true, ...(await suggestTopics(c, (Array.isArray(have) ? have : []).map((x) => textOf(x, 120)).slice(0, TOPICS_MAX), u.id)) };
  } catch (e) { return fail(e); }
}

/** The weekdays with the most calls, website clicks and direction requests in the last 90 days (views when there are none). */
export async function busyDaysAction(clientId: string, want: number): Out<{ days: number[]; by: "actions" | "views" }> {
  try {
    const { c } = await clientFor(clientId);
    const p = await connected(c.id), day = 86_400_000, end = new Date(Date.now() - 4 * day);
    const rows = await withProfile(p, (token) => fetchDailyMetrics(token, p.location, new Date(end.getTime() - 89 * day), end));
    const n = Math.min(7, Math.max(1, Math.floor(Number(want)) || 2)), acts = rows.filter((r) => !r.metric.startsWith("BUSINESS_IMPRESSIONS_") && r.value > 0);
    const list = busiestDays((acts.length ? acts : rows).map((r) => ({ date: r.date, n: r.value })), n);
    if (!list.length) throw new Error("Google has no numbers for this profile yet.");
    return { ok: true, days: list.map((x) => x.day).sort(), by: acts.length ? "actions" : "views" };
  } catch (e) { return fail(e); }
}

// ---------- posts on Google ----------

export async function googlePostsAction(clientId: string): Out<{ posts: GooglePost[] }> {
  try {
    const { c } = await clientFor(clientId);
    const p = await connected(c.id);
    return { ok: true, posts: fromGooglePosts(await withProfile(p, listLocalPosts)) };
  } catch (e) { return fail(e); }
}

export async function deleteGooglePostAction(clientId: string, name: string): Out {
  try {
    const { u, c } = await clientFor(clientId);
    const p = await connected(c.id);
    await withProfile(p, (token, parent) => deleteLocalPost(token, parent, String(name)));
    await db.delete(P).where(and(eq(P.clientId, c.id), eq(P.googleName, String(name)), eq(P.status, "posted")));
    await audit(u.id, "posts.google_delete", { business: c.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- client approval ----------

/** Makes the month's link and emails it when an address is given. */
export async function makeApprovalAction(clientId: string, o: { month: string; email: string; note: string; mailboxId: string }): Out<{ url: string; message: string }> {
  try {
    const { u, c } = await clientFor(clientId);
    if (!isMonth(o?.month)) throw new Error("Pick a month.");
    const email = textOf(o.email, 254).toLowerCase(), note = textOf(o.note, 1000);
    if (email && !isEmail(email)) throw new Error("Check the client's email address.");
    if (email && !isUuid(o.mailboxId)) throw new Error("Pick the mailbox the email goes out from, or leave the address empty and copy the link.");
    await limit(u, "approval", 30, 60, "That is a lot of links in an hour. Wait a little.");
    const a = await makeApproval(c, u.id, { month: o.month, email, note });
    await audit(u.id, "posts.approval", { business: c.id });
    let message = "The link is ready to copy.";
    if (email) {
      try { await emailApproval(a, c, o.mailboxId); message = `The link was emailed to ${email}.`; } catch (e) { message = `The link is ready, but the email did not go out: ${e instanceof Error ? e.message.slice(0, 200) : "try again"}`; }
    }
    refresh();
    return { ok: true, url: approvalUrl(a.token), message };
  } catch (e) { return fail(e); }
}

export async function endApprovalAction(clientId: string, id: string): Out {
  try {
    const { c } = await clientFor(clientId);
    const a = isUuid(id) ? await latestApproval(c.id, id) : null;
    if (a) await db.update(t.gmbPostApprovals).set({ offAt: new Date() }).where(and(eq(t.gmbPostApprovals.id, a.id), isNull(t.gmbPostApprovals.offAt)));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
