import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, t } from "@/db";
import { isAdmin, isUuid, myMailboxIds, owned, ownerOf, type Viewer } from "./scope";
import { sendMail, RecipientRejectedError } from "./mail";
import { newMessageId } from "./mail/compose";
import { isSuppressed } from "./suppression";
import { openDealFor, logDeal } from "./deals";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (text: string) =>
  text.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

/**
 * Sends a reply written in the inbox, in the same thread as the contact's latest reply:
 * Re: subject, In-Reply-To / References, and the Gmail thread id.
 * Only to the user's own contact, answering mail in their own mailboxes, from one of their own
 * mailboxes (an admin: any).
 */
export async function sendInboxReply(o: { contactId: string; mailboxId?: string; text: string; user: Viewer }) {
  const text = o.text.trim();
  if (!text) throw new Error("Write a reply first.");
  if (text.length > 20_000) throw new Error("The reply is too long.");
  if (!isUuid(o.contactId)) throw new Error("Contact not found.");
  const contact = await db.query.contacts.findFirst({ where: and(eq(t.contacts.id, o.contactId), owned(o.user, ownerOf.contacts)) });
  if (!contact) throw new Error("Contact not found.");
  const why = await isSuppressed(contact.email);
  if (why) throw new Error(`${contact.email} is on the do-not-contact list (${why}).`);

  const last = await db.query.inboundMessages.findFirst({
    where: and(
      eq(t.inboundMessages.contactId, contact.id), eq(t.inboundMessages.kind, "reply"),
      isAdmin(o.user) ? undefined : inArray(t.inboundMessages.mailboxId, myMailboxIds(o.user)),
    ),
    orderBy: desc(t.inboundMessages.receivedAt),
  });
  if (!last) throw new Error("There is no reply from this contact to answer.");
  const mailboxId = o.mailboxId || last.mailboxId;
  if (!isUuid(mailboxId)) throw new Error("Mailbox not found.");
  const mb = await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, mailboxId), owned(o.user, ownerOf.mailboxes)) });
  if (!mb) throw new Error("Mailbox not found.");
  if (mb.status !== "active") throw new Error(`${mb.email} is ${mb.status}. Resume it on the Mailboxes page first.`);

  // the first email we sent this contact from this mailbox starts the References chain
  const first = await db.query.messages.findFirst({
    where: and(eq(t.messages.contactId, contact.id), eq(t.messages.mailboxId, mb.id), isNotNull(t.messages.messageIdHeader)),
    orderBy: asc(t.messages.sentAt),
  });
  const subject = /^re:/i.test(last.subject.trim()) ? last.subject.trim() : `Re: ${last.subject.trim() || first?.subject || ""}`.trim();
  const quoted = (last.bodyText || last.snippet).trim();
  const when = last.receivedAt.toUTCString().replace(" GMT", " UTC");
  const who = last.fromName ? `${last.fromName} <${last.fromEmail}>` : last.fromEmail;
  const html = paragraphs(text)
    + (mb.signatureHtml ? `<div>${mb.signatureHtml}</div>` : "")
    + (quoted ? `<p style="color:#64748b">On ${esc(when)}, ${esc(who)} wrote:</p><blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;color:#475569">${paragraphs(quoted)}</blockquote>` : "");
  const plain = text + (quoted ? `\n\nOn ${when}, ${who} wrote:\n${quoted.split("\n").map((l) => "> " + l).join("\n")}` : "");

  const references = [first?.messageIdHeader, last.messageIdHeader].filter((x): x is string => !!x);
  const id = crypto.randomUUID();
  const sameThread = mb.provider === "gmail" && last.mailboxId === mb.id ? last.threadId : null;
  let res;
  try {
    res = await sendMail(mb, {
      from: { name: mb.fromName, email: mb.email }, to: { name: [contact.firstName, contact.lastName].join(" ").trim() || undefined, email: contact.email },
      replyTo: mb.replyTo, subject, html, text: plain, messageId: newMessageId(id, mb.email),
      inReplyTo: last.messageIdHeader, references, headers: {}, threadId: sameThread,
    });
  } catch (e) {
    if (e instanceof RecipientRejectedError) throw new Error(`The address was rejected: ${(e as Error).message}`);
    throw e;
  }
  const now = new Date();
  await db.insert(t.messages).values({
    id, contactId: contact.id, mailboxId: mb.id, toEmail: contact.email, subject, bodyHtml: html, status: "sent", sentAt: now,
    messageIdHeader: res.messageIdHeader, providerMessageId: res.providerMessageId ?? null, threadId: res.threadId ?? sameThread ?? null,
    sentByUserId: o.user.id,
  });
  await db.update(t.inboundMessages).set({ readAt: now })
    .where(and(eq(t.inboundMessages.contactId, contact.id), eq(t.inboundMessages.kind, "reply")));
  const deal = await openDealFor(contact.id, contact.createdBy);
  if (deal) await logDeal(deal.id, o.user.id, "reply", `Replied from ${mb.email}: "${text.replace(/\s+/g, " ").slice(0, 140)}"`);
  return { to: contact.email, from: mb.email };
}
