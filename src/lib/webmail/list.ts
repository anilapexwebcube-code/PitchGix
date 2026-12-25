import "server-only";
// The rows and counts of the inbox's folders, labels and search.
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { ReplyIntent, ReplyPriority } from "@/db/schema";
import { NEEDS_REPLY, inboxBase, inboxScope } from "../inbox-queries";
import type { Viewer } from "../scope";
import { htmlToText } from "../template";
import { mailReady } from "./ready";
import type { Search } from "./search";
import type { Folder } from "./shared";

export const TABS = { primary: "Primary", needs: "Needs reply", unread: "Unread", updates: "Updates" } as const;
export type Tab = keyof typeof TABS;

export type MailRow = {
  id: string; email: string; name: string; subject: string; snippet: string; at: string; n: number; unread: number; answered: boolean; got: boolean; bounced: boolean;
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

export type ListAsk = { folder: Folder; tab?: Tab; labelIds?: string[]; search?: Search | null; byPriority?: boolean; page: number; size: number; labels: { id: string; name: string }[] };

export async function listMail(v: Viewer, a: ListAsk): Promise<{ rows: MailRow[]; total: number }> {
  const { ready, s, from } = await source(v);
  const where = sql.join([
    a.labelIds ? sql`(${a.labelIds.length && ready ? hasLabel(a.labelIds) : sql`false`} AND ${SHOWN})` : folderSql(a.folder, s.sent),
    ...(a.folder === "inbox" && !a.labelIds && a.tab === "needs" ? [sql`(${NEEDS_REPLY})`] : []), ...(a.folder === "inbox" && !a.labelIds && a.tab === "unread" ? [sql`i.unread > 0`] : []),
    ...(a.search ? [searchSql(a.search, s, ready, a.labels)] : []),
  ], sql` AND `);
  // Sent shows what we wrote last; elsewhere that is only for people who have not answered
  const sentView = a.folder === "sent" && !a.labelIds;
  const order = a.byPriority
    ? sql`ORDER BY CASE li.ai->>'priority' WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 WHEN 'low' THEN 4 ELSE 3 END, i.last_at DESC`
    : sentView ? sql`ORDER BY w.sent_at DESC` : a.folder === "snoozed" && !a.labelIds ? sql`ORDER BY ts.snoozed_until` : sql`ORDER BY i.last_at DESC`;
  type Raw = Omit<MailRow, "at" | "until" | "name"> & { first_name: string; last_name: string; at: Date | string; until: Date | string | null; html: boolean };
  const [list, count] = await Promise.all([
    db.execute<Raw>(sql`
      SELECT c.id, c.email, c.first_name, c.last_name, c.created_by AS owner_id, i.n, i.unread, i.last_in IS NOT NULL AS got, coalesce(o.last_out > i.last_in, false) AS answered,
             ${sentView ? sql`w.sent_at` : sql`i.last_at`} AS at, ${sentView ? sql`w.subject` : sql`coalesce(li.subject, w.subject, '')`} AS subject,
             ${sentView ? sql`left(w.body_html, 2000)` : sql`coalesce(li.snippet, left(w.body_html, 2000), '')`} AS snippet, ${sentView ? sql`true` : sql`li.snippet IS NULL`} AS html, coalesce(w.status = 'bounced', false) AS bounced,
             ts.starred_at IS NOT NULL AS starred, ${IMPORTANT} AS important, CASE WHEN ${SNOOZED} THEN ts.snoozed_until END AS until,
             ${ready ? sql`coalesce((SELECT jsonb_agg(jsonb_build_object('id', ml.id, 'name', ml.name, 'color', ml.color) ORDER BY lower(ml.name)) FROM mail_thread_labels x JOIN mail_labels ml ON ml.id = x.label_id AND ml.owner_id = c.created_by WHERE x.contact_id = c.id), '[]'::jsonb)` : sql`'[]'::jsonb`} AS labels,
             ${ready ? hasFiles(s) : sql`false`} AS files,
             li.ai->>'priority' AS priority, li.ai->>'intent' AS intent, li.price_mentioned AS price, d.stage, cm.name AS campaign
      ${from}
      LEFT JOIN LATERAL (SELECT subject, body_html, status, sent_at FROM messages
                         WHERE ${sentView ? sql`true` : sql`i.last_in IS NULL`} AND contact_id = c.id AND sent_by_user_id IS NOT NULL AND status IN ('sent', 'bounced') ${s.sent} ORDER BY sent_at DESC LIMIT 1) w ON true
      LEFT JOIN campaigns cm ON cm.id = li.campaign_id
      LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ${s.deal} ORDER BY created_at DESC LIMIT 1) d ON true
      WHERE ${where} ${order} LIMIT ${a.size} OFFSET ${(a.page - 1) * a.size}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${from} WHERE ${where}`),
  ]);
  return {
    total: count.rows[0]?.n ?? 0,
    rows: list.rows.map(({ first_name, last_name, html, ...r }) => ({
      ...r, name: `${first_name} ${last_name}`.trim(), at: new Date(r.at).toISOString(), until: r.until ? new Date(r.until).toISOString() : null,
      snippet: (html ? htmlToText(r.snippet) : r.snippet).replace(/\s+/g, " ").trim().slice(0, 300),
    })),
  };
}

export type MailCounts = { primary: number; needs: number; unread: number; updates: number; snoozed: number; spam: number; drafts: number; scheduled: number; failed: number; labels: Record<string, number> };

/** The numbers next to the folders: unread for the inbox and labels, how many wait elsewhere. */
export async function mailCounts(v: Viewer): Promise<MailCounts> {
  const { ready, s, from } = await source(v);
  const [a, b, c, d] = await Promise.all([
    db.execute<{ primary: number; needs: number; unread: number; snoozed: number; spam: number }>(sql`
      SELECT count(*) FILTER (WHERE ${INBOX})::int AS primary, count(*) FILTER (WHERE ${INBOX} AND ${NEEDS_REPLY})::int AS needs, count(*) FILTER (WHERE ${INBOX} AND i.unread > 0)::int AS unread,
             count(*) FILTER (WHERE ${SNOOZED} AND ${SHOWN})::int AS snoozed, count(*) FILTER (WHERE ${SPAM} AND i.unread > 0)::int AS spam ${from}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM inbound_messages WHERE kind <> 'reply' AND received_at > now() - interval '7 days' ${s.inbound}`),
    ready ? db.execute<{ drafts: number; scheduled: number; failed: number }>(sql`
      SELECT count(*) FILTER (WHERE status = 'draft')::int AS drafts, count(*) FILTER (WHERE status <> 'draft')::int AS scheduled, count(*) FILTER (WHERE status = 'draft' AND error IS NOT NULL)::int AS failed FROM mail_drafts WHERE owner_id = ${v.id}`) : null,
    ready ? db.execute<{ id: string; n: number }>(sql`
      SELECT x.label_id AS id, count(DISTINCT x.contact_id)::int AS n FROM mail_thread_labels x JOIN mail_labels ml ON ml.id = x.label_id AND ml.owner_id = ${v.id}
      JOIN inbound_messages m ON m.contact_id = x.contact_id AND m.kind = 'reply' AND m.read_at IS NULL AND m.mailbox_id IN (SELECT id FROM mailboxes WHERE owner_id = ${v.id}) GROUP BY 1`) : null,
  ]);
  return {
    ...(a.rows[0] ?? { primary: 0, needs: 0, unread: 0, snoozed: 0, spam: 0 }), updates: b.rows[0]?.n ?? 0,
    ...(c?.rows[0] ?? { drafts: 0, scheduled: 0, failed: 0 }), labels: Object.fromEntries((d?.rows ?? []).map((r) => [r.id, r.n])),
  };
}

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
