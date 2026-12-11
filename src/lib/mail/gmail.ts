// Google Workspace / Gmail through the Gmail API (OAuth).
import { accessToken, forgetToken } from "./oauth";
import { buildMime, parseIdList } from "./compose";
import { htmlToText } from "../template";
import {
  MailboxAuthError, RecipientRejectedError, type InboundMail, type Mailbox, type OutgoingMail, type SendResult, type SyncResult,
} from "./types";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

async function call<T>(mb: Mailbox, path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken(mb);
  const res = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (res.ok) return (await res.json()) as T;
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  const msg = `Gmail API ${res.status}: ${body.error?.message || res.statusText}`;
  if (res.status === 401) { forgetToken(mb.id); throw new MailboxAuthError(msg); }
  if (res.status === 403 && !/rate|limit/i.test(msg)) throw new MailboxAuthError(msg);
  throw new Error(msg);
}

type Header = { name: string; value: string };
type GmailMessage = {
  id: string; threadId: string; snippet?: string; internalDate?: string; labelIds?: string[];
  payload?: { headers?: Header[]; mimeType?: string; body?: { data?: string }; parts?: GmailMessage["payload"][] };
};

const headerMap = (hs: Header[] = []) => Object.fromEntries(hs.map((h) => [h.name.toLowerCase(), h.value]));

export async function verifyGmail(mb: Mailbox) {
  await call(mb, "/profile");
}

export async function sendGmail(mb: Mailbox, m: OutgoingMail): Promise<SendResult> {
  const raw = (await buildMime(m)).toString("base64url");
  let sent: { id: string; threadId: string };
  try {
    sent = await call<{ id: string; threadId: string }>(mb, "/messages/send", {
      method: "POST", body: JSON.stringify(m.threadId ? { raw, threadId: m.threadId } : { raw }),
    });
  } catch (e) {
    if (/Invalid To header|invalid.*recipient/i.test((e as Error).message)) throw new RecipientRejectedError((e as Error).message);
    throw e;
  }
  // Gmail may set its own Message-ID; read back the one actually used so replies can be matched.
  let messageIdHeader = m.messageId;
  try {
    const meta = await call<GmailMessage>(mb, `/messages/${sent.id}?format=metadata&metadataHeaders=Message-ID`);
    messageIdHeader = headerMap(meta.payload?.headers)["message-id"] || messageIdHeader;
  } catch { /* keep ours */ }
  return { messageIdHeader, providerMessageId: sent.id, threadId: sent.threadId };
}

/** Plain text of a message; HTML-only messages are converted. */
function bodyTextOf(p?: GmailMessage["payload"]): string {
  const plain = textOf(p);
  if (plain.trim()) return plain;
  return htmlToText(htmlOf(p));
}

function htmlOf(p?: GmailMessage["payload"]): string {
  if (!p) return "";
  let out = "";
  if (p.body?.data && /^text\/html/i.test(p.mimeType || "")) out += Buffer.from(p.body.data, "base64url").toString("utf8");
  for (const part of p.parts || []) out += htmlOf(part);
  return out;
}

function textOf(p?: GmailMessage["payload"]): string {
  if (!p) return "";
  let out = "";
  if (p.body?.data && /^(text\/plain|message\/delivery-status|text\/rfc822-headers|message\/rfc822)/i.test(p.mimeType || ""))
    out += Buffer.from(p.body.data, "base64url").toString("utf8") + "\n";
  for (const part of p.parts || []) out += textOf(part);
  return out;
}

const META_HEADERS = ["From", "Subject", "In-Reply-To", "References", "Auto-Submitted", "X-Autoreply", "X-Autorespond",
  "Precedence", "Content-Type", "X-Failed-Recipients", "Message-ID"];

export async function syncGmail(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => boolean): Promise<SyncResult> {
  const since = typeof state.since === "number" ? state.since : Math.floor(Date.now() / 1000) - 3 * 86400;
  const startedAt = Math.floor(Date.now() / 1000);
  const ids: string[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ q: `in:inbox after:${since - 300}`, maxResults: "100" });
    if (pageToken) q.set("pageToken", pageToken);
    const page = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(mb, `/messages?${q}`);
    ids.push(...(page.messages || []).map((x) => x.id));
    pageToken = page.nextPageToken || "";
  } while (pageToken && ids.length < 1000);

  const items: InboundMail[] = [];
  const self = mb.email.toLowerCase();
  for (const id of ids) {
    const q = new URLSearchParams({ format: "metadata" });
    for (const h of META_HEADERS) q.append("metadataHeaders", h);
    const msg = await call<GmailMessage>(mb, `/messages/${id}?${q}`);
    const h = headerMap(msg.payload?.headers);
    const fromRaw = h["from"] || "";
    const fromEmail = (fromRaw.match(/<([^>]+)>/)?.[1] || fromRaw).trim().toLowerCase();
    if (fromEmail === self) continue;
    const item: InboundMail = {
      providerId: msg.id,
      fromEmail,
      fromName: fromRaw.replace(/<[^>]+>/, "").replace(/"/g, "").trim(),
      subject: h["subject"] || "",
      snippet: (msg.snippet || "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
      receivedAt: new Date(Number(msg.internalDate || Date.now())),
      inReplyTo: [...parseIdList(h["in-reply-to"]), ...parseIdList(h["references"])],
      threadId: msg.threadId,
      headers: h,
      bodyText: "",
    };
    if (wantBody(item)) {
      const full = await call<GmailMessage>(mb, `/messages/${id}?format=full`);
      item.bodyText = bodyTextOf(full.payload).slice(0, 40_000);
    }
    items.push(item);
  }
  return { items, state: { ...state, since: startedAt } };
}
