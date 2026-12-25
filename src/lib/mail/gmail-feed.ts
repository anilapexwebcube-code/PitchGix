// Everything in a Gmail mailbox, for its owner's inbox: the list, what changed, one email's headers, and the changes the
// user makes here. Reading asks only for headers and Gmail's one-line preview, never the text or the files.
import { parallel } from "../parallel";
import type { Applied, FeedMail, Job, Remote } from "./feed";
import { call, headerMap, snippetOf, type GmailMessage } from "./gmail";
import type { Mailbox } from "./types";

export type FeedChanges = { added: string[]; gone: string[]; labels: { id: string; add: string[]; drop: string[] }[]; history: string };

const HEADERS = ["From", "To", "Cc", "Subject", "Message-ID", "Content-Type"];
const missing = (e: unknown) => /^Gmail API 404/.test((e as Error).message);
/** The mailbox asks to slow down: stop for now, nothing is wrong. */
export const isRateLimit = (e: unknown) => /^Microsoft Graph (429|503)/.test((e as Error).message) || (/^Gmail API (429|403)/.test((e as Error).message) && /rate|limit|quota/i.test((e as Error).message));

export async function feedStart(mb: Mailbox): Promise<{ history: string; total: number }> {
  const p = await call<{ historyId?: string; messagesTotal?: number }>(mb, "/profile");
  return { history: String(p.historyId ?? ""), total: p.messagesTotal ?? 0 };
}

/** One page of all emails, newest first. `before` (epoch seconds) goes on from there when Gmail no longer knows the page. */
export async function feedPage(mb: Mailbox, page?: string, before?: number): Promise<{ ids: string[]; next?: string }> {
  const q = new URLSearchParams({ maxResults: "500", includeSpamTrash: "true", q: `-in:chats${before ? ` before:${before + 1}` : ""}` });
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
      for (const x of h.messagesAdded ?? []) if (!x.message.labelIds?.includes("CHAT")) added.add(x.message.id);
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

/** One email without its text. Null: deleted, or a chat. */
export async function feedMail(mb: Mailbox, id: string): Promise<FeedMail | null> {
  const q = new URLSearchParams({ format: "metadata", fields: "id,threadId,labelIds,snippet,internalDate,payload/headers" });
  for (const h of HEADERS) q.append("metadataHeaders", h);
  let m: GmailMessage;
  try { m = await call<GmailMessage>(mb, `/messages/${id}?${q}`); } catch (e) { if (missing(e)) return null; throw e; }
  const labels = m.labelIds ?? [];
  if (labels.includes("CHAT")) return null;
  const h = headerMap(m.payload?.headers), from = h["from"] ?? "", email = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  return {
    providerId: m.id, key: m.threadId, messageIdHeader: clean(h["message-id"], 1000) || null,
    out: labels.includes("SENT") || email === mb.email.toLowerCase(),
    fromEmail: clean(email, 320), fromName: clean(from.replace(/<[^>]*>/, "").replace(/"/g, "").trim(), 200), to: clean([h["to"], h["cc"]].filter(Boolean).join(", "), 2000),
    subject: clean(h["subject"], 500), snippet: clean(snippetOf(m), 300), at: new Date(Number(m.internalDate || Date.now())),
    labels, files: /^multipart\/mixed/i.test(h["content-type"] ?? ""),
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

// ---------- changes ----------

type GLabel = { id: string; name: string; type?: string; color?: { backgroundColor?: string } };
/** The user's own labels in Gmail. */
export async function gmailLabels(mb: Mailbox): Promise<Remote[]> {
  const all = (await call<{ labels?: GLabel[] }>(mb, "/labels")).labels ?? [];
  return all.filter((l) => l.type === "user").map((l) => ({ remote: l.id, name: l.name, color: l.color?.backgroundColor }));
}
/** Makes a label in Gmail, or finds the one with this name. */
export async function makeGmailLabel(mb: Mailbox, name: string): Promise<string> {
  const known = (await gmailLabels(mb)).find((l) => l.name.toLowerCase() === name.toLowerCase());
  return known?.remote ?? (await call<GLabel>(mb, "/labels", { method: "POST", body: JSON.stringify({ name, labelListVisibility: "labelShow", messageListVisibility: "show" }) })).id;
}
export async function renameGmailLabel(mb: Mailbox, id: string, name: string): Promise<void> {
  await call(mb, `/labels/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }) });
}
export async function deleteGmailLabel(mb: Mailbox, id: string): Promise<void> {
  await call(mb, `/labels/${encodeURIComponent(id)}`, { method: "DELETE" }).catch((e) => { if (!missing(e)) throw e; });
}

/** Gmail takes these only from itself. */
const FIXED = /^(SENT|DRAFT|CHAT)$/;
export async function applyGmail(mb: Mailbox, jobs: Job[]): Promise<Applied> {
  const post = (path: string, body?: object) => call(mb, path, { method: "POST", signal: AbortSignal.timeout(20_000), ...(body ? { body: JSON.stringify(body) } : {}) }).catch((e) => { if (!missing(e)) throw e; });
  // the trash has a call of its own, which also takes drafts
  await parallel(jobs.filter((j) => j.add.includes("TRASH") || j.drop.includes("TRASH")), 5, (j) => post(`/messages/${j.providerId}/${j.add.includes("TRASH") ? "trash" : "untrash"}`));
  const same = Map.groupBy(jobs.map((j) => ({ id: j.providerId, add: j.add.filter((l) => l !== "TRASH" && !FIXED.test(l)).sort(), drop: j.drop.filter((l) => l !== "TRASH" && !FIXED.test(l)).sort() })).filter((j) => j.add.length + j.drop.length), (j) => JSON.stringify([j.add, j.drop]));
  for (const group of same.values()) for (let i = 0; i < group.length; i += 1000)
    await post("/messages/batchModify", { ids: group.slice(i, i + 1000).map((j) => j.id), addLabelIds: group[0].add, removeLabelIds: group[0].drop });
  return { moved: new Map() };
}
