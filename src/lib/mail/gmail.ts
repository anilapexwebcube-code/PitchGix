// Google Workspace / Gmail through the Gmail API (OAuth).
import { accessToken, forgetToken } from "./oauth";
import { buildMime, parseIdList } from "./compose";
import { htmlToText } from "../template";
import {
  MailboxAuthError, RecipientRejectedError, type InboundMail, type Mailbox, type OutgoingMail, type SendResult, type SyncResult,
} from "./types";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export async function call<T>(mb: Mailbox, path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken(mb);
  const res = await fetch(path.startsWith("https://") ? path : API + path, {
    // reads give up after 15 s; a send never does, because giving up on one that went through would send it twice
    ...(init?.method ? {} : { signal: AbortSignal.timeout(15_000) }),
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (res.ok) return (await res.text().then((x) => (x ? JSON.parse(x) : {}))) as T; // some changes answer with nothing
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  const msg = `Gmail API ${res.status}: ${body.error?.message || res.statusText}`;
  if (res.status === 401) { forgetToken(mb.id); throw new MailboxAuthError(msg); }
  if (res.status === 403 && !/rate|limit/i.test(msg)) throw new MailboxAuthError(msg);
  throw new Error(msg);
}

type Header = { name: string; value: string };
export type GmailMessage = {
  id: string; threadId: string; snippet?: string; internalDate?: string; labelIds?: string[];
  payload?: { headers?: Header[]; mimeType?: string; body?: { data?: string }; parts?: GmailMessage["payload"][] };
};

export const headerMap = (hs: Header[] = []) => Object.fromEntries(hs.map((h) => [h.name.toLowerCase(), h.value]));

export async function verifyGmail(mb: Mailbox) {
  await call(mb, "/profile");
}

/** An email with files goes to the upload address: the ordinary one takes about 5 MB. */
const UPLOAD_FROM = 3_000_000;
const small = (mime: Buffer, threadId?: string | null): [string, RequestInit] =>
  ["/messages/send", { method: "POST", body: JSON.stringify({ raw: mime.toString("base64url"), ...(threadId ? { threadId } : {}) }) }];
function upload(mime: Buffer, threadId?: string | null): [string, RequestInit] {
  const edge = `pgx${crypto.randomUUID()}`;
  const body = Buffer.concat([
    Buffer.from(`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(threadId ? { threadId } : {})}\r\n--${edge}\r\nContent-Type: message/rfc822\r\n\r\n`),
    mime, Buffer.from(`\r\n--${edge}--`),
  ]);
  return ["https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart",
    { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${edge}` }, body: new Uint8Array(body) }];
}

/** One received email as it arrived, or null when it was deleted. */
export async function readGmailOriginal(mb: Mailbox, id: string): Promise<Buffer | null> {
  try {
    const m = await call<{ raw?: string }>(mb, `/messages/${encodeURIComponent(id)}?format=raw`);
    return m.raw ? Buffer.from(m.raw, "base64url") : null;
  } catch (e) {
    if (/^Gmail API 404/.test((e as Error).message)) return null;
    throw e;
  }
}

export async function sendGmail(mb: Mailbox, m: OutgoingMail): Promise<SendResult> {
  const mime = await buildMime(m, true);
  let sent: { id: string; threadId: string };
  try {
    sent = await call<{ id: string; threadId: string }>(mb, ...(mime.length > UPLOAD_FROM ? upload(mime, m.threadId) : small(mime, m.threadId)));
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

export const snippetOf = (m: GmailMessage) => (m.snippet || "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Messages read at the same time: well under Gmail's limit per user. */
const AT_ONCE = 5;

export async function syncGmail(mb: Mailbox, state: Record<string, unknown>, wantBody: (m: InboundMail) => Promise<boolean>, deadline = Infinity): Promise<SyncResult> {
  const since = typeof state.since === "number" ? state.since : Math.floor(Date.now() / 1000) - 3 * 86400;
  const startedAt = Math.floor(Date.now() / 1000);
  const ids: string[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ q: `in:inbox after:${since - 300}`, maxResults: "500" });
    if (pageToken) q.set("pageToken", pageToken);
    const page = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(mb, `/messages?${q}`);
    ids.push(...(page.messages || []).map((x) => x.id));
    pageToken = page.nextPageToken || "";
  } while (pageToken && ids.length < 5000);
  // what the last sync had no time for comes first, then the new ones, oldest first (Gmail lists the newest first)
  const left = Array.isArray(state.pending) ? state.pending.map(String) : [];
  const todo = [...new Set([...left, ...ids.reverse()])];

  const items: InboundMail[] = [];
  const self = mb.email.toLowerCase();
  const read = async (id: string): Promise<InboundMail | null> => {
    const q = new URLSearchParams({ format: "metadata" });
    for (const h of META_HEADERS) q.append("metadataHeaders", h);
    const msg = await call<GmailMessage>(mb, `/messages/${id}?${q}`).catch((e: Error) => {
      if (/^Gmail API 404/.test(e.message)) return null; // deleted since it was listed
      throw e;
    });
    if (!msg) return null;
    const h = headerMap(msg.payload?.headers);
    const fromRaw = h["from"] || "";
    const fromEmail = (fromRaw.match(/<([^>]+)>/)?.[1] || fromRaw).trim().toLowerCase();
    if (fromEmail === self) return null;
    const item: InboundMail = {
      providerId: msg.id,
      fromEmail,
      fromName: fromRaw.replace(/<[^>]+>/, "").replace(/"/g, "").trim(),
      subject: h["subject"] || "",
      snippet: snippetOf(msg),
      receivedAt: new Date(Number(msg.internalDate || Date.now())),
      inReplyTo: [...parseIdList(h["in-reply-to"]), ...parseIdList(h["references"])],
      threadId: msg.threadId,
      headers: h,
      bodyText: "",
    };
    if (await wantBody(item)) {
      const full = await call<GmailMessage>(mb, `/messages/${id}?format=full`);
      item.bodyText = bodyTextOf(full.payload).slice(0, 40_000);
    }
    return item;
  };
  let done = 0;
  while (done < todo.length && (!done || Date.now() < deadline)) {
    try {
      for (const item of await Promise.all(todo.slice(done, done + AT_ONCE).map(read))) if (item) items.push(item);
    } catch (e) {
      // keep what was read; the next sync starts with this batch and reports the error if it is still there
      if (!done || e instanceof MailboxAuthError) throw e;
      break;
    }
    done += AT_ONCE;
  }
  return { items, state: { ...state, since: startedAt, pending: todo.slice(done) } };
}
