// Everything in a mailbox reached over IMAP (Zoho, Hostinger, cPanel, Gmail with an app password, ...), for its owner's
// inbox. Each folder is read from the newest email down; later only new emails, changed flags and removed emails are looked at.
import type { ImapFlow, FetchMessageObject, ListResponse, MessageStructureObject } from "imapflow";
import type { FeedFolder, FeedState } from "@/db/schema";
import { htmlToText } from "../template";
import { parseIdList } from "./compose";
import { isMove, placeOf, type Applied, type FeedMail, type FeedStep, type Job, type Remote, type Sink } from "./feed";
import { imap, parseHeaderBlock } from "./smtp";
import type { Mailbox } from "./types";

const PORTION = 100, NEWEST = 300, PREVIEW = 700;
const ROLE: Record<string, string> = { "\\Inbox": "INBOX", "\\Sent": "SENT", "\\Drafts": "DRAFT", "\\Junk": "SPAM", "\\Trash": "TRASH", "\\Archive": "", "\\All": "" };
const GMAIL: Record<string, string> = { "\\Inbox": "INBOX", "\\Sent": "SENT", "\\Starred": "STARRED", "\\Important": "IMPORTANT", "\\Draft": "DRAFT", "\\Drafts": "DRAFT" };
const RANK = ["INBOX", "SENT", "", "DRAFT", "SPAM", "TRASH"];
const rank = (l: string) => { const i = RANK.indexOf(l); return i < 0 ? RANK.length : i; };

const idOf = (path: string, v: string, uid: number) => (path.toUpperCase() === "INBOX" ? `${v}:${uid}` : `${v}:${uid}:${encodeURIComponent(path)}`);
export const placeOfId = (id: string) => { const [v, uid, folder] = id.split(":"); return { v, uid: Number(uid), path: folder ? decodeURIComponent(folder) : "INBOX" }; };
const isGmail = (c: ImapFlow) => c.capabilities.has("X-GM-EXT-1");

/** The folders to read. Gmail shows an email in every folder of its labels: there "All Mail" has each one once, with its labels. */
function choose(all: ListResponse[], gmail: boolean) {
  const open = all.filter((b) => !b.flags.has("\\Noselect") && !b.flags.has("\\NonExistent"));
  const labelOf = (b: ListResponse) => (b.path.toUpperCase() === "INBOX" ? "INBOX" : b.specialUse && b.specialUse in ROLE ? ROLE[b.specialUse] : `box:${b.path}`);
  const whole = gmail && open.find((b) => b.specialUse === "\\All");
  const use = whole ? open.filter((b) => b === whole || b.specialUse === "\\Junk" || b.specialUse === "\\Trash") : open.filter((b) => !["\\All", "\\Flagged", "\\Important"].includes(b.specialUse ?? ""));
  return { gmail: !!whole, folders: use.map((b) => ({ b, label: labelOf(b) })).sort((x, y) => rank(x.label) - rank(y.label)) };
}
const nameOf = (b: ListResponse) => { const p = b.path.split(b.delimiter || "/"); return (p[0].toUpperCase() === "INBOX" && p.length > 1 ? p.slice(1) : p).map((x) => x.replace(/\//g, " ")).join("/"); };

function textPart(n: MessageStructureObject | undefined): { part: string; html: boolean; encoding: string; charset: string } | null {
  const leaves: MessageStructureObject[] = [];
  const walk = (x?: MessageStructureObject) => { if (!x) return; if (x.childNodes?.length) x.childNodes.forEach(walk); else leaves.push(x); };
  walk(n);
  const x = ["text/plain", "text/html"].map((type) => leaves.find((l) => l.type === type && l.disposition !== "attachment")).find(Boolean);
  return x ? { part: x.part ?? "1", html: x.type === "text/html", encoding: (x.encoding ?? "").toLowerCase(), charset: x.parameters?.charset ?? "utf-8" } : null;
}
const hasFiles = (n: MessageStructureObject | undefined): boolean => !!n && ((n.disposition ?? "").toLowerCase() === "attachment" || !!n.childNodes?.some(hasFiles));

/** The first words of a text part that was cut off somewhere. */
export function preview(b: Buffer, encoding: string, charset: string, html: boolean): string {
  let raw = b;
  if (encoding === "base64") { const s = b.toString("latin1").replace(/[^A-Za-z0-9+/]/g, ""); raw = Buffer.from(s.slice(0, s.length - (s.length % 4)), "base64"); }
  else if (encoding === "quoted-printable") raw = Buffer.from(b.toString("latin1").replace(/=\r?\n/g, "").replace(/=[0-9A-F]?$/i, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
  let text: string;
  try { text = new TextDecoder(charset).decode(raw); } catch { text = raw.toString("utf8"); }
  if (html) text = htmlToText(text.replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1>|$)/gi, "").replace(/<[^>]*$/, ""));
  return text.replace(/\u0000|\uFFFD+$/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
}

const labelsOf = (m: Pick<FetchMessageObject, "flags" | "labels">, label: string, gmail: boolean) => [...new Set([
  ...(gmail ? [...(m.labels ?? [])].map((l) => GMAIL[l] ?? (l.startsWith("\\") ? "" : `tag:${l}`)) : []), label,
  m.flags?.has("\\Seen") ? "" : "UNREAD", m.flags?.has("\\Flagged") ? "STARRED" : "", m.flags?.has("\\Draft") ? "DRAFT" : "",
].filter(Boolean))];

async function read(c: ImapFlow, mb: Mailbox, path: string, v: string, label: string, gmail: boolean, range: string): Promise<FeedMail[]> {
  const got: FetchMessageObject[] = [];
  for await (const m of c.fetch(range, { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true, headers: ["references", "in-reply-to"], ...(gmail ? { labels: true, threadId: true } : {}) }, { uid: true })) got.push(m);
  const live = got.filter((m) => !m.flags?.has("\\Deleted")), words = new Map<number, string>();
  // the text sits in another part in every kind of email: one question for each kind
  const parts = Map.groupBy(live.flatMap((m) => { const p = textPart(m.bodyStructure); return p ? [{ uid: m.uid, p }] : []; }), (x) => x.p.part);
  for (const [part, xs] of parts) {
    const by = new Map(xs.map((x) => [x.uid, x.p]));
    for await (const m of c.fetch(xs.map((x) => x.uid).join(","), { uid: true, bodyParts: [{ key: part, start: 0, maxLength: PREVIEW * (xs.some((x) => x.p.html) ? 6 : 1) }] }, { uid: true })) {
      const p = by.get(m.uid), data = m.bodyParts?.get(part) ?? [...(m.bodyParts?.values() ?? [])][0];
      if (p && data) words.set(m.uid, preview(data, m.binaryParts?.size ? "" : p.encoding, p.charset, p.html));
    }
  }
  return live.map((m) => {
    const h = parseHeaderBlock(m.headers), e = m.envelope, own = parseIdList(e?.messageId ?? "")[0] ?? e?.messageId ?? null, from = e?.from?.[0], email = (from?.address ?? "").toLowerCase();
    const line = (xs: typeof e extends undefined ? never : NonNullable<typeof e>["to"]) => (xs ?? []).map((p) => (p.name && p.name !== p.address ? `${p.name.replace(/[<>,;"]/g, " ")} <${p.address}>` : p.address ?? ""));
    return {
      providerId: idOf(path, v, m.uid), messageIdHeader: own, out: label === "SENT" || email === mb.email.toLowerCase(),
      key: (gmail && m.threadId) || parseIdList(h["references"] ?? "")[0] || parseIdList(h["in-reply-to"] ?? "")[0] || own || idOf(path, v, m.uid),
      fromEmail: email.slice(0, 320), fromName: (from?.name ?? "").slice(0, 200), to: [...line(e?.to), ...line(e?.cc)].filter(Boolean).join(", ").slice(0, 2000),
      subject: (e?.subject ?? "").slice(0, 500), snippet: words.get(m.uid) ?? "", at: new Date(m.internalDate ?? Date.now()), labels: labelsOf(m, label, gmail), files: hasFiles(m.bodyStructure),
    };
  });
}

export async function feedImap(mb: Mailbox, state: FeedState, sink: Sink, inTime: () => boolean): Promise<FeedStep> {
  if (!mb.imapHost) return { complete: true, fresh: 0, total: 0 };
  const c = imap(mb);
  await c.connect();
  let fresh = 0;
  try {
    const { gmail, folders } = choose(await c.list({ statusQuery: { messages: true, uidNext: true, uidValidity: true, highestModseq: true } }), isGmail(c));
    const own = folders.filter((x) => x.label.startsWith("box:")).map(({ b, label }): Remote => ({ remote: label, name: nameOf(b) }));
    if (own.length) await sink.remotes(own);
    const old = state.folders ?? {}, next: Record<string, FeedFolder> = {};
    for (const { b, label } of folders) next[b.path] = { ...old[b.path], name: nameOf(b), label, count: old[b.path]?.count ?? 0 };
    // a folder that is gone takes its emails with it
    const lost = Object.keys(old).filter((p) => !next[p]);
    if (lost.length) await sink.gone([...(await sink.kept()).keys()].filter((id) => lost.includes(placeOfId(id).path)));
    state.folders = next;
    const save = async (mails: FeedMail[]) => {
      const tags = [...new Set(mails.flatMap((m) => m.labels.filter((l) => l.startsWith("tag:"))))];
      if (tags.length) await sink.remotes(tags.map((remote) => ({ remote, name: remote.slice(4) })));
      await sink.save(mails);
    };
    let total = 0;
    for (const { b } of folders) {
      const f = next[b.path], s = b.status, v = String(s?.uidValidity ?? ""), uidNext = s?.uidNext ?? 1, here = (id: string) => placeOfId(id).path === b.path;
      total += s?.messages ?? 0;
      if (!v) continue;
      if (f.v !== v) {
        if (f.v) await sink.gone([...(await sink.kept()).keys()].filter(here)); // the server counts anew
        Object.assign(f, { v, high: uidNext - 1, low: uidNext, mod: String(s?.highestModseq ?? ""), count: s?.messages ?? 0 });
      }
      const mod = String(s?.highestModseq ?? ""), news = uidNext - 1 > f.high!, changed = mod ? mod !== f.mod : true, less = (s?.messages ?? 0) !== f.count;
      if (!inTime() || (!news && !changed && !less && f.low === 1)) continue;
      const lock = await c.getMailboxLock(b.path);
      let expected = f.count;
      try {
        if (news) {
          const mails = (await read(c, mb, b.path, v, f.label, gmail, `${f.high! + 1}:${uidNext - 1}`));
          await save(mails);
          fresh += mails.length;
          expected += mails.length;
          f.high = uidNext - 1;
        }
        if (changed && f.low! <= f.high!) {
          const seen: { providerId: string; labels: string[] }[] = [];
          const from = mod ? f.low! : Math.max(f.low!, ((await c.search({ uid: `${f.low}:${f.high}` }, { uid: true })) || []).sort((x, y) => y - x).slice(0, NEWEST).at(-1) ?? f.low!);
          for await (const m of c.fetch(`${from}:${f.high}`, { uid: true, flags: true, ...(gmail ? { labels: true } : {}) }, { uid: true, ...(mod && f.mod ? { changedSince: BigInt(f.mod) } : {}) })) seen.push({ providerId: idOf(b.path, v, m.uid), labels: labelsOf(m, f.label, gmail) });
          const kept = await sink.kept(seen.map((x) => x.providerId)), diff = seen.filter((x) => { const k = kept.get(x.providerId); return k && (k.length !== x.labels.length || k.some((l) => !x.labels.includes(l))); });
          if (diff.length) await sink.relabel(diff);
          fresh += diff.length;
          f.mod = mod;
        }
        if ((s?.messages ?? 0) !== expected) { // some were removed or moved away, also when as many came in
          const uids = new Set((await c.search({ all: true }, { uid: true })) || []), gone = [...(await sink.kept()).keys()].filter((id) => here(id) && !uids.has(placeOfId(id).uid));
          if (gone.length) await sink.gone(gone);
          fresh += gone.length;
        }
        f.count = s?.messages ?? 0;
        if (f.low! > 1 && inTime()) {
          const older = ((await c.search({ uid: `1:${f.low! - 1}` }, { uid: true })) || []).filter((u) => u < f.low!).sort((x, y) => y - x);
          let at = 0;
          for (; at < older.length && inTime(); at += PORTION) {
            const part = older.slice(at, at + PORTION);
            await save(await read(c, mb, b.path, v, f.label, gmail, part.join(",")));
            f.low = part.at(-1)!;
          }
          if (at >= older.length) f.low = 1;
        }
      } finally { lock.release(); }
    }
    return { complete: Object.values(next).every((f) => !f.v || f.low === 1), fresh, total };
  } finally { await c.logout().catch(() => undefined); }
}

export async function applyImap(mb: Mailbox, jobs: Job[]): Promise<Applied> {
  const moved = new Map<string, string>(), c = imap(mb);
  await c.connect();
  try {
    const all = await c.list(), gmail = choose(all, isGmail(c)).gmail, special = (u: string) => all.find((b) => b.specialUse === u)?.path;
    const pathOf = async (place: string | null) => {
      if (place === "INBOX") return "INBOX";
      if (place?.startsWith("box:")) return place.slice(4);
      const [role, name] = place === "TRASH" ? ["\\Trash", "Trash"] : place === "SPAM" ? ["\\Junk", "Junk"] : place === "SENT" ? ["\\Sent", "Sent"] : ["\\Archive", "Archive"];
      const known = (gmail && place === null ? special("\\All") : undefined) ?? special(role) ?? all.find((b) => b.path.toLowerCase() === name.toLowerCase())?.path;
      return known ?? (await c.mailboxCreate(name)).path;
    };
    for (const [path, group] of Map.groupBy(jobs, (j) => placeOfId(j.providerId).path)) {
      let lock: Awaited<ReturnType<typeof c.getMailboxLock>>;
      try { lock = await c.getMailboxLock(path); } catch { continue; } // the folder is gone, and its emails with it
      try {
        const v = c.mailbox ? String(c.mailbox.uidValidity) : "", here = group.filter((j) => placeOfId(j.providerId).v === v), uids = (js: Job[]) => js.map((j) => placeOfId(j.providerId).uid).join(",");
        for (const [label, flag, on] of [["UNREAD", "\\Seen", false], ["STARRED", "\\Flagged", true]] as const) {
          const set = here.filter((j) => (on ? j.add : j.drop).includes(label)), unset = here.filter((j) => (on ? j.drop : j.add).includes(label));
          if (set.length) await c.messageFlagsAdd(uids(set), [flag], { uid: true });
          if (unset.length) await c.messageFlagsRemove(uids(unset), [flag], { uid: true });
        }
        const inAll = gmail && path === special("\\All");
        if (gmail) {
          const name = (l: string) => (l === "IMPORTANT" ? "\\Important" : l.startsWith("tag:") ? l.slice(4) : l === "INBOX" && inAll ? "\\Inbox" : "");
          for (const [l, js] of Map.groupBy(here.flatMap((j) => j.add.map((l) => ({ l, j }))), (x) => x.l)) if (name(l)) await c.messageFlagsAdd(uids(js.map((x) => x.j)), [name(l)], { uid: true, useLabels: true });
          for (const [l, js] of Map.groupBy(here.flatMap((j) => j.drop.map((l) => ({ l, j }))), (x) => x.l)) if (name(l)) await c.messageFlagsRemove(uids(js.map((x) => x.j)), [name(l)], { uid: true, useLabels: true });
        }
        for (const [place, js] of Map.groupBy(here.filter(isMove), placeOf)) {
          if (inAll && (place === "INBOX" || place === "SENT" || place === null)) continue; // only its labels change
          const to = await pathOf(place);
          if (to === path) continue;
          const r = await c.messageMove(uids(js), to, { uid: true });
          if (r && r.uidMap && r.uidValidity) for (const j of js) {
            const uid = r.uidMap.get(placeOfId(j.providerId).uid);
            if (uid && !gmail) moved.set(j.providerId, idOf(to, String(r.uidValidity), uid));
          }
        }
      } finally { lock.release(); }
    }
  } finally { await c.logout().catch(() => undefined); }
  return { moved };
}
