import "server-only";
// All mail of a connected mailbox, old and new, with its drafts, spam, trash and labels, in its owner's inbox. It starts when
// the mailbox is connected and the owner can switch it off. Kept is what a list needs (who, when, subject, a one-line preview)
// and the text of emails that were opened; files stay in the mailbox. Old mail comes in small portions: by the engine, and
// faster while the inbox is open. What the owner does here is done in the mailbox too. Only the owner ever sees it.
import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { FeedState } from "@/db/schema";
import { MailboxAuthError, type Mailbox } from "../mail";
import { applyJobs, canRead, readMore, searchMailbox, type FeedMail, type Job, type Remote, type Sink } from "../mail/feed";
import { feedChanges, feedMail, feedPage, feedStart, gmailLabels, isRateLimit, makeGmailLabel } from "../mail/gmail-feed";
import { notify } from "../notify";
import { parallel } from "../parallel";
import { isUuid } from "../scope";
import { difference, labelsAfter, nearestColor, sumUp } from "./box-sum";
import { mailReady, needMail } from "./ready";
import { LABEL_LOOK, type ThreadAct } from "./shared";

const f = t.mailFeeds, b = t.boxThreads, m = t.boxMails, ch = t.mailChanges, ln = t.mailLabelLinks;
const uuids = (xs: string[]) => sql.join(xs.map((x) => sql`${x}::uuid`), sql`, `);

export type Feed = { mailboxId: string; email: string; provider: Mailbox["provider"]; on: boolean; /** changes made here are made in the mailbox too */ write: boolean; complete: boolean; total: number; loaded: number; error: string | null };

/** The user's mailboxes that can be read, and whether all their mail is shown. */
export async function feedsOf(userId: string): Promise<Feed[]> {
  if (!(await mailReady())) return [];
  const rows = await db.select({ mailboxId: t.mailboxes.id, email: t.mailboxes.email, provider: t.mailboxes.provider, imapHost: t.mailboxes.imapHost, f }).from(t.mailboxes).leftJoin(f, eq(f.mailboxId, t.mailboxes.id))
    .where(eq(t.mailboxes.ownerId, userId)).orderBy(asc(t.mailboxes.email));
  return rows.filter(canRead).map((r) => ({ mailboxId: r.mailboxId, email: r.email, provider: r.provider, on: !!r.f, write: !!r.f?.write, complete: !!r.f?.complete, total: r.f?.total ?? 0, loaded: r.f?.loaded ?? 0, error: r.f?.error ?? null }));
}

/** Called when a mailbox is connected, or connected again. `write`: the sign-in lets PitchGix change the mailbox. */
export async function startFeed(mb: Pick<Mailbox, "id" | "ownerId" | "provider" | "imapHost">, write: boolean): Promise<void> {
  if (!mb.ownerId || !canRead(mb) || !(await mailReady())) return;
  await db.insert(f).values({ mailboxId: mb.id, ownerId: mb.ownerId, write }).onConflictDoUpdate({ target: f.mailboxId, set: { write, error: null, busyUntil: null } });
}

/** On: starts reading. Off: everything that was kept for it is deleted here; nothing changes in the mailbox. */
export async function switchFeed(userId: string, mailboxId: string, on: boolean): Promise<string> {
  await needMail();
  const mb = isUuid(mailboxId) ? await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, mailboxId), eq(t.mailboxes.ownerId, userId)) }) : undefined;
  if (!mb) throw new Error("Mailbox not found.");
  if (!canRead(mb)) throw new Error("This mailbox has no IMAP server set, so its mail cannot be read. Add it on the page of the mailbox.");
  // Google asks for one more permission; it is given when the mailbox is connected again
  if (on) { await db.insert(f).values({ mailboxId, ownerId: userId, write: mb.provider !== "gmail" }).onConflictDoNothing(); return mb.email; }
  await db.transaction(async (tx) => {
    await tx.delete(f).where(eq(f.mailboxId, mailboxId));
    await tx.delete(b).where(eq(b.mailboxId, mailboxId)); // its emails, texts and labels go with it
    await tx.delete(ln).where(eq(ln.mailboxId, mailboxId));
  });
  return mb.email;
}

// ---------- keeping ----------

/** Works out again what the list shows of these conversations. */
export async function refreshThreads(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const mails = await db.select().from(m).where(inArray(m.threadId, ids));
  const by = Map.groupBy(mails, (x) => x.threadId), empty = ids.filter((id) => !by.has(id));
  if (empty.length) await db.delete(b).where(inArray(b.id, empty));
  if (!by.size) return;
  const rows = [...by].map(([id, xs]) => { const s = sumUp(xs); return { ...s, id, lastAt: s.lastAt.toISOString(), sentAt: s.sentAt?.toISOString() ?? null }; });
  await db.execute(sql`
    UPDATE box_threads x SET who = r.who, email = r.email, subject = r.subject, snippet = r.snippet, category = r.category, n = r.n, unread = r.unread, last_at = r."lastAt", sent_at = r."sentAt",
      got = r.got, answered = r.answered, inbox = r.inbox, starred = r.starred, important = r.important, spam = r.spam, trash = r.trash, files = r.files,
      snoozed_until = CASE WHEN r.inbox THEN NULL ELSE x.snoozed_until END
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(id uuid, who text, email text, subject text, snippet text, category text, n int, unread int, "lastAt" timestamptz, "sentAt" timestamptz,
      got boolean, answered boolean, inbox boolean, starred boolean, important boolean, spam boolean, trash boolean, files boolean)
    WHERE x.id = r.id`);
  await showLabels(rows.map((r) => r.id));
}

/** Labels of the mailbox itself are shown as the user's labels here. */
async function showLabels(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const has = sql`EXISTS (SELECT 1 FROM box_mails k WHERE k.thread_id = x.id AND l.remote = ANY(k.labels))`;
  await db.execute(sql`DELETE FROM box_thread_labels bl USING box_threads x, mail_label_links l WHERE bl.thread_id = x.id AND x.id IN (${uuids(ids)}) AND l.mailbox_id = x.mailbox_id AND l.label_id = bl.label_id
    AND NOT EXISTS (SELECT 1 FROM box_mails k JOIN mail_label_links o ON o.mailbox_id = x.mailbox_id AND o.label_id = bl.label_id WHERE k.thread_id = x.id AND o.remote = ANY(k.labels))`);
  await db.execute(sql`INSERT INTO box_thread_labels (thread_id, label_id) SELECT x.id, l.label_id FROM box_threads x JOIN mail_label_links l ON l.mailbox_id = x.mailbox_id AND l.label_id IS NOT NULL WHERE x.id IN (${uuids(ids)}) AND ${has} ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO mail_thread_labels (contact_id, label_id) SELECT x.contact_id, l.label_id FROM box_threads x JOIN contacts c ON c.id = x.contact_id AND c.created_by = x.owner_id JOIN mail_label_links l ON l.mailbox_id = x.mailbox_id AND l.label_id IS NOT NULL
    WHERE x.id IN (${uuids(ids)}) AND ${has} ON CONFLICT DO NOTHING`);
}

/** Makes the labels and folders of a mailbox known here. `all`: the list is complete, so what is missing was deleted there. */
export async function keepRemotes(mb: Pick<Mailbox, "id" | "ownerId">, remotes: Remote[], all = false): Promise<void> {
  if (!mb.ownerId) return;
  const l = t.mailLabels, links = new Map((await db.select().from(ln).where(eq(ln.mailboxId, mb.id))).map((x) => [x.remote, x]));
  for (const r of remotes) {
    const name = r.name.split("/").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("/").slice(0, 80), old = links.get(r.remote);
    if (!name || old?.name === name) continue;
    if (old) {
      if (old.labelId) await db.update(l).set({ name }).where(eq(l.id, old.labelId)).catch(() => undefined); // another label has that name already
      await db.update(ln).set({ name }).where(and(eq(ln.mailboxId, mb.id), eq(ln.remote, r.remote)));
      continue;
    }
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(l).where(eq(l.ownerId, mb.ownerId));
    if (n >= 500) break;
    await db.insert(l).values({ ownerId: mb.ownerId, name, color: nearestColor(r.color, LABEL_LOOK) }).onConflictDoNothing();
    const [label] = await db.select({ id: l.id }).from(l).where(and(eq(l.ownerId, mb.ownerId), sql`lower(${l.name}) = ${name.toLowerCase()}`));
    await db.insert(ln).values({ mailboxId: mb.id, remote: r.remote, name, labelId: label?.id ?? null }).onConflictDoNothing();
  }
  const lost = all ? [...links.keys()].filter((k) => !remotes.some((r) => r.remote === k)) : [];
  if (lost.length) await db.delete(ln).where(and(eq(ln.mailboxId, mb.id), inArray(ln.remote, lost)));
}

/** Saves emails. The ones PitchGix sent itself are left out, and conversations with a contact are tied to that contact. */
export async function keepMails(mb: Pick<Mailbox, "id" | "ownerId">, mails: FeedMail[]): Promise<number> {
  if (!mails.length || !mb.ownerId) return 0;
  const keys = [...new Set(mails.map((x) => x.key))], ids = mails.map((x) => x.providerId), headers = mails.flatMap((x) => x.messageIdHeader ?? []);
  // the same email is known by its id in the mailbox, or by its Message-ID (over IMAP a sent or moved email has another id)
  const M = t.messages, I = t.inboundMessages;
  const [sent, got] = await Promise.all([
    db.select({ key: M.threadId, id: M.providerMessageId, header: M.messageIdHeader, contactId: M.contactId, by: M.sentByUserId }).from(M).where(and(eq(M.mailboxId, mb.id), or(inArray(M.threadId, keys), inArray(M.messageIdHeader, [...keys, ...headers])))),
    db.select({ id: I.providerId, header: I.messageIdHeader, contactId: I.contactId }).from(I).where(and(eq(I.mailboxId, mb.id), or(inArray(I.providerId, ids), headers.length ? inArray(I.messageIdHeader, headers) : undefined))),
  ]);
  const ours = new Set(sent.flatMap((x) => [x.id, x.header]).filter(Boolean)), keyOf = new Map(mails.flatMap((x) => [[x.providerId, x.key], ...(x.messageIdHeader ? [[x.messageIdHeader, x.key]] : [])] as [string, string][]));
  const known = new Set(keys), threadOf = (x: { key: string | null; header: string | null }) => (x.key && known.has(x.key) ? x.key : x.header ? keyOf.get(x.header) ?? (known.has(x.header) ? x.header : undefined) : undefined);
  // a campaign email alone does not make a conversation: an answer to it does
  const contact = new Map([...sent.filter((x) => x.by).map((x) => [threadOf(x), x.contactId] as const), ...got.map((x) => [keyOf.get(x.id) ?? keyOf.get(x.header ?? ""), x.contactId] as const)].filter((x): x is readonly [string, string] => !!x[0] && !!x[1]));
  const keep = mails.filter((x) => !ours.has(x.providerId) && !ours.has(x.messageIdHeader));
  if (!keep.length) return 0;
  const kept = [...new Set(keep.map((x) => x.key))];
  await db.insert(b).values(kept.map((key) => ({ ownerId: mb.ownerId!, mailboxId: mb.id, key, contactId: contact.get(key) ?? null })))
    .onConflictDoUpdate({ target: [b.mailboxId, b.key], set: { contactId: sql`coalesce(excluded.contact_id, ${b.contactId})` } });
  const threads = new Map((await db.select({ id: b.id, key: b.key }).from(b).where(and(eq(b.mailboxId, mb.id), inArray(b.key, kept)))).map((x) => [x.key, x.id]));
  const rows = [...new Map(keep.map((x) => [x.providerId, x])).values()].filter((x) => threads.has(x.key)).map(({ key, ...x }) => ({ ...x, mailboxId: mb.id, threadId: threads.get(key)! }));
  if (rows.length) await db.insert(m).values(rows).onConflictDoUpdate({ target: [m.mailboxId, m.providerId], set: { labels: sql`excluded.labels`, ...(mails.some((x) => x.labels.includes("DRAFT")) ? { subject: sql`excluded.subject`, to: sql`excluded.to_line`, snippet: sql`excluded.snippet`, at: sql`excluded.at` } : {}) } });
  await refreshThreads([...threads.values()]);
  return rows.length;
}

/** New replies that were just matched to a contact take their conversation out of the ordinary list. */
export async function tieToContacts(mailboxId: string): Promise<void> {
  await db.execute(sql`
    UPDATE box_threads x SET contact_id = i.contact_id FROM inbound_messages i JOIN box_mails k ON k.mailbox_id = i.mailbox_id AND (k.provider_id = i.provider_id OR k.message_id_header = i.message_id_header)
    WHERE i.mailbox_id = ${mailboxId} AND i.contact_id IS NOT NULL AND i.received_at > now() - interval '2 days' AND x.id = k.thread_id AND x.contact_id IS DISTINCT FROM i.contact_id`);
}

async function applyChanges(mailboxId: string, gone: string[], labels: { id: string; add: string[]; drop: string[] }[]) {
  const byId = new Map<string, { add: Set<string>; drop: Set<string> }>();
  for (const x of labels) {
    const c = byId.get(x.id) ?? { add: new Set<string>(), drop: new Set<string>() };
    for (const l of x.add) { c.add.add(l); c.drop.delete(l); }
    for (const l of x.drop) { c.drop.add(l); c.add.delete(l); }
    byId.set(x.id, c);
  }
  await changeMails(mailboxId, [...new Set([...gone, ...byId.keys()])], (id, old) => { const c = byId.get(id)!; return gone.includes(id) ? null : [...new Set([...old, ...c.add])].filter((l) => !c.drop.has(l)); });
}

/** Gives emails other labels, or (null) removes them. */
async function changeMails(mailboxId: string, all: string[], next: (providerId: string, labels: string[]) => string[] | null) {
  const touched = new Set<string>();
  for (let i = 0; i < all.length; i += 500) {
    const rows = await db.select({ id: m.id, providerId: m.providerId, threadId: m.threadId, labels: m.labels }).from(m).where(and(eq(m.mailboxId, mailboxId), inArray(m.providerId, all.slice(i, i + 500))));
    const after = rows.map((r) => ({ id: r.id, labels: next(r.providerId, r.labels) })), dead = after.filter((r) => !r.labels), changed = after.filter((r) => r.labels);
    if (dead.length) await db.delete(m).where(inArray(m.id, dead.map((r) => r.id)));
    if (changed.length) await setLabels(changed as { id: string; labels: string[] }[]);
    for (const r of rows) touched.add(r.threadId);
  }
  if (!touched.size) return;
  await refreshThreads([...touched]);
  // an answer of a contact that was read in the mailbox itself is read here too
  await db.execute(sql`UPDATE inbound_messages i SET read_at = now() FROM box_mails k WHERE k.thread_id IN (${uuids([...touched])}) AND NOT 'UNREAD' = ANY(k.labels) AND i.mailbox_id = k.mailbox_id AND i.provider_id = k.provider_id AND i.read_at IS NULL`);
}
const setLabels = (rows: { id: string; labels: string[] }[]) =>
  db.execute(sql`UPDATE box_mails x SET labels = ARRAY(SELECT jsonb_array_elements_text(r.labels)) FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(id uuid, labels jsonb) WHERE x.id = r.id`);

// ---------- reading ----------

const AT_ONCE = 10, PORTION = 40;
/** 40 emails a second: within what Google allows one user, with room for the reply check. */
const PACE_MS = 1000;

export type FeedRun = { fresh: number; loaded: number; total: number; complete: boolean };

/** Reads what is new, then goes on with older mail until `deadline`. Null: another reader is busy with it, or it is off. */
export async function readFeed(mb: Mailbox, deadline: number): Promise<FeedRun | null> {
  const [feed] = await db.update(f).set({ busyUntil: sql`now() + interval '60 seconds'` })
    .where(and(eq(f.mailboxId, mb.id), or(isNull(f.busyUntil), lt(f.busyUntil, sql`now()`)))).returning();
  if (!feed) return null;
  const state: FeedState = { ...feed.state };
  let { complete, total, loaded } = feed, fresh = 0, error: string | null = null;
  const inTime = () => Date.now() < deadline;
  await pushChanges(mb).catch((e) => console.error(`[all mail] changes for ${mb.email}:`, e)); // first ours, so what is read has them
  /** Reads and saves ids, portion by portion. Returns the ones there was no time for. */
  const read = async (ids: string[]): Promise<string[]> => {
    let at = 0;
    for (; at < ids.length && (at === 0 || inTime()); at += PORTION) {
      const began = Date.now(), got: FeedMail[] = [], part = ids.slice(at, at + PORTION);
      await parallel(part, AT_ONCE, async (id) => { const x = await feedMail(mb, id); if (x) got.push(x); });
      await keepMails(mb, got);
      for (const x of got) state.oldest = Math.min(state.oldest ?? Infinity, Math.floor(x.at.getTime() / 1000));
      loaded += part.length;
      if (at + PORTION < ids.length && inTime()) await new Promise((r) => setTimeout(r, Math.max(0, PACE_MS - (Date.now() - began))));
    }
    return ids.slice(at);
  };
  const google = async () => {
    if (Date.now() - (state.foldersAt ?? 0) > 10 * 60_000) { await keepRemotes(mb, await gmailLabels(mb), true); state.foldersAt = Date.now(); }
    const changes = state.history ? await feedChanges(mb, state.history) : null;
    if (changes) {
      await applyChanges(mb.id, changes.gone, changes.labels);
      state.ids = [...changes.added, ...(state.ids ?? [])];
      state.history = changes.history;
      fresh = changes.added.length + changes.gone.length + changes.labels.length;
      if (complete && state.ids.length) state.ids = await read(state.ids);
    } else {
      // the first time, or Gmail no longer knows our position: go through the whole list
      const s = await feedStart(mb);
      Object.assign(state, { again: !!state.history, history: s.history, page: undefined, end: false, ids: [], oldest: undefined });
      total = s.total; loaded = 0; complete = false;
    }
    while (!complete && inTime()) {
      if (state.ids?.length) { state.ids = await read(state.ids); continue; }
      if (state.end) { complete = true; break; }
      const p = await feedPage(mb, state.page).catch((e) => { if (state.page && state.oldest && /^Gmail API 400/.test((e as Error).message)) return feedPage(mb, undefined, state.oldest); throw e; });
      const known = p.ids.length && !state.again ? new Set((await db.select({ id: m.providerId }).from(m).where(and(eq(m.mailboxId, mb.id), inArray(m.providerId, p.ids)))).map((x) => x.id)) : new Set<string>();
      state.ids = p.ids.filter((id) => !known.has(id));
      loaded += p.ids.length - state.ids.length;
      state.page = p.next;
      state.end = !p.next;
    }
  };
  try {
    if (mb.provider !== "gmail") {
      const r = await readMore(mb, state, sinkOf(mb, (n) => { if (!complete) loaded += n; }), inTime);
      fresh = r.fresh; total = r.total; complete = r.complete;
      if (complete) loaded = total;
    } else await google();
    await tieToContacts(mb.id);
  } catch (e) {
    if (!isRateLimit(e)) { console.error(`[all mail] ${mb.email}:`, e); error = e instanceof MailboxAuthError ? "The sign-in was refused. Reconnect this mailbox." : "The mailbox could not be reached. It is tried again by itself."; }
  }
  // switched off in the meantime: the row is gone, and so is what came in after it
  const saved = await db.update(f).set({ state, complete, total: Math.max(total, loaded), loaded, error, checkedAt: new Date(), busyUntil: null }).where(eq(f.mailboxId, mb.id)).returning({ id: f.mailboxId });
  if (!saved.length) await db.delete(b).where(eq(b.mailboxId, mb.id));
  return { fresh, loaded, total: Math.max(total, loaded), complete };
}

/** Saves what an Outlook or IMAP reader finds. One thing at a time: its folders are read side by side. */
function sinkOf(mb: Mailbox, count: (n: number) => void): Sink {
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const p = last.then(work); last = p.catch(() => undefined); return p; };
  return {
    save: (mails) => inTurn(async () => { await keepMails(mb, mails); count(mails.length); }),
    gone: (ids) => inTurn(() => changeMails(mb.id, ids, () => null)),
    relabel: (rows) => inTurn(() => { const by = new Map(rows.map((r) => [r.providerId, r.labels])); return changeMails(mb.id, [...by.keys()], (id) => by.get(id)!); }),
    remotes: (all) => inTurn(() => keepRemotes(mb, all)),
    kept: (ids) => inTurn(async () => {
      const out = new Map<string, string[]>(), parts = ids ? Array.from({ length: Math.ceil(ids.length / 1000) }, (_, i) => ids.slice(i * 1000, i * 1000 + 1000)) : [null];
      for (const p of parts) for (const r of await db.select({ id: m.providerId, labels: m.labels }).from(m).where(and(eq(m.mailboxId, mb.id), p ? inArray(m.providerId, p) : undefined))) out.set(r.id, r.labels);
      return out;
    }),
  };
}

// ---------- telling the mailbox ----------

const NO_RIGHT = /insufficient|scope|permission|access ?denied/i;
/** Does in the mailbox itself what the user did here. A mailbox that cannot be reached gets it later. */
export async function pushChanges(mb: Mailbox): Promise<number> {
  let n = 0;
  for (;;) {
    const got = await db.execute<{ id: number; mail_id: string; add: string[]; drop: string[]; tries: number }>(sql`
      UPDATE mail_changes SET busy_until = now() + interval '90 seconds', tries = tries + 1 WHERE id IN (
        SELECT id FROM mail_changes WHERE mailbox_id = ${mb.id} AND (busy_until IS NULL OR busy_until < now()) ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED) RETURNING id, mail_id, add, drop, tries`);
    if (!got.rows.length) return n;
    const rows = got.rows.sort((x, y) => x.id - y.id), ids = rows.map((r) => r.id);
    const mails = new Map((await db.select({ id: m.id, providerId: m.providerId, labels: m.labels, out: m.out }).from(m).where(inArray(m.id, [...new Set(rows.map((r) => r.mail_id))]))).map((x) => [x.id, x]));
    // read, then unread again: only the end counts
    const jobs = [...Map.groupBy(rows, (r) => r.mail_id)].flatMap(([id, rs]): Job[] => {
      const mail = mails.get(id), add = new Set<string>(), drop = new Set<string>();
      for (const r of rs) { for (const l of r.add) { add.add(l); drop.delete(l); } for (const l of r.drop) { drop.add(l); add.delete(l); } }
      return mail ? [{ id: rs[0].id, providerId: mail.providerId, add: [...add], drop: [...drop], labels: mail.labels, out: mail.out }] : [];
    });
    try {
      const { moved } = await applyJobs(mb, jobs);
      for (const [from, to] of moved) {
        await db.update(m).set({ providerId: to }).where(and(eq(m.mailboxId, mb.id), eq(m.providerId, from))).catch(() => undefined); // it was read again at its new place already
        await db.update(t.inboundMessages).set({ providerId: to }).where(and(eq(t.inboundMessages.mailboxId, mb.id), eq(t.inboundMessages.providerId, from))).catch(() => undefined);
      }
      await db.delete(ch).where(inArray(ch.id, ids));
      n += jobs.length;
    } catch (e) {
      if (NO_RIGHT.test((e as Error).message)) { // it was connected without this permission
        await db.update(f).set({ write: false }).where(eq(f.mailboxId, mb.id));
        await db.delete(ch).where(eq(ch.mailboxId, mb.id));
      } else { // later again, up to about two hours
        await db.update(ch).set({ busyUntil: sql`now() + least(${ch.tries}, 20) * interval '40 seconds'` }).where(inArray(ch.id, ids));
        await db.delete(ch).where(and(inArray(ch.id, ids), sql`${ch.tries} >= 25`));
      }
      throw e;
    }
  }
}

/** Right after an action, for the user's own mailboxes. */
export async function pushMine(userId: string): Promise<void> {
  if (!(await mailReady())) return;
  const boxes = await db.select({ mb: t.mailboxes }).from(t.mailboxes).where(and(eq(t.mailboxes.ownerId, userId), sql`EXISTS (SELECT 1 FROM mail_changes c WHERE c.mailbox_id = ${t.mailboxes.id})`));
  await parallel(boxes, 4, ({ mb }) => pushChanges(mb).catch((e) => console.error(`[all mail] changes for ${mb.email}:`, e)));
}

/** The engine's part: the mailboxes that waited longest first, a few seconds each, so 500 mailboxes all move on. */
export async function feedTick(minutes: number, deadline: number): Promise<void> {
  if (!(await mailReady())) return;
  const due = await db.select({ mb: t.mailboxes }).from(f).innerJoin(t.mailboxes, eq(t.mailboxes.id, f.mailboxId))
    .where(and(eq(t.mailboxes.status, "active"), or(isNull(f.checkedAt), eq(f.complete, false), lt(f.checkedAt, new Date(Date.now() - minutes * 60_000)))))
    .orderBy(sql`${f.checkedAt} ASC NULLS FIRST`).limit(200);
  await parallel(due, 5, ({ mb }) => readFeed(mb, Math.min(deadline, Date.now() + 5000)).catch((e) => console.error(`[all mail] ${mb.email}:`, e)), () => Date.now() < deadline - 1000);
}

/** Conversations the mailboxes themselves find for these words, also inside the text. Empty when they do not answer quickly. */
export async function searchFeeds(userId: string, words: string): Promise<string[]> {
  if (!words.trim() || !(await mailReady())) return [];
  const boxes = await db.select({ mb: t.mailboxes }).from(f).innerJoin(t.mailboxes, eq(t.mailboxes.id, f.mailboxId)).where(and(eq(f.ownerId, userId), eq(t.mailboxes.status, "active"))).limit(5);
  const found = await Promise.all(boxes.map(({ mb }) => Promise.race([searchMailbox(mb, words), new Promise<string[]>((r) => setTimeout(r, 3500, []))]).then((ids) => ids.map((id) => [mb.id, id])).catch(() => [])));
  const all = found.flat();
  if (!all.length) return [];
  return (await db.selectDistinct({ id: m.threadId }).from(m).where(and(inArray(m.mailboxId, [...new Set(all.map((x) => x[0]))]), inArray(m.providerId, all.map((x) => x[1]))))).map((x) => x.id);
}

// ---------- what the user does ----------

/** Which of these ids are conversations of the user's mailboxes. The rest are conversations with contacts. */
export async function splitIds(userId: string, ids: string[]): Promise<{ box: string[]; contacts: string[] }> {
  const ok = [...new Set(ids.filter(isUuid))].slice(0, 200);
  if (!ok.length || !(await mailReady())) return { box: [], contacts: ok };
  const box = (await db.select({ id: b.id }).from(b).where(and(inArray(b.id, ok), eq(b.ownerId, userId)))).map((x) => x.id);
  return { box, contacts: ok.filter((x) => !box.includes(x)) };
}

/** Changes the labels of the emails in these conversations, here at once and in the mailbox a moment later. */
async function relabel(ids: string[], next: (mail: { labels: string[]; mailboxId: string }, newest: boolean) => string[]): Promise<void> {
  if (!ids.length) return;
  const mails = await db.select({ id: m.id, threadId: m.threadId, mailboxId: m.mailboxId, labels: m.labels, write: f.write }).from(m).leftJoin(f, eq(f.mailboxId, m.mailboxId))
    .where(and(inArray(m.threadId, ids), sql`(NOT 'DRAFT' = ANY(${m.labels}) OR 'TRASH' = ANY(${m.labels}))`)).orderBy(m.threadId, m.out, desc(m.at));
  const seen = new Set<string>(), changed = mails.flatMap((x) => {
    const newest = !seen.has(x.threadId);
    seen.add(x.threadId);
    const labels = next(x, newest), d = difference(x.labels, labels);
    return d.add.length || d.drop.length ? [{ ...x, labels, d }] : [];
  });
  for (let i = 0; i < changed.length; i += 1000) {
    const part = changed.slice(i, i + 1000), tell = part.filter((x) => x.write);
    await setLabels(part.map(({ id, labels }) => ({ id, labels })));
    if (tell.length) await db.insert(ch).values(tell.map((x) => ({ mailboxId: x.mailboxId, mailId: x.id, ...x.d })));
  }
  await refreshThreads(ids);
}

export async function actOnBox(ids: string[], act: ThreadAct): Promise<void> {
  if (!ids.length) return;
  if (!["read", "unread", "star", "unstar", "important", "notimportant"].includes(act)) await db.update(b).set({ snoozedUntil: null }).where(inArray(b.id, ids));
  await relabel(ids, (x, newest) => labelsAfter(x.labels, act, newest));
}

/** The same for the mailbox side of conversations with contacts. */
export async function actOnContacts(userId: string, contactIds: string[], act: ThreadAct): Promise<void> {
  await actOnBox(await threadsOf(userId, contactIds), act);
}
async function threadsOf(userId: string, contactIds: string[]): Promise<string[]> {
  if (!contactIds.length || !(await mailReady())) return [];
  return (await db.select({ id: b.id }).from(b).where(and(eq(b.ownerId, userId), inArray(b.contactId, contactIds)))).map((x) => x.id);
}

export async function snoozeBox(ids: string[], until: Date): Promise<void> {
  if (!ids.length) return;
  await relabel(ids, (x) => x.labels.filter((l) => !["INBOX", "SPAM", "TRASH"].includes(l)));
  await db.update(b).set({ snoozedUntil: until }).where(inArray(b.id, ids));
}

/** Snoozed here means out of the inbox there. */
export async function snoozeContacts(userId: string, contactIds: string[]): Promise<void> {
  await relabel(await threadsOf(userId, contactIds), (x) => x.labels.filter((l) => !["INBOX", "SPAM", "TRASH"].includes(l)));
}

/** A draft of the mailbox itself that was sent or discarded here goes to the trash there. */
export async function trashDraft(userId: string, mailId: string): Promise<void> {
  if (!isUuid(mailId) || !(await mailReady())) return;
  const [x] = await db.select({ id: m.id, threadId: m.threadId, mailboxId: m.mailboxId, labels: m.labels, write: f.write }).from(m).innerJoin(b, eq(b.id, m.threadId)).leftJoin(f, eq(f.mailboxId, m.mailboxId)).where(and(eq(m.id, mailId), eq(b.ownerId, userId)));
  if (!x || x.labels.includes("TRASH")) return;
  await setLabels([{ id: x.id, labels: [...x.labels, "TRASH"] }]);
  if (x.write) await db.insert(ch).values({ mailboxId: x.mailboxId, mailId: x.id, add: ["TRASH"], drop: [] });
  await refreshThreads([x.threadId]);
}

export async function wakeBox(): Promise<number> {
  const due = await db.select({ id: b.id, ownerId: b.ownerId, who: b.who, subject: b.subject }).from(b).where(lte(b.snoozedUntil, sql`now()`)).limit(200);
  if (!due.length) return 0;
  await actOnBox(due.map((x) => x.id), "inbox");
  for (const x of due) await notify([x.ownerId], { kind: "mail", title: `Snoozed: ${x.who || x.subject} is back in your inbox`, href: `/inbox/m/${x.id}` }).catch((e) => console.error("[snooze] notification failed", e));
  return due.length;
}

export async function labelBox(userId: string, ids: string[], label: { id: string; name: string }, on: boolean, contactIds: string[] = []): Promise<void> {
  const l = t.boxThreadLabels, all = [...ids, ...(await threadsOf(userId, contactIds))];
  if (!all.length) return;
  if (on) await db.insert(l).values(all.map((threadId) => ({ threadId, labelId: label.id }))).onConflictDoNothing();
  else await db.delete(l).where(and(eq(l.labelId, label.id), inArray(l.threadId, all)));
  const boxes = await db.selectDistinctOn([t.mailboxes.id], { mb: t.mailboxes, write: f.write }).from(b).innerJoin(t.mailboxes, eq(t.mailboxes.id, b.mailboxId)).innerJoin(f, eq(f.mailboxId, b.mailboxId)).where(inArray(b.id, all));
  const remote = new Map<string, string>();
  for (const { mb, write } of boxes) {
    const [known] = await db.select().from(ln).where(and(eq(ln.mailboxId, mb.id), eq(ln.labelId, label.id)));
    if (known) remote.set(mb.id, known.remote);
    else if (on && write && mb.provider !== "smtp") {
      // the label is made in that mailbox too. Without it the label is only here.
      const id = mb.provider === "gmail" ? await makeGmailLabel(mb, label.name).catch((e) => { console.error(`[labels] ${mb.email}:`, e); return ""; }) : `tag:${label.name}`;
      if (!id) continue;
      await db.insert(ln).values({ mailboxId: mb.id, remote: id, name: label.name, labelId: label.id }).onConflictDoUpdate({ target: [ln.mailboxId, ln.remote], set: { labelId: label.id, name: label.name } });
      remote.set(mb.id, id);
    }
  }
  if (!remote.size) return;
  await relabel(all, (x) => {
    const r = remote.get(x.mailboxId);
    if (!r) return x.labels;
    // a folder: the email moves into it, or back to the inbox
    if (r.startsWith("box:")) return on ? [...x.labels.filter((k) => !k.startsWith("box:") && !["INBOX", "SPAM", "TRASH"].includes(k)), r] : x.labels.includes(r) ? [...x.labels.filter((k) => k !== r), "INBOX"] : x.labels;
    return on ? [...x.labels.filter((k) => k !== r), r] : x.labels.filter((k) => k !== r);
  });
}

/** One conversation of the user's mailbox, with its emails, oldest first. */
export async function openBox(userId: string, id: string) {
  if (!isUuid(id) || !(await mailReady())) return null;
  const [r] = await db.select({ b, email: t.mailboxes.email }).from(b).innerJoin(t.mailboxes, eq(t.mailboxes.id, b.mailboxId)).where(and(eq(b.id, id), eq(b.ownerId, userId)));
  if (!r) return null;
  const [mails, labels] = await Promise.all([
    db.select().from(m).where(and(eq(m.threadId, id), sql`(NOT 'DRAFT' = ANY(${m.labels}) OR 'TRASH' = ANY(${m.labels}))`)).orderBy(desc(m.at)).limit(100),
    db.select({ id: t.mailLabels.id, name: t.mailLabels.name, color: t.mailLabels.color }).from(t.boxThreadLabels).innerJoin(t.mailLabels, eq(t.mailLabels.id, t.boxThreadLabels.labelId)).where(eq(t.boxThreadLabels.threadId, id)).orderBy(asc(t.mailLabels.name)),
  ]);
  return { ...r.b, mailbox: r.email, mails: mails.reverse(), labels };
}

/** Emails in a contact's conversations that PitchGix did not send or match itself, such as an answer written in Gmail or Outlook. */
export async function boxMailsOf(userId: string, contactId: string) {
  if (!(await mailReady())) return [];
  return db.select({ m, email: t.mailboxes.email }).from(m).innerJoin(b, eq(b.id, m.threadId)).innerJoin(t.mailboxes, eq(t.mailboxes.id, m.mailboxId))
    .where(and(eq(b.contactId, contactId), eq(b.ownerId, userId), sql`NOT EXISTS (SELECT 1 FROM inbound_messages i WHERE i.mailbox_id = ${m.mailboxId} AND (i.provider_id = ${m.providerId} OR i.message_id_header = ${m.messageIdHeader}))`,
      sql`NOT EXISTS (SELECT 1 FROM messages s WHERE s.contact_id = ${contactId} AND (s.provider_message_id = ${m.providerId} OR s.message_id_header = ${m.messageIdHeader}))`, sql`NOT 'DRAFT' = ANY(${m.labels})`)).orderBy(asc(m.at)).limit(200);
}

/** A conversation of the mailbox the user answered from here goes on as a conversation with that person, with what they wrote so far. */
export async function adoptThread(userId: string, threadId: string, contact: { id: string; email: string }): Promise<void> {
  const [thread] = await db.select().from(b).where(and(eq(b.id, threadId), eq(b.ownerId, userId)));
  if (!thread) return;
  const mails = await db.select().from(m).where(and(eq(m.threadId, threadId), eq(m.out, false), eq(m.fromEmail, contact.email.toLowerCase()))).orderBy(desc(m.at)).limit(50);
  if (!mails.length) return;
  await db.transaction(async (tx) => {
    await tx.insert(t.inboundMessages).values(mails.map((x) => ({
      mailboxId: x.mailboxId, providerId: x.providerId, kind: "reply" as const, contactId: contact.id, fromEmail: x.fromEmail, fromName: x.fromName, subject: x.subject, snippet: x.snippet, receivedAt: x.at, bodyText: x.snippet,
      messageIdHeader: x.messageIdHeader, threadId: thread.key, readAt: new Date(),
    }))).onConflictDoNothing();
    await tx.update(b).set({ contactId: contact.id }).where(eq(b.id, threadId));
    if (thread.starred) await tx.insert(t.mailThreads).values({ contactId: contact.id, starredAt: new Date() }).onConflictDoUpdate({ target: t.mailThreads.contactId, set: { starredAt: new Date() } });
    const labels = await tx.select({ labelId: t.boxThreadLabels.labelId }).from(t.boxThreadLabels).where(eq(t.boxThreadLabels.threadId, threadId));
    if (labels.length) await tx.insert(t.mailThreadLabels).values(labels.map((l) => ({ contactId: contact.id, labelId: l.labelId }))).onConflictDoNothing();
  });
}
