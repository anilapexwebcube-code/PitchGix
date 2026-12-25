// The sending engine. Each tick, every mailbox that is due sends at most one email, respecting its
// window, daily (warm-up) limit and random gap. Follow-ups go before first emails and use the same mailbox.
import crypto from "node:crypto";
import { and, desc, eq, isNull, lte, or, sql } from "drizzle-orm";
import { db, pool, t } from "@/db";
import { getSettings, type WorkspaceSettings } from "../settings";
import { effectiveDailyLimit, inWindow, nextWindowStart, randomBetween, startOfLocalDay, startOfNextLocalDay } from "../schedule";
import { htmlToText, render, variableValues } from "../template";
import { appendPixel, clickUrl, isPublicBase, openPixelUrl, rewriteLinks, trackingBase, unsubscribeUrl } from "../tracking";
import { newMessageId } from "../mail/compose";
import { MailboxAuthError, MailboxLimitError, RecipientRejectedError, sendMail, type Mailbox, type OutgoingMail, type SendResult } from "../mail";
import { domainOfEmail, isSuppressed, suppress } from "../suppression";
import { domainAcceptsMail } from "../email-check";
import { PARALLEL, parallel } from "../parallel";

type Enrollment = typeof t.enrollments.$inferSelect;
type Log = (msg: string) => void;

/** Mailboxes that are due, the one that waited longest first, several at a time. Starts no new one after `deadline`. */
export async function sendTick(log: Log, deadline = Infinity): Promise<number> {
  const settings = await getSettings();
  const now = new Date();
  const due = await db.select().from(t.mailboxes)
    .where(and(eq(t.mailboxes.status, "active"), or(isNull(t.mailboxes.nextSendAt), lte(t.mailboxes.nextSendAt, now))))
    .orderBy(sql`${t.mailboxes.nextSendAt} ASC NULLS FIRST`);
  let sent = 0;
  await parallel(due, PARALLEL, async (mb) => {
    try {
      if (await sendForMailbox(mb, settings, log)) sent++;
    } catch (e) {
      log(`[send] ${mb.email}: unexpected error ${(e as Error).stack || e}`);
      await setMailbox(mb.id, { nextSendAt: new Date(Date.now() + 60_000), lastError: (e as Error).message });
    }
  }, () => Date.now() < deadline);
  return sent;
}

const setMailbox = (id: string, v: Partial<typeof t.mailboxes.$inferInsert>) =>
  db.update(t.mailboxes).set(v).where(eq(t.mailboxes.id, id));
const setEnrollment = (id: string, v: Partial<typeof t.enrollments.$inferInsert>) =>
  db.update(t.enrollments).set(v).where(eq(t.enrollments.id, id));

/** What this mailbox sent today, campaigns and review requests together. */
export async function sentToday(mb: Mailbox) {
  const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.messages)
    .where(and(eq(t.messages.mailboxId, mb.id), eq(t.messages.status, "sent"), sql`${t.messages.sentAt} >= ${startOfLocalDay(mb.timezone)}`));
  return r[0]?.n ?? 0;
}

async function claim(mailboxId: string): Promise<Enrollment | null> {
  // Lease the row for 15 minutes so a crash mid-send never sends the same step twice in a row.
  // A mailbox only picks up new contacts of its owner's campaigns (sendStep checks the owner again).
  const r = await pool().query(
    `UPDATE enrollments e SET mailbox_id = $1, next_send_at = now() + interval '15 minutes'
     WHERE e.id = (
       SELECT e2.id FROM enrollments e2 JOIN campaigns c ON c.id = e2.campaign_id
       WHERE e2.status = 'active' AND c.status = 'active' AND e2.next_send_at <= now()
         AND (e2.mailbox_id = $1 OR (e2.mailbox_id IS NULL AND c.mailbox_ids ? $1::text
           AND c.owner_id = (SELECT m.owner_id FROM mailboxes m WHERE m.id = $1)))
       ORDER BY (e2.mailbox_id IS NULL), e2.next_send_at, e2.created_at
       FOR UPDATE OF e2 SKIP LOCKED LIMIT 1)
     RETURNING e.id`,
    [mailboxId],
  );
  if (!r.rows[0]) return null;
  return (await db.query.enrollments.findFirst({ where: eq(t.enrollments.id, r.rows[0].id) })) ?? null;
}

async function sendForMailbox(mb: Mailbox, settings: WorkspaceSettings, log: Log): Promise<boolean> {
  const now = new Date();
  if (!inWindow(mb, now)) {
    const next = nextWindowStart(mb, now);
    await setMailbox(mb.id, { nextSendAt: next ?? new Date(Date.now() + 3600_000) });
    return false;
  }
  const limit = effectiveDailyLimit(mb, now);
  if ((await sentToday(mb)) >= limit) {
    const tomorrow = startOfNextLocalDay(mb.timezone, now);
    await setMailbox(mb.id, { nextSendAt: nextWindowStart(mb, tomorrow) ?? tomorrow });
    return false;
  }

  const enr = await claim(mb.id);
  if (!enr) {
    await setMailbox(mb.id, { nextSendAt: new Date(Date.now() + 30_000) });
    return false;
  }
  return await sendStep(mb, enr, settings, log);
}

type Outbox = { id: string; enrollmentId: string; campaignId: string; contactId: string | null; mailboxId: string; position: number; sentAt: Date };

/** Saves that an email went out and moves the contact to the next step, all in one go. */
async function recordSent(o: Outbox, res?: SendResult) {
  await db.transaction(async (tx) => {
    await tx.update(t.messages).set({
      status: "sent", error: null, sentAt: o.sentAt,
      ...(res ? { messageIdHeader: res.messageIdHeader, providerMessageId: res.providerMessageId ?? null, threadId: res.threadId ?? null } : {}),
    }).where(eq(t.messages.id, o.id));
    await tx.insert(t.events).values({ type: "sent", messageId: o.id, contactId: o.contactId, campaignId: o.campaignId, mailboxId: o.mailboxId, detail: `Step ${o.position + 1}` });
    const nextStep = await tx.query.campaignSteps.findFirst({ where: and(eq(t.campaignSteps.campaignId, o.campaignId), eq(t.campaignSteps.position, o.position + 1)) });
    // a reply that arrived while sending already set the status - keep it
    await tx.update(t.enrollments).set({
      nextStep: o.position + 1, lastSentAt: o.sentAt, attempts: 0,
      nextSendAt: nextStep ? new Date(o.sentAt.getTime() + nextStep.delayMinutes * 60_000) : null,
      status: sql`CASE WHEN ${t.enrollments.status} = 'active' THEN ${nextStep ? "active" : "completed"} ELSE ${t.enrollments.status} END`,
    }).where(eq(t.enrollments.id, o.enrollmentId));
  });
}

async function sendStep(mb: Mailbox, enr: Enrollment, settings: WorkspaceSettings, log: Log): Promise<boolean> {
  const [campaign, contact, step] = await Promise.all([
    db.query.campaigns.findFirst({ where: eq(t.campaigns.id, enr.campaignId) }),
    db.query.contacts.findFirst({ where: eq(t.contacts.id, enr.contactId) }),
    db.query.campaignSteps.findFirst({ where: and(eq(t.campaignSteps.campaignId, enr.campaignId), eq(t.campaignSteps.position, enr.nextStep)) }),
  ]);
  if (!campaign || !contact) {
    await setEnrollment(enr.id, { status: "stopped", statusReason: "Campaign or contact was deleted", nextSendAt: null });
    return false;
  }
  // This step was handed to the mail server earlier but the run ended before that was saved: save it now, never send it twice.
  const unrecorded = await db.query.messages.findFirst({
    where: and(eq(t.messages.enrollmentId, enr.id), eq(t.messages.stepPosition, enr.nextStep), eq(t.messages.status, "sending")),
  });
  if (unrecorded) {
    await recordSent({
      id: unrecorded.id, enrollmentId: enr.id, campaignId: campaign.id, contactId: contact.id,
      mailboxId: unrecorded.mailboxId ?? mb.id, position: enr.nextStep, sentAt: unrecorded.sentAt,
    });
    log(`[send] ${mb.email} -> ${contact.email}: step ${enr.nextStep + 1} had already gone out, recorded now`);
    return false;
  }
  // Each user's data is private: a campaign sends only from its owner's mailboxes to its owner's contacts.
  if (!campaign.ownerId || contact.createdBy !== campaign.ownerId) {
    await setEnrollment(enr.id, { status: "stopped", statusReason: campaign.ownerId ? "Contact belongs to another user" : "The campaign's owner was removed", nextSendAt: null });
    log(`[send] ${mb.email}: skipped an enrollment of "${campaign.name}" - contact or campaign owner does not match`);
    return false;
  }
  if (mb.ownerId !== campaign.ownerId) {
    // hand it back so one of the owner's own mailboxes picks it up (follow-ups then leave the original thread)
    await setEnrollment(enr.id, { mailboxId: null, nextSendAt: new Date() });
    log(`[send] ${mb.email}: released an enrollment of "${campaign.name}" - the mailbox belongs to another user`);
    return false;
  }
  if (!step) {
    await setEnrollment(enr.id, { status: "completed", nextSendAt: null });
    return false;
  }
  if (contact.status !== "active") {
    await setEnrollment(enr.id, { status: "stopped", statusReason: `Contact is ${contact.status}`, nextSendAt: null });
    return false;
  }
  if (await domainAcceptsMail(domainOfEmail(contact.email)) === "no") {
    await db.update(t.contacts).set({ status: "invalid", updatedAt: new Date() }).where(eq(t.contacts.id, contact.id));
    await setEnrollment(enr.id, { status: "failed", statusReason: `${domainOfEmail(contact.email)} has no mail server - the email would bounce`, nextSendAt: null });
    return false;
  }
  const blocked = await isSuppressed(contact.email);
  if (blocked) {
    await setEnrollment(enr.id, { status: "stopped", statusReason: `On the do-not-contact list (${blocked})`, nextSendAt: null });
    return false;
  }

  const prev = enr.nextStep > 0
    ? await db.query.messages.findFirst({
        where: and(eq(t.messages.enrollmentId, enr.id), eq(t.messages.status, "sent")),
        orderBy: desc(t.messages.sentAt),
      })
    : undefined;
  const firstStep = enr.nextStep > 0 && !step.subject.trim()
    ? await db.query.campaignSteps.findFirst({ where: and(eq(t.campaignSteps.campaignId, campaign.id), eq(t.campaignSteps.position, 0)) })
    : undefined;

  // ---- content ----
  const values = variableValues(contact, { name: mb.fromName, email: mb.email });
  const seed = enr.id + ":" + step.position;
  const threaded = enr.nextStep > 0 && !step.subject.trim();
  let subject: string;
  const missing = new Set<string>();
  if (threaded) {
    const base = prev?.subject || render(firstStep?.subject || "", values, { html: false, seed: enr.id + ":0" }).text;
    subject = /^re:/i.test(base) ? base : `Re: ${base}`;
  } else {
    const r = render(step.subject, values, { html: false, seed });
    r.missing.forEach((m) => missing.add(m));
    subject = r.text.trim();
  }
  const body = render(step.bodyHtml, values, { html: true, seed });
  body.missing.forEach((m) => missing.add(m));
  if (missing.size) {
    await setEnrollment(enr.id, {
      status: "failed", nextSendAt: null,
      statusReason: `No value for ${[...missing].map((k) => `{{${k}}}`).join(", ")} - add it to the contact or give a fallback like {{${[...missing][0]}|there}}`,
    });
    return false;
  }
  if (!subject) {
    await setEnrollment(enr.id, { status: "failed", nextSendAt: null, statusReason: "Subject is empty" });
    return false;
  }

  const msgUuid = crypto.randomUUID();
  const base = trackingBase(settings.trackingBaseUrl);
  const cs = campaign.settings;
  let html = body.text;
  if (mb.signatureHtml.trim()) html += `<div>${mb.signatureHtml}</div>`;
  // Without a public address, tracking and unsubscribe links would be broken: leave them out and use "reply unsubscribe".
  const reachable = isPublicBase(base);
  const unsubByLink = cs.includeUnsubscribe && reachable && settings.unsubscribeMode !== "reply";
  const unsubMailto = `mailto:${mb.replyTo || mb.email}?subject=unsubscribe`;
  const footer: string[] = [];
  if (cs.includeUnsubscribe) {
    if (unsubByLink) {
      const url = unsubscribeUrl(base, msgUuid);
      footer.push(settings.unsubscribeHtml.replace(/\{\{\s*unsubscribe_url\s*\}\}/g, url).replace(/<a\b/gi, "<a data-om-skip"));
    } else {
      footer.push(settings.replyUnsubscribeHtml);
    }
    const addr = [settings.companyName, settings.companyAddress].filter((x) => x.trim()).join(", ");
    if (addr) footer.push(addr.replace(/</g, "&lt;"));
  }
  if (footer.length) html += `<p style="font-size:12px;color:#888;margin-top:24px">${footer.join("<br>")}</p>`;
  const text = htmlToText(html);
  if (cs.trackClicks && reachable) html = rewriteLinks(html, (u) => clickUrl(base, msgUuid, u));
  if (cs.trackOpens && reachable) html = appendPixel(html, openPixelUrl(base, msgUuid));
  const finalHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${html}</div>`;

  const headers: Record<string, string> = {};
  if (cs.includeUnsubscribe && settings.addListUnsubscribeHeader) {
    if (unsubByLink) {
      headers["List-Unsubscribe"] = `<${unsubscribeUrl(base, msgUuid)}>, <${unsubMailto}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    } else {
      headers["List-Unsubscribe"] = `<${unsubMailto}>`; // RFC 2369 mailto form - works without a website
    }
  }
  const messageId = newMessageId(msgUuid, mb.email);
  const mail: OutgoingMail = {
    from: { name: mb.fromName, email: mb.email },
    to: { email: contact.email, name: [contact.firstName, contact.lastName].filter(Boolean).join(" ") || undefined },
    replyTo: mb.replyTo,
    subject, html: finalHtml, text, messageId, headers,
    inReplyTo: threaded && prev?.messageIdHeader ? prev.messageIdHeader : null,
    references: threaded && prev?.messageIdHeader ? [prev.messageIdHeader] : [],
    // a provider thread id only means something in the mailbox that sent the earlier email
    threadId: threaded && prev?.mailboxId === mb.id ? prev.threadId : null,
  };

  // ---- send ----
  const now = new Date();
  const gapUntil = new Date(now.getTime() + randomBetween(mb.minGapSec, mb.maxGapSec) * 1000);
  // Written before sending. If this fails nothing is sent; if the run stops after sending, the row shows it went out.
  await db.insert(t.messages).values({
    id: msgUuid, campaignId: campaign.id, enrollmentId: enr.id, stepPosition: step.position, contactId: contact.id,
    mailboxId: mb.id, toEmail: contact.email, subject, bodyHtml: finalHtml, status: "sending", sentAt: now, messageIdHeader: messageId,
  });
  let res: SendResult;
  try {
    res = await sendMail(mb, mail);
  } catch (err) {
    const msg = (err as Error).message || String(err);
    if (err instanceof RecipientRejectedError) {
      await db.update(t.messages).set({ status: "bounced", error: msg, bouncedAt: now, messageIdHeader: null }).where(eq(t.messages.id, msgUuid));
      await db.insert(t.events).values({ type: "bounce", messageId: msgUuid, contactId: contact.id, campaignId: campaign.id, mailboxId: mb.id, detail: "Rejected at send time: " + msg.slice(0, 300) });
      await db.update(t.contacts).set({ status: "bounced", updatedAt: now }).where(eq(t.contacts.id, contact.id));
      await suppress("email", contact.email, "bounced", msg.slice(0, 200));
      await setEnrollment(enr.id, { status: "bounced", statusReason: "Address rejected by the receiving server", nextSendAt: null });
      await setMailbox(mb.id, { nextSendAt: gapUntil });
      log(`[send] ${mb.email} -> ${contact.email}: rejected (${msg})`);
      return false;
    }
    await db.delete(t.messages).where(eq(t.messages.id, msgUuid)); // it did not go out
    await db.insert(t.events).values({ type: "failed", contactId: contact.id, campaignId: campaign.id, mailboxId: mb.id, detail: msg.slice(0, 500) });
    // first emails may be retried from another mailbox; follow-ups stay on theirs to keep the thread
    const release = enr.nextStep === 0 ? { mailboxId: null } : {};
    if (err instanceof MailboxAuthError) {
      await setMailbox(mb.id, { status: "error", lastError: msg });
      await setEnrollment(enr.id, { nextSendAt: new Date(), ...release });
      log(`[send] ${mb.email}: mailbox paused - ${msg}`);
      return false;
    }
    if (err instanceof MailboxLimitError) {
      // not the contact's fault: no attempt counted, the mailbox rests for an hour
      await setMailbox(mb.id, { nextSendAt: new Date(Date.now() + 3600_000), lastError: msg.slice(0, 500) });
      await setEnrollment(enr.id, { nextSendAt: new Date(), ...release });
      log(`[send] ${mb.email}: resting for an hour - ${msg}`);
      return false;
    }
    const attempts = enr.attempts + 1;
    if (attempts >= 3) {
      await setEnrollment(enr.id, { status: "failed", statusReason: `Send failed 3 times: ${msg.slice(0, 300)}`, attempts, nextSendAt: null });
    } else {
      await setEnrollment(enr.id, { attempts, nextSendAt: new Date(Date.now() + attempts * 30 * 60_000), ...release });
    }
    await setMailbox(mb.id, { nextSendAt: new Date(Date.now() + 5 * 60_000), lastError: msg.slice(0, 500) });
    log(`[send] ${mb.email} -> ${contact.email}: failed (${msg})`);
    return false;
  }

  // ---- it went out: from here on a problem must never lead to sending it again ----
  const sent: Outbox = { id: msgUuid, enrollmentId: enr.id, campaignId: campaign.id, contactId: contact.id, mailboxId: mb.id, position: step.position, sentAt: now };
  for (let attempt = 1; ; attempt++) {
    try {
      await recordSent(sent, { ...res, threadId: res.threadId ?? (threaded && prev?.mailboxId === mb.id ? prev.threadId ?? null : null) });
      break;
    } catch (e) {
      if (attempt >= 3) {
        // the "sending" row stays; the next run for this contact records it (see `unrecorded`)
        log(`[send] ${mb.email} -> ${contact.email}: sent, but could not be recorded yet (${(e as Error).message})`);
        break;
      }
      await new Promise((r) => setTimeout(r, attempt * 500));
    }
  }
  await setMailbox(mb.id, { nextSendAt: gapUntil, lastError: null, ...(mb.warmupEnabled && !mb.warmupStartedAt ? { warmupStartedAt: now } : {}) });
  log(`[send] ${mb.email} -> ${contact.email} (${campaign.name}, step ${step.position + 1})`);
  return true;
}

/** Active campaigns with nothing left to send become "completed". */
export async function completeFinishedCampaigns() {
  await pool().query(
    `UPDATE campaigns c SET status = 'completed', updated_at = now()
     WHERE c.status = 'active'
       AND EXISTS (SELECT 1 FROM enrollments e WHERE e.campaign_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.campaign_id = c.id AND e.status = 'active')`,
  );
}
