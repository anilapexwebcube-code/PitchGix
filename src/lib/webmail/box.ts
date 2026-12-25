import "server-only";
// All mail of a connected Google mailbox, old and new, in its owner's inbox. The owner switches it on per mailbox. Kept is
// what a list needs (who, when, subject, Gmail's one-line preview); the text is read from Google when an email is opened.
// Old mail comes in small portions: by the engine, and faster while the inbox is open. Only the owner ever sees it.
import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { FeedState } from "@/db/schema";
import { MailboxAuthError, type Mailbox } from "../mail";
import { feedChanges, feedMail, feedPage, feedSearch, feedStart, isRateLimit, type FeedMail } from "../mail/gmail-feed";
import { notify } from "../notify";
import { parallel } from "../parallel";
import { isUuid } from "../scope";
import { sumUp } from "./box-sum";
import { mailReady, needMail } from "./ready";
import type { ThreadAct } from "./shared";

const f = t.mailFeeds, b = t.boxThreads, m = t.boxMails;
const list = (xs: string[], as: "uuid" | "text") => sql`ARRAY[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::${sql.raw(as)}[]`;

export type Feed = { mailboxId: string; email: string; on: boolean; complete: boolean; total: number; loaded: number; error: string | null };

/** The user's Google mailboxes, and whether all their mail is shown. */
export async function feedsOf(userId: string): Promise<Feed[]> {
  if (!(await mailReady())) return [];
  const rows = await db.select({ mailboxId: t.mailboxes.id, email: t.mailboxes.email, f }).from(t.mailboxes).leftJoin(f, eq(f.mailboxId, t.mailboxes.id))
    .where(and(eq(t.mailboxes.ownerId, userId), eq(t.mailboxes.provider, "gmail"))).orderBy(asc(t.mailboxes.email));
  return rows.map((r) => ({ mailboxId: r.mailboxId, email: r.email, on: !!r.f, complete: !!r.f?.complete, total: r.f?.total ?? 0, loaded: r.f?.loaded ?? 0, error: r.f?.error ?? null }));
}

/** On: starts reading. Off: everything that was kept for it is deleted here; nothing changes in Gmail. */
export async function switchFeed(userId: string, mailboxId: string, on: boolean): Promise<string> {
  await needMail();
  const mb = isUuid(mailboxId) ? await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, mailboxId), eq(t.mailboxes.ownerId, userId)) }) : undefined;
  if (!mb) throw new Error("Mailbox not found.");
  if (mb.provider !== "gmail") throw new Error("This works for connected Google accounts.");
  if (on) { await db.insert(f).values({ mailboxId, ownerId: userId }).onConflictDoNothing(); return mb.email; }
  await db.transaction(async (tx) => {
    await tx.delete(f).where(eq(f.mailboxId, mailboxId));
    await tx.delete(b).where(eq(b.mailboxId, mailboxId)); // its emails and labels go with it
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
}

/** Saves emails. The ones PitchGix sent itself are left out, and conversations with a contact are tied to that contact. */
export async function keepMails(mb: Pick<Mailbox, "id" | "ownerId">, mails: FeedMail[]): Promise<number> {
  if (!mails.length || !mb.ownerId) return 0;
  const keys = [...new Set(mails.map((x) => x.key))], ids = mails.map((x) => x.providerId);
  const [sent, got] = await Promise.all([
    db.select({ key: t.messages.threadId, id: t.messages.providerMessageId, contactId: t.messages.contactId, by: t.messages.sentByUserId }).from(t.messages).where(and(inArray(t.messages.threadId, keys), eq(t.messages.mailboxId, mb.id))),
    db.select({ id: t.inboundMessages.providerId, contactId: t.inboundMessages.contactId }).from(t.inboundMessages).where(and(eq(t.inboundMessages.mailboxId, mb.id), inArray(t.inboundMessages.providerId, ids))),
  ]);
  const ours = new Set(sent.map((x) => x.id)), keyOf = new Map(mails.map((x) => [x.providerId, x.key]));
  // a campaign email alone does not make a conversation: an answer to it does
  const contact = new Map([...sent.filter((x) => x.by).map((x) => [x.key!, x.contactId] as const), ...got.map((x) => [keyOf.get(x.id)!, x.contactId] as const)].filter((x): x is readonly [string, string] => !!x[1]));
  const keep = mails.filter((x) => !ours.has(x.providerId));
  if (!keep.length) return 0;
  const kept = [...new Set(keep.map((x) => x.key))];
  await db.insert(b).values(kept.map((key) => ({ ownerId: mb.ownerId!, mailboxId: mb.id, key, contactId: contact.get(key) ?? null })))
    .onConflictDoUpdate({ target: [b.mailboxId, b.key], set: { contactId: sql`coalesce(excluded.contact_id, ${b.contactId})` } });
  const threads = new Map((await db.select({ id: b.id, key: b.key }).from(b).where(and(eq(b.mailboxId, mb.id), inArray(b.key, kept)))).map((x) => [x.key, x.id]));
  const rows = keep.filter((x) => threads.has(x.key)).map(({ key, ...x }) => ({ ...x, mailboxId: mb.id, threadId: threads.get(key)! }));
  if (rows.length) await db.insert(m).values(rows).onConflictDoUpdate({ target: [m.mailboxId, m.providerId], set: { labels: sql`excluded.labels` } });
  await refreshThreads([...threads.values()]);
  return rows.length;
}

/** New replies that were just matched to a contact take their Gmail conversation out of the ordinary list. */
export async function tieToContacts(mailboxId: string): Promise<void> {
  await db.execute(sql`
    UPDATE box_threads x SET contact_id = i.contact_id FROM inbound_messages i JOIN box_mails k ON k.mailbox_id = i.mailbox_id AND k.provider_id = i.provider_id
    WHERE i.mailbox_id = ${mailboxId} AND i.contact_id IS NOT NULL AND i.received_at > now() - interval '2 days' AND x.id = k.thread_id AND x.contact_id IS DISTINCT FROM i.contact_id`);
}

async function applyChanges(mailboxId: string, gone: string[], labels: { id: string; add: string[]; drop: string[] }[]) {
  const byId = new Map<string, { add: Set<string>; drop: Set<string> }>();
  for (const x of labels) {
    const c = byId.get(x.id) ?? { add: new Set<string>(), drop: new Set<string>() };
    for (const l of x.add) if (!/^Label_/.test(l)) { c.add.add(l); c.drop.delete(l); }
    for (const l of x.drop) if (!/^Label_/.test(l)) { c.drop.add(l); c.add.delete(l); }
    byId.set(x.id, c);
  }
  const touched = new Set<string>(), all = [...new Set([...gone, ...byId.keys()])];
  for (let i = 0; i < all.length; i += 500) {
    const part = all.slice(i, i + 500), rows = await db.select({ id: m.id, providerId: m.providerId, threadId: m.threadId, labels: m.labels }).from(m).where(and(eq(m.mailboxId, mailboxId), inArray(m.providerId, part)));
    const dead = rows.filter((r) => gone.includes(r.providerId)), changed = rows.filter((r) => !gone.includes(r.providerId) && byId.has(r.providerId));
    if (dead.length) await db.delete(m).where(inArray(m.id, dead.map((r) => r.id)));
    if (changed.length) {
      const next = changed.map((r) => { const c = byId.get(r.providerId)!; return { id: r.id, labels: [...new Set([...r.labels, ...c.add])].filter((l) => !c.drop.has(l)) }; });
      await db.execute(sql`UPDATE box_mails x SET labels = ARRAY(SELECT jsonb_array_elements_text(r.labels)) FROM jsonb_to_recordset(${JSON.stringify(next)}::jsonb) AS r(id uuid, labels jsonb) WHERE x.id = r.id`);
    }
    for (const r of [...dead, ...changed]) touched.add(r.threadId);
  }
  await refreshThreads([...touched]);
}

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
  try {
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
    await tieToContacts(mb.id);
  } catch (e) {
    if (!isRateLimit(e)) { console.error(`[all mail] ${mb.email}:`, e); error = e instanceof MailboxAuthError ? "Google refused the sign-in. Reconnect this mailbox." : "Google could not be reached. It is tried again by itself."; }
  }
  // switched off in the meantime: the row is gone, and so is what came in after it
  const saved = await db.update(f).set({ state, complete, total: Math.max(total, loaded), loaded, error, checkedAt: new Date(), busyUntil: null }).where(eq(f.mailboxId, mb.id)).returning({ id: f.mailboxId });
  if (!saved.length) await db.delete(b).where(eq(b.mailboxId, mb.id));
  return { fresh, loaded, total: Math.max(total, loaded), complete };
}

/** The engine's part: the mailboxes that waited longest first, a few seconds each, so 500 mailboxes all move on. */
export async function feedTick(minutes: number, deadline: number): Promise<void> {
  if (!(await mailReady())) return;
  const due = await db.select({ mb: t.mailboxes }).from(f).innerJoin(t.mailboxes, eq(t.mailboxes.id, f.mailboxId))
    .where(and(eq(t.mailboxes.status, "active"), or(isNull(f.checkedAt), eq(f.complete, false), lt(f.checkedAt, new Date(Date.now() - minutes * 60_000)))))
    .orderBy(sql`${f.checkedAt} ASC NULLS FIRST`).limit(200);
  await parallel(due, 5, ({ mb }) => readFeed(mb, Math.min(deadline, Date.now() + 5000)).catch((e) => console.error(`[all mail] ${mb.email}:`, e)), () => Date.now() < deadline - 1000);
}

/** Ids of kept emails that Gmail finds for these words, also inside the text. Empty when Google does not answer quickly. */
export async function searchFeeds(userId: string, words: string): Promise<string[]> {
  if (!words.trim() || !(await mailReady())) return [];
  const boxes = await db.select({ mb: t.mailboxes }).from(f).innerJoin(t.mailboxes, eq(t.mailboxes.id, f.mailboxId)).where(and(eq(f.ownerId, userId), eq(t.mailboxes.status, "active"))).limit(5);
  const found = await Promise.all(boxes.map(({ mb }) => feedSearch(mb, words).then((ids) => ids.map((id) => [mb.id, id])).catch(() => [])));
  const all = found.flat();
  if (!all.length) return [];
  return (await db.selectDistinct({ id: m.threadId }).from(m).where(and(inArray(m.mailboxId, [...new Set(all.map((x) => x[0]))]), inArray(m.providerId, all.map((x) => x[1]))))).map((x) => x.id);
}

// ---------- what the user does ----------
// It changes the inbox here. Gmail itself stays as it is: PitchGix may read that mailbox and send from it, not change it.

/** Which of these ids are the user's Gmail conversations. The rest are conversations with contacts. */
export async function splitIds(userId: string, ids: string[]): Promise<{ box: string[]; contacts: string[] }> {
  const ok = [...new Set(ids.filter(isUuid))].slice(0, 200);
  if (!ok.length || !(await mailReady())) return { box: [], contacts: ok };
  const box = (await db.select({ id: b.id }).from(b).where(and(inArray(b.id, ok), eq(b.ownerId, userId)))).map((x) => x.id);
  return { box, contacts: ok.filter((x) => !box.includes(x)) };
}

const relabel = (ids: string[], o: { add?: string; drop?: string[]; newest?: boolean }) => {
  let next: SQL = sql`labels`;
  for (const l of [...(o.drop ?? []), ...(o.add ? [o.add] : [])]) next = sql`array_remove(${next}, ${l})`;
  if (o.add) next = sql`array_append(${next}, ${o.add})`;
  const which = list(ids, "uuid");
  return db.execute(o.newest
    ? sql`UPDATE box_mails SET labels = ${next} WHERE id IN (SELECT DISTINCT ON (thread_id) id FROM box_mails WHERE thread_id = ANY(${which}) ORDER BY thread_id, out, at DESC)`
    : sql`UPDATE box_mails SET labels = ${next} WHERE thread_id = ANY(${which})`);
};

export async function actOnBox(ids: string[], act: ThreadAct): Promise<void> {
  if (!ids.length) return;
  if (act === "read") await relabel(ids, { drop: ["UNREAD"] });
  else if (act === "unread") await relabel(ids, { add: "UNREAD", newest: true });
  else if (act === "star") await relabel(ids, { add: "STARRED", newest: true });
  else if (act === "unstar") await relabel(ids, { drop: ["STARRED"] });
  else if (act === "important") await relabel(ids, { add: "IMPORTANT", newest: true });
  else if (act === "notimportant") await relabel(ids, { drop: ["IMPORTANT"] });
  else if (act === "archive") await relabel(ids, { drop: ["INBOX"] });
  else if (act === "trash" || act === "spam") await relabel(ids, { drop: ["INBOX", "SPAM", "TRASH"], add: act === "trash" ? "TRASH" : "SPAM" });
  else { await relabel(ids, { drop: ["SPAM", "TRASH"] }); await relabel(ids, { add: "INBOX", newest: true }); }
  if (!["read", "unread", "star", "unstar", "important", "notimportant"].includes(act)) await db.update(b).set({ snoozedUntil: null }).where(inArray(b.id, ids));
  await refreshThreads(ids);
}

export async function snoozeBox(ids: string[], until: Date): Promise<void> {
  if (!ids.length) return;
  await relabel(ids, { drop: ["INBOX", "SPAM", "TRASH"] });
  await refreshThreads(ids);
  await db.update(b).set({ snoozedUntil: until }).where(inArray(b.id, ids));
}

export async function wakeBox(): Promise<number> {
  const due = await db.select({ id: b.id, ownerId: b.ownerId, who: b.who, subject: b.subject }).from(b).where(lte(b.snoozedUntil, sql`now()`)).limit(200);
  if (!due.length) return 0;
  await actOnBox(due.map((x) => x.id), "inbox");
  for (const x of due) await notify([x.ownerId], { kind: "mail", title: `Snoozed: ${x.who || x.subject} is back in your inbox`, href: `/inbox/m/${x.id}` }).catch((e) => console.error("[snooze] notification failed", e));
  return due.length;
}

export async function labelBox(ids: string[], labelId: string, on: boolean): Promise<void> {
  const l = t.boxThreadLabels;
  if (!ids.length) return;
  if (on) await db.insert(l).values(ids.map((threadId) => ({ threadId, labelId }))).onConflictDoNothing();
  else await db.delete(l).where(and(eq(l.labelId, labelId), inArray(l.threadId, ids)));
}

/** One Gmail conversation of the user, with its emails, oldest first. */
export async function openBox(userId: string, id: string) {
  if (!isUuid(id) || !(await mailReady())) return null;
  const [r] = await db.select({ b, email: t.mailboxes.email }).from(b).innerJoin(t.mailboxes, eq(t.mailboxes.id, b.mailboxId)).where(and(eq(b.id, id), eq(b.ownerId, userId)));
  if (!r) return null;
  const [mails, labels] = await Promise.all([
    db.select().from(m).where(eq(m.threadId, id)).orderBy(desc(m.at)).limit(100),
    db.select({ id: t.mailLabels.id, name: t.mailLabels.name, color: t.mailLabels.color }).from(t.boxThreadLabels).innerJoin(t.mailLabels, eq(t.mailLabels.id, t.boxThreadLabels.labelId)).where(eq(t.boxThreadLabels.threadId, id)).orderBy(asc(t.mailLabels.name)),
  ]);
  return { ...r.b, mailbox: r.email, mails: mails.reverse(), labels };
}

/** Emails in a contact's Gmail conversations that PitchGix did not send or match itself, such as an answer written in Gmail. */
export async function boxMailsOf(userId: string, contactId: string) {
  if (!(await mailReady())) return [];
  return db.select({ m, email: t.mailboxes.email }).from(m).innerJoin(b, eq(b.id, m.threadId)).innerJoin(t.mailboxes, eq(t.mailboxes.id, m.mailboxId))
    .where(and(eq(b.contactId, contactId), eq(b.ownerId, userId), sql`NOT EXISTS (SELECT 1 FROM inbound_messages i WHERE i.mailbox_id = ${m.mailboxId} AND i.provider_id = ${m.providerId})`,
      sql`NOT EXISTS (SELECT 1 FROM messages s WHERE s.contact_id = ${contactId} AND s.provider_message_id = ${m.providerId})`)).orderBy(asc(m.at)).limit(200);
}

/** A Gmail conversation the user answered from here goes on as a conversation with that person, with what they wrote so far. */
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
