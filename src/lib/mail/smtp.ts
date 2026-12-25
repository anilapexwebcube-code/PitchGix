// Any mailbox reachable over SMTP (sending) + IMAP (replies / bounces): Gmail or Workspace with an
// App Password, Zoho, Hostinger, cPanel mail, Outlook where SMTP AUTH is allowed, etc.
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { decrypt } from "../crypto";
import { buildMime, parseIdList } from "./compose";
import {
  MailboxAuthError, MailboxLimitError, RecipientRejectedError, type InboundMail, type Mailbox, type OutgoingMail, type SendResult, type SyncResult,
} from "./types";

type SmtpError = Error & { code?: string; command?: string; responseCode?: number; response?: string; rejected?: string[] };

// "5.4.5 Daily user sending limit exceeded" and the like: about the sender, at whatever point the server says it.
const SENDING_LIMIT = /\b[45]\.4\.5\b|\b(sending|daily|hourly)\b[^.]{0,40}\b(limit|quota)\b/i;
// refused because of who sends or what is in the email, not because the address is wrong
const NOT_THE_RECIPIENT = /\b5\.(7|3)\.\d+\b|spamhaus|blacklist|block ?list|blocked using|relay(ing)? (access )?(denied|not permitted)/i;

/**
 * What a failed SMTP send means. Only a permanent refusal of the recipient (RCPT TO) is a bounce: that blocks the
 * contact for good, so a refused sender (MAIL FROM), a sending limit or a policy block must never count as one.
 */
export function smtpFailure(e: SmtpError): Error {
  const text = e.response || e.message;
  const code = e.responseCode ?? 0;
  if (e.code === "EAUTH") return new MailboxAuthError("SMTP login failed: " + text);
  if (SENDING_LIMIT.test(text)) return new MailboxLimitError("Sending limit reached: " + text);
  if (e.command === "MAIL FROM" && (code === 552 || /\b5\.3\.4\b/.test(text))) return new Error(text); // this email is too big
  if (e.command === "MAIL FROM" && code >= 500) return new MailboxAuthError("The mail server refused this sender: " + text);
  if (e.command === "MAIL FROM" && code >= 400) return new MailboxLimitError("The mail server does not take mail from this sender right now: " + text);
  if (e.code === "EENVELOPE" && e.command === "RCPT TO" && code >= 500 && !NOT_THE_RECIPIENT.test(text)) return new RecipientRejectedError(text);
  return new Error(text);
}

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

export function imap(mb: Mailbox) {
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
  const to = [m.to, ...(m.alsoTo ?? []), ...(m.cc ?? []), ...(m.bcc ?? [])].map((p) => p.email);
  let refused: string[];
  try {
    const info = await transport(mb).sendMail({ envelope: { from: mb.email, to }, raw });
    refused = (info.rejected ?? []).map((r) => String(r).toLowerCase());
  } catch (err) {
    throw smtpFailure(err as SmtpError);
  }
  if (mb.saveSentCopy && mb.imapHost) await appendToSent(mb, m.bcc?.length ? await buildMime(m, true) : raw).catch((e) => console.warn(`[smtp] could not save sent copy for ${mb.email}: ${e.message}`));
  return { messageIdHeader: m.messageId, ...(refused.length ? { refused } : {}) };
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

export function parseHeaderBlock(buf?: Buffer): Record<string, string> {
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

/** One received email as it arrived, or null when it is no longer there. `id` is "uidvalidity:uid" for the inbox, with ":folder" behind it elsewhere. */
export async function readSmtpOriginal(mb: Mailbox, id: string): Promise<Buffer | null> {
  if (!mb.imapHost) return null;
  const [validity, uid, folder] = id.split(":");
  const c = imap(mb);
  await c.connect();
  try {
    const lock = await c.getMailboxLock(folder ? decodeURIComponent(folder) : "INBOX");
    try {
      if (!c.mailbox || String(c.mailbox.uidValidity) !== validity) return null;
      const msg = await c.fetchOne(uid, { uid: true, source: { maxLength: 40_000_000 } }, { uid: true });
      return msg && msg.source ? msg.source : null;
    } finally { lock.release(); }
  } finally {
    await c.logout().catch(() => {});
  }
}

/** Where the email with this Message-ID is: in the junk folder or in the inbox. Null: it has not arrived. */
export async function findImap(mb: Mailbox, messageId: string): Promise<"spam" | "inbox" | null> {
  const c = imap(mb);
  await c.connect();
  try {
    const junk = (await c.list()).find((b) => b.specialUse === "\\Junk" || /(^|[./])(junk|spam|junk e-?mail|bulk mail)$/i.test(b.path));
    for (const [path, place] of [["INBOX", "inbox"], ...(junk ? [[junk.path, "spam"]] : [])] as [string, "inbox" | "spam"][]) {
      const lock = await c.getMailboxLock(path);
      try { if (((await c.search({ header: { "message-id": messageId } }, { uid: true })) || []).length) return place; } finally { lock.release(); }
    }
    return null;
  } finally { await c.logout().catch(() => undefined); }
}

/**
 * New messages in INBOX since the last sync. `wantBody` decides (from headers) whether the text is needed,
 * e.g. for a bounce or a reply snippet, so ordinary mail is never downloaded in full.
 */
export async function syncImap(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => Promise<boolean>, deadline = Infinity): Promise<SyncResult> {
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
      uids.sort((a, b) => a - b); // oldest first, so a sync that stops early continues from there
      for (const uid of uids.slice(0, 500)) {
        if (maxUid > lastUid && Date.now() > deadline) break;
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
        if (await wantBody(item)) {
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
