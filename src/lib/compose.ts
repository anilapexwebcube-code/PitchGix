import "server-only";
// Compose: one email written by hand to one person, from one of the writer's own mailboxes.
// It goes out the same way as an inbox reply and is saved like one (sent_by_user_id, no campaign), so the
// conversation, the answers, bounces and the mailbox's daily limit all work from there.
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { domainAcceptsMail } from "./email-check";
import { sentToday } from "./engine/send";
import { MailboxAuthError, MailboxLimitError, RecipientRejectedError, sendMail, type Mailbox, type SendResult } from "./mail";
import { newMessageId } from "./mail/compose";
import { copiesText, MAX_COPIES, parseRecipients, type Person } from "./recipients";
import { MISSING_RE } from "./saved-replies";
import { effectiveDailyLimit } from "./schedule";
import { isUuid } from "./scope";
import { domainOfEmail, isSuppressed } from "./suppression";
import { htmlToText, render, variableValues } from "./template";

export type ComposeMailbox = { id: string; email: string; status: Mailbox["status"]; left: number; limit: number };
export type ComposeSetup = { mailboxes: ComposeMailbox[]; templates: { id: string; name: string }[] };
export type Composed = { id: string; mailboxId: string; to: string; cc: string; bcc: string; subject: string; html: string };

/** Everyone, an admin too, writes only from their own mailboxes: the email carries the owner's name. */
const myMailbox = (userId: string, id: string) =>
  isUuid(id) ? db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, id), eq(t.mailboxes.ownerId, userId)) }) : undefined;
const myContact = (userId: string, email: string) =>
  db.query.contacts.findFirst({ where: and(eq(sql`lower(${t.contacts.email})`, email), eq(t.contacts.createdBy, userId)) });

/** What the window needs when it opens: the writer's mailboxes, with what each may still send today, and their templates. */
export async function composeSetup(userId: string): Promise<ComposeSetup> {
  const [mailboxes, templates] = await Promise.all([
    db.select().from(t.mailboxes).where(eq(t.mailboxes.ownerId, userId)).orderBy(asc(t.mailboxes.email)),
    db.select({ id: t.templates.id, name: t.templates.name }).from(t.templates).where(eq(t.templates.createdBy, userId)).orderBy(desc(t.templates.updatedAt)).limit(200),
  ]);
  return {
    templates,
    mailboxes: await Promise.all(mailboxes.map(async (mb) => {
      const limit = effectiveDailyLimit(mb);
      return { id: mb.id, email: mb.email, status: mb.status, limit, left: Math.max(0, limit - (await sentToday(mb))) };
    })),
  };
}

export type Suggestion = Person & { blocked: boolean };

/** The writer's own contacts that match what is typed in To, Cc or Bcc. */
export async function suggestPeople(userId: string, q: string): Promise<Suggestion[]> {
  const text = q.trim().slice(0, 100);
  if (text.length < 2) return [];
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const c = t.contacts;
  const rows = await db.select({ email: c.email, first: c.firstName, last: c.lastName, status: c.status }).from(c)
    .where(and(eq(c.createdBy, userId), or(ilike(c.email, like), ilike(sql`${c.firstName} || ' ' || ${c.lastName}`, like))))
    .orderBy(desc(c.updatedAt)).limit(6);
  return rows.map((r) => ({ email: r.email, name: `${r.first} ${r.last}`.trim(), blocked: r.status === "unsubscribed" || r.status === "bounced" }));
}

/** One of the writer's templates, filled in for the person in To. A value that is not known becomes [first_name?]. */
export async function fillTemplate(userId: string, o: { templateId: string; to: string; mailboxId: string }): Promise<{ subject: string; html: string }> {
  const tpl = isUuid(o.templateId) ? await db.query.templates.findFirst({ where: and(eq(t.templates.id, o.templateId), eq(t.templates.createdBy, userId)) }) : undefined;
  if (!tpl) throw new Error("Template not found.");
  const to = parseRecipients(o.to).people[0];
  const [contact, mb] = await Promise.all([to ? myContact(userId, to.email) : undefined, myMailbox(userId, o.mailboxId)]);
  const [firstName, ...rest] = (to?.name ?? "").split(" ");
  const values = variableValues(contact ?? { email: to?.email ?? "", firstName, lastName: rest.join(" "), domain: to ? domainOfEmail(to.email) : "" }, { name: mb?.fromName, email: mb?.email });
  const opts = { seed: `${tpl.id}:${to?.email ?? ""}`, missingMark: (k: string) => `[${k}?]` };
  return { subject: render(tpl.subject, values, { ...opts, html: false }).text, html: render(tpl.bodyHtml, values, { ...opts, html: true }).text };
}

/** Reads and checks everything about the people in To, Cc and Bcc. Throws a message that names what to fix. */
async function readPeople(o: Composed): Promise<{ to: Person; cc: Person[]; bcc: Person[] }> {
  const [to, cc, bcc] = [o.to, o.cc, o.bcc].map(parseRecipients);
  const bad = [...to.bad, ...cc.bad, ...bcc.bad];
  if (bad.length) throw new Error(`Not a valid email address: ${bad.slice(0, 3).join(", ")}.`);
  if (!to.people.length) throw new Error("Add the email address of the person you write to.");
  if (to.people.length > 1) throw new Error("To takes one person. Put the others in Cc or Bcc, or use a campaign to write to many people.");
  const seen = new Set([to.people[0].email]);
  const fresh = (p: Person) => !seen.has(p.email) && !!seen.add(p.email);
  const out = { to: to.people[0], cc: cc.people.filter(fresh), bcc: bcc.people.filter(fresh) };
  const all = [out.to, ...out.cc, ...out.bcc];
  if (all.length > MAX_COPIES + 1) throw new Error(`Cc and Bcc take ${MAX_COPIES} people together. Use a campaign to write to more.`);
  await Promise.all(all.map(async ({ email }) => {
    const why = await isSuppressed(email);
    if (why) throw new Error(`${email} is on the do-not-contact list (${why}).`);
    if (await domainAcceptsMail(domainOfEmail(email)) === "no") throw new Error(`${domainOfEmail(email)} takes no email. Check the address ${email}.`);
  }));
  return out;
}

export type ComposeResult = { contactId: string | null; to: string; from: string; copies: number; refused: string[]; again?: boolean };

/** Sends it. `id` comes from the window and stays the same when Send is pressed again, so one email never goes out twice. */
export async function sendComposed(userId: string, o: Composed): Promise<ComposeResult> {
  if (!isUuid(o.id)) throw new Error("This email could not be read. Reload the page and try again.");
  const before = await db.query.messages.findFirst({ where: eq(t.messages.id, o.id) });
  if (before) {
    if (before.sentByUserId !== userId) throw new Error("This email could not be read. Reload the page and try again.");
    if (before.status === "sending") throw new Error("This email is already on its way. Look in the Sent folder of your mailbox before you send it again.");
    return { contactId: before.contactId, to: before.toEmail, from: "", copies: 0, refused: [], again: true };
  }
  const mb = await myMailbox(userId, o.mailboxId);
  if (!mb) throw new Error("Choose one of your own mailboxes to send from.");
  if (mb.status !== "active") throw new Error(`${mb.email} is ${mb.status === "error" ? "not working" : mb.status}. Fix it on the Mailboxes page first.`);

  const subject = o.subject.replace(/\s+/g, " ").trim();
  const text = htmlToText(o.html);
  if (!text) throw new Error("Write a message first.");
  const gaps = [...new Set([...`${subject} ${text}`.matchAll(MISSING_RE), ...`${subject} ${text}`.matchAll(/\{\{[^{}]*\}\}/g)].map((m) => m[0]))];
  if (gaps.length) throw new Error(`Replace ${gaps.slice(0, 5).join(", ")} with the real value before sending.`);

  const { to, cc, bcc } = await readPeople(o);
  const known = await myContact(userId, to.email);
  if (known && (known.status === "unsubscribed" || known.status === "bounced")) throw new Error(`${to.email} is ${known.status}, so PitchGix will not email them.`);
  const limit = effectiveDailyLimit(mb);
  if ((await sentToday(mb)) >= limit) throw new Error(`${mb.email} has sent its ${limit} emails for today. Choose another mailbox, or send it tomorrow. The limit is set on the Mailboxes page and shared with campaigns.`);

  // an empty line in the editor is an empty paragraph, which mail apps show with no height
  const body = o.html.replace(/<p><\/p>/g, "<p><br></p>") + (mb.signatureHtml.trim() ? `<div>${mb.signatureHtml}</div>` : "");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${body}</div>`;
  const now = new Date(), messageId = newMessageId(o.id, mb.email);
  const copies = copiesText(cc.map((p) => p.email), bcc.map((p) => p.email));

  // written before sending: if this fails, nothing goes out. The person becomes a contact, so their answer has a conversation.
  const [firstName, ...lastName] = to.name.split(" ");
  const contact = known
    ?? (await db.insert(t.contacts).values({ email: to.email, firstName: firstName.slice(0, 100), lastName: lastName.join(" ").slice(0, 100), domain: domainOfEmail(to.email), source: "compose", createdBy: userId }).onConflictDoNothing().returning())[0]
    ?? await myContact(userId, to.email);
  if (!contact) throw new Error("The contact could not be saved. Try again.");
  const undo = async () => {
    await db.delete(t.messages).where(eq(t.messages.id, o.id));
    if (!known) await db.delete(t.contacts).where(and(eq(t.contacts.id, contact.id), sql`NOT EXISTS (SELECT 1 FROM messages m WHERE m.contact_id = ${contact.id})`));
  };
  const [row] = await db.insert(t.messages).values({
    id: o.id, contactId: contact.id, mailboxId: mb.id, toEmail: to.email, subject, bodyHtml: html, status: "sending", sentAt: now, messageIdHeader: messageId, sentByUserId: userId,
  }).onConflictDoNothing().returning({ id: t.messages.id });
  if (!row) throw new Error("This email is already on its way."); // Send pressed twice at the same moment

  let res: SendResult;
  try {
    const named = (p: Person) => ({ email: p.email, name: p.name || undefined });
    res = await sendMail(mb, {
      from: { name: mb.fromName, email: mb.email }, to: { email: to.email, name: to.name || [contact.firstName, contact.lastName].join(" ").trim() || undefined },
      cc: cc.map(named), bcc: bcc.map(named), replyTo: mb.replyTo, subject, html, text: htmlToText(html), messageId, headers: {},
    });
  } catch (e) {
    await undo();
    const why = ((e as Error).message || String(e)).slice(0, 300);
    if (e instanceof RecipientRejectedError) throw new Error(`The mail server refused ${cc.length + bcc.length ? "the addresses" : to.email}: ${why}`);
    if (e instanceof MailboxAuthError) {
      await db.update(t.mailboxes).set({ status: "error", lastError: why }).where(eq(t.mailboxes.id, mb.id));
      throw new Error(`${mb.email} could not sign in, so nothing was sent. Reconnect it on the Mailboxes page. (${why})`);
    }
    if (e instanceof MailboxLimitError) throw new Error(`${mb.email} reached its provider's sending limit for now. Try again later or use another mailbox.`);
    throw new Error(`The email did not go out: ${why}`);
  }

  // it went out: from here on a problem must never look like a failed send
  const refused = res.refused ?? [], missed = refused.includes(to.email);
  const record = () => db.transaction(async (tx) => {
    await tx.update(t.messages).set({
      ...(missed ? { status: "bounced" as const, bouncedAt: now, error: "The mail server refused this address" } : { status: "sent" as const }),
      messageIdHeader: res.messageIdHeader, providerMessageId: res.providerMessageId ?? null, threadId: res.threadId ?? null,
    }).where(eq(t.messages.id, o.id));
    await tx.insert(t.events).values({ type: "sent", messageId: o.id, contactId: contact.id, mailboxId: mb.id, detail: copies || null });
    if (mb.warmupEnabled && !mb.warmupStartedAt) await tx.update(t.mailboxes).set({ warmupStartedAt: now }).where(eq(t.mailboxes.id, mb.id));
  });
  await record().catch(() => record()).catch((e) => console.error("[compose] sent, but could not be recorded", o.id, e));
  return { contactId: contact.id, to: to.email, from: mb.email, copies: cc.length + bcc.length, refused };
}

/** The Cc and Bcc line of emails written by hand, by email id. */
export async function copiesOfMessages(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: t.events.messageId, detail: t.events.detail }).from(t.events).where(and(inArray(t.events.messageId, ids), eq(t.events.type, "sent")));
  return new Map(rows.filter((r) => r.id && r.detail).map((r) => [r.id!, r.detail!]));
}
