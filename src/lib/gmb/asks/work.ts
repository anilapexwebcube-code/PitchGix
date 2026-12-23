import "server-only";
// Get reviews: the work. Emailing one request, the automation, stopping people who do not want mail, and finding the
// reviews that likely came from a request.
//
// What keeps it safe:
//  - a customer is claimed in the database before the email goes out, so two runs can never email them twice;
//  - at most one request a month per address and business, then at most one reminder;
//  - nobody on the do-not-contact list (unsubscribed, bounced, blocked by hand) is emailed;
//  - two daily limits hold: the business's own and the mailbox's (which campaigns share).
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { db, t } from "@/db";
import { REVIEW_REQUEST_STEP } from "@/db/schema";
import { domainAcceptsMail } from "@/lib/email-check";
import { sentToday } from "@/lib/engine/send";
import { MailboxAuthError, MailboxLimitError, RecipientRejectedError, sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { notify } from "@/lib/notify";
import { effectiveDailyLimit } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";
import { domainOfEmail, isSuppressed, suppress } from "@/lib/suppression";
import { isPublicBase, trackingBase, unsubscribeUrl } from "@/lib/tracking";
import type { Client } from "../reviews/store";
import { askMail } from "./mail";
import { inSendHours, nextMorning, pairReviews, type Asked } from "./rules";
import { askedToday, mailboxOf, nextFor, reviewLinkOf, type Ask, type Customer } from "./store";
import { ASK_AGAIN_DAYS, MATCH_DAYS } from "./types";

const C = t.gmbReviewCustomers, R = t.gmbReviewRequests, A = t.gmbReviewAsks;
const DAY = 86_400_000;
const dayText = (d: Date, tz: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: tz }).format(d);

/** Why a request did not go out. setup = the user has to fix something; wait = a limit for today; again = asked lately; never = this address; failed = the mail server. */
export class NotSent extends Error {
  constructor(message: string, readonly kind: "setup" | "wait" | "again" | "never" | "failed", readonly until?: Date) { super(message); }
}

type Send = { client: Client; ask: Ask; name: string; email: string; customer: Customer | null; note?: string; by: string | null; auto: boolean };

/** Emails one customer: the first request, or the reminder when they were asked already. Throws NotSent. */
export async function sendRequest(s: Send): Promise<void> {
  const { client, ask, customer } = s, email = s.email.trim().toLowerCase(), reminder = customer?.status === "asked";
  if (customer && customer.status !== "new" && customer.status !== "asked") throw new NotSent(customer.status === "reminded" ? "This customer was asked and reminded already." : "This customer gets no more emails.", "never");
  const link = reviewLinkOf(client);
  if (!link) throw new NotSent("This business is not matched to its Google listing yet, so there is no review link.", "setup");
  const mb = await mailboxOf(ask, client);
  if (!mb) throw new NotSent("Pick the mailbox the requests go out from in the automation settings.", "setup");
  if (mb.status !== "active") throw new NotSent(`${mb.email} is not sending (${mb.status}). Fix it on the Mailboxes page.`, "setup");
  if (await isSuppressed(email)) throw new NotSent("This address is on the do-not-contact list, so it is never emailed.", "never");
  const askedLately = async (on: Pick<typeof db, "select">) => {
    if (reminder) return;
    const [last] = await on.select({ at: R.createdAt }).from(R).where(and(eq(R.clientId, client.id), eq(R.channel, "email"), eq(R.email, email), ne(R.status, "failed"), gte(R.createdAt, new Date(Date.now() - ASK_AGAIN_DAYS * DAY)))).orderBy(desc(R.createdAt)).limit(1);
    if (last) throw new NotSent(`This address was asked on ${dayText(last.at, ask.timezone)}. One request a month is the limit.`, "again", new Date(last.at.getTime() + ASK_AGAIN_DAYS * DAY));
  };
  await askedLately(db);
  if ((await askedToday(ask)) >= ask.dailyCap) throw new NotSent(`Today's ${ask.dailyCap} emails for this business are used up. The rest can go out tomorrow.`, "wait");
  const limit = effectiveDailyLimit(mb);
  if ((await sentToday(mb)) >= limit) throw new NotSent(`${mb.email} has sent its ${limit} emails for today. That limit is set on the Mailboxes page and shared with campaigns.`, "wait");
  if ((await domainAcceptsMail(domainOfEmail(email))) === "no") {
    if (customer) await db.update(C).set({ status: "bounced", nextAt: null, error: `${domainOfEmail(email)} takes no email.` }).where(eq(C.id, customer.id));
    throw new NotSent(`${domainOfEmail(email)} takes no email. Check the address.`, "never");
  }

  const now = new Date();
  if (customer) {
    const next = reminder ? { status: "reminded" as const, remindedAt: now, nextAt: null } : { status: "asked" as const, askedAt: now, nextAt: nextFor(ask, { ...customer, status: "asked", askedAt: now }, now) };
    const claimed = await db.update(C).set({ ...next, error: "", attempts: 0 }).where(and(eq(C.id, customer.id), eq(C.status, customer.status))).returning({ id: C.id });
    if (!claimed.length) throw new NotSent("This customer was just emailed.", "again");
  }
  const giveBack = (v: Partial<typeof C.$inferInsert> = {}) => (customer ? db.update(C).set({ status: customer.status, askedAt: customer.askedAt, remindedAt: customer.remindedAt, nextAt: customer.nextAt, ...v }).where(eq(C.id, customer.id)) : null);

  const id = crypto.randomUUID(), settings = await getSettings(), site = trackingBase(settings.trackingBaseUrl);
  const byLink = isPublicBase(site) && settings.unsubscribeMode !== "reply";
  const replyTo = ask.replyTo || mb.replyTo || mb.email;
  const mail = askMail({ business: client.name, address: client.address, logoUrl: ask.logoUrl, name: s.name, note: s.note, reminder, link, unsubscribe: byLink ? unsubscribeUrl(site, id) : null });
  // "reply unsubscribe" has to reach the mailbox itself: that is the inbox PitchGix reads
  const mailto = `mailto:${mb.email}?subject=unsubscribe`;
  const headers: Record<string, string> = byLink ? { "List-Unsubscribe": `<${unsubscribeUrl(site, id)}>, <${mailto}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : { "List-Unsubscribe": `<${mailto}>` };
  const messageId = newMessageId(id, mb.email);
  let request: string;
  try {
    request = await db.transaction(async (tx) => {
      // two requests to one address at the same moment wait for each other here, and the second one is refused
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ask:${client.id}:${email}`}, 0))`);
      await askedLately(tx);
      // in `messages` like every email PitchGix sends: the unsubscribe page, bounces and the mailbox's daily limit work from there
      await tx.insert(t.messages).values({ id, mailboxId: mb.id, stepPosition: REVIEW_REQUEST_STEP, toEmail: email, subject: mail.subject, bodyHtml: mail.html, status: "sending", sentAt: now, messageIdHeader: messageId, sentByUserId: s.by });
      const [r] = await tx.insert(R).values({ clientId: client.id, customerId: customer?.id, sentBy: s.by, channel: "email", reminder, auto: s.auto, name: s.name, email, status: "sending", messageId: id, createdAt: now }).returning({ id: R.id });
      return r.id;
    });
  } catch (e) { await giveBack(); throw e; }

  try {
    const res = await sendMail(mb, { from: { name: client.name, email: mb.email }, to: { name: s.name || undefined, email }, replyTo: byLink ? replyTo : mb.email, ...mail, messageId, headers });
    // from here on a problem must never lead to sending it again
    await db.update(t.messages).set({ status: "sent", messageIdHeader: res.messageIdHeader, providerMessageId: res.providerMessageId ?? null, threadId: res.threadId ?? null }).where(eq(t.messages.id, id)).catch((e) => console.error("[get reviews] record", e));
    await db.update(R).set({ status: "sent" }).where(eq(R.id, request)).catch((e) => console.error("[get reviews] record", e));
    if (mb.warmupEnabled && !mb.warmupStartedAt) await db.update(t.mailboxes).set({ warmupStartedAt: now }).where(eq(t.mailboxes.id, mb.id)).catch(() => undefined);
  } catch (e) {
    const why = ((e as Error).message || String(e)).slice(0, 300);
    await db.update(R).set({ status: "failed", error: why, messageId: e instanceof RecipientRejectedError ? id : null }).where(eq(R.id, request));
    if (e instanceof RecipientRejectedError) {
      await db.update(t.messages).set({ status: "bounced", error: why, bouncedAt: now, messageIdHeader: null }).where(eq(t.messages.id, id));
      await suppress("email", email, "bounced", why.slice(0, 200));
      await giveBack({ status: "bounced", nextAt: null, error: "The address does not exist." });
      throw new NotSent(`The address was refused: ${why}`, "never");
    }
    await db.delete(t.messages).where(eq(t.messages.id, id)); // it did not go out
    if (e instanceof MailboxAuthError) {
      await db.update(t.mailboxes).set({ status: "error", lastError: why }).where(eq(t.mailboxes.id, mb.id));
      await giveBack();
      throw new NotSent(`${mb.email} could not sign in: ${why}`, "setup");
    }
    if (e instanceof MailboxLimitError) { await giveBack(); throw new NotSent(`${mb.email} reached its provider's limit for now.`, "wait"); }
    const attempts = (customer?.attempts ?? 0) + 1;
    await giveBack({ attempts, error: `The email did not go out: ${why}`.slice(0, 300), ...(s.auto ? { nextAt: attempts >= 3 ? null : new Date(Date.now() + attempts * 30 * 60_000) } : {}) });
    throw new NotSent(`The email did not go out: ${why}`, "failed");
  }
}

// ---------- people who want no more mail ----------

/** Marks customers whose address is on the do-not-contact list: unsubscribed, bounced, or blocked by hand. */
export async function applyStops(clientId?: string): Promise<void> {
  await db.execute(sql`
    UPDATE gmb_review_customers c SET status = CASE WHEN s.reason = 'bounced' THEN 'bounced' ELSE 'unsubscribed' END, next_at = NULL,
      error = CASE WHEN s.reason = 'manual' THEN 'On the do-not-contact list.' ELSE '' END
    FROM suppressions s
    WHERE c.status IN ('new', 'asked', 'reminded') ${clientId ? sql`AND c.client_id = ${clientId}` : sql``}
      AND ((s.kind = 'email' AND s.value = c.email) OR (s.kind = 'domain' AND s.value = split_part(c.email, '@', 2)))`);
}

// ---------- reviews that likely came from a request ----------

/** Compares a business's new reviews with the people asked in the last weeks. Returns how many matched. */
export async function findLikelyReviews(clientId: string): Promise<number> {
  const since = new Date(Date.now() - (MATCH_DAYS + 40) * DAY);
  const rows = await db.select({ id: R.id, customerId: R.customerId, name: R.name, reminder: R.reminder, at: R.createdAt }).from(R)
    .where(and(eq(R.clientId, clientId), ne(R.status, "failed"), isNull(R.reviewedAt), ne(R.name, ""), gte(R.createdAt, since))).orderBy(asc(R.createdAt)).limit(5000);
  if (!rows.length) return 0;
  const people = new Map<string, Asked>();
  for (const r of rows) {
    const k = r.customerId ?? r.id, p = people.get(k);
    if (p) p.last = r.at; else if (!r.reminder) people.set(k, { id: r.id, name: r.name, first: r.at, last: r.at });
  }
  const v = t.gmbReviews;
  const reviews = await db.select({ id: v.id, reviewer: v.reviewer, at: v.reviewedAt, exact: v.dateExact, firstSeen: v.firstSeenAt }).from(v)
    .innerJoin(t.gmbReviewInboxes, and(eq(t.gmbReviewInboxes.clientId, v.clientId), eq(t.gmbReviewInboxes.source, v.source)))
    .where(and(eq(v.clientId, clientId), isNull(v.deletedAt), gte(v.reviewedAt, since), sql`NOT EXISTS (SELECT 1 FROM gmb_review_requests q WHERE q.review_id = ${v.id})`)).limit(5000);
  const byId = new Map(reviews.map((r) => [r.id, r])), of = new Map(rows.map((r) => [r.id, r]));
  const pairs = pairReviews([...people.values()], reviews);
  for (const p of pairs) {
    const r = byId.get(p.review)!, seen = { reviewer: r.reviewer.slice(0, 120), reviewedAt: r.at };
    await db.update(R).set({ ...seen, reviewId: r.id }).where(eq(R.id, p.asked));
    const customer = of.get(p.asked)!.customerId;
    if (customer) await db.update(C).set({ ...seen, status: "reviewed", nextAt: null, error: "" }).where(and(eq(C.id, customer), inArray(C.status, ["asked", "reminded"])));
  }
  return pairs.length;
}

// ---------- the regular run ----------

/** At most this many automatic emails per business in one run. */
const PER_RUN = 5;

/** Emails what is due for one business. */
async function runBusiness(client: Client, ask: Ask, deadline: number): Promise<void> {
  // a steady pace: one a minute on average, however often this runs
  const [last] = await db.select({ at: R.createdAt }).from(R).where(and(eq(R.clientId, client.id), eq(R.auto, true))).orderBy(desc(R.createdAt)).limit(1);
  const pace = last ? Math.min(PER_RUN, Math.floor((Date.now() - last.at.getTime()) / 60_000)) : PER_RUN;
  if (pace < 1) return;
  const due = await db.select().from(C).where(and(eq(C.clientId, client.id), inArray(C.status, ["new", "asked"]), lte(C.nextAt, sql`now()`))).orderBy(asc(C.nextAt)).limit(200);
  const setError = (e: string) => (e === ask.lastError ? null : db.update(A).set({ lastError: e }).where(eq(A.clientId, client.id)));
  let sent = 0;
  for (const c of due) {
    if (sent >= pace || Date.now() > deadline - 12_000) return;
    if (!inSendHours(c.timezone || ask.timezone)) continue;
    try {
      await sendRequest({ client, ask, customer: c, name: c.name, email: c.email, by: client.createdBy, auto: true });
      sent++;
      await setError("");
    } catch (e) {
      if (!(e instanceof NotSent)) throw e;
      if (e.kind === "setup") {
        if (e.message !== ask.lastError) await notify([client.createdBy], { kind: "review", title: `Review requests stopped: ${client.name}`, body: e.message, href: `/gmb/get-reviews/${client.id}` });
        await setError(e.message);
        return;
      }
      if (e.kind === "wait") return; // the rest goes out on the next morning
      if (e.kind === "again" && e.until) await db.update(C).set({ nextAt: nextMorning(e.until, c.timezone || ask.timezone), error: e.message }).where(and(eq(C.id, c.id), eq(C.status, "new")));
    }
  }
}

/** Called every few minutes (cron and worker): stops, likely reviews, and the emails that are due. */
export async function asksTick(deadline: number): Promise<void> {
  const stuck = await db.update(R).set({ status: "sent", error: "PitchGix stopped while sending. It most likely went out, so it is not sent again." }).where(and(eq(R.status, "sending"), lte(R.createdAt, sql`now() - interval '15 minutes'`))).returning({ id: R.messageId });
  if (stuck.length) await db.update(t.messages).set({ status: "sent" }).where(and(inArray(t.messages.id, stuck.flatMap((x) => x.id ?? [])), eq(t.messages.status, "sending")));
  await applyStops();
  // businesses with new reviews since the last look at their requests: a cheap check that needs no extra column
  const look = await db.selectDistinct({ id: R.clientId }).from(R).innerJoin(t.gmbReviewInboxes, eq(t.gmbReviewInboxes.clientId, R.clientId))
    .where(and(isNull(R.reviewedAt), ne(R.status, "failed"), gte(R.createdAt, sql`now() - interval '70 days'`), gte(t.gmbReviewInboxes.lastReadAt, sql`now() - interval '1 hour'`))).limit(100);
  for (const { id } of look) {
    if (Date.now() > deadline - 12_000) return;
    await findLikelyReviews(id).catch((e) => console.error("[get reviews] match", id, e));
  }
  const due = await db.selectDistinct({ id: C.clientId }).from(C).innerJoin(A, eq(A.clientId, C.clientId)).where(and(eq(A.enabled, true), isNotNull(C.nextAt), lte(C.nextAt, sql`now()`), inArray(C.status, ["new", "asked"])));
  for (const { id } of due.sort(() => Math.random() - 0.5)) {
    if (Date.now() > deadline - 12_000) return;
    const [x] = await db.select({ client: t.gmbClients, ask: A }).from(A).innerJoin(t.gmbClients, eq(t.gmbClients.id, A.clientId)).innerJoin(t.users, and(eq(t.users.id, t.gmbClients.createdBy), eq(t.users.active, true))).where(and(eq(A.clientId, id), eq(A.enabled, true))).limit(1);
    if (x) await runBusiness(x.client, x.ask, deadline).catch((e) => console.error("[get reviews] send", id, e));
  }
}
