// Everything in a Gmail mailbox, for the inbox of an owner who switched "All mail" on: the list, what changed, one email's
// headers. Only headers and Gmail's one-line preview are asked for here, never the text or the files.
import { call, headerMap, snippetOf, type GmailMessage } from "./gmail";
import type { Mailbox } from "./types";

export type FeedMail = {
  providerId: string; key: string; messageIdHeader: string | null; out: boolean; fromName: string; fromEmail: string; to: string;
  subject: string; snippet: string; at: Date; labels: string[]; files: boolean;
};
export type FeedChanges = { added: string[]; gone: string[]; labels: { id: string; add: string[]; drop: string[] }[]; history: string };

const HEADERS = ["From", "To", "Cc", "Subject", "Message-ID", "Content-Type"];
const missing = (e: unknown) => /^Gmail API 404/.test((e as Error).message);
/** Gmail asks to slow down: stop for now, nothing is wrong. */
export const isRateLimit = (e: unknown) => /^Gmail API (429|403)/.test((e as Error).message) && /rate|limit|quota/i.test((e as Error).message);

export async function feedStart(mb: Mailbox): Promise<{ history: string; total: number }> {
  const p = await call<{ historyId?: string; messagesTotal?: number }>(mb, "/profile");
  return { history: String(p.historyId ?? ""), total: p.messagesTotal ?? 0 };
}

/** One page of all emails, newest first. `before` (epoch seconds) goes on from there when Gmail no longer knows the page. */
export async function feedPage(mb: Mailbox, page?: string, before?: number): Promise<{ ids: string[]; next?: string }> {
  const q = new URLSearchParams({ maxResults: "500", includeSpamTrash: "true", q: `-in:chats -in:drafts${before ? ` before:${before + 1}` : ""}` });
  if (page) q.set("pageToken", page);
  const r = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(mb, `/messages?${q}`);
  return { ids: (r.messages ?? []).map((x) => x.id), next: r.nextPageToken };
}

type Entry = { message: { id: string; labelIds?: string[] }; labelIds?: string[] };
/** What happened in the mailbox since `start`. Null: too long ago, Gmail no longer knows. */
export async function feedChanges(mb: Mailbox, start: string): Promise<FeedChanges | null> {
  const added = new Set<string>(), gone = new Set<string>(), labels: FeedChanges["labels"] = [];
  let page = "", history = start;
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ startHistoryId: start, maxResults: "500" });
    if (page) q.set("pageToken", page);
    let r: { historyId?: string; nextPageToken?: string; history?: { id: string; messagesAdded?: Entry[]; messagesDeleted?: Entry[]; labelsAdded?: Entry[]; labelsRemoved?: Entry[] }[] };
    try { r = await call(mb, `/history?${q}`); } catch (e) { if (missing(e)) return null; throw e; }
    for (const h of r.history ?? []) {
      for (const x of h.messagesAdded ?? []) if (!x.message.labelIds?.some((l) => l === "DRAFT" || l === "CHAT")) added.add(x.message.id);
      for (const x of h.messagesDeleted ?? []) { gone.add(x.message.id); added.delete(x.message.id); }
      for (const x of h.labelsAdded ?? []) labels.push({ id: x.message.id, add: x.labelIds ?? [], drop: [] });
      for (const x of h.labelsRemoved ?? []) labels.push({ id: x.message.id, add: [], drop: x.labelIds ?? [] });
      history = h.id;
    }
    page = r.nextPageToken ?? "";
    if (!page) { history = r.historyId ?? history; break; }
  }
  return { added: [...added], gone: [...gone], labels, history };
}

const clean = (s: string | undefined, max: number) => (s ?? "").replace(/\u0000/g, "").slice(0, max);

/** One email without its text. Null: deleted, or a draft or chat. */
export async function feedMail(mb: Mailbox, id: string): Promise<FeedMail | null> {
  const q = new URLSearchParams({ format: "metadata", fields: "id,threadId,labelIds,snippet,internalDate,payload/headers" });
  for (const h of HEADERS) q.append("metadataHeaders", h);
  let m: GmailMessage;
  try { m = await call<GmailMessage>(mb, `/messages/${id}?${q}`); } catch (e) { if (missing(e)) return null; throw e; }
  const labels = m.labelIds ?? [];
  if (labels.includes("DRAFT") || labels.includes("CHAT")) return null;
  const h = headerMap(m.payload?.headers), from = h["from"] ?? "", email = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  return {
    providerId: m.id, key: m.threadId, messageIdHeader: clean(h["message-id"], 1000) || null,
    out: labels.includes("SENT") || email === mb.email.toLowerCase(),
    fromEmail: clean(email, 320), fromName: clean(from.replace(/<[^>]*>/, "").replace(/"/g, "").trim(), 200), to: clean([h["to"], h["cc"]].filter(Boolean).join(", "), 2000),
    subject: clean(h["subject"], 500), snippet: clean(snippetOf(m), 300), at: new Date(Number(m.internalDate || Date.now())),
    labels: labels.filter((l) => !/^Label_/.test(l)), files: /^multipart\/mixed/i.test(h["content-type"] ?? ""),
  };
}

/** Emails that match a search, by Gmail itself: it also looks inside the text and the files. */
export async function feedSearch(mb: Mailbox, words: string): Promise<string[]> {
  const q = new URLSearchParams({ maxResults: "200", includeSpamTrash: "true", q: words });
  return ((await call<{ messages?: { id: string }[] }>(mb, `/messages?${q}`, { signal: AbortSignal.timeout(3000) })).messages ?? []).map((x) => x.id);
}

/** The labels of the email with this Message-ID, in any folder. Null: it has not arrived. */
export async function feedFind(mb: Mailbox, messageId: string): Promise<string[] | null> {
  const q = new URLSearchParams({ maxResults: "1", includeSpamTrash: "true", q: `rfc822msgid:${messageId.replace(/[<>]/g, "")}` });
  const id = (await call<{ messages?: { id: string }[] }>(mb, `/messages?${q}`)).messages?.[0]?.id;
  return id ? (await call<GmailMessage>(mb, `/messages/${id}?format=minimal`)).labelIds ?? [] : null;
}
