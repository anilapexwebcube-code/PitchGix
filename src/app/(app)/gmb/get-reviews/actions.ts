"use server";
// Get reviews: everything the pages can do. Each action checks the tool, then that the user may open the business.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { randomToken } from "@/lib/crypto";
import { isEmail } from "@/lib/import-map";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isUuid, type Viewer } from "@/lib/scope";
import { addBusiness } from "@/lib/gmb/add-business";
import { askMail } from "@/lib/gmb/asks/mail";
import { askProblems, isZone, readCustomer, todayIn } from "@/lib/gmb/asks/rules";
import { addCustomers, ensureAsk, hookUrlOf, knownEmails, mailboxOf, nextFor, replan, reviewLinkOf, type Ask } from "@/lib/gmb/asks/store";
import { DAILY_MAX, IMPORT_CHUNK, IMPORT_MAX, WAIT_DAYS } from "@/lib/gmb/asks/types";
import { sendRequest } from "@/lib/gmb/asks/work";
import { loadClient } from "@/lib/gmb/reviews/store";

type Out<T extends object = object> = Promise<({ ok: true } & T) | { ok: false; error: string }>;
const TOOL = "gmb_get_reviews";
const C = t.gmbReviewCustomers;

/** Our own messages are plain words; anything else (database, driver) is logged, not shown. */
function fail(e: unknown): { ok: false; error: string } {
  unstable_rethrow(e);
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check what you typed." };
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 400 && !/sql|relation|column|constraint|violates|ECONN|duplicate key|failed query/i.test(m)) return { ok: false, error: m };
  console.error("[get reviews]", e);
  return { ok: false, error: "That did not work. Try again." };
}
const refresh = () => revalidatePath("/gmb/get-reviews", "layout");
async function limit(u: Viewer, what: string, max: number, windowMin: number, words: string) {
  if (!(await consumeRateLimit(`asks-${what}:${u.id}`, { max, windowMin, lockMin: windowMin }))) throw new Error(words);
}
async function clientFor(id: string) {
  const u = await requireTool(TOOL);
  const c = await loadClient(u, id);
  if (!c) throw new Error("That business is not in your list any more. Reload the page.");
  return { u, c, ask: await ensureAsk(c.id) };
}
async function customerFor(clientId: string, customerId: string) {
  const x = await clientFor(clientId);
  const [customer] = isUuid(customerId) ? await db.select().from(C).where(and(eq(C.id, customerId), eq(C.clientId, x.c.id))).limit(1) : [];
  if (!customer) throw new Error("That customer is not on the list any more. Reload the page.");
  return { ...x, customer };
}
const textOf = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max).trim() : "");

/** Adds a business picked from Google's suggestions, or finds the one that is already in the user's list. */
export async function addBusinessAction(placeId: string, name: string, address: string): Out<{ id: string; already: boolean }> {
  try {
    const u = await requireTool(TOOL);
    await limit(u, "add", 30, 10, "That is a lot of businesses in a few minutes. Wait a little, then add more.");
    const r = await addBusiness(u, placeId, textOf(name, 200), textOf(address, 400));
    refresh();
    return { ok: true, ...r };
  } catch (e) { return fail(e); }
}

// ---------- asking by hand ----------

/** Emails one person a request now. */
export async function askByEmailAction(clientId: string, form: { name: string; email: string; note: string }): Out {
  try {
    const { u, c, ask } = await clientFor(clientId);
    const v = readCustomer({ name: form?.name, email: form?.email }, ask.timezone);
    if (v.error) throw new Error(v.error);
    const note = textOf(form.note, 500), wrong = askProblems(note).blocking[0];
    if (wrong) throw new Error(wrong);
    await limit(u, "send", 60, 10, "That is a lot of emails in a few minutes. Wait a little, then send more.");
    // already on the list and not asked yet: this counts as their request, so the automation does not send a second one
    const [customer] = await db.select().from(C).where(and(eq(C.clientId, c.id), eq(C.email, v.email), eq(C.status, "new"))).limit(1);
    await sendRequest({ client: c, ask, customer: customer ?? null, name: v.name, email: v.email, note, by: u.id, auto: false });
    await audit(u.id, "asks.email", { business: c.id });
    refresh();
    return { ok: true };
  } catch (e) { refresh(); return fail(e); }
}

/** Notes that a text or WhatsApp message was opened from the page. PitchGix does not send these itself. */
export async function shareAction(clientId: string, channel: "sms" | "whatsapp", name: string, phone: string): Out {
  try {
    const { u, c } = await clientFor(clientId);
    if (channel !== "sms" && channel !== "whatsapp") throw new Error("Pick text or WhatsApp.");
    await limit(u, "share", 200, 60, "That is a lot of messages in an hour. Take a short break.");
    await db.insert(t.gmbReviewRequests).values({ clientId: c.id, sentBy: u.id, channel, name: textOf(name, 80), phone: textOf(phone, 40), status: "sent" });
    await audit(u.id, "asks.share", { business: c.id, channel });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Takes an entry off the log. It still counts for the daily limit and the one-a-month rule. */
export async function hideRequestAction(clientId: string, requestId: string): Out {
  try {
    const { c } = await clientFor(clientId);
    if (!isUuid(requestId)) throw new Error("Reload the page and try again.");
    await db.update(t.gmbReviewRequests).set({ hidden: true }).where(and(eq(t.gmbReviewRequests.id, requestId), eq(t.gmbReviewRequests.clientId, c.id)));
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- customers ----------

/** Adds one customer. Without a job date the customer waits until the job is marked done. */
export async function addCustomerAction(clientId: string, form: { name: string; email: string; phone: string; jobDate: string; done: boolean }): Out {
  try {
    const { u, c, ask } = await clientFor(clientId);
    const v = readCustomer({ name: form?.name, email: form?.email, phone: form?.phone, jobDate: form?.done ? form.jobDate : "" }, ask.timezone);
    if (v.error) throw new Error(v.error);
    if (!(await addCustomers(ask, [{ ...v, jobDate: form.done ? v.jobDate : null }], "manual")).added) {
      const k = await knownEmails(c.id, [v.email]);
      throw new Error(k.listed.length ? "This email address is already on the list." : "This address is on the do-not-contact list, so it cannot be added.");
    }
    await audit(u.id, "asks.add", { business: c.id, count: 1 });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

const Rows = z.array(z.object({ name: z.string().max(80), email: z.string().max(254), phone: z.string().max(40), jobDate: z.string().max(10), timezone: z.string().max(60) })).max(IMPORT_CHUNK);

/** Which addresses of a file are on the list already or may not be emailed. */
export async function checkEmailsAction(clientId: string, emails: string[]): Out<{ listed: string[]; blocked: string[] }> {
  try {
    const { c } = await clientFor(clientId);
    return { ok: true, ...(await knownEmails(c.id, z.array(z.string().max(254)).max(IMPORT_CHUNK).parse(emails).filter(isEmail))) };
  } catch (e) { return fail(e); }
}
/** Adds one part of a file; every row is checked again here. */
export async function importAction(clientId: string, rows: z.infer<typeof Rows>): Out<{ added: number; skipped: number }> {
  try {
    const { u, c, ask } = await clientFor(clientId);
    const list = Rows.parse(rows).map((r) => readCustomer(r, ask.timezone));
    if (list.some((r) => r.error)) throw new Error("Some rows are not right. Check the file again.");
    await limit(u, "import", (IMPORT_MAX / IMPORT_CHUNK) * 6, 60, "That is a lot of files in an hour. Wait a little, then add more.");
    const r = await addCustomers(ask, list, "csv");
    if (r.added) await audit(u.id, "asks.add", { business: c.id, count: r.added });
    refresh();
    return { ok: true, ...r };
  } catch (e) { return fail(e); }
}

/** The job was finished today: the automation plans the first email. */
export async function jobDoneAction(clientId: string, customerId: string): Out<{ planned: boolean }> {
  try {
    const { ask, customer } = await customerFor(clientId, customerId);
    if (customer.status !== "new" || customer.jobDate) throw new Error("This customer's job is already marked done.");
    const jobDate = todayIn(customer.timezone || ask.timezone), nextAt = nextFor(ask, { ...customer, jobDate });
    await db.update(C).set({ jobDate, nextAt }).where(and(eq(C.id, customer.id), isNull(C.jobDate)));
    refresh();
    return { ok: true, planned: !!nextAt };
  } catch (e) { return fail(e); }
}

/** Sends this customer's request, or their one reminder, right now. */
export async function sendNowAction(clientId: string, customerId: string): Out {
  try {
    const { u, c, ask, customer } = await customerFor(clientId, customerId);
    await limit(u, "send", 60, 10, "That is a lot of emails in a few minutes. Wait a little, then send more.");
    await sendRequest({ client: c, ask, customer, name: customer.name, email: customer.email, by: u.id, auto: false });
    if (!customer.jobDate) await db.update(C).set({ jobDate: todayIn(customer.timezone || ask.timezone) }).where(eq(C.id, customer.id));
    await audit(u.id, "asks.email", { business: c.id });
    refresh();
    return { ok: true };
  } catch (e) { refresh(); return fail(e); }
}

/** Removes a customer. People who unsubscribed or bounced stay, so nobody adds them again by mistake. */
export async function removeCustomerAction(clientId: string, customerId: string): Out {
  try {
    const { u, c, customer } = await customerFor(clientId, customerId);
    if (customer.status === "unsubscribed" || customer.status === "bounced") throw new Error("This customer gets no more emails and stays on the list as a note of that.");
    await db.delete(C).where(eq(C.id, customer.id));
    await audit(u.id, "asks.remove", { business: c.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- the automation ----------

const Settings = z.object({
  waitDays: z.number().refine((n) => WAIT_DAYS.includes(n), "Pick how long to wait after the job."),
  reminder: z.boolean(),
  reminderDays: z.number().int("Use whole days for the reminder.").min(1, "The reminder can go out after 1 to 30 days.").max(30, "The reminder can go out after 1 to 30 days."),
  dailyCap: z.number().int("Use a whole number of emails a day.").min(1, `Use 1 to ${DAILY_MAX} emails a day.`).max(DAILY_MAX, `Use 1 to ${DAILY_MAX} emails a day.`),
  timezone: z.string().refine(isZone, "Pick a time zone from the list."),
  logoUrl: z.string().trim().max(500).refine((s) => !s || /^https:\/\/[^\s"<>]+\.[^\s"<>]+$/i.test(s), "The logo needs a link that starts with https://"),
  replyTo: z.string().trim().toLowerCase().max(254).refine((s) => !s || isEmail(s), "The address for replies is not right."),
  mailboxId: z.string().nullable(),
});

export async function saveSettingsAction(clientId: string, form: z.infer<typeof Settings>): Out {
  try {
    const { u, c, ask } = await clientFor(clientId);
    const v = Settings.parse(form);
    if (v.mailboxId) {
      const [mine] = isUuid(v.mailboxId) && c.createdBy ? await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(eq(t.mailboxes.id, v.mailboxId), eq(t.mailboxes.ownerId, c.createdBy))).limit(1) : [];
      if (!mine) throw new Error("Pick a mailbox from the list.");
    }
    const [next] = await db.update(t.gmbReviewAsks).set({ ...v, lastError: "" }).where(eq(t.gmbReviewAsks.clientId, c.id)).returning();
    if (next.enabled && (["waitDays", "timezone", "reminder", "reminderDays"] as const).some((k) => next[k] !== ask[k])) await replan(next);
    await audit(u.id, "asks.settings", { business: c.id });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Switches the automation on or off. On: open customers are planned from the next morning. */
export async function switchAction(clientId: string, on: boolean): Out {
  try {
    const { u, c, ask } = await clientFor(clientId);
    if (on) {
      if (!reviewLinkOf(c)) throw new Error("Match this business to its Google listing first: without it there is no review link.");
      const mb = await mailboxOf(ask, c);
      if (!mb) throw new Error("Pick the mailbox the emails go out from in the automation settings first.");
      if (mb.status !== "active") throw new Error(`${mb.email} is not sending right now. Fix it on the Mailboxes page first.`);
    }
    const [next] = await db.update(t.gmbReviewAsks).set({ enabled: on === true, lastError: "" }).where(eq(t.gmbReviewAsks.clientId, c.id)).returning();
    await replan(next);
    await audit(u.id, "asks.switch", { business: c.id, on: on === true });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Makes the address other tools send customers to, a new one (the old one stops), or takes it away. */
export async function hookAction(clientId: string, on: boolean): Out<{ url: string | null }> {
  try {
    const { u, c } = await clientFor(clientId);
    const [a]: Ask[] = await db.update(t.gmbReviewAsks).set({ hookToken: on ? randomToken(24) : null }).where(eq(t.gmbReviewAsks.clientId, c.id)).returning();
    await audit(u.id, "asks.hook", { business: c.id, on: on === true });
    refresh();
    return { ok: true, url: hookUrlOf(a) };
  } catch (e) { return fail(e); }
}

/** The email as customers get it, with the logo as typed in the form. */
export async function previewAction(clientId: string, reminder: boolean, logoUrl: string): Out<{ subject: string; html: string }> {
  try {
    const { c } = await clientFor(clientId);
    const m = askMail({ business: c.name, address: c.address, logoUrl: textOf(logoUrl, 500), name: "Asha", reminder: reminder === true, link: reviewLinkOf(c) ?? "#", unsubscribe: "#" });
    return { ok: true, subject: m.subject, html: m.html };
  } catch (e) { return fail(e); }
}

// ---------- private notes ----------

export async function noteAction(clientId: string, ids: string[], what: "read" | "delete"): Out {
  try {
    const { c } = await clientFor(clientId), N = t.gmbReviewNotes;
    const list = (Array.isArray(ids) ? ids : []).filter(isUuid).slice(0, 100);
    const where = and(eq(N.clientId, c.id), inArray(N.id, list));
    if (list.length) { if (what === "delete") await db.delete(N).where(where); else await db.update(N).set({ readAt: new Date() }).where(and(where, isNull(N.readAt))); }
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
