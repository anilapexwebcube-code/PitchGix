import "server-only";
// The page a client opens to approve one month of posts: the link, the email with it, and the client's answers.
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { randomToken } from "@/lib/crypto";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { notify } from "@/lib/notify";
import { fromNameFor } from "@/lib/report-brand/store";
import { getSettings } from "@/lib/settings";
import type { Client } from "../reviews/store";
import { monthSpan, showMonth } from "./rules";
import { ensurePlan, loadPlan, picturePath, siteUrl, type PostRow } from "./store";
import { APPROVAL_DAYS, REASON_CHARS, type ApprovalItem, type ApprovalPost } from "./types";

const A = t.gmbPostApprovals, P = t.gmbPosts;
export type Approval = typeof A.$inferSelect;
export const approvalUrl = (token: string) => siteUrl(`/r/posts/${token}`);
const live = and(isNull(A.offAt), gt(A.expiresAt, sql`now()`));

/** The month's posts a client answers for: planned ones that still can go out, and those already answered. */
async function monthPosts(clientId: string, month: string, tz: string) {
  const [from, to] = monthSpan(month, tz);
  return db.select({ post: P, photo: { token: t.gmbPhotos.token } }).from(P).leftJoin(t.gmbPhotos, eq(t.gmbPhotos.id, P.photoId))
    .where(and(eq(P.clientId, clientId), ne(P.status, "writing"), isNotNull(P.scheduledAt), sql`${P.scheduledAt} >= ${from}`, lt(P.scheduledAt, to),
      or(and(inArray(P.status, ["draft", "scheduled"]), gt(P.scheduledAt, sql`now()`)), isNotNull(P.approvedAt), isNotNull(P.returnedAt)))).orderBy(asc(P.scheduledAt)).limit(100);
}
const stateOf = (p: PostRow): ApprovalPost["state"] => (p.returnedAt ? "returned" : p.approvedAt ? "approved" : "waiting");
const lockedOf = (p: PostRow) => !["draft", "scheduled"].includes(p.status) || !p.scheduledAt || p.scheduledAt.getTime() <= Date.now();

export async function listApprovals(clientId: string, tz: string): Promise<ApprovalItem[]> {
  const rows = await db.select().from(A).where(and(eq(A.clientId, clientId), live)).orderBy(asc(A.month));
  return Promise.all(rows.map(async (a) => {
    const posts = await monthPosts(clientId, a.month, tz);
    return {
      id: a.id, month: a.month, url: approvalUrl(a.token), email: a.email, note: a.note, openedAt: a.openedAt?.toISOString() ?? null, expiresAt: a.expiresAt.toISOString(), emailedAt: a.emailedAt?.toISOString() ?? null,
      total: posts.length, approved: posts.filter((x) => stateOf(x.post) === "approved").length, returned: posts.filter((x) => stateOf(x.post) === "returned").length,
    };
  }));
}

/** Makes the month's link; the one before it stops working. */
export async function makeApproval(c: Client, userId: string, o: { month: string; email: string; note: string }): Promise<Approval> {
  const plan = await ensurePlan(c.id);
  if (!(await monthPosts(c.id, o.month, plan.timezone)).length) throw new Error(`There are no planned posts in ${showMonth(o.month)} yet. Plan some first.`);
  return db.transaction(async (tx) => {
    await tx.update(A).set({ offAt: new Date() }).where(and(eq(A.clientId, c.id), eq(A.month, o.month), isNull(A.offAt)));
    const [a] = await tx.insert(A).values({ clientId: c.id, createdBy: userId, token: randomToken(24), month: o.month, email: o.email, note: o.note, expiresAt: new Date(Date.now() + APPROVAL_DAYS * 86_400_000) }).returning();
    return a;
  });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Emails the link from one of the business owner's own mailboxes. */
export async function emailApproval(a: Approval, c: Client, mailboxId: string): Promise<void> {
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, mailboxId), eq(t.mailboxes.ownerId, c.createdBy ?? ""))).limit(1);
  if (!mb) throw new Error("Pick a mailbox to send from.");
  if (mb.status === "error") throw new Error("That mailbox needs fixing first. Open Mailboxes, or pick another one.");
  const company = (await getSettings()).companyName.trim(), from = await fromNameFor(c.createdBy!, mb.id, mb.fromName || company || mb.email), month = showMonth(a.month), url = approvalUrl(a.token);
  const until = a.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const lines = [`The Google posts for ${c.name} in ${month} are ready for you to look at. Approve each one, or send it back with a short reason.`, `No sign-in is needed. The link works until ${until}.`];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">
${a.note ? `<p style="white-space:pre-line">${esc(a.note)}</p>` : ""}<p>${esc(lines[0])}</p>
<p><a href="${esc(url)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Look at the posts</a></p>
<p style="color:#475569;font-size:13px">${esc(lines[1])}</p>
<p style="color:#94a3b8;font-size:12px">If the button does not work, paste this into your browser: ${esc(url)}</p></div>`;
  const text = [...(a.note ? [a.note, ""] : []), lines[0], "", url, "", lines[1], "", from].join("\n");
  await sendMail(mb, { from: { name: from, email: mb.email }, to: { email: a.email }, replyTo: mb.replyTo, subject: `Posts to approve for ${c.name}: ${month}`, html, text, messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {} });
  await db.update(A).set({ emailedAt: new Date() }).where(eq(A.id, a.id));
}

// ---------- the client's side ----------

export type ApprovalView = { approval: Approval; client: Client; agency: string; timezone: string; posts: ApprovalPost[] };

/** The page behind a link: "gone" when it has ended, null when there never was one. */
export async function readApproval(token: string): Promise<ApprovalView | "gone" | null> {
  if (!/^[\w-]{30,40}$/.test(token)) return null;
  const [r] = await db.select({ approval: A, client: t.gmbClients }).from(A).innerJoin(t.gmbClients, eq(t.gmbClients.id, A.clientId)).where(eq(A.token, token)).limit(1);
  if (!r) return null;
  if (r.approval.offAt || r.approval.expiresAt.getTime() < Date.now()) return "gone";
  const timezone = (await loadPlan(r.client.id))?.timezone ?? "UTC", rows = await monthPosts(r.client.id, r.approval.month, timezone);
  return {
    ...r, timezone, agency: (await getSettings()).companyName.trim(),
    posts: rows.map(({ post: p, photo }) => ({ id: p.id, text: p.text, at: p.scheduledAt!.toISOString(), cta: p.cta, ctaUrl: p.ctaUrl, picture: picturePath(p, photo), state: stateOf(p), reason: p.returnReason, locked: lockedOf(p), happening: p.happening })),
  };
}
export async function markOpened(a: Approval): Promise<void> {
  if (!a.openedAt) await db.update(A).set({ openedAt: new Date() }).where(and(eq(A.id, a.id), isNull(A.openedAt)));
}

/** One answer. Approved: the post is planned. Sent back: it becomes a draft again and does not go out. */
export async function answerPosts(v: ApprovalView, ids: string[], yes: boolean, reason: string): Promise<number> {
  const mine = v.posts.filter((p) => ids.includes(p.id) && !p.locked).map((p) => p.id);
  if (!mine.length) return 0;
  const now = new Date(), why = reason.trim().slice(0, REASON_CHARS);
  const done = await db.update(P).set(yes ? { status: "scheduled", approvedAt: now, returnedAt: null, returnReason: "", error: "" } : { status: "draft", returnedAt: now, returnReason: why, approvedAt: null })
    .where(and(inArray(P.id, mine), eq(P.clientId, v.client.id), inArray(P.status, ["draft", "scheduled"]), gt(P.scheduledAt, sql`now()`))).returning({ id: P.id });
  const href = `/gmb/posts/${v.client.id}`, to = [v.approval.createdBy ?? v.client.createdBy];
  if (!yes && done.length) await notify(to, { kind: "review", title: `A post came back: ${v.client.name}`, body: why, href });
  const after = await readApproval(v.approval.token);
  if (after && after !== "gone" && after.posts.length && after.posts.every((p) => p.state !== "waiting")) {
    const [first] = await db.update(A).set({ finishedAt: now }).where(and(eq(A.id, v.approval.id), isNull(A.finishedAt))).returning({ id: A.id });
    const back = after.posts.filter((p) => p.state === "returned").length;
    if (first) await notify(to, { kind: "review", title: `${v.client.name} has answered every post`, body: `${showMonth(v.approval.month)}: ${after.posts.length - back} approved, ${back} sent back.`, href });
  }
  return done.length;
}
export const latestApproval = async (clientId: string, id: string) => (await db.select().from(A).where(and(eq(A.id, id), eq(A.clientId, clientId), live)).orderBy(desc(A.createdAt)).limit(1))[0] ?? null;
