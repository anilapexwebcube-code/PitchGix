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
import { visibleTo } from "./reply-desk";
import { aiEnabled } from "./ai";
import { MISSING_RE, fillReply } from "./saved-replies";
import { effectiveDailyLimit } from "./schedule";
import { isUuid } from "./scope";
import { filesToSend, finishFiles, withCids } from "./webmail/files";
import { mailReady } from "./webmail/ready";
import { maxFilesFor, type Draft } from "./webmail/shared";
import { adoptThread } from "./webmail/box";
import { afterAnswer, findSource, quoteOf } from "./webmail/source";
import { domainOfEmail, isSuppressed } from "./suppression";
import { htmlToText, render, variableValues } from "./template";
import { appendPixel, clickUrl, isPublicBase, openPixelUrl, rewriteLinks, trackingBase } from "./tracking";
import { editorVariables } from "./preview-data";
import { getSettings } from "./settings";

export type ComposeMailbox = { id: string; email: string; status: Mailbox["status"]; left: number; limit: number; signature: boolean; maxFiles: number };
export type ComposeSetup = {
  mailboxes: ComposeMailbox[]; templates: { id: string; name: string }[]; replies: { id: string; title: string; body: string }[];
  /** false until the database has the tables for drafts, files and send later */
  ready: boolean;
  ai: boolean;
  lists: { id: string; name: string; n: number }[]; variables: { key: string; label: string }[];
  /** opens and clicks: on by default, and possible only when this app has a public address */
  track: boolean; canTrack: boolean;
};
export type Composed = Pick<Draft, "id" | "mailboxId" | "to" | "cc" | "bcc" | "subject" | "html"> & { options?: Draft["options"] };

/** Everyone, an admin too, writes only from their own mailboxes: the email carries the owner's name. */
const myMailbox = (userId: string, id: string) =>
  isUuid(id) ? db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, id), eq(t.mailboxes.ownerId, userId)) }) : undefined;
const myContact = (userId: string, email: string) =>
  db.query.contacts.findFirst({ where: and(eq(sql`lower(${t.contacts.email})`, email), eq(t.contacts.createdBy, userId)) });

/** What the window needs when it opens: the writer's mailboxes, with what each may still send today, and their templates. */
export async function composeSetup(userId: string): Promise<ComposeSetup> {
  const [mailboxes, templates, replies, ready, ai, lists, variables, settings] = await Promise.all([
    db.select().from(t.mailboxes).where(eq(t.mailboxes.ownerId, userId)).orderBy(asc(t.mailboxes.email)),
    db.select({ id: t.templates.id, name: t.templates.name }).from(t.templates).where(eq(t.templates.createdBy, userId)).orderBy(desc(t.templates.updatedAt)).limit(200),
    db.select({ id: t.savedReplies.id, title: t.savedReplies.title, body: t.savedReplies.body }).from(t.savedReplies).where(visibleTo(userId)).orderBy(desc(t.savedReplies.useCount)).limit(200),
    mailReady(), aiEnabled(),
    db.select({ id: t.lists.id, name: t.lists.name, n: sql<number>`(SELECT count(*)::int FROM list_contacts lc WHERE lc.list_id = ${t.lists.id})` }).from(t.lists).where(eq(t.lists.createdBy, userId)).orderBy(asc(t.lists.name)).limit(500),
    editorVariables({ id: userId, role: "member" }), getSettings(),
  ]);
  return {
    templates, replies, ready, ai, lists, variables, track: settings.defaultTrackOpens, canTrack: isPublicBase(trackingBase(settings.trackingBaseUrl)),
    mailboxes: await Promise.all(mailboxes.map(async (mb) => {
      const limit = effectiveDailyLimit(mb);
      return { id: mb.id, email: mb.email, status: mb.status, limit, left: Math.max(0, limit - (await sentToday(mb))), signature: !!mb.signatureHtml.trim(), maxFiles: maxFilesFor(mb.provider) };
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
    .orderBy(desc(or(ilike(c.email, like.slice(1)), ilike(c.firstName, like.slice(1)), ilike(c.lastName, like.slice(1)))!), desc(c.updatedAt)).limit(6); // names that start with it come first
  return rows.map((r) => ({ email: r.email, name: `${r.first} ${r.last}`.trim(), blocked: r.status === "unsubscribed" || r.status === "bounced" }));
}

/** One of the writer's templates, filled in for the person in To. A value that is not known becomes [first_name?]. */
export async function fillTemplate(userId: string, o: { templateId: string; to: string; mailboxId: string; /** keep the variables: many people get it */ raw?: boolean }): Promise<{ subject: string; html: string }> {
  const tpl = isUuid(o.templateId) ? await db.query.templates.findFirst({ where: and(eq(t.templates.id, o.templateId), eq(t.templates.createdBy, userId)) }) : undefined;
  if (!tpl) throw new Error("Template not found.");
  if (o.raw) return { subject: tpl.subject, html: tpl.bodyHtml };
  const to = parseRecipients(o.to).people[0];
  const [contact, mb] = await Promise.all([to ? myContact(userId, to.email) : undefined, myMailbox(userId, o.mailboxId)]);
  const [firstName, ...rest] = (to?.name ?? "").split(" ");
  const values = variableValues(contact ?? { email: to?.email ?? "", firstName, lastName: rest.join(" "), domain: to ? domainOfEmail(to.email) : "" }, { name: mb?.fromName, email: mb?.email });
  const opts = { seed: `${tpl.id}:${to?.email ?? ""}`, missingMark: (k: string) => `[${k}?]` };
  return { subject: render(tpl.subject, values, { ...opts, html: false }).text, html: render(tpl.bodyHtml, values, { ...opts, html: true }).text };
}

/** One of the saved replies the writer may use, filled in the same way. */
export async function fillSaved(userId: string, o: { replyId: string; to: string }): Promise<string> {
  const r = isUuid(o.replyId) ? await db.query.savedReplies.findFirst({ where: and(eq(t.savedReplies.id, o.replyId), visibleTo(userId)) }) : undefined;
  if (!r) throw new Error("Saved reply not found.");
  const to = parseRecipients(o.to).people[0];
  const contact = to ? await myContact(userId, to.email) : undefined;
  const [firstName, ...rest] = (to?.name ?? "").split(" ");
  const { text } = fillReply(r.body, variableValues(contact ?? { email: to?.email ?? "", firstName, lastName: rest.join(" "), domain: to ? domainOfEmail(to.email) : "" }, {}));
  return text.trim().split(/\n{2,}/).map((p) => `<p>${escapeText(p).replace(/\n/g, "<br>")}</p>`).join("");
}

/** Reads and checks everything about the people in To, Cc and Bcc. Throws a message that names what to fix. */
async function readPeople(o: Composed): Promise<{ to: Person; also: Person[]; cc: Person[]; bcc: Person[] }> {
  const [to, cc, bcc] = [o.to, o.cc, o.bcc].map(parseRecipients);
  const bad = [...to.bad, ...cc.bad, ...bcc.bad];
  if (bad.length) throw new Error(`Not a valid email address: ${bad.slice(0, 3).join(", ")}.`);
  if (!to.people.length) throw new Error("Add the email address of the person you write to.");
  const seen = new Set([to.people[0].email]);
  const fresh = (p: Person) => !seen.has(p.email) && !!seen.add(p.email);
  const out = { to: to.people[0], also: to.people.slice(1).filter(fresh), cc: cc.people.filter(fresh), bcc: bcc.people.filter(fresh) };
  const all = [out.to, ...out.also, ...out.cc, ...out.bcc];
  if (all.length > MAX_COPIES + 1) throw new Error(`One email goes to ${MAX_COPIES + 1} people at most, To, Cc and Bcc together. Use a campaign to write to more.`);
  await Promise.all(all.map(async ({ email }) => {
    const why = await isSuppressed(email);
    if (why) throw new Error(`${email} is on the do-not-contact list (${why}).`);
    if (await domainAcceptsMail(domainOfEmail(email)) === "no") throw new Error(`${domainOfEmail(email)} takes no email. Check the address ${email}.`);
  }));
  return out;
}

export type ComposeResult = { contactId: string | null; to: string; from: string; copies: number; refused: string[]; again?: boolean };

/** Everything that must be right before an email goes out. Throws a message that says what to fix. `later`: today's limit does not count. */
export async function checkComposed(userId: string, o: Composed, later = false) {
  const mb = await myMailbox(userId, o.mailboxId);
  if (!mb) throw new Error("Choose one of your own mailboxes to send from.");
  if (mb.status !== "active") throw new Error(`${mb.email} is ${mb.status === "error" ? "not working" : mb.status}. Fix it on the Mailboxes page first.`);

  const files = await filesToSend(userId, o.id, o.html, maxFilesFor(mb.provider));
  const subject = o.subject.replace(/\s+/g, " ").trim();
  const text = htmlToText(o.html);
  if (!text && !files.length) throw new Error("Write a message first.");
  const gaps = [...new Set([...`${subject} ${text}`.matchAll(MISSING_RE), ...`${subject} ${text}`.matchAll(/\{\{[^{}]*\}\}/g)].map((m) => m[0]))];
  if (gaps.length) throw new Error(`Replace ${gaps.slice(0, 5).join(", ")} with the real value before sending.`);

  const people = await readPeople(o);
  const known = await myContact(userId, people.to.email);
  if (known && (known.status === "unsubscribed" || known.status === "bounced")) throw new Error(`${people.to.email} is ${known.status}, so PitchGix will not email them.`);
  const limit = effectiveDailyLimit(mb);
  if (!later && (await sentToday(mb)) >= limit) throw new Error(`${mb.email} has sent its ${limit} emails for today. Choose another mailbox, or send it tomorrow. The limit is set on the Mailboxes page and shared with campaigns.`);
  return { mb, files, subject, known, ...people };
}

/** Sends it. `id` comes from the window and stays the same when Send is pressed again, so one email never goes out twice. */
export async function sendComposed(userId: string, o: Composed): Promise<ComposeResult> {
  if (!isUuid(o.id)) throw new Error("This email could not be read. Reload the page and try again.");
  const before = await db.query.messages.findFirst({ where: eq(t.messages.id, o.id) });
  if (before) {
    if (before.sentByUserId !== userId) throw new Error("This email could not be read. Reload the page and try again.");
    if (before.status === "sending") throw new Error("This email is already on its way. Look in the Sent folder of your mailbox before you send it again.");
    return { contactId: before.contactId, to: before.toEmail, from: "", copies: 0, refused: [], again: true };
  }
  const { mb, files, subject, known, to, also, cc, bcc } = await checkComposed(userId, o);
  // an answer goes into the thread of the email it answers, a forwarded email carries that email below
  const [source, settings] = await Promise.all([quoteOf(userId, o.options, mb, to.email), getSettings()]);

  // an empty line in the editor is an empty paragraph, which mail apps show with no height
  const written = o.options?.plain
    ? `<div style="white-space:pre-wrap">${plainHtml(o.html)}</div>` : o.html.replace(/<p([^>]*)><\/p>/g, "<p$1><br></p>");
  const end = (o.options?.signature !== false && mb.signatureHtml.trim() ? `<div>${mb.signatureHtml}</div>` : "") + source.html;
  const page = (body: string) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${body}</div>`;
  const html = page(written + end);
  // what is kept here has no tracking, so reading or forwarding it from here never counts as an open or a click
  const base = trackingBase(settings.trackingBaseUrl), tracked = !o.options?.plain && (o.options?.track ?? settings.defaultTrackOpens) && isPublicBase(base);
  const outHtml = tracked ? page(appendPixel(rewriteLinks(written, (u) => clickUrl(base, o.id, u)) + end, openPixelUrl(base, o.id))) : html;
  const now = new Date(), messageId = newMessageId(o.id, mb.email);
  const copies = copiesText(cc.map((p) => p.email), bcc.map((p) => p.email), also.map((p) => p.email));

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
      alsoTo: also.map(named), cc: cc.map(named), bcc: bcc.map(named), replyTo: mb.replyTo, subject, html: withCids(outHtml, files), text: htmlToText(html), messageId, headers: {},
      files: files.map((f) => ({ name: f.name, mime: f.mime, data: f.data, ...(f.cid ? { cid: f.cid } : {}) })),
      inReplyTo: source.inReplyTo, references: source.references, threadId: source.threadId,
    });
  } catch (e) {
    await undo();
    const why = ((e as Error).message || String(e)).slice(0, 300);
    if (e instanceof RecipientRejectedError) throw new Error(`The mail server refused ${also.length + cc.length + bcc.length ? "the addresses" : to.email}: ${why}`);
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
      messageIdHeader: res.messageIdHeader, providerMessageId: res.providerMessageId ?? null, threadId: res.threadId ?? source.threadId ?? null,
    }).where(eq(t.messages.id, o.id));
    await tx.insert(t.events).values({ type: "sent", messageId: o.id, contactId: contact.id, mailboxId: mb.id, detail: copies || null, url: tracked ? "tracked" : null });
    if (mb.warmupEnabled && !mb.warmupStartedAt) await tx.update(t.mailboxes).set({ warmupStartedAt: now }).where(eq(t.mailboxes.id, mb.id));
    if (files.length) await finishFiles(tx, userId, o.id);
  });
  await record().catch(() => record()).catch((e) => console.error("[compose] sent, but could not be recorded", o.id, e));
  if (source.answers) await afterAnswer(userId, contact, mb.email, htmlToText(o.html)).catch((e) => console.error("[compose] after the answer", o.id, e));
  if (o.options?.source?.kind === "box" && source.answers) {
    const from = await findSource(userId, o.options.source);
    if (from?.box) await adoptThread(userId, from.box.threadId, contact).catch((e) => console.error("[compose] could not go on with the conversation", o.id, e));
  }
  return { contactId: contact.id, to: to.email, from: mb.email, copies: also.length + cc.length + bcc.length, refused };
}

function escapeText(s: string) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
const plainHtml = (html: string) => escapeText(htmlToText(html));

/** The Cc and Bcc line of emails written by hand, by email id. */
export async function copiesOfMessages(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: t.events.messageId, detail: t.events.detail }).from(t.events).where(and(inArray(t.events.messageId, ids), eq(t.events.type, "sent")));
  return new Map(rows.filter((r) => r.id && r.detail).map((r) => [r.id!, r.detail!]));
}
