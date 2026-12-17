// Records opens, clicks and unsubscribes coming from the public tracking URLs.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { getSettings } from "./settings";
import { judgeClick, judgeOpen } from "./tracking";
import { suppress } from "./suppression";

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export type ReqInfo = { ip: string | null; ua: string; method: string };

export async function findMessage(id: string, x: Executor = db) {
  if (!isUuid(id)) return null;
  return (await x.query.messages.findFirst({ where: eq(t.messages.id, id) })) ?? null;
}

export async function recordOpen(id: string, req: ReqInfo) {
  const m = await findMessage(id);
  if (!m) return;
  const s = await getSettings();
  const v = judgeOpen(req.ua, (Date.now() - m.sentAt.getTime()) / 1000, s.botWindowSeconds);
  await db.insert(t.events).values({
    type: "open", messageId: m.id, contactId: m.contactId, campaignId: m.campaignId, mailboxId: m.mailboxId,
    ip: req.ip, userAgent: req.ua.slice(0, 400), isBot: v.isBot, botReason: v.reason,
  });
  if (!v.isBot) {
    await db.update(t.messages).set({
      openCount: sql`${t.messages.openCount} + 1`, firstOpenAt: sql`coalesce(${t.messages.firstOpenAt}, now())`,
    }).where(eq(t.messages.id, m.id));
  }
}

export async function recordClick(id: string, url: string, req: ReqInfo) {
  const m = await findMessage(id);
  if (!m) return;
  const s = await getSettings();
  const v = judgeClick(req.ua, req.method, (Date.now() - m.sentAt.getTime()) / 1000, s.botWindowSeconds);
  await db.insert(t.events).values({
    type: "click", messageId: m.id, contactId: m.contactId, campaignId: m.campaignId, mailboxId: m.mailboxId,
    url: url.slice(0, 2000), ip: req.ip, userAgent: req.ua.slice(0, 400), isBot: v.isBot, botReason: v.reason,
  });
  if (!v.isBot) {
    await db.update(t.messages).set({
      clickCount: sql`${t.messages.clickCount} + 1`, firstClickAt: sql`coalesce(${t.messages.firstClickAt}, now())`,
    }).where(eq(t.messages.id, m.id));
  }
}

/** Unsubscribes the contact behind a sent message. Returns the email address, or null if the link is unknown. */
export async function unsubscribe(id: string, req: ReqInfo, how: string, x: Executor = db): Promise<string | null> {
  const m = await findMessage(id, x);
  if (!m) return null;
  const already = await x.query.events.findFirst({ where: and(eq(t.events.messageId, m.id), eq(t.events.type, "unsubscribe")) });
  await suppress("email", m.toEmail, "unsubscribed", how, x);
  if (m.contactId) {
    await x.update(t.contacts).set({ status: "unsubscribed", updatedAt: new Date() }).where(eq(t.contacts.id, m.contactId));
    await x.update(t.enrollments).set({ status: "unsubscribed", statusReason: req.method === "REPLY" ? "Replied asking to stop" : "Clicked unsubscribe", nextSendAt: null })
      .where(and(eq(t.enrollments.contactId, m.contactId), inArray(t.enrollments.status, ["active"])));
  }
  if (!already) {
    await x.insert(t.events).values({
      type: "unsubscribe", messageId: m.id, contactId: m.contactId, campaignId: m.campaignId, mailboxId: m.mailboxId,
      ip: req.ip, userAgent: req.ua.slice(0, 400), detail: how,
    });
  }
  return m.toEmail;
}
