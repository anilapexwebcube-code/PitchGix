// Inbox sync: finds replies, auto-replies and bounces for the emails this tool sent, and stops
// sequences accordingly.
import { and, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { REVIEW_REQUEST_STEP } from "@/db/schema";
import { getSettings } from "../settings";
import { MailboxAuthError, syncInbox, type InboundMail, type Mailbox } from "../mail";
import { looksLikeAutoReply, looksLikeBounce, looksLikeUnsubscribe, parseBounce } from "../inbound";
import { unsubscribe } from "../track-events";
import { suppress } from "../suppression";
import { findPrice, stripQuoted } from "../price";
import { dealFromReply } from "../deals";
import { adminIds, notify, type NotifyInput } from "../notify";
import { mailReady } from "../webmail/ready";
import { readCopies } from "../recipients";
import { PARALLEL, parallel } from "../parallel";

type Log = (msg: string) => void;
const MAX_RETRIES = 10;
type SentRow = {
  id: string; messageIdHeader: string | null; threadId: string | null; toEmail: string;
  contactId: string | null; campaignId: string | null; enrollmentId: string | null; sentAt: Date; step: number | null;
};

/** Checks the inboxes that are due, oldest check first. Stops starting new mailboxes after `deadline` (ms epoch). */
export async function syncTick(log: Log, deadline = Infinity): Promise<number> {
  const s = await getSettings();
  const cutoff = new Date(Date.now() - s.inboxSyncMinutes * 60_000);
  const due = await db.select().from(t.mailboxes)
    .where(and(eq(t.mailboxes.status, "active"), or(isNull(t.mailboxes.lastSyncAt), lt(t.mailboxes.lastSyncAt, cutoff))))
    .orderBy(sql`${t.mailboxes.lastSyncAt} ASC NULLS FIRST`);
  let found = 0;
  // several at a time: one slow mailbox does not hold up the others
  await parallel(due, PARALLEL, async (mb) => {
    try {
      const n = await syncMailbox(mb, deadline);
      found += n;
      if (n) log(`[sync] ${mb.email}: ${n} new reply/bounce`);
    } catch (e) {
      const msg = (e as Error).message || String(e);
      log(`[sync] ${mb.email}: ${msg}`);
      await db.update(t.mailboxes).set({
        lastSyncAt: new Date(), lastError: "Inbox sync: " + msg.slice(0, 400),
        ...(e instanceof MailboxAuthError ? { status: "error" as const } : {}),
      }).where(eq(t.mailboxes.id, mb.id));
      if (e instanceof MailboxAuthError) {
        await notify([mb.ownerId, ...(await adminIds())], {
          kind: "mailbox_error", title: `${mb.email} stopped working`,
          body: "Sign-in to this mailbox failed, so it no longer sends or reads replies. Reconnect it.", href: `/mailboxes/${mb.id}`,
        });
      }
    }
  }, () => Date.now() <= deadline);
  return found;
}

export async function syncMailbox(mb: Mailbox, deadline = Infinity): Promise<number> {
  // what was sent is looked up when there is a new email to compare it with: most checks find none
  let known: Promise<Maps> | undefined;
  const maps = () => (known ??= buildMaps(mb));
  // full text for bounces and for every reply to something we sent (shown in the inbox, scanned for prices)
  const wantBody = async (m: InboundMail) => looksLikeBounce(m) || !!(await maps()).matchReply(m);
  const result = await syncInbox(mb, mb.syncState || {}, wantBody, deadline);
  let found = 0, failed = 0;
  for (const m of result.items) {
    try {
      if (await processInbound(mb, m, await maps())) found++;
    } catch (e) {
      failed++;
      console.error(`[sync] ${mb.email}: could not process ${m.providerId}:`, e);
    }
  }
  // An email that could not be processed may be a reply or "please stop": keep the old position so the next sync
  // reads it again (those already handled are skipped). After MAX_RETRIES move on, so one email cannot block the inbox.
  const retries = failed ? Number(mb.syncState?.retries || 0) + 1 : 0;
  const again = failed > 0 && retries <= MAX_RETRIES;
  await db.update(t.mailboxes).set({
    syncState: again ? { ...mb.syncState, retries } : { ...result.state, retries: 0 }, lastSyncAt: new Date(),
    ...(failed ? { lastError: `Inbox sync: ${failed} email(s) could not be processed${again ? ", trying again" : " and were skipped. Check this inbox for replies by hand"}.` } : mb.syncState?.retries || mb.lastError?.startsWith("Inbox sync:") ? { lastError: null } : {}), // a good sync clears an old sync error
  }).where(eq(t.mailboxes.id, mb.id));
  return found;
}

/**
 * Lookup tables of what this mailbox sent in the last 90 days, used to match replies and bounces.
 * Each user's data is private: only emails to the mailbox owner's contacts, in the owner's campaigns, are matched.
 */
export async function buildMaps(mb: Mailbox): Promise<Maps> {
  const since = new Date(Date.now() - 90 * 86400_000);
  const owner = mb.ownerId;
  const sent: SentRow[] = !owner ? [] : await db.select({
    id: t.messages.id, messageIdHeader: t.messages.messageIdHeader, threadId: t.messages.threadId, toEmail: t.messages.toEmail,
    contactId: t.messages.contactId, campaignId: t.messages.campaignId, enrollmentId: t.messages.enrollmentId, sentAt: t.messages.sentAt, step: t.messages.stepPosition,
  }).from(t.messages).where(and(
    eq(t.messages.mailboxId, mb.id), gte(t.messages.sentAt, since), ne(t.messages.status, "failed"),
    or(isNull(t.messages.contactId), sql`EXISTS (SELECT 1 FROM contacts ct WHERE ct.id = ${t.messages.contactId} AND ct.created_by = ${owner})`),
    or(isNull(t.messages.campaignId), sql`EXISTS (SELECT 1 FROM campaigns c WHERE c.id = ${t.messages.campaignId} AND c.owner_id = ${owner})`),
  ));

  const byMsgId = new Map<string, SentRow>();
  const byThread = new Map<string, SentRow>();
  const byEmail = new Map<string, SentRow>();
  for (const r of sent.sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())) {
    if (r.messageIdHeader) byMsgId.set(r.messageIdHeader.toLowerCase(), r);
    if (r.threadId) byThread.set(r.threadId, r);
    // latest wins, but a review request never takes the place of an email to the same person as a contact
    const e = r.toEmail.toLowerCase();
    if (r.step !== REVIEW_REQUEST_STEP || (byEmail.get(e)?.step ?? REVIEW_REQUEST_STEP) === REVIEW_REQUEST_STEP) byEmail.set(e, r);
  }
  const matchReply = (m: InboundMail): SentRow | undefined => {
    for (const id of m.inReplyTo) { const r = byMsgId.get(id.toLowerCase()); if (r) return r; }
    if (m.threadId && byThread.has(m.threadId)) return byThread.get(m.threadId);
    return byEmail.get(m.fromEmail.toLowerCase());
  };
  return { byMsgId, byThread, byEmail, matchReply };
}

export type Maps = {
  byMsgId: Map<string, SentRow>; byThread: Map<string, SentRow>; byEmail: Map<string, SentRow>;
  matchReply: (m: InboundMail) => SentRow | undefined;
};

/**
 * Handles one inbound email. Returns true when it was a new reply / auto-reply / bounce for something we sent.
 * All or nothing: if any part fails, the email is not marked as handled and can be processed again.
 */
export async function processInbound(mb: Mailbox, m: InboundMail, maps: Maps): Promise<boolean> {
  const spamReady = await mailReady();
  const r = await db.transaction(async (tx) => {
    const h = await handleInbound(tx, mb, m, maps);
    if (!h.isNew || !h.contactId || !spamReady) return h;
    // a conversation the user marked as spam stays put away, and is not announced
    const spam = await tx.query.mailThreads.findFirst({ columns: { spamAt: true }, where: eq(t.mailThreads.contactId, h.contactId) });
    if (!spam?.spamAt) return h;
    await tx.update(t.contacts).set({ inboxDoneAt: new Date(Math.max(Date.now(), m.receivedAt.getTime())) }).where(eq(t.contacts.id, h.contactId));
    return { isNew: true };
  });
  if (r.notice) {
    try {
      await notify(r.notice.to ? [r.notice.to] : await adminIds(), r.notice.input);
    } catch (e) { console.error("[sync] notification failed", e); } // the reply itself is saved
  }
  return r.isNew;
}

/** Everyone but the first person in To of an email written by hand (a campaign email has none). */
async function copiesOf(tx: Executor, m: SentRow): Promise<string[]> {
  if (m.campaignId || m.step !== null) return [];
  const e = await tx.query.events.findFirst({ columns: { detail: true }, where: and(eq(t.events.messageId, m.id), eq(t.events.type, "sent")) });
  const { also, cc, bcc } = readCopies(e?.detail);
  return [...also, ...cc, ...bcc];
}

/** `notice` is sent after the changes are saved; `to` null = the admins. */
type Handled = { isNew: boolean; contactId?: string | null; notice?: { to: string | null; input: NotifyInput } };

async function handleInbound(tx: Executor, mb: Mailbox, m: InboundMail, maps: Maps): Promise<Handled> {
  if (looksLikeBounce(m)) {
    const info = parseBounce(m);
    let target: SentRow | undefined;
    for (const id of info.messageIds) { target = maps.byMsgId.get(id.toLowerCase()); if (target) break; }
    if (!target) for (const r of info.recipients) { target = maps.byEmail.get(r); if (target) break; }
    if (!target && m.threadId) target = maps.byThread.get(m.threadId);
    if (!target) return { isNew: false };
    // only a copy (Cc or Bcc) did not arrive: the person it was written to got it, so they are not marked as bounced
    const lost = info.recipients.length && !info.recipients.includes(target.toEmail.toLowerCase())
      ? (await copiesOf(tx, target)).filter((e) => info.recipients.includes(e)) : [];
    const inserted = await tx.insert(t.inboundMessages).values({
      mailboxId: mb.id, providerId: m.providerId, kind: "bounce", messageId: target.id, contactId: target.contactId,
      campaignId: target.campaignId, fromEmail: m.fromEmail, fromName: m.fromName, subject: m.subject,
      snippet: lost.length ? `The copy to ${lost.join(", ")} did not arrive. ${info.reason}` : info.reason, receivedAt: m.receivedAt,
    }).onConflictDoNothing().returning({ id: t.inboundMessages.id });
    if (!inserted.length) return { isNew: false };
    if (lost.length) {
      if (info.hard) for (const e of lost) await suppress("email", e, "bounced", info.reason, tx);
      return { isNew: true };
    }
    await tx.update(t.messages).set({ status: "bounced", bouncedAt: m.receivedAt }).where(eq(t.messages.id, target.id));
    await tx.insert(t.events).values({ type: "bounce", messageId: target.id, contactId: target.contactId, campaignId: target.campaignId, mailboxId: mb.id, detail: info.reason });
    if (info.hard && target.contactId) {
      await tx.update(t.contacts).set({ status: "bounced", updatedAt: new Date() }).where(eq(t.contacts.id, target.contactId));
      await suppress("email", target.toEmail, "bounced", info.reason, tx);
      await tx.update(t.enrollments).set({ status: "bounced", statusReason: info.reason, nextSendAt: null })
        .where(and(eq(t.enrollments.contactId, target.contactId), eq(t.enrollments.status, "active")));
    } else if (info.hard && target.step === REVIEW_REQUEST_STEP) {
      await suppress("email", target.toEmail, "bounced", info.reason, tx); // Get reviews marks the customer from this list
    }
    return { isNew: true };
  }

  const target = maps.matchReply(m);
  if (!target) return { isNew: false }; // not about anything we sent
  const kind = looksLikeAutoReply(m) ? "auto_reply" : looksLikeUnsubscribe(m) ? "unsubscribe" : "reply";
  const bodyText = stripQuoted(m.bodyText).slice(0, 20_000);
  const price = kind === "reply" ? findPrice(bodyText || m.snippet) : null;
  const inserted = await tx.insert(t.inboundMessages).values({
    mailboxId: mb.id, providerId: m.providerId, kind, messageId: target.id, contactId: target.contactId,
    campaignId: target.campaignId, fromEmail: m.fromEmail, fromName: m.fromName, subject: m.subject,
    snippet: (m.snippet || bodyText.replace(/\s+/g, " ").trim()).slice(0, 300), receivedAt: m.receivedAt,
    bodyText, messageIdHeader: m.headers["message-id"] || null, threadId: m.threadId ?? null, priceMentioned: price?.text ?? null,
  }).onConflictDoNothing().returning({ id: t.inboundMessages.id });
  if (!inserted.length) return { isNew: false };
  if (kind === "unsubscribe") {
    const from = m.fromEmail.toLowerCase();
    if (from !== target.toEmail.toLowerCase() && (await copiesOf(tx, target)).includes(from)) {
      // someone who only got a copy asks to stop: that blocks them, not the person the email was written to
      await suppress("email", from, "unsubscribed", `Replied asking to stop: "${(m.snippet || m.subject).slice(0, 120)}"`, tx);
      return { isNew: true };
    }
    await unsubscribe(target.id, { ip: null, ua: "", method: "REPLY" }, `Replied asking to stop: "${(m.snippet || m.subject).slice(0, 120)}"`, tx);
    return { isNew: true };
  }
  await tx.insert(t.events).values({ type: kind, messageId: target.id, contactId: target.contactId, campaignId: target.campaignId, mailboxId: mb.id, detail: m.subject.slice(0, 200) });

  const campaign = target.campaignId && mb.ownerId
    ? await tx.query.campaigns.findFirst({ where: and(eq(t.campaigns.id, target.campaignId), eq(t.campaigns.ownerId, mb.ownerId)) })
    : undefined;
  const cs = campaign?.settings;
  if (kind === "auto_reply") {
    if (cs?.stopOnAutoReply && target.enrollmentId)
      await tx.update(t.enrollments).set({ status: "stopped", statusReason: "Auto-reply received", nextSendAt: null })
        .where(and(eq(t.enrollments.id, target.enrollmentId), eq(t.enrollments.status, "active")));
    return { isNew: true };
  }

  await tx.update(t.messages).set({ repliedAt: sql`coalesce(${t.messages.repliedAt}, ${m.receivedAt})` }).where(eq(t.messages.id, target.id));
  if (target.contactId) {
    try {
      // its own savepoint: a problem with the deal must not undo stopping the sequence
      await tx.transaction((sp) => dealFromReply({ contactId: target.contactId!, campaignId: target.campaignId, price, subject: m.subject }, sp));
    } catch (e) { console.error("[sync] deal update failed", e); }
  }
  if (target.enrollmentId) {
    await tx.update(t.enrollments).set({
      repliedAt: sql`coalesce(${t.enrollments.repliedAt}, ${m.receivedAt})`,
      ...(cs?.stopOnReply !== false ? { status: "replied" as const, nextSendAt: null, statusReason: "" } : {}),
    }).where(and(eq(t.enrollments.id, target.enrollmentId), inArray(t.enrollments.status, ["active", "completed"])));
  }
  if (target.contactId && cs?.stopOnReply !== false) {
    // stop this person's other sequences too - they are now in a conversation
    await tx.update(t.enrollments).set({ status: "stopped", statusReason: `Replied to "${campaign?.name ?? "a campaign"}"`, nextSendAt: null })
      .where(and(eq(t.enrollments.contactId, target.contactId), eq(t.enrollments.status, "active")));
  }
  if (cs?.stopDomainOnReply && target.contactId && campaign?.ownerId) {
    const c = await tx.query.contacts.findFirst({ where: and(eq(t.contacts.id, target.contactId), eq(t.contacts.createdBy, campaign.ownerId)) });
    if (c?.domain) {
      await tx.execute(sql`
        UPDATE enrollments e SET status = 'stopped', status_reason = ${`Someone at ${c.domain} replied`}, next_send_at = NULL
        FROM contacts ct
        WHERE ct.id = e.contact_id AND e.campaign_id = ${campaign.id} AND e.status = 'active' AND ct.domain = ${c.domain}`);
    }
  }
  if (target.step === REVIEW_REQUEST_STEP) {
    // a customer answered a review request: there is no contact, so the conversation is read in the mailbox itself
    return { isNew: true, notice: { to: mb.ownerId, input: { kind: "review", title: `${m.fromName || m.fromEmail} answered your review request`, body: `${m.subject} · Read it in ${mb.email}`, href: "/gmb/get-reviews" } } };
  }
  return {
    isNew: true, contactId: target.contactId,
    // only the mailbox owner (who also owns the campaign and contact) hears about it, not every member
    notice: {
      to: mb.ownerId,
      input: {
        kind: "reply", title: `New reply from ${m.fromName || m.fromEmail}`,
        body: [campaign?.name, m.subject].filter(Boolean).join(" · "),
        href: target.contactId ? `/inbox/${target.contactId}` : "/inbox",
      },
    },
  };
}
