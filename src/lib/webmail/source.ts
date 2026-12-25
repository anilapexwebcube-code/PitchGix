import "server-only";
// The email that is answered or forwarded: who sees it, how it is quoted, and the thread an answer belongs to.
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { logDeal, openDealFor } from "../deals";
import type { Mailbox } from "../mail";
import { isUuid } from "../scope";
import { htmlToText } from "../template";
import { originalOf } from "./original";
import { mailReady } from "./ready";
import type { Draft } from "./shared";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (text: string) => text.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
const when = (d: Date) => d.toUTCString().replace(" GMT", " UTC");

type Received = Pick<typeof t.inboundMessages.$inferSelect, "subject" | "fromName" | "fromEmail" | "receivedAt" | "bodyText" | "snippet" | "messageIdHeader" | "threadId" | "contactId" | "providerId">;
type Source = NonNullable<Draft["options"]["source"]>;
/** An email of the user's own mailboxes, received or sent. */
export async function findSource(userId: string, s: Source | undefined) {
  if (!s || !isUuid(s.id)) return null;
  if (s.kind === "in") {
    const [r] = await db.select({ m: t.inboundMessages, mb: t.mailboxes }).from(t.inboundMessages).innerJoin(t.mailboxes, eq(t.mailboxes.id, t.inboundMessages.mailboxId))
      .where(and(eq(t.inboundMessages.id, s.id), eq(t.mailboxes.ownerId, userId)));
    return r ? { kind: "in" as const, box: null, m: r.m as Received, mb: r.mb } : null;
  }
  if (s.kind === "box") {
    if (!(await mailReady())) return null;
    const k = t.boxMails, [r] = await db.select({ k, key: t.boxThreads.key, mb: t.mailboxes }).from(k).innerJoin(t.boxThreads, eq(t.boxThreads.id, k.threadId)).innerJoin(t.mailboxes, eq(t.mailboxes.id, k.mailboxId))
      .where(and(eq(k.id, s.id), eq(t.boxThreads.ownerId, userId)));
    if (!r) return null;
    const { subject, fromName, fromEmail, at, snippet, messageIdHeader, providerId } = r.k;
    return { kind: "in" as const, box: { id: r.k.id, out: r.k.out, to: r.k.to, threadId: r.k.threadId }, m: { subject, fromName, fromEmail, receivedAt: at, bodyText: "", snippet, messageIdHeader, threadId: r.key, contactId: null, providerId } as Received, mb: r.mb };
  }
  const [r] = await db.select({ m: t.messages, mb: t.mailboxes }).from(t.messages).innerJoin(t.mailboxes, eq(t.mailboxes.id, t.messages.mailboxId))
    .where(and(eq(t.messages.id, s.id), eq(t.mailboxes.ownerId, userId)));
  return r ? { kind: "out" as const, box: null, m: r.m, mb: r.mb } : null;
}

type Quote = { html: string; inReplyTo?: string | null; references?: string[]; threadId?: string | null; answers: boolean };

/** What an answer or a forwarded email adds below the message, and the headers that keep an answer in its thread. */
export async function quoteOf(userId: string, options: Draft["options"] | undefined, mb: Mailbox, to: string): Promise<Quote> {
  if (!options || options.mode === "new") return { html: "", answers: false };
  const s = await findSource(userId, options.source);
  if (!s) throw new Error(`The email you ${options.mode === "reply" ? "answer" : "forward"} is no longer here. Write a new email instead.`);
  const from = s.kind === "in" ? (s.m.fromName ? `${s.m.fromName} <${s.m.fromEmail}>` : s.m.fromEmail) : s.mb.email;
  const at = s.kind === "in" ? s.m.receivedAt : s.m.sentAt;
  // only its preview is kept here: the text comes from the mailbox
  const read = s.box && !options.quoted ? await originalOf(userId, s.box.id).then((o) => o.text || htmlToText(o.html || ""), () => "") : "";
  const body = s.kind === "in" ? paragraphs((s.m.bodyText || read || s.m.snippet).slice(0, 100_000)) : s.m.campaignId ? paragraphs(htmlToText(s.m.bodyHtml).split("\n").filter((l) => !/\/[tu]\/|unsubscribe/i.test(l)).join("\n")) // without its tracking and unsubscribe links: those are personal
    : s.m.bodyHtml.replace(/<img\b[^>]*\/api\/mail\/files\/[^>]*>/gi, "[picture]"); // such a picture opens only in PitchGix; a forward takes it along as a file
  if (options.mode === "forward") {
    const lines = [["From", from], ["Date", when(at)], ["Subject", s.m.subject], ["To", s.kind === "out" ? s.m.toEmail : s.box?.to || s.mb.email]];
    return { answers: false, html: `<br><div><p>---------- Forwarded message ----------<br>${lines.map(([k, v]) => `${k}: ${esc(v)}`).join("<br>")}</p>${body}</div>` };
  }
  const html = `<p style="color:#64748b">On ${esc(when(at))}, ${esc(from)} wrote:</p><blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;color:#475569">${body}</blockquote>`;
  // the first email to this person from this mailbox starts the References chain
  const first = s.m.contactId ? await db.query.messages.findFirst({
    columns: { messageIdHeader: true },
    where: and(eq(t.messages.contactId, s.m.contactId), eq(t.messages.mailboxId, mb.id), isNotNull(t.messages.messageIdHeader)), orderBy: asc(t.messages.sentAt),
  }) : undefined;
  return {
    html: options.quoted ? "" : html, inReplyTo: s.m.messageIdHeader, references: [...new Set([first?.messageIdHeader, s.m.messageIdHeader].filter((x): x is string => !!x))],
    threadId: mb.provider === "gmail" && s.mb.id === mb.id ? s.m.threadId : null,
    answers: s.kind === "in" && s.m.fromEmail.toLowerCase() === to,
  };
}

/** The same as after an answer from the reply box: their emails are read, and the deal notes it. */
export async function afterAnswer(userId: string, contact: { id: string; createdBy: string | null }, from: string, text: string) {
  await db.update(t.inboundMessages).set({ readAt: new Date() }).where(and(eq(t.inboundMessages.contactId, contact.id), eq(t.inboundMessages.kind, "reply"), isNull(t.inboundMessages.readAt)));
  const deal = await openDealFor(contact.id, contact.createdBy);
  if (deal) await logDeal(deal.id, userId, "reply", `Replied from ${from}: "${text.replace(/\s+/g, " ").slice(0, 140)}"`);
}
