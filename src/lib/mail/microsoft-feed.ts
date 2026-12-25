// Everything in an Outlook / Microsoft 365 mailbox, for its owner's inbox. Graph keeps a list of changes per folder
// ("delta"): the first time it is the whole folder, afterwards only what is new, changed or gone.
import type { FeedFolder, FeedState } from "@/db/schema";
import { parallel } from "../parallel";
import { API, call } from "./microsoft";
import { isMove, placeOf, type Applied, type FeedMail, type FeedStep, type Job, type Remote, type Sink } from "./feed";
import type { Mailbox } from "./types";

const FIELDS = "id,conversationId,internetMessageId,subject,bodyPreview,receivedDateTime,sentDateTime,from,toRecipients,ccRecipients,isRead,isDraft,flag,importance,hasAttachments,parentFolderId,categories";
/** Folders everyone has. Null = not mail. */
const KNOWN: Record<string, string | null> = { inbox: "INBOX", sentitems: "SENT", drafts: "DRAFT", junkemail: "SPAM", deleteditems: "TRASH", archive: "", outbox: null, conversationhistory: null, syncissues: null };
const FOLDERS_EVERY = 10 * 60_000, PAGE = { Prefer: 'IdType="ImmutableId", odata.maxpagesize=100' };
const missing = (e: unknown) => /^Microsoft Graph 404/.test((e as Error).message);

type Person = { emailAddress?: { address?: string; name?: string } };
type Msg = {
  id: string; "@removed"?: object; conversationId?: string; internetMessageId?: string; subject?: string; bodyPreview?: string; receivedDateTime?: string; sentDateTime?: string;
  from?: Person; toRecipients?: Person[]; ccRecipients?: Person[]; isRead?: boolean; isDraft?: boolean; flag?: { flagStatus?: string }; importance?: string; hasAttachments?: boolean; parentFolderId?: string; categories?: string[];
};
const json = async <T>(mb: Mailbox, path: string, headers?: Record<string, string>) => (await (await call(mb, path, headers ? { headers } : undefined)).json()) as T;

async function lookUpFolders(mb: Mailbox, state: FeedState): Promise<Remote[]> {
  const ids = new Map<string, string | null>();
  await parallel(Object.entries(KNOWN), 3, async ([name, label]) => {
    try { ids.set((await json<{ id: string }>(mb, `/me/mailFolders/${name}?$select=id`)).id, label); } catch (e) { if (!missing(e)) throw e; }
  });
  const all: { id: string; displayName: string; parentFolderId?: string; totalItemCount?: number }[] = [];
  let url: string | undefined = "/me/mailFolders/delta?$select=displayName,parentFolderId,totalItemCount"; // the only list that also has the folders inside folders
  while (url) { const r: { value: typeof all; "@odata.nextLink"?: string } = await json(mb, url); all.push(...r.value.filter((x) => x.displayName)); url = r["@odata.nextLink"]; }
  const by = new Map(all.map((f) => [f.id, f])), remotes: Remote[] = [], next: Record<string, FeedFolder> = {};
  for (const f of all) {
    const path: string[] = [];
    let skip = false;
    for (let x: typeof f | undefined = f; x; x = by.get(x.parentFolderId ?? "")) { if (ids.has(x.id)) { skip ||= ids.get(x.id) === null; break; } path.unshift(x.displayName.replace(/\//g, " ")); if (path.length > 6) break; }
    if (skip) continue;
    const label = ids.get(f.id) ?? `box:${f.id}`, name = path.join("/") || f.displayName;
    if (label.startsWith("box:")) remotes.push({ remote: label, name });
    next[f.id] = { ...state.folders?.[f.id], name, label, count: f.totalItemCount ?? 0 };
  }
  state.folders = next;
  state.foldersAt = Date.now();
  return remotes;
}

const nameOf = (p?: Person) => ({ email: (p?.emailAddress?.address ?? "").toLowerCase(), name: p?.emailAddress?.name ?? "" });
function toMail(mb: Mailbox, m: Msg, folder: string): FeedMail {
  const from = nameOf(m.from), at = new Date(m.receivedDateTime || m.sentDateTime || Date.now());
  return {
    providerId: m.id, key: m.conversationId || m.id, messageIdHeader: m.internetMessageId || null, out: folder === "SENT" || from.email === mb.email.toLowerCase(),
    fromEmail: (from.email || mb.email.toLowerCase()).slice(0, 320), fromName: from.name.slice(0, 200),
    to: [...(m.toRecipients ?? []), ...(m.ccRecipients ?? [])].map(nameOf).map((p) => (p.name && p.name.toLowerCase() !== p.email ? `${p.name.replace(/[<>,;"]/g, " ")} <${p.email}>` : p.email)).join(", ").slice(0, 2000),
    subject: (m.subject ?? "").slice(0, 500), snippet: (m.bodyPreview ?? "").replace(/\s+/g, " ").trim().slice(0, 300), at, files: !!m.hasAttachments,
    labels: [folder, m.isDraft ? "DRAFT" : "", m.isRead ? "" : "UNREAD", m.flag?.flagStatus === "flagged" ? "STARRED" : "", m.importance === "high" ? "IMPORTANT" : "", ...(m.categories ?? []).map((c) => `tag:${c}`)].filter((l, i, all) => l && all.indexOf(l) === i),
  };
}

const RANK = ["INBOX", "SENT", "DRAFT", "SPAM", "TRASH", ""];
const rank = (l: string) => { const i = RANK.indexOf(l); return i < 0 ? RANK.length : i; };

export async function feedMicrosoft(mb: Mailbox, state: FeedState, sink: Sink, inTime: () => boolean): Promise<FeedStep> {
  if (!state.folders || Date.now() - (state.foldersAt ?? 0) > FOLDERS_EVERY) await sink.remotes(await lookUpFolders(mb, state));
  const folders = Object.entries(state.folders!).sort((a, b) => rank(a[1].label) - rank(b[1].label)), of = new Map(folders.map(([id, f]) => [id, f.label]));
  let fresh = 0, failed: unknown;
  await parallel(folders, 3, async ([id, f]) => {
    try {
      for (let first = true; first || (f.next && inTime()); first = false) {
        const later = !!f.delta;
        let page: { value: Msg[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
        try { page = await json(mb, f.next ?? f.delta ?? `${API}/me/mailFolders/${encodeURIComponent(id)}/messages/delta?$select=${FIELDS}`, PAGE); }
        catch (e) {
          if (/^Microsoft Graph 410|syncState/i.test((e as Error).message)) { f.next = f.delta = undefined; return; } // too long ago: read again from the start next time
          if (missing(e)) { state.foldersAt = 0; return; } // the folder was deleted
          throw e;
        }
        // an email that was only changed comes with the changed parts; one that left this folder may be in another one
        const whole = page.value.filter((m) => !m["@removed"] && m.receivedDateTime !== undefined && m.conversationId !== undefined && m.isRead !== undefined), gone: string[] = [];
        await parallel(page.value.filter((m) => !whole.includes(m)), 3, async (m) => {
          try { whole.push(await json<Msg>(mb, `/me/messages/${encodeURIComponent(m.id)}?$select=${FIELDS}`)); } catch (e) { if (!missing(e)) throw e; gone.push(m.id); }
        });
        const mails = whole.filter((m) => of.has(m.parentFolderId ?? id)).map((m) => toMail(mb, m, of.get(m.parentFolderId ?? id)!));
        const tags = [...new Set(mails.flatMap((m) => m.labels.filter((l) => l.startsWith("tag:"))))];
        if (tags.length) await sink.remotes(tags.map((remote) => ({ remote, name: remote.slice(4) })));
        await sink.save(mails);
        if (gone.length) await sink.gone(gone);
        if (later) fresh += page.value.length;
        f.next = page["@odata.nextLink"];
        if (page["@odata.deltaLink"]) f.delta = page["@odata.deltaLink"];
      }
    } catch (e) { failed ??= e; }
  }, inTime);
  if (failed) throw failed;
  return { complete: folders.every(([, f]) => f.delta && !f.next), fresh, total: folders.reduce((n, [, f]) => n + f.count, 0) };
}

export async function applyMicrosoft(mb: Mailbox, jobs: Job[]): Promise<Applied> {
  const send = (path: string, method: string, body: object) => call(mb, path, { method, signal: AbortSignal.timeout(20_000), headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const FOLDER: Record<string, string> = { INBOX: "inbox", SPAM: "junkemail", TRASH: "deleteditems", SENT: "sentitems" };
  let failed: unknown;
  await parallel(jobs, 3, async (j) => {
    const touched = new Set([...j.add, ...j.drop]), has = (l: string) => j.labels.includes(l), url = `/me/messages/${encodeURIComponent(j.providerId)}`;
    const patch = {
      ...(touched.has("UNREAD") ? { isRead: !has("UNREAD") } : {}), ...(touched.has("STARRED") ? { flag: { flagStatus: has("STARRED") ? "flagged" : "notFlagged" } } : {}),
      ...(touched.has("IMPORTANT") ? { importance: has("IMPORTANT") ? "high" : "normal" } : {}),
      ...([...touched].some((l) => l.startsWith("tag:")) ? { categories: j.labels.filter((l) => l.startsWith("tag:")).map((l) => l.slice(4)) } : {}),
    };
    try {
      if (Object.keys(patch).length) await send(url, "PATCH", patch);
      if (isMove(j)) { const to = placeOf(j); await send(`${url}/move`, "POST", { destinationId: to === null ? "archive" : FOLDER[to] ?? to.slice(4) }); }
    } catch (e) { if (!missing(e)) failed ??= e; }
  });
  if (failed) throw failed;
  return { moved: new Map() };
}

export async function searchMicrosoft(mb: Mailbox, words: string): Promise<string[]> {
  const q = new URLSearchParams({ $search: `"${words.replace(/["\\]/g, " ")}"`, $select: "id", $top: "100" });
  return (await json<{ value?: { id: string }[] }>(mb, `/me/messages?${q}`)).value?.map((x) => x.id) ?? [];
}
