import "server-only";
// One email to many people, written in Compose. Each person gets an email of their own: it becomes a campaign, so the
// engine sends it within each mailbox's window, daily limit and gaps, and its report shows opens, clicks and answers.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { contentTips } from "../content-check";
import { checkDomain } from "../dns-check";
import { sentToday } from "../engine/send";
import { parseRecipients } from "../recipients";
import { MISSING_RE } from "../saved-replies";
import { effectiveDailyLimit } from "../schedule";
import { isUuid } from "../scope";
import { getSettings } from "../settings";
import { domainOfEmail, suppressedSet } from "../suppression";
import { htmlToText, render, variableValues } from "../template";
import { isPublicBase, trackingBase } from "../tracking";
import type { DraftInput } from "./drafts";
import { inlineIds } from "./files";
import { needMail } from "./ready";
import { KINDS, MAX_PASTED } from "./shared";

export type BulkPlan = {
  /** who gets it, and how many of them are new here */
  people: number; fresh: number;
  skipped: { why: string; n: number }[];
  /** addresses that could not be read */
  bad: string[];
  mailboxes: string[]; perDay: number; today: number;
  /** on how many sending days it goes out */
  days: number;
  /** variables without a value: these people cannot get the email */
  missing: { key: string; n: number }[];
  /** only the first people were looked at for missing values */
  part: boolean;
  tips: string[]; tracked: boolean; unsubscribeByLink: boolean;
};

const paragraphs = (text: string) => text.trim().split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`).join("");
const uuids = (ids: string[]) => sql`ARRAY[${sql.join(ids.map((i) => sql`${i}`), sql`, `)}]::uuid[]`;
const texts = (xs: string[]) => sql`${JSON.stringify(xs)}::jsonb`;
/** Mail services everybody uses: their domain records are not the user's to set. */
const FREE = /^(gmail|googlemail|outlook|hotmail|live|yahoo|ymail|icloud|aol|zoho|zohomail|proton|protonmail|rediffmail)\./;
const CHECKED = 2000;

function read(o: DraftInput) {
  const bulk = o.options.bulk;
  if (!bulk) throw new Error("This is not a bulk email.");
  const pasted = parseRecipients(o.to);
  if (pasted.people.length > MAX_PASTED) throw new Error(`${MAX_PASTED.toLocaleString("en-IN")} pasted addresses at most. Import more people under Contacts and pick their list here.`);
  if (!pasted.people.length && !bulk.lists.length) throw new Error("Pick a list or paste the addresses first.");
  const subject = o.subject.replace(/\s+/g, " ").trim(), text = htmlToText(o.html).trim();
  if (!subject) throw new Error("Write a subject first.");
  if (!text) throw new Error("Write a message first.");
  if (inlineIds(o.html).size) throw new Error("A bulk email cannot carry pictures or files: they push it into spam. Put them online and add a link.");
  const gaps = [...new Set([...`${subject} ${text}`.matchAll(MISSING_RE)].map((m) => m[0]))];
  if (gaps.length) throw new Error(`Replace ${gaps.slice(0, 5).join(", ")} with a variable such as {{first_name|there}}.`);
  if (bulk.follow.some((f) => !f.text.trim())) throw new Error("A follow-up is empty. Write it or remove it.");
  return { bulk, pasted, subject };
}

async function senders(userId: string, ids: string[]) {
  const found = ids.length ? await db.select().from(t.mailboxes).where(and(inArray(t.mailboxes.id, ids), eq(t.mailboxes.ownerId, userId))) : [];
  const active = found.filter((m) => m.status === "active");
  if (!active.length) throw new Error(found.length ? "None of these mailboxes works right now. Fix them on the Mailboxes page, or pick others." : "Pick at least one mailbox to send from.");
  return active;
}

/** The user's contacts it is meant for, each with the reason why they are left out, if there is one. */
const aimed = (userId: string, lists: string[], emails: string[], others: boolean) => sql`
  SELECT c.id, c.status <> 'active' AS inactive,
    EXISTS (SELECT 1 FROM suppressions x WHERE (x.kind = 'email' AND x.value = lower(c.email)) OR (x.kind = 'domain' AND x.value = lower(split_part(c.email, '@', 2)))) AS blocked,
    ${others ? sql`EXISTS (SELECT 1 FROM enrollments e WHERE e.contact_id = c.id AND e.status = 'active')` : sql`false`} AS busy
  FROM contacts c WHERE c.created_by = ${userId} AND c.id IN (
    ${lists.length ? sql`SELECT lc.contact_id FROM list_contacts lc JOIN lists l ON l.id = lc.list_id AND l.created_by = ${userId} WHERE lc.list_id = ANY(${uuids(lists)})` : sql`SELECT NULL::uuid`}
    UNION SELECT p.id FROM contacts p WHERE p.created_by = ${userId} AND lower(p.email) IN (SELECT jsonb_array_elements_text(${texts(emails)})))`;
/** Someone who is in the middle of another campaign should not get a first approach on top; an update or offer is fine. */
const oneAtATime = (kind: string) => kind === "approach" || kind === "followup";

export async function planBulk(userId: string, o: DraftInput): Promise<BulkPlan> {
  await needMail();
  const { bulk, pasted, subject } = read(o), emails = pasted.people.map((p) => p.email), src = aimed(userId, bulk.lists, emails, oneAtATime(bulk.kind));
  const [mbs, settings, counted, known] = await Promise.all([
    senders(userId, bulk.mailboxes), getSettings(),
    db.execute<{ ok: number; inactive: number; blocked: number; busy: number }>(sql`
      WITH src AS (${src}) SELECT count(*) FILTER (WHERE NOT (inactive OR blocked OR busy))::int AS ok, count(*) FILTER (WHERE inactive)::int AS inactive,
        count(*) FILTER (WHERE blocked AND NOT inactive)::int AS blocked, count(*) FILTER (WHERE busy AND NOT inactive AND NOT blocked)::int AS busy FROM src`),
    emails.length ? db.execute<{ email: string }>(sql`SELECT lower(email) AS email FROM contacts WHERE created_by = ${userId} AND lower(email) IN (SELECT jsonb_array_elements_text(${texts(emails)}))`) : null,
  ]);
  const have = new Set(known?.rows.map((r) => r.email)), added = pasted.people.filter((p) => !have.has(p.email)), stop = await suppressedSet(added.map((p) => p.email)), fresh = added.filter((p) => !stop.has(p.email));
  const c = counted.rows[0], people = c.ok + fresh.length;

  // the same words the engine will use, so nobody fails later for a missing value
  const looked = await db.execute<{ id: string }>(sql`WITH src AS (${src}) SELECT id FROM src WHERE NOT (inactive OR blocked OR busy) LIMIT ${CHECKED}`);
  const rows = looked.rows.length ? await db.select().from(t.contacts).where(inArray(t.contacts.id, looked.rows.map((r) => r.id))) : [];
  const from = { name: mbs[0].fromName, email: mbs[0].email }, missing = new Map<string, number>(), all = [subject, o.html, ...bulk.follow.map((f) => f.text)].join("\n");
  for (const x of [...rows, ...fresh.slice(0, CHECKED).map((p) => newContact(p))]) for (const k of new Set(render(all, variableValues(x, from), { html: true, seed: x.email }).missing)) missing.set(k, (missing.get(k) ?? 0) + 1);

  const room = await Promise.all(mbs.map(async (m) => {
    const [a, b] = [m.windowStart, m.windowEnd].map((s) => { const [h, n] = s.split(":").map(Number); return (h || 0) * 60 + (n || 0); });
    // no more fit into the window with the pause between two emails
    const fits = Math.max(0, Math.floor(((b - a) * 60) / Math.max(1, (m.minGapSec + m.maxGapSec) / 2))), day = Math.min(effectiveDailyLimit(m), fits);
    return { day, left: Math.max(0, day - (await sentToday(m))) };
  }));
  const perDay = room.reduce((n, r) => n + r.day, 0), today = room.reduce((n, r) => n + r.left, 0);
  const domains = [...new Set(mbs.map((m) => domainOfEmail(m.email)))].filter((d) => !FREE.test(d)).slice(0, 5);
  const health = await Promise.all(domains.map((d) => Promise.race([checkDomain(d).catch(() => []), new Promise<[]>((r) => setTimeout(() => r([]), 5000))]).then((list) => list.filter((x) => x.status === "fail").map((x) => `${d}: ${x.detail}`))));
  const tracked = o.options.track ?? settings.defaultTrackOpens, open = isPublicBase(trackingBase(settings.trackingBaseUrl));
  return {
    people, fresh: fresh.length, bad: pasted.bad.slice(0, 20), mailboxes: mbs.map((m) => m.email), perDay, today, days: !people || !perDay ? 0 : people <= today ? 1 : 1 + Math.ceil((people - today) / perDay),
    skipped: [{ why: "on the do-not-contact list", n: c.blocked + added.length - fresh.length }, { why: "unsubscribed or bounced before", n: c.inactive }, { why: "active in another campaign", n: c.busy }].filter((x) => x.n),
    missing: [...missing].map(([key, n]) => ({ key, n })), part: c.ok > CHECKED,
    tips: [...health.flat(), ...(bulk.unsubscribe ? [] : ["There is no way to unsubscribe in it. Gmail and Yahoo ask for one in bulk mail, and more people press Spam without it."]), ...contentTips(subject, o.html).map((x) => x.text)],
    tracked: tracked && open, unsubscribeByLink: bulk.unsubscribe && open && settings.unsubscribeMode !== "reply",
  };
}

const newContact = (p: { email: string; name: string }) => {
  const [firstName, ...rest] = p.name.split(" ");
  return { email: p.email, firstName: firstName.slice(0, 100), lastName: rest.join(" ").slice(0, 100), domain: domainOfEmail(p.email), source: "compose" };
};

/** Starts it. The draft's id becomes the campaign's, so pressing the button twice starts it once. */
export async function startBulk(userId: string, o: DraftInput, at: Date | null): Promise<{ name: string; queued: number; again?: boolean }> {
  await needMail();
  if (!isUuid(o.id)) throw new Error("This email could not be read. Reload the page and try again.");
  const before = await db.query.campaigns.findFirst({ where: eq(t.campaigns.id, o.id) });
  if (before) {
    if (before.ownerId !== userId) throw new Error("This email could not be read. Reload the page and try again.");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.enrollments).where(eq(t.enrollments.campaignId, o.id));
    return { name: before.name, queued: n, again: true };
  }
  if (at && !(at.getTime() > Date.now() + 60_000 && at.getTime() < Date.now() + 366 * 86_400_000)) throw new Error("Pick a time that is still to come, within a year.");
  const { bulk, pasted, subject } = read(o), plan = await planBulk(userId, o);
  if (!plan.people) throw new Error("Nobody is left to write to. The people you picked are unsubscribed, on the do-not-contact list or in another campaign.");
  if (plan.missing.length) throw new Error(`No value for ${plan.missing.map((m) => `{{${m.key}}} (${m.n})`).join(", ")}. Add a word for those people, like {{${plan.missing[0].key}|there}}.`);
  const [mbs, settings] = await Promise.all([senders(userId, bulk.mailboxes), getSettings()]);
  const track = o.options.track ?? settings.defaultTrackOpens, name = `${KINDS[bulk.kind]}: ${subject.replace(/\{\{\s*([\w]+)[^}]*\}\}/g, "$1")}`.slice(0, 150);
  const emails = pasted.people.map((p) => p.email);
  const queued = await db.transaction(async (tx) => {
    await tx.insert(t.campaigns).values({
      id: o.id, name, ownerId: userId, mailboxIds: mbs.map((m) => m.id), status: "active", startedAt: at ?? new Date(),
      settings: { kind: bulk.kind, trackOpens: track, trackClicks: track, includeUnsubscribe: bulk.unsubscribe, stopOnReply: true, stopDomainOnReply: false, stopOnAutoReply: false, skipIfInOtherCampaign: oneAtATime(bulk.kind) },
    });
    const stop = await suppressedSet(emails), fresh = pasted.people.filter((p) => !stop.has(p.email));
    if (fresh.length) await tx.insert(t.contacts).values(fresh.map((p) => ({ ...newContact(p), createdBy: userId }))).onConflictDoNothing();
    await tx.insert(t.campaignSteps).values([
      { campaignId: o.id, position: 0, delayMinutes: 0, subject, bodyHtml: o.html.replace(/<p([^>]*)><\/p>/g, "<p$1><br></p>") },
      ...bulk.follow.map((f, i) => ({ campaignId: o.id, position: i + 1, delayMinutes: f.days * 1440, subject: "", bodyHtml: paragraphs(f.text) })),
    ]);
    const r = await tx.execute(sql`
      WITH src AS (${aimed(userId, bulk.lists, emails, oneAtATime(bulk.kind))})
      INSERT INTO enrollments (campaign_id, contact_id, status, next_send_at) SELECT ${o.id}, id, 'active', ${at ? sql`${at.toISOString()}::timestamptz` : sql`now()`} FROM src WHERE NOT (inactive OR blocked OR busy) ON CONFLICT DO NOTHING`);
    if (!r.rowCount) throw new Error("Nobody is left to write to.");
    await tx.delete(t.mailDrafts).where(and(eq(t.mailDrafts.id, o.id), eq(t.mailDrafts.ownerId, userId)));
    if (!at) await tx.update(t.mailboxes).set({ nextSendAt: null }).where(and(inArray(t.mailboxes.id, mbs.map((m) => m.id)), sql`${t.mailboxes.nextSendAt} > now()`, sql`NOT EXISTS (SELECT 1 FROM messages m WHERE m.mailbox_id = ${t.mailboxes.id} AND m.sent_at > now() - make_interval(secs => ${t.mailboxes.minGapSec}))`));
    return r.rowCount;
  });
  return { name, queued };
}
