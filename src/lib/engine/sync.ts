// Inbox sync: finds replies, auto-replies and bounces for the emails this tool sent, and stops
// sequences accordingly.
import { and, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { getSettings } from "../settings";
import { MailboxAuthError, syncInbox, type InboundMail, type Mailbox } from "../mail";
import { looksLikeAutoReply, looksLikeBounce, looksLikeUnsubscribe, parseBounce } from "../inbound";
import { unsubscribe } from "../track-events";
import { suppress } from "../suppression";
import { findPrice, stripQuoted } from "../price";
import { dealFromReply } from "../deals";
import { adminIds, notify } from "../notify";

type Log = (msg: string) => void;
type SentRow = {
  id: string; messageIdHeader: string | null; threadId: string | null; toEmail: string;
  contactId: string | null; campaignId: string | null; enrollmentId: string | null; sentAt: Date;
};

/** Checks the inboxes that are due, oldest check first. Stops starting new mailboxes after `deadline` (ms epoch). */
export async function syncTick(log: Log, deadline = Infinity): Promise<number> {
  const s = await getSettings();
  const cutoff = new Date(Date.now() - s.inboxSyncMinutes * 60_000);
  const due = await db.select().from(t.mailboxes)
    .where(and(eq(t.mailboxes.status, "active"), or(isNull(t.mailboxes.lastSyncAt), lt(t.mailboxes.lastSyncAt, cutoff))))
    .orderBy(sql`${t.mailboxes.lastSyncAt} ASC NULLS FIRST`);
  let found = 0;
  for (const mb of due) {
    if (Date.now() > deadline) break;
    try {
      const n = await syncMailbox(mb);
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
  }
  return found;
}

export async function syncMailbox(mb: Mailbox): Promise<number> {
  const maps = await buildMaps(mb);
  // full text for bounces and for every reply to something we sent (shown in the inbox, scanned for prices)
  const wantBody = (m: InboundMail) => looksLikeBounce(m) || !!maps.matchReply(m);
  const result = await syncInbox(mb, mb.syncState || {}, wantBody);
  let found = 0;
  for (const m of result.items) {
    try {
      if (await processInbound(mb, m, maps)) found++;
    } catch (e) {
      console.error(`[sync] ${mb.email}: could not process ${m.providerId}:`, e);
    }
  }
  await db.update(t.mailboxes).set({ syncState: result.state, lastSyncAt: new Date() }).where(eq(t.mailboxes.id, mb.id));
  return found;
}

/** Lookup tables of what this mailbox sent in the last 90 days, used to match replies and bounces. */
export async function buildMaps(mb: Mailbox): Promise<Maps> {
  const since = new Date(Date.now() - 90 * 86400_000);
  const sent: SentRow[] = await db.select({
    id: t.messages.id, messageIdHeader: t.messages.messageIdHeader, threadId: t.messages.threadId, toEmail: t.messages.toEmail,
    contactId: t.messages.contactId, campaignId: t.messages.campaignId, enrollmentId: t.messages.enrollmentId, sentAt: t.messages.sentAt,
  }).from(t.messages).where(and(eq(t.messages.mailboxId, mb.id), gte(t.messages.sentAt, since), ne(t.messages.status, "failed")));

  const byMsgId = new Map<string, SentRow>();
  const byThread = new Map<string, SentRow>();
  const byEmail = new Map<string, SentRow>();
  for (const r of sent.sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())) {
    if (r.messageIdHeader) byMsgId.set(r.messageIdHeader.toLowerCase(), r);
    if (r.threadId) byThread.set(r.threadId, r);
    byEmail.set(r.toEmail.toLowerCase(), r); // latest wins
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

/** Handles one inbound email. Returns true when it was a new reply / auto-reply / bounce for something we sent. */
export async function processInbound(mb: Mailbox, m: InboundMail, maps: Maps): Promise<boolean> {
  if (looksLikeBounce(m)) {
    const info = parseBounce(m);
    let target: SentRow | undefined;
    for (const id of info.messageIds) { target = maps.byMsgId.get(id.toLowerCase()); if (target) break; }
    if (!target) for (const r of info.recipients) { target = maps.byEmail.get(r); if (target) break; }
    if (!target && m.threadId) target = maps.byThread.get(m.threadId);
    if (!target) return false;
    const inserted = await db.insert(t.inboundMessages).values({
      mailboxId: mb.id, providerId: m.providerId, kind: "bounce", messageId: target.id, contactId: target.contactId,
      campaignId: target.campaignId, fromEmail: m.fromEmail, fromName: m.fromName, subject: m.subject,
      snippet: info.reason, receivedAt: m.receivedAt,
    }).onConflictDoNothing().returning({ id: t.inboundMessages.id });
    if (!inserted.length) return false;
    await db.update(t.messages).set({ status: "bounced", bouncedAt: m.receivedAt }).where(eq(t.messages.id, target.id));
    await db.insert(t.events).values({ type: "bounce", messageId: target.id, contactId: target.contactId, campaignId: target.campaignId, mailboxId: mb.id, detail: info.reason });
    if (info.hard && target.contactId) {
      await db.update(t.contacts).set({ status: "bounced", updatedAt: new Date() }).where(eq(t.contacts.id, target.contactId));
      await suppress("email", target.toEmail, "bounced", info.reason);
      await db.update(t.enrollments).set({ status: "bounced", statusReason: info.reason, nextSendAt: null })
        .where(and(eq(t.enrollments.contactId, target.contactId), eq(t.enrollments.status, "active")));
    }
    return true;
  }

  const target = maps.matchReply(m);
  if (!target) return false; // not about anything we sent
  const kind = looksLikeAutoReply(m) ? "auto_reply" : looksLikeUnsubscribe(m) ? "unsubscribe" : "reply";
  const bodyText = stripQuoted(m.bodyText).slice(0, 20_000);
  const price = kind === "reply" ? findPrice(bodyText || m.snippet) : null;
  const inserted = await db.insert(t.inboundMessages).values({
    mailboxId: mb.id, providerId: m.providerId, kind, messageId: target.id, contactId: target.contactId,
    campaignId: target.campaignId, fromEmail: m.fromEmail, fromName: m.fromName, subject: m.subject,
    snippet: (m.snippet || bodyText.replace(/\s+/g, " ").trim()).slice(0, 300), receivedAt: m.receivedAt,
    bodyText, messageIdHeader: m.headers["message-id"] || null, threadId: m.threadId ?? null, priceMentioned: price?.text ?? null,
  }).onConflictDoNothing().returning({ id: t.inboundMessages.id });
  if (!inserted.length) return false;
  if (kind === "unsubscribe") {
    await unsubscribe(target.id, { ip: null, ua: "", method: "REPLY" }, `Replied asking to stop: "${(m.snippet || m.subject).slice(0, 120)}"`);
    return true;
  }
  await db.insert(t.events).values({ type: kind, messageId: target.id, contactId: target.contactId, campaignId: target.campaignId, mailboxId: mb.id, detail: m.subject.slice(0, 200) });

  const campaign = target.campaignId ? await db.query.campaigns.findFirst({ where: eq(t.campaigns.id, target.campaignId) }) : undefined;
  const cs = campaign?.settings;
  if (kind === "auto_reply") {
    if (cs?.stopOnAutoReply && target.enrollmentId)
      await db.update(t.enrollments).set({ status: "stopped", statusReason: "Auto-reply received", nextSendAt: null })
        .where(and(eq(t.enrollments.id, target.enrollmentId), eq(t.enrollments.status, "active")));
    return true;
  }

  await db.update(t.messages).set({ repliedAt: sql`coalesce(${t.messages.repliedAt}, ${m.receivedAt})` }).where(eq(t.messages.id, target.id));
  if (target.contactId) {
    try {
      await dealFromReply({ contactId: target.contactId, campaignId: target.campaignId, price, subject: m.subject });
    } catch (e) { console.error("[sync] deal update failed", e); }
  }
  const owner = campaign?.ownerId ?? mb.ownerId;
  await notify(owner ? [owner] : await adminIds(), {
    kind: "reply", title: `New reply from ${m.fromName || m.fromEmail}`,
    body: [campaign?.name, m.subject].filter(Boolean).join(" · "),
    href: target.contactId ? `/inbox/${target.contactId}` : "/inbox",
  });
  if (target.enrollmentId) {
    await db.update(t.enrollments).set({
      repliedAt: sql`coalesce(${t.enrollments.repliedAt}, ${m.receivedAt})`,
      ...(cs?.stopOnReply !== false ? { status: "replied" as const, nextSendAt: null, statusReason: "" } : {}),
    }).where(and(eq(t.enrollments.id, target.enrollmentId), inArray(t.enrollments.status, ["active", "completed"])));
  }
  if (target.contactId && cs?.stopOnReply !== false) {
    // stop this person's other sequences too - they are now in a conversation
    await db.update(t.enrollments).set({ status: "stopped", statusReason: `Replied to "${campaign?.name ?? "a campaign"}"`, nextSendAt: null })
      .where(and(eq(t.enrollments.contactId, target.contactId), eq(t.enrollments.status, "active")));
  }
  if (cs?.stopDomainOnReply && target.contactId && campaign) {
    const c = await db.query.contacts.findFirst({ where: eq(t.contacts.id, target.contactId) });
    if (c?.domain) {
      await db.execute(sql`
        UPDATE enrollments e SET status = 'stopped', status_reason = ${`Someone at ${c.domain} replied`}, next_send_at = NULL
        FROM contacts ct
        WHERE ct.id = e.contact_id AND e.campaign_id = ${campaign.id} AND e.status = 'active' AND ct.domain = ${c.domain}`);
    }
  }
  return true;
}
