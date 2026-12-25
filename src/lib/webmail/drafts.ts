import "server-only";
// Drafts on the server: saved while the user types, sent now, a few seconds later (so Send can be undone) or at a time
// they pick. The engine sends what is due, so a planned email goes out with the browser closed.
import { and, asc, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { checkComposed, sendComposed, type ComposeResult } from "../compose";
import { notify } from "../notify";
import { recordReplyUses } from "../reply-desk";
import { isUuid } from "../scope";
import { htmlToText } from "../template";
import { draftFiles, inlineIds } from "./files";
import { mailReady, needMail } from "./ready";
import { findSource } from "./source";
import { NEW_OPTIONS, type Draft } from "./shared";

const d = t.mailDrafts;
type Row = typeof d.$inferSelect;
export type DraftInput = Omit<Draft, "files" | "error">;

const toDraft = async (r: Row): Promise<Draft> => ({
  id: r.id, mailboxId: r.mailboxId ?? "", to: r.to, cc: r.cc, bcc: r.bcc, subject: r.subject, html: r.html, options: { ...NEW_OPTIONS, ...r.options },
  files: await draftFiles(r.id), ...(r.error ? { error: r.error } : {}),
});
const mine = (userId: string, id: string) => and(eq(d.id, id), eq(d.ownerId, userId));

/** Only a mailbox of the user's own is kept with the draft. */
async function ownMailbox(userId: string, id: string) {
  if (!isUuid(id)) return null;
  const mb = await db.query.mailboxes.findFirst({ columns: { id: true }, where: and(eq(t.mailboxes.id, id), eq(t.mailboxes.ownerId, userId)) });
  return mb?.id ?? null;
}

export async function saveDraft(userId: string, o: DraftInput): Promise<void> {
  await needMail();
  if (!isUuid(o.id)) throw new Error("This draft could not be read.");
  const values = { mailboxId: await ownMailbox(userId, o.mailboxId), to: o.to, cc: o.cc, bcc: o.bcc, subject: o.subject, html: o.html, options: o.options, error: null, updatedAt: new Date() };
  if (await db.query.messages.findFirst({ columns: { id: true }, where: eq(t.messages.id, o.id) })) throw new Error("This email was already sent.");
  const r = await db.insert(d).values({ id: o.id, ownerId: userId, ...values })
    .onConflictDoUpdate({ target: d.id, set: values, setWhere: and(eq(d.ownerId, userId), eq(d.status, "draft")) }).returning({ id: d.id });
  if (!r.length) throw new Error("This email is already waiting to go out.");
}

export async function openDraft(userId: string, id: string): Promise<Draft | null> {
  if (!isUuid(id) || !(await mailReady())) return null;
  // opening a planned email stops it: it goes out only when the user plans it again
  const [r] = await db.update(d).set({ status: "draft", sendAt: null, planned: false }).where(and(mine(userId, id), inArray(d.status, ["draft", "scheduled"]))).returning();
  return r ? toDraft(r) : null;
}

export async function deleteDrafts(userId: string, ids: string[]): Promise<number> {
  await needMail();
  const ok = ids.filter(isUuid).slice(0, 200);
  if (!ok.length) return 0;
  return (await db.delete(d).where(and(inArray(d.id, ok), eq(d.ownerId, userId), inArray(d.status, ["draft", "scheduled"]))).returning({ id: d.id })).length;
}

/** Puts a saved draft in line. Everything is checked now, so a mistake shows while the window is still open. */
export async function queueDraft(userId: string, id: string, sendAt: Date, planned: boolean): Promise<void> {
  await needMail();
  const r = isUuid(id) ? await db.query.mailDrafts.findFirst({ where: mine(userId, id) }) : undefined;
  if (!r) throw new Error("This draft is no longer here.");
  const until = sendAt.getTime() - Date.now();
  if (!Number.isFinite(until) || (planned && until < 60_000)) throw new Error("Pick a time that is still to come.");
  if (until > 366 * 86_400_000) throw new Error("Pick a time within a year.");
  await checkComposed(userId, { ...r, mailboxId: r.mailboxId ?? "" }, planned && until > 3_600_000);
  if (r.options.mode !== "new" && !(await findSource(userId, r.options.source))) throw new Error("The email you answer or forward is no longer here. Write a new email instead.");
  const u = await db.update(d).set({ status: "scheduled", sendAt, planned, error: null }).where(and(mine(userId, id), eq(d.status, "draft"))).returning({ id: d.id });
  if (!u.length) throw new Error("This email is already waiting to go out.");
}

/** Sends one waiting email. Only one caller gets it: the browser after the undo time, or the engine. */
export async function sendQueued(userId: string, id: string): Promise<ComposeResult | null> {
  if (!isUuid(id) || !(await mailReady())) return null;
  const [r] = await db.update(d).set({ status: "sending", updatedAt: new Date() }).where(and(mine(userId, id), eq(d.status, "scheduled"))).returning();
  if (!r) return null;
  let sent: ComposeResult;
  try {
    sent = await sendComposed(userId, { ...r, mailboxId: r.mailboxId ?? "" });
  } catch (e) {
    const why = ((e as Error).message || "The email did not go out.").slice(0, 500);
    await db.update(d).set({ status: "draft", sendAt: null, planned: false, error: why }).where(eq(d.id, r.id));
    throw new Error(why);
  }
  // sent: a problem from here on must not make it look unsent
  try {
    await db.delete(d).where(eq(d.id, r.id));
    if (!sent.again) await db.insert(t.auditLog).values({ userId, action: "inbox.compose", details: { contactId: sent.contactId, from: sent.from, copies: sent.copies, ...(r.planned ? { planned: true } : {}) } }); // not audit(): the worker cannot load auth.ts
    if (r.options.used?.length) await recordReplyUses(userId, sent.contactId, r.options.used.join(","));
  } catch (e) { console.error("[drafts] sent, but could not be tidied up", r.id, e); }
  return sent;
}

/** Called by the engine: planned emails that are due, and emails whose browser was closed before the undo time ended. */
export async function sendDueDrafts(log: (m: string) => void, deadline: number): Promise<number> {
  if (!(await mailReady())) return 0;
  // the server stopped in the middle of sending: it may have gone out, so it is never sent again by itself
  await db.update(d).set({ status: "draft", sendAt: null, error: "Sending was interrupted. Look in the Sent folder of your mailbox before you send it again." })
    .where(and(eq(d.status, "sending"), lt(d.updatedAt, sql`now() - interval '15 minutes'`)));
  const due = await db.select({ id: d.id, ownerId: d.ownerId, to: d.to, subject: d.subject }).from(d)
    .where(and(eq(d.status, "scheduled"), lte(d.sendAt, sql`now()`))).orderBy(asc(d.sendAt)).limit(20);
  let n = 0;
  for (const x of due) {
    if (Date.now() > deadline) break;
    try {
      if (await sendQueued(x.ownerId, x.id)) { n++; log(`[drafts] sent "${x.subject}"`); }
    } catch (e) {
      log(`[drafts] could not send ${x.id}: ${(e as Error).message}`);
      await notify([x.ownerId], { kind: "mail", title: `Your email to ${x.to.slice(0, 80)} did not go out`, body: (e as Error).message, href: "/inbox?in=drafts" }).catch((err) => console.error("[drafts] notification failed", err));
    }
  }
  return n;
}

export type DraftRow = { id: string; to: string; subject: string; snippet: string; at: Date; sendAt: Date | null; error: string | null; files: number };

export async function listDrafts(userId: string, scheduled: boolean, q: string, page: number, size: number): Promise<{ rows: DraftRow[]; total: number }> {
  if (!(await mailReady())) return { rows: [], total: 0 };
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(eq(d.ownerId, userId), scheduled ? sql`${d.status} IN ('scheduled', 'sending')` : eq(d.status, "draft"), q ? sql`(${d.to} ILIKE ${like} OR ${d.subject} ILIKE ${like} OR ${d.html} ILIKE ${like})` : undefined);
  const [rows, [{ n }]] = await Promise.all([
    db.select({ id: d.id, to: d.to, subject: d.subject, html: d.html, at: d.updatedAt, sendAt: d.sendAt, error: d.error, files: sql<number>`(SELECT count(*)::int FROM mail_files WHERE draft_id = ${d.id} AND NOT inline)` })
      .from(d).where(where).orderBy(scheduled ? asc(d.sendAt) : desc(d.updatedAt)).limit(size).offset((page - 1) * size),
    db.select({ n: sql<number>`count(*)::int` }).from(d).where(where),
  ]);
  return { total: n, rows: rows.map(({ html, ...r }) => ({ ...r, snippet: htmlToText(html).replace(/\s+/g, " ").slice(0, 200) || (inlineIds(html).size ? "(picture)" : "") })) };
}
