// Any mailbox reachable over SMTP (sending) + IMAP (replies / bounces): Gmail or Workspace with an
// App Password, Zoho, Hostinger, cPanel mail, Outlook where SMTP AUTH is allowed, etc.
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { decrypt } from "../crypto";
import { buildMime, parseIdList } from "./compose";
import {
  MailboxAuthError, RecipientRejectedError, type InboundMail, type Mailbox, type OutgoingMail, type SendResult, type SyncResult,
} from "./types";

type SmtpError = Error & { code?: string; responseCode?: number; response?: string; rejected?: string[] };

function password(mb: Mailbox) {
  if (!mb.secretEnc) throw new MailboxAuthError("No password saved for this mailbox");
  return decrypt(mb.secretEnc);
}

function transport(mb: Mailbox) {
  return nodemailer.createTransport({
    host: mb.smtpHost!, port: mb.smtpPort!, secure: !!mb.smtpSecure,
    auth: { user: mb.username || mb.email, pass: password(mb) },
    connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000,
  });
}

function imap(mb: Mailbox) {
  return new ImapFlow({
    host: mb.imapHost!, port: mb.imapPort!, secure: !!mb.imapSecure,
    auth: { user: mb.username || mb.email, pass: password(mb) },
    logger: false, connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 120_000,
  });
}

export async function verifySmtp(mb: Mailbox) {
  try {
    await transport(mb).verify();
  } catch (e) {
    throw new Error("SMTP: " + (e as Error).message);
  }
  if (mb.imapHost) {
    const c = imap(mb);
    try {
      await c.connect();
      await c.logout();
    } catch (e) {
      throw new Error("IMAP: " + ((e as { responseText?: string }).responseText || (e as Error).message));
    }
  }
}

export async function sendSmtp(mb: Mailbox, m: OutgoingMail): Promise<SendResult> {
  const raw = await buildMime(m);
  try {
    await transport(mb).sendMail({ envelope: { from: mb.email, to: [m.to.email] }, raw });
  } catch (err) {
    const e = err as SmtpError;
    const text = e.response || e.message;
    if (e.code === "EAUTH") throw new MailboxAuthError("SMTP login failed: " + text);
    if (e.code === "EENVELOPE" && e.responseCode && e.responseCode >= 500) throw new RecipientRejectedError(text);
    throw new Error(text);
  }
  if (mb.saveSentCopy && mb.imapHost) await appendToSent(mb, raw).catch((e) => console.warn(`[smtp] could not save sent copy for ${mb.email}: ${e.message}`));
  return { messageIdHeader: m.messageId };
}

async function appendToSent(mb: Mailbox, raw: Buffer) {
  const c = imap(mb);
  await c.connect();
  try {
    const boxes = await c.list();
    const sent = boxes.find((b) => b.specialUse === "\\Sent") || boxes.find((b) => /^(sent|sent items|sent messages|inbox\.sent)$/i.test(b.path));
    if (sent) await c.append(sent.path, raw, ["\\Seen"]);
  } finally {
    await c.logout().catch(() => {});
  }
}

const HEADER_NAMES = ["from", "subject", "in-reply-to", "references", "auto-submitted", "x-autoreply", "x-autorespond",
  "precedence", "content-type", "x-failed-recipients", "message-id"];

function parseHeaderBlock(buf?: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  if (!buf) return out;
  const unfolded = buf.toString("utf8").replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) {
      const k = line.slice(0, i).trim().toLowerCase();
      out[k] = out[k] ? out[k] + " " + line.slice(i + 1).trim() : line.slice(i + 1).trim();
    }
  }
  return out;
}

/**
 * New messages in INBOX since the last sync. `wantBody` decides (from headers) whether the text is needed,
 * e.g. for a bounce or a reply snippet, so ordinary mail is never downloaded in full.
 */
export async function syncImap(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => boolean): Promise<SyncResult> {
  if (!mb.imapHost) return { items: [], state };
  const c = imap(mb);
  await c.connect();
  const items: InboundMail[] = [];
  const next = { ...state };
  try {
    const lock = await c.getMailboxLock("INBOX");
    try {
      const box = c.mailbox;
      if (!box) return { items, state };
      const validity = String(box.uidValidity);
      const lastUid = state.uidValidity === validity ? Number(state.lastUid || 0) : 0;
      let uids: number[];
      if (lastUid > 0) {
        uids = ((await c.search({ uid: `${lastUid + 1}:*` }, { uid: true })) || []).filter((u) => u > lastUid);
      } else {
        uids = (await c.search({ since: new Date(Date.now() - 3 * 86400_000) }, { uid: true })) || [];
      }
      let maxUid = lastUid;
      for (const uid of uids.slice(0, 500)) {
        const msg = await c.fetchOne(String(uid), { uid: true, envelope: true, internalDate: true, headers: HEADER_NAMES }, { uid: true });
        if (!msg) continue;
        maxUid = Math.max(maxUid, msg.uid);
        const h = parseHeaderBlock(msg.headers);
        const from = msg.envelope?.from?.[0];
        const item: InboundMail = {
          providerId: `${validity}:${msg.uid}`,
          fromEmail: (from?.address || "").toLowerCase(),
          fromName: from?.name || "",
          subject: msg.envelope?.subject || "",
          snippet: "",
          receivedAt: msg.internalDate instanceof Date ? msg.internalDate : new Date(msg.internalDate || Date.now()),
          inReplyTo: [...parseIdList(h["in-reply-to"]), ...parseIdList(h["references"])],
          headers: h,
          bodyText: "",
        };
        if (wantBody(item)) {
          const full = await c.fetchOne(String(uid), { uid: true, source: { maxLength: 400_000 } }, { uid: true });
          if (full && full.source) {
            const parsed = await simpleParser(full.source);
            // a bounce report keeps the status code, failed recipient and original headers in attachments
            const reportParts = (parsed.attachments || [])
              .filter((a) => /delivery-status|rfc822/i.test(a.contentType))
              .map((a) => a.content.toString("utf8").slice(0, 20_000));
            item.bodyText = [parsed.text || "", ...reportParts].join("\n").slice(0, 40_000);
            item.snippet = item.bodyText.replace(/\s+/g, " ").trim().slice(0, 300);
          }
        }
        items.push(item);
      }
      next.uidValidity = validity;
      next.lastUid = maxUid;
    } finally {
      lock.release();
    }
  } finally {
    await c.logout().catch(() => {});
  }
  return { items, state: next };
}
