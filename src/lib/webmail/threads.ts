import "server-only";
// What a user does with conversations: archive, star, snooze, spam, trash, labels. A conversation is one contact, and only
// its owner changes it. Archiving uses contacts.inbox_done_at, so what is put away also stops counting as "needs a reply".
import { and, asc, eq, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { notify } from "../notify";
import { isUuid } from "../scope";
import { deleteGmailLabel, renameGmailLabel } from "../mail/gmail-feed";
import { actOnBox, actOnContacts, labelBox, snoozeBox, snoozeContacts, splitIds, wakeBox } from "./box";
import { mailReady, needMail } from "./ready";
import { LABEL_COLORS, type Label, type LabelColor, type ThreadAct } from "./shared";

const th = t.mailThreads, l = t.mailLabels, tl = t.mailThreadLabels, ln = t.mailLabelLinks;

async function myContacts(userId: string, ids: string[]): Promise<string[]> {
  const ok = [...new Set(ids.filter(isUuid))].slice(0, 200);
  const rows = ok.length ? await db.select({ id: t.contacts.id }).from(t.contacts).where(and(inArray(t.contacts.id, ok), eq(t.contacts.createdBy, userId))) : [];
  if (!rows.length) throw new Error("Conversation not found.");
  return rows.map((r) => r.id);
}

type State = Partial<Omit<typeof th.$inferInsert, "contactId">>;
const setState = (ids: string[], v: State) => {
  const set = { ...v, updatedAt: new Date() };
  return db.insert(th).values(ids.map((contactId) => ({ contactId, ...set }))).onConflictDoUpdate({ target: th.contactId, set });
};
const setDone = (ids: string[], at: Date | null) => db.update(t.contacts).set({ inboxDoneAt: at }).where(inArray(t.contacts.id, ids));
const myReplies = (userId: string, ids: string[]) => and(
  inArray(t.inboundMessages.contactId, ids), eq(t.inboundMessages.kind, "reply"),
  inArray(t.inboundMessages.mailboxId, db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, userId))),
);

/** Returns how many conversations changed. */
export async function actOnThreads(userId: string, threadIds: string[], act: ThreadAct): Promise<number> {
  const { box, contacts } = await splitIds(userId, threadIds);
  await actOnBox(box, act);
  if (!contacts.length && box.length) return box.length;
  const ids = await myContacts(userId, contacts), now = new Date();
  await actOnContacts(userId, ids, act); // their emails in the mailbox itself
  if (act === "read") { await db.update(t.inboundMessages).set({ readAt: now }).where(and(myReplies(userId, ids), isNull(t.inboundMessages.readAt))); return ids.length; }
  if (act === "unread") {
    // the newest reply of each
    await db.execute(sql`UPDATE inbound_messages SET read_at = NULL WHERE id IN (
      SELECT DISTINCT ON (contact_id) id FROM inbound_messages WHERE contact_id IN (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)}) AND kind = 'reply'
        AND mailbox_id IN (SELECT id FROM mailboxes WHERE owner_id = ${userId}) ORDER BY contact_id, received_at DESC)`);
    return ids.length;
  }
  if (act === "archive" || act === "inbox") {
    await setDone(ids, act === "archive" ? now : null);
    if (await mailReady()) await setState(ids, { snoozedUntil: null, snoozedAt: null, ...(act === "inbox" ? { trashedAt: null, spamAt: null } : {}) });
    return ids.length;
  }
  await needMail();
  if (act === "star" || act === "unstar") await setState(ids, { starredAt: act === "star" ? now : null });
  else if (act === "important" || act === "notimportant") await setState(ids, { important: act === "important" });
  else if (act === "trash" || act === "spam") {
    await setState(ids, { trashedAt: act === "trash" ? now : null, spamAt: act === "spam" ? now : null, snoozedUntil: null, snoozedAt: null });
    await setDone(ids, now);
  } else {
    await setState(ids, { trashedAt: null, spamAt: null, snoozedUntil: null, snoozedAt: null });
    await setDone(ids, null);
  }
  return ids.length;
}

export async function snoozeThreads(userId: string, threadIds: string[], until: Date): Promise<number> {
  await needMail();
  const ms = until.getTime() - Date.now();
  if (!Number.isFinite(ms) || ms < 60_000) throw new Error("Pick a time that is still to come.");
  if (ms > 366 * 86_400_000) throw new Error("Pick a time within a year.");
  const { box, contacts } = await splitIds(userId, threadIds);
  await snoozeBox(box, until);
  if (!contacts.length && box.length) return box.length;
  const ids = await myContacts(userId, contacts), now = new Date();
  await snoozeContacts(userId, ids);
  await setState(ids, { snoozedUntil: until, snoozedAt: now, trashedAt: null, spamAt: null });
  await setDone(ids, now);
  return ids.length;
}

/** Snoozed conversations whose time has come go back to the top of the inbox. */
export async function wakeSnoozed(): Promise<number> {
  if (!(await mailReady())) return 0;
  const box = await wakeBox();
  const woke = await db.transaction(async (tx) => {
    const due = await tx.update(th).set({ snoozedUntil: null, updatedAt: new Date() }).where(lte(th.snoozedUntil, sql`now()`)).returning({ id: th.contactId, at: th.snoozedAt });
    if (!due.length) return [];
    // one that was answered in the meantime is already back
    return tx.update(t.contacts).set({ inboxDoneAt: null }).where(inArray(t.contacts.id, due.map((x) => x.id))).returning({ id: t.contacts.id, email: t.contacts.email, first: t.contacts.firstName, last: t.contacts.lastName, owner: t.contacts.createdBy });
  });
  for (const c of woke) await notify([c.owner], { kind: "mail", title: `Snoozed: ${`${c.first} ${c.last}`.trim() || c.email} is back in your inbox`, href: `/inbox/${c.id}` }).catch((e) => console.error("[snooze] notification failed", e));
  return woke.length + box;
}

// ---------- labels ----------

export async function myLabels(userId: string): Promise<Label[]> {
  if (!(await mailReady())) return [];
  return db.select({ id: l.id, name: l.name, color: l.color }).from(l).where(eq(l.ownerId, userId)).orderBy(asc(sql`lower(${l.name})`));
}

const cleanLabel = (s: string) => {
  const name = s.split("/").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("/").slice(0, 80);
  if (!name) throw new Error("Give the label a name.");
  return name;
};
const color = (c: string) => (LABEL_COLORS.includes(c as LabelColor) ? c : "gray");
const taken = (e: unknown): never => {
  const text = `${(e as Error).message} ${((e as Error).cause as Error | undefined)?.message ?? ""}`;
  throw /duplicate key/i.test(text) ? new Error("You already have a label with this name.") : e;
};

export async function saveLabel(userId: string, o: { id?: string; name: string; color: string }): Promise<Label> {
  await needMail();
  const name = cleanLabel(o.name), out = { id: l.id, name: l.name, color: l.color };
  if (!o.id) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(l).where(eq(l.ownerId, userId));
    if (n >= 200) throw new Error("You have 200 labels. Delete one you do not use first.");
    const [row] = await db.insert(l).values({ ownerId: userId, name, color: color(o.color) }).returning(out).catch(taken);
    return row;
  }
  const old = isUuid(o.id) ? await db.query.mailLabels.findFirst({ where: and(eq(l.id, o.id), eq(l.ownerId, userId)) }) : undefined;
  if (!old) throw new Error("Label not found.");
  if (name.toLowerCase().startsWith(`${old.name.toLowerCase()}/`)) throw new Error("A label cannot be inside itself.");
  const row = await db.transaction(async (tx) => {
    const [row] = await tx.update(l).set({ name, color: color(o.color) }).where(eq(l.id, old.id)).returning(out);
    // the labels inside it move along
    if (name !== old.name) await tx.update(l).set({ name: sql`left(${name} || substr(${l.name}, ${old.name.length + 1}), 160)` })
      .where(and(eq(l.ownerId, userId), sql`lower(left(${l.name}, ${old.name.length + 1})) = ${`${old.name}/`.toLowerCase()}`));
    return row;
  }).catch(taken);
  if (name !== old.name) await renameThere(userId, old.id);
  return row;
}

/** The label and the ones inside it get their new names in Gmail too. A name that cannot be changed there stays; the label still belongs together. */
async function renameThere(userId: string, labelId: string) {
  const [{ name }] = await db.select({ name: l.name }).from(l).where(eq(l.id, labelId));
  const rows = await linksOf(userId, sql`(${l.id} = ${labelId} OR lower(left(${l.name}, ${name.length + 1})) = ${`${name}/`.toLowerCase()})`);
  for (const r of rows.filter((x) => x.link.name !== x.name)) {
    try { await renameGmailLabel(r.mb, r.link.remote, r.name); await db.update(ln).set({ name: r.name }).where(and(eq(ln.mailboxId, r.mb.id), eq(ln.remote, r.link.remote))); }
    catch (e) { console.error(`[labels] ${r.mb.email}:`, e); }
  }
}
/** The user's Gmail labels behind labels here, where PitchGix may change them. */
const linksOf = (userId: string, which: SQL) => db.select({ link: ln, name: l.name, mb: t.mailboxes }).from(ln).innerJoin(l, eq(l.id, ln.labelId)).innerJoin(t.mailboxes, eq(t.mailboxes.id, ln.mailboxId)).innerJoin(t.mailFeeds, eq(t.mailFeeds.mailboxId, ln.mailboxId))
  .where(and(eq(l.ownerId, userId), eq(t.mailboxes.provider, "gmail"), eq(t.mailFeeds.write, true), which));

/** Deletes a label and the ones inside it, in Gmail too. The conversations stay. Folders and Outlook categories stay in the mailbox and are not shown here any more. */
export async function deleteLabel(userId: string, id: string): Promise<void> {
  await needMail();
  const old = isUuid(id) ? await db.query.mailLabels.findFirst({ where: and(eq(l.id, id), eq(l.ownerId, userId)) }) : undefined;
  if (!old) throw new Error("Label not found.");
  const which = sql`(${l.id} = ${id} OR lower(left(${l.name}, ${old.name.length + 1})) = ${`${old.name}/`.toLowerCase()})`;
  for (const r of await linksOf(userId, which)) await deleteGmailLabel(r.mb, r.link.remote).catch((e) => { console.error(`[labels] ${r.mb.email}:`, e); throw new Error(`${r.mb.email} could not be reached, so the label was not deleted. Try again in a minute.`); });
  await db.delete(l).where(and(eq(l.ownerId, userId), which));
}

export async function labelThreads(userId: string, threadIds: string[], labelId: string, on: boolean): Promise<number> {
  await needMail();
  const label = isUuid(labelId) ? await db.query.mailLabels.findFirst({ where: and(eq(l.id, labelId), eq(l.ownerId, userId)) }) : undefined;
  if (!label) throw new Error("Label not found.");
  const { box, contacts } = await splitIds(userId, threadIds);
  const ids = !contacts.length && box.length ? [] : await myContacts(userId, contacts);
  await labelBox(userId, box, label, on, ids);
  if (!ids.length) return box.length;
  if (on) await db.insert(tl).values(ids.map((contactId) => ({ contactId, labelId }))).onConflictDoNothing();
  else await db.delete(tl).where(and(eq(tl.labelId, labelId), inArray(tl.contactId, ids)));
  return ids.length;
}

/** One conversation's state and labels, for its page. The caller has checked who may see it. */
export async function threadState(contactId: string) {
  const [state, labels] = await Promise.all([
    db.query.mailThreads.findFirst({ where: eq(th.contactId, contactId) }),
    db.select({ id: l.id, name: l.name, color: l.color }).from(tl).innerJoin(l, eq(l.id, tl.labelId)).where(eq(tl.contactId, contactId)).orderBy(asc(sql`lower(${l.name})`)),
  ]);
  return { ...(state ?? { starredAt: null, important: null, snoozedUntil: null, snoozedAt: null, spamAt: null, trashedAt: null }), labels };
}

export type LabelRow = Label & { /** conversations */ n: number; /** mailboxes that have it themselves */ where: string[]; gmail: boolean };
export async function labelTable(userId: string): Promise<LabelRow[]> {
  const r = await db.execute<LabelRow>(sql`
    SELECT l.id, l.name, l.color, (SELECT count(*)::int FROM mail_thread_labels x WHERE x.label_id = l.id) + (SELECT count(*)::int FROM box_thread_labels x JOIN box_threads k ON k.id = x.thread_id AND k.contact_id IS NULL WHERE x.label_id = l.id) AS n,
      ARRAY(SELECT DISTINCT m.email FROM mail_label_links k JOIN mailboxes m ON m.id = k.mailbox_id WHERE k.label_id = l.id ORDER BY 1) AS "where",
      EXISTS (SELECT 1 FROM mail_label_links k JOIN mailboxes m ON m.id = k.mailbox_id AND m.provider = 'gmail' JOIN mail_feeds f ON f.mailbox_id = m.id AND f.write WHERE k.label_id = l.id) AS gmail
    FROM mail_labels l WHERE l.owner_id = ${userId} ORDER BY lower(l.name)`);
  return r.rows;
}
