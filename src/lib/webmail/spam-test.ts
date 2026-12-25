import "server-only";
// Spam test: nobody can look into the recipient's spam folder, so the same email goes to the user's own other mailboxes
// first, and PitchGix looks up which folder each of them put it in.
import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, ne, or, isNotNull, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { sendMail, whereIs } from "../mail";
import { newMessageId } from "../mail/compose";
import { sentToday } from "../engine/send";
import { effectiveDailyLimit } from "../schedule";
import { isUuid } from "../scope";
import { htmlToText, render, BUILTIN_VARIABLES, variableValues } from "../template";
import { mailReady, needMail } from "./ready";

const s = t.spamTests;
export type SpamTest = typeof s.$inferSelect;
/** Mail that is not there after this long is counted as not arrived. */
const GIVE_UP_MS = 20 * 60_000, MOST = 8;

/** The user's own mailboxes that can receive a copy. */
const seeds = (userId: string, notId: string) => db.select().from(t.mailboxes)
  .where(and(eq(t.mailboxes.ownerId, userId), ne(t.mailboxes.id, notId), eq(t.mailboxes.status, "active"), or(ne(t.mailboxes.provider, "smtp"), isNotNull(t.mailboxes.imapHost))))
  .orderBy(sql`CASE provider WHEN 'gmail' THEN 0 WHEN 'microsoft' THEN 1 ELSE 2 END`, asc(t.mailboxes.email)).limit(MOST);

export async function startSpamTest(userId: string, o: { mailboxId: string; subject: string; html: string }): Promise<SpamTest> {
  await needMail();
  const mb = isUuid(o.mailboxId) ? await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, o.mailboxId), eq(t.mailboxes.ownerId, userId)) }) : undefined;
  if (!mb) throw new Error("Choose one of your own mailboxes to send from.");
  if (mb.status !== "active") throw new Error(`${mb.email} is not working. Fix it on the Mailboxes page first.`);
  if (!htmlToText(o.html).trim() || !o.subject.trim()) throw new Error("Write a subject and a message first: the test sends exactly that.");
  const to = await seeds(userId, mb.id);
  if (!to.length) throw new Error("Connect a second mailbox of your own first, best a Gmail one. The test sends the email there and looks where it lands.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s).where(and(eq(s.ownerId, userId), sql`${s.createdAt} > now() - interval '1 day'`));
  if (n >= 20) throw new Error("20 spam tests a day is the limit. Try again tomorrow.");
  if ((await sentToday(mb)) + to.length > effectiveDailyLimit(mb)) throw new Error(`${mb.email} has not enough emails left today for a test to ${to.length} mailboxes.`);
  const sender = variableValues({ email: "" }, { name: mb.fromName, email: mb.email });
  const values = { ...Object.fromEntries(BUILTIN_VARIABLES.map((v) => [v.key, v.sample])), sender_name: sender.sender_name, sender_first_name: sender.sender_first_name, sender_email: sender.sender_email };
  const results: SpamTest["results"] = [];
  let why = "";
  for (const box of to) {
    const id = crypto.randomUUID(), subject = render(o.subject, values, { seed: id, html: false }).text.trim();
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${render(o.html, values, { seed: id, html: true }).text}${mb.signatureHtml ? `<div>${mb.signatureHtml}</div>` : ""}</div>`;
    try {
      const r = await sendMail(mb, { from: { name: mb.fromName, email: mb.email }, to: { email: box.email }, replyTo: mb.replyTo, subject, html, text: htmlToText(html), messageId: newMessageId(id, mb.email), headers: {} });
      results.push({ mailboxId: box.id, email: box.email, id: r.messageIdHeader, place: "waiting" });
    } catch (e) { why = (e as Error).message; }
  }
  if (!results.length) throw new Error(`The test did not go out: ${why.slice(0, 200)}`);
  const [row] = await db.insert(s).values({ ownerId: userId, mailboxId: mb.id, subject: o.subject.slice(0, 300), results }).returning();
  return row;
}

async function look(test: SpamTest): Promise<SpamTest> {
  const open = test.results.filter((r) => r.place === "waiting");
  if (!open.length) return test;
  const boxes = await db.select().from(t.mailboxes).where(and(inArray(t.mailboxes.id, open.map((r) => r.mailboxId)), eq(t.mailboxes.ownerId, test.ownerId)));
  const late = Date.now() - test.createdAt.getTime() > GIVE_UP_MS;
  const results = await Promise.all(test.results.map(async (r) => {
    const mb = r.place === "waiting" ? boxes.find((x) => x.id === r.mailboxId) : undefined;
    if (r.place !== "waiting") return r;
    const place = mb ? await whereIs(mb, r.id).catch((e) => { console.error("[spam test]", mb.email, e); return null; }) : null;
    return { ...r, place: place ?? (late || !mb ? "missing" as const : "waiting" as const) };
  }));
  await db.update(s).set({ results }).where(eq(s.id, test.id));
  return { ...test, results };
}

/** One test, with the folders looked up again while some are open. */
export async function spamTest(userId: string, id: string): Promise<SpamTest | null> {
  const row = isUuid(id) && (await mailReady()) ? await db.query.spamTests.findFirst({ where: and(eq(s.id, id), eq(s.ownerId, userId)) }) : undefined;
  return row ? look(row) : null;
}
export async function spamTests(userId: string, limit = 10): Promise<SpamTest[]> {
  return (await mailReady()) ? db.select().from(s).where(eq(s.ownerId, userId)).orderBy(desc(s.createdAt)).limit(limit) : [];
}
/** The engine: tests whose page was closed. */
export async function checkSpamTests(): Promise<void> {
  if (!(await mailReady())) return;
  const open = await db.select().from(s).where(and(sql`${s.createdAt} > now() - interval '1 day'`, sql`${s.results} @> '[{"place":"waiting"}]'::jsonb`)).orderBy(asc(s.createdAt)).limit(10);
  await Promise.all(open.map((x) => look(x).catch((e) => console.error("[spam test]", e))));
}
