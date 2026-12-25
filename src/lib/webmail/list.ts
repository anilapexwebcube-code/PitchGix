import "server-only";
// The rows and counts of the inbox's folders, labels and search.
import { cache } from "react";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { ReplyIntent, ReplyPriority } from "@/db/schema";
import { NEEDS_REPLY, inboxBase, inboxScope } from "../inbox-queries";
import type { Viewer } from "../scope";
import { htmlToText } from "../template";
import { searchFeeds } from "./box";
import { mailReady } from "./ready";
import type { Search } from "./search";
import type { Folder } from "./shared";

export const TABS = { primary: "Primary", promotions: "Promotions", social: "Social", updates: "Updates", needs: "Needs reply", unread: "Unread", notices: "Bounces and auto-replies" } as const;
export type Tab = keyof typeof TABS;
/** Drafts that were begun in the mailbox itself and not opened here yet. An opened one keeps its id. */
export const boxDrafts = (userId: string) => sql`FROM box_mails k JOIN box_threads x ON x.id = k.thread_id AND x.owner_id = ${userId} WHERE 'DRAFT' = ANY(k.labels) AND NOT 'TRASH' = ANY(k.labels) AND k.mailbox_id IN (SELECT id FROM mailboxes WHERE owner_id = ${userId}) AND NOT EXISTS (SELECT 1 FROM mail_drafts d WHERE d.id = k.id)`;
/** Gmail's own categories: they exist once all mail of a Google mailbox is shown. */
export const CATEGORY_TABS: Tab[] = ["promotions", "social", "updates"];

export type MailRow = {
  /** `box`: a Gmail conversation; the others are conversations with a contact */
  id: string; box: boolean; /** the mailbox it is in */ mailbox: string | null; /** what happened to the last email we wrote */ opens: number; clicks: number; email: string; name: string; subject: string; snippet: string; at: string; n: number; unread: number; answered: boolean; got: boolean; bounced: boolean;
  starred: boolean; important: boolean; labels: { id: string; name: string; color: string }[]; files: boolean; until: string | null;
  priority: ReplyPriority | null; intent: ReplyIntent | null; price: string | null; stage: string | null; campaign: string | null; owner_id: string | null;
};

const DONE = sql`(c.inbox_done_at IS NOT NULL AND c.inbox_done_at >= i.last_at)`;
const TRASHED = sql`(ts.trashed_at IS NOT NULL AND ts.trashed_at >= i.last_at)`;
const SPAM = sql`(ts.spam_at IS NOT NULL)`;
const SHOWN = sql`NOT ${SPAM} AND NOT ${TRASHED}`;
const SNOOZED = sql`(ts.snoozed_until IS NOT NULL AND (i.last_in IS NULL OR ts.snoozed_at IS NULL OR i.last_in <= ts.snoozed_at))`;
const INBOX = sql`(i.last_in IS NOT NULL AND ${SHOWN} AND NOT ${DONE} AND NOT ${SNOOZED})`;
/** The user's own mark, else what the AI thought of their last email. */
const IMPORTANT = sql`coalesce(ts.important, li.ai->>'priority' IN ('urgent', 'high'), false)`;

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

async function source(v: Viewer) {
  const ready = await mailReady();
  const s = inboxScope(v);
  return {
    ready, s,
    from: sql`${inboxBase(v, undefined, true)}
      ${ready ? sql`LEFT JOIN mail_threads ts ON ts.contact_id = c.id`
        : sql`LEFT JOIN (SELECT NULL::uuid AS contact_id, NULL::timestamptz AS starred_at, NULL::boolean AS important, NULL::timestamptz AS snoozed_until, NULL::timestamptz AS snoozed_at, NULL::timestamptz AS spam_at, NULL::timestamptz AS trashed_at) ts ON false`}
      LEFT JOIN LATERAL (SELECT subject, snippet, price_mentioned, campaign_id, ai FROM inbound_messages
                    WHERE contact_id = c.id AND kind = 'reply' ${s.inbound} ORDER BY received_at DESC LIMIT 1) li ON true`,
  };
}

const WRITTEN = (s: SQL) => sql`EXISTS (SELECT 1 FROM messages WHERE contact_id = c.id AND sent_by_user_id IS NOT NULL AND status IN ('sent', 'bounced') ${s})`;

const folderSql = (f: Folder, sent: SQL): SQL => ({
  inbox: INBOX, starred: sql`(ts.starred_at IS NOT NULL AND ${SHOWN})`, snoozed: sql`(${SNOOZED} AND ${SHOWN})`, important: sql`(${IMPORTANT} AND ${SHOWN})`,
  sent: sql`(${WRITTEN(sent)} AND ${SHOWN})`, all: sql`(${SHOWN})`, archived: sql`(i.last_in IS NOT NULL AND ${DONE} AND ${SHOWN} AND NOT ${SNOOZED})`, spam: SPAM, trash: sql`(${TRASHED} AND NOT ${SPAM})`,
  scheduled: sql`false`, drafts: sql`false`,
})[f];

/** The search as conditions. A word is looked for in the person, the subject and the text of every email of the conversation. */
function searchSql(q: Search, s: ReturnType<typeof inboxScope>, ready: boolean, labels: { id: string; name: string }[]): SQL {
  const person = (w: string) => sql`(c.email ILIKE ${like(w)} OR c.first_name || ' ' || c.last_name ILIKE ${like(w)} OR c.company ILIKE ${like(w)} OR c.domain ILIKE ${like(w)})`;
  const got = (c: SQL) => sql`EXISTS (SELECT 1 FROM inbound_messages WHERE contact_id = c.id AND kind = 'reply' ${s.inbound} AND ${c})`;
  const wrote = (c: SQL) => sql`EXISTS (SELECT 1 FROM messages WHERE contact_id = c.id AND status IN ('sent', 'bounced') ${s.sent} AND ${c})`;
  const word = (w: string) => sql`(${person(w)} OR ${got(sql`(subject ILIKE ${like(w)} OR body_text ILIKE ${like(w)} OR snippet ILIKE ${like(w)})`)} OR ${wrote(sql`(subject ILIKE ${like(w)} OR body_html ILIKE ${like(w)})`)})`;
  const all: SQL[] = [
    ...q.words.map(word), ...q.not.map((w) => sql`NOT ${word(w)}`),
    ...q.from.map((w) => sql`(i.last_in IS NOT NULL AND ${person(w)})`), ...q.to.map((w) => sql`(${person(w)} AND ${wrote(sql`true`)})`),
    ...q.subject.map((w) => sql`(${got(sql`subject ILIKE ${like(w)}`)} OR ${wrote(sql`subject ILIKE ${like(w)}`)})`),
    ...q.label.map((w) => {
      const ids = labels.filter((x) => x.name.toLowerCase() === w.toLowerCase() || x.name.toLowerCase().startsWith(`${w.toLowerCase()}/`)).map((x) => x.id);
      return ids.length ? hasLabel(ids) : sql`false`;
    }),
    ...q.is.map((x) => ({ unread: sql`i.unread > 0`, read: sql`i.unread = 0`, starred: sql`ts.starred_at IS NOT NULL`, important: IMPORTANT, snoozed: SNOOZED, answered: sql`o.last_out > i.last_in`, unanswered: sql`(${NEEDS_REPLY})` } as Record<string, SQL>)[x] ?? sql`false`),
    ...(q.attachment ? [ready ? hasFiles(s) : sql`false`] : []),
    ...(q.after ? [sql`i.last_at >= ${q.after}`] : []), ...(q.before ? [sql`i.last_at < ${q.before}`] : []),
    ...(q.priority ? [q.priority === "none" ? sql`(i.last_in IS NOT NULL AND li.ai IS NULL)` : sql`li.ai->>'priority' = ${q.priority}`] : []),
  ];
  return all.length ? sql.join(all, sql` AND `) : sql`true`;
}
const hasLabel = (ids: string[]) => sql`EXISTS (SELECT 1 FROM mail_thread_labels WHERE contact_id = c.id AND label_id IN (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)}))`;
const hasFiles = (s: ReturnType<typeof inboxScope>) => sql`EXISTS (SELECT 1 FROM messages m JOIN mail_files f ON f.message_id = m.id AND NOT f.inline WHERE m.contact_id = c.id ${s.sent})`;

export type ListAsk = {
  /** the signed-in user looks at their own inbox: only then their other Gmail mail is in the list */
  own?: boolean; folder: Folder; tab?: Tab; labelIds?: string[]; search?: Search | null; byPriority?: boolean; page: number; size: number; labels: { id: string; name: string }[] };

/** The viewer's own Gmail conversations for this folder. `a.own` must say so: an admin who looks at someone else's inbox never gets them. */
function boxWhere(v: Viewer, a: ListAsk, found: string[]): SQL | null {
  if (!a.own || a.byPriority) return null;
  const shown = sql`NOT x.spam AND NOT x.trash AND x.n > 0`, asleep = sql`x.snoozed_until IS NOT NULL`;
  const inbox = a.tab === "needs" ? null : a.tab === "unread" ? sql`(x.inbox AND x.unread > 0)` : sql`(x.inbox AND x.category = ${a.tab ?? "primary"})`;
  const folder = a.labelIds ? (a.labelIds.length ? sql`(${shown} AND EXISTS (SELECT 1 FROM box_thread_labels bl WHERE bl.thread_id = x.id AND bl.label_id IN (${sql.join(a.labelIds.map((i) => sql`${i}::uuid`), sql`, `)})))` : null) : ({
    inbox, starred: sql`(x.starred AND ${shown})`, snoozed: asleep, important: sql`(x.important AND ${shown})`, sent: sql`(x.sent_at IS NOT NULL AND ${shown})`, all: shown,
    archived: sql`(x.got AND NOT x.inbox AND ${shown} AND NOT ${asleep})`, spam: sql`x.spam`, trash: sql`x.trash`, scheduled: null, drafts: null,
  } as Record<Folder, SQL | null>)[a.folder];
  if (!folder) return null;
  const q = a.search, all: SQL[] = [folder];
  if (q) {
    const person = (w: string) => sql`(x.who ILIKE ${like(w)} OR x.email ILIKE ${like(w)})`;
    const word = (w: string) => sql`(${person(w)} OR x.subject ILIKE ${like(w)} OR x.snippet ILIKE ${like(w)})`;
    const words = q.words.length ? sql`(${sql.join(q.words.map(word), sql` AND `)}${found.length ? sql` OR x.id IN (${sql.join(found.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``})` : null;
    all.push(...(words ? [words] : []), ...q.not.map((w) => sql`NOT ${word(w)}`), ...q.from.map((w) => sql`EXISTS (SELECT 1 FROM box_mails k WHERE k.thread_id = x.id AND (k.from_email ILIKE ${like(w)} OR k.from_name ILIKE ${like(w)}))`),
      ...q.to.map((w) => sql`EXISTS (SELECT 1 FROM box_mails k WHERE k.thread_id = x.id AND k.to_line ILIKE ${like(w)})`), ...q.subject.map((w) => sql`x.subject ILIKE ${like(w)}`),
      ...q.label.map((w) => { const ids = a.labels.filter((l) => l.name.toLowerCase() === w.toLowerCase() || l.name.toLowerCase().startsWith(`${w.toLowerCase()}/`)); return ids.length ? sql`EXISTS (SELECT 1 FROM box_thread_labels bl WHERE bl.thread_id = x.id AND bl.label_id IN (${sql.join(ids.map((l) => sql`${l.id}::uuid`), sql`, `)}))` : sql`false`; }),
      ...q.is.map((k) => ({ unread: sql`x.unread > 0`, read: sql`x.unread = 0`, starred: sql`x.starred`, important: sql`x.important`, snoozed: asleep, answered: sql`x.answered`, unanswered: sql`(x.got AND NOT x.answered)` } as Record<string, SQL>)[k] ?? sql`false`),
      ...(q.attachment ? [sql`x.files`] : []), ...(q.after ? [sql`x.last_at >= ${q.after}`] : []), ...(q.before ? [sql`x.last_at < ${q.before}`] : []), ...(q.priority ? [sql`false`] : []));
  }
  return sql`x.owner_id = ${v.id} AND x.contact_id IS NULL AND ${sql.join(all, sql` AND `)}`;
}

export async function listMail(v: Viewer, a: ListAsk): Promise<{ rows: MailRow[]; total: number }> {
  const { ready, s, from } = await source(v);
  const where = sql.join([
    a.labelIds ? sql`(${a.labelIds.length && ready ? hasLabel(a.labelIds) : sql`false`} AND ${SHOWN})` : folderSql(a.folder, s.sent),
    ...(a.folder === "inbox" && !a.labelIds ? [a.tab === "needs" ? sql`(${NEEDS_REPLY})` : a.tab === "unread" ? sql`i.unread > 0` : a.tab && a.tab !== "primary" ? sql`false` : sql`true`] : []),
    ...(a.search ? [searchSql(a.search, s, ready, a.labels)] : []),
  ], sql` AND `);
  // Sent shows what we wrote last; elsewhere that is only for people who have not answered
  const sentView = a.folder === "sent" && !a.labelIds, asleep = a.folder === "snoozed" && !a.labelIds;
  const written = sql`(SELECT max(sent_at) FROM messages WHERE contact_id = c.id AND sent_by_user_id IS NOT NULL AND status IN ('sent', 'bounced') ${s.sent})`;
  const at = sentView ? written : asleep ? sql`ts.snoozed_until` : sql`i.last_at`;
  const rank = a.byPriority ? sql`CASE li.ai->>'priority' WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 WHEN 'low' THEN 4 ELSE 3 END` : sql`0`;
  const box = ready ? boxWhere(v, a, a.search?.words.length && a.own ? await searchFeeds(v.id, a.search.words.join(" ")) : []) : null;
  const boxAt = sentView ? sql`x.sent_at` : asleep ? sql`x.snoozed_until` : sql`x.last_at`;
  const last = a.page * a.size, down = asleep ? sql`` : sql`DESC`;
  // which conversations are on this page, from both kinds; what is shown of them is read only for those
  const [keys, count, boxCount] = await Promise.all([
    db.execute<{ id: string; box: boolean }>(sql`
      SELECT id, box FROM (
        (SELECT c.id, false AS box, ${rank} AS rank, ${at} AS at ${from} WHERE ${where} ORDER BY rank, at ${down} LIMIT ${last})
        ${box ? sql`UNION ALL (SELECT x.id, true, 0, ${boxAt} FROM box_threads x WHERE ${box} ORDER BY ${boxAt} ${down} LIMIT ${last})` : sql``}
      ) k ORDER BY rank, at ${down}, id LIMIT ${a.size} OFFSET ${last - a.size}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${from} WHERE ${where}`),
    box ? db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM box_threads x WHERE ${box}`) : null,
  ]);
  const ids = (b: boolean) => keys.rows.filter((k) => k.box === b).map((k) => k.id), uuids = (xs: string[]) => sql.join(xs.map((x) => sql`${x}::uuid`), sql`, `);
  type Raw = Omit<MailRow, "at" | "until" | "name"> & { first_name: string; last_name: string; at: Date | string; until: Date | string | null; html: boolean };
  const [people, boxes] = await Promise.all([
    ids(false).length ? db.execute<Raw>(sql`
      SELECT c.id, false AS box, NULL AS mailbox, c.email, c.first_name, c.last_name, c.created_by AS owner_id, i.n, i.unread, i.last_in IS NOT NULL AS got, coalesce(o.last_out > i.last_in, false) AS answered,
             ${sentView ? sql`w.sent_at` : sql`i.last_at`} AS at, ${sentView ? sql`w.subject` : sql`coalesce(li.subject, w.subject, '')`} AS subject,
             ${sentView ? sql`left(w.body_html, 2000)` : sql`coalesce(li.snippet, left(w.body_html, 2000), '')`} AS snippet, ${sentView ? sql`true` : sql`li.snippet IS NULL`} AS html, coalesce(w.status = 'bounced', false) AS bounced,
             coalesce(w.open_count, 0) AS opens, coalesce(w.click_count, 0) AS clicks,
             ts.starred_at IS NOT NULL AS starred, ${IMPORTANT} AS important, CASE WHEN ${SNOOZED} THEN ts.snoozed_until END AS until,
             ${ready ? sql`coalesce((SELECT jsonb_agg(jsonb_build_object('id', ml.id, 'name', ml.name, 'color', ml.color) ORDER BY lower(ml.name)) FROM mail_thread_labels x JOIN mail_labels ml ON ml.id = x.label_id AND ml.owner_id = c.created_by WHERE x.contact_id = c.id), '[]'::jsonb)` : sql`'[]'::jsonb`} AS labels,
             ${ready ? hasFiles(s) : sql`false`} AS files,
             li.ai->>'priority' AS priority, li.ai->>'intent' AS intent, li.price_mentioned AS price, d.stage, cm.name AS campaign
      ${from}
      LEFT JOIN LATERAL (SELECT subject, body_html, status, sent_at, open_count, click_count FROM messages
                         WHERE ${sentView ? sql`true` : sql`i.last_in IS NULL`} AND contact_id = c.id AND sent_by_user_id IS NOT NULL AND status IN ('sent', 'bounced') ${s.sent} ORDER BY sent_at DESC LIMIT 1) w ON true
      LEFT JOIN campaigns cm ON cm.id = li.campaign_id
      LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ${s.deal} ORDER BY created_at DESC LIMIT 1) d ON true
      WHERE c.id IN (${uuids(ids(false))})`) : null,
    ids(true).length ? db.execute<Raw>(sql`
      SELECT x.id, true AS box, mb.email AS mailbox, x.email, x.who AS first_name, '' AS last_name, x.owner_id, x.n, x.unread, x.got, x.answered, ${sentView ? sql`x.sent_at` : sql`x.last_at`} AS at, x.subject, x.snippet, false AS html, false AS bounced, 0 AS opens, 0 AS clicks,
             x.starred, x.important, x.snoozed_until AS until, x.files, NULL AS priority, NULL AS intent, NULL AS price, NULL AS stage, NULL AS campaign,
             coalesce((SELECT jsonb_agg(jsonb_build_object('id', ml.id, 'name', ml.name, 'color', ml.color) ORDER BY lower(ml.name)) FROM box_thread_labels bl JOIN mail_labels ml ON ml.id = bl.label_id WHERE bl.thread_id = x.id), '[]'::jsonb) AS labels
      FROM box_threads x JOIN mailboxes mb ON mb.id = x.mailbox_id WHERE x.id IN (${uuids(ids(true))})`) : null,
  ]);
  const byId = new Map([...(people?.rows ?? []), ...(boxes?.rows ?? [])].map((r) => [r.id, r]));
  return {
    total: (count.rows[0]?.n ?? 0) + (boxCount?.rows[0]?.n ?? 0),
    rows: keys.rows.flatMap((k) => byId.get(k.id) ?? []).map(({ first_name, last_name, html, ...r }) => ({
      ...r, name: `${first_name} ${last_name}`.trim(), at: new Date(r.at).toISOString(), until: r.until ? new Date(r.until).toISOString() : null,
      snippet: (html ? htmlToText(r.snippet) : r.snippet).replace(/\s+/g, " ").trim().slice(0, 300),
    })),
  };
}

export type MailCounts = {
  /** conversations with unread mail, per tab, and in the whole inbox */
  primary: number; promotions: number; social: number; updates: number; unread: number;
  /** conversations that wait for an answer */
  needs: number; notices: number; snoozed: number; spam: number; drafts: number; scheduled: number; failed: number; labels: Record<string, number>;
  /** all mail of a Google mailbox is shown */
  box: boolean;
};

/** The numbers next to the folders: unread for the inbox and labels, how many wait elsewhere. The menu and the inbox page share one look-up. */
export const mailCounts = (v: Viewer, own = false): Promise<MailCounts> => countsOf(v.id, v.role, own);
const countsOf = cache(async (id: string, role: Viewer["role"], own: boolean): Promise<MailCounts> => {
  const v: Viewer = { id, role }, { ready, s, from } = await source(v), mine = ready && own;
  const [a, b, c, d, e, on] = await Promise.all([
    db.execute<{ needs: number; unread: number; snoozed: number; spam: number }>(sql`
      SELECT count(*) FILTER (WHERE ${INBOX} AND ${NEEDS_REPLY})::int AS needs, count(*) FILTER (WHERE ${INBOX} AND i.unread > 0)::int AS unread,
             count(*) FILTER (WHERE ${SNOOZED} AND ${SHOWN})::int AS snoozed, count(*) FILTER (WHERE ${SPAM} AND i.unread > 0)::int AS spam ${from}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM inbound_messages WHERE kind <> 'reply' AND received_at > now() - interval '7 days' ${s.inbound}`),
    ready ? db.execute<{ drafts: number; scheduled: number; failed: number }>(sql`
      SELECT count(*) FILTER (WHERE status = 'draft')::int + (SELECT count(*)::int ${boxDrafts(id)}) AS drafts, count(*) FILTER (WHERE status <> 'draft')::int AS scheduled, count(*) FILTER (WHERE status = 'draft' AND error IS NOT NULL)::int AS failed FROM mail_drafts WHERE owner_id = ${id}`) : null,
    ready ? db.execute<{ id: string; n: number }>(sql`
      SELECT id, sum(n)::int AS n FROM (
        SELECT x.label_id AS id, count(DISTINCT x.contact_id) AS n FROM mail_thread_labels x JOIN mail_labels ml ON ml.id = x.label_id AND ml.owner_id = ${id}
        JOIN inbound_messages m ON m.contact_id = x.contact_id AND m.kind = 'reply' AND m.read_at IS NULL AND m.mailbox_id IN (SELECT id FROM mailboxes WHERE owner_id = ${id}) GROUP BY 1
        UNION ALL
        SELECT x.label_id, count(*) FROM box_thread_labels x JOIN mail_labels ml ON ml.id = x.label_id AND ml.owner_id = ${id} JOIN box_threads k ON k.id = x.thread_id AND k.unread > 0 AND k.contact_id IS NULL AND NOT k.spam AND NOT k.trash GROUP BY 1
      ) l GROUP BY 1`) : null,
    mine ? db.execute<{ category: string; n: number; spam: number }>(sql`
      SELECT category, count(*) FILTER (WHERE inbox)::int AS n, count(*) FILTER (WHERE spam)::int AS spam FROM box_threads WHERE owner_id = ${id} AND unread > 0 AND contact_id IS NULL GROUP BY 1`) : null,
    mine ? db.execute<{ on: boolean; snoozed: number }>(sql`
      SELECT EXISTS (SELECT 1 FROM mail_feeds WHERE owner_id = ${id}) AS on, (SELECT count(*)::int FROM box_threads WHERE owner_id = ${id} AND snoozed_until IS NOT NULL) AS snoozed`) : null,
  ]);
  const p = a.rows[0] ?? { needs: 0, unread: 0, snoozed: 0, spam: 0 }, of = (k: string) => e?.rows.find((r) => r.category === k)?.n ?? 0, sum = (f: (r: { n: number; spam: number }) => number) => (e?.rows ?? []).reduce((n, r) => n + f(r), 0);
  return {
    primary: p.unread + of("primary"), promotions: of("promotions"), social: of("social"), updates: of("updates"), unread: p.unread + sum((r) => r.n), needs: p.needs, notices: b.rows[0]?.n ?? 0,
    snoozed: p.snoozed + (on?.rows[0]?.snoozed ?? 0), spam: p.spam + sum((r) => r.spam), ...(c?.rows[0] ?? { drafts: 0, scheduled: 0, failed: 0 }),
    labels: Object.fromEntries((d?.rows ?? []).map((r) => [r.id, r.n])), box: !!on?.rows[0]?.on,
  };
});

export type UpdateRow = { id: string; contactId: string | null; kind: "auto_reply" | "bounce" | "unsubscribe"; from: string; subject: string; snippet: string; at: string };

/** Out-of-office notes, stop requests and bounces: they need no answer. */
export async function listUpdates(v: Viewer, page: number, size: number): Promise<{ rows: UpdateRow[]; total: number }> {
  const s = inboxScope(v);
  const [list, count] = await Promise.all([
    db.execute<Omit<UpdateRow, "at"> & { at: Date | string }>(sql`
      SELECT id, (SELECT c.id FROM contacts c WHERE c.id = contact_id ${s.contact}) AS "contactId", kind, coalesce(nullif(from_name, ''), from_email) AS from, subject, snippet, received_at AS at
      FROM inbound_messages WHERE kind <> 'reply' ${s.inbound} ORDER BY received_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM inbound_messages WHERE kind <> 'reply' ${s.inbound}`),
  ]);
  return { total: count.rows[0]?.n ?? 0, rows: list.rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() })) };
}
