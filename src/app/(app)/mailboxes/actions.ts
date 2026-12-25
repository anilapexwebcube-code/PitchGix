"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import crypto from "node:crypto";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { bool, int, run, str } from "@/lib/action";
import { encrypt } from "@/lib/crypto";
import { isValidTimezone } from "@/lib/schedule";
import { sendMail, verifyMailbox, type Mailbox } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { htmlToText } from "@/lib/template";
import { checkDomain } from "@/lib/dns-check";
import { getSettings } from "@/lib/settings";
import { startFeed } from "@/lib/webmail/box";
import { forgetToken } from "@/lib/mail/oauth";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import type { ActionResult } from "@/components/forms";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function rules(f: FormData) {
  const days = f.getAll("sendDays").map(Number).filter((n) => n >= 1 && n <= 7);
  const r = z.object({
    fromName: z.string().max(120),
    replyTo: z.union([z.literal(""), z.email("Reply-to must be an email")]),
    dailyLimit: z.number().int().min(1, "Daily limit must be at least 1").max(2000, "Daily limit max is 2000 (Google Workspace's own per-user limit)"),
    minGapSec: z.number().int().min(10, "Minimum gap is 10 seconds"),
    maxGapSec: z.number().int().min(10),
    windowStart: z.string().regex(HHMM, "Window start must be HH:MM"),
    windowEnd: z.string().regex(HHMM, "Window end must be HH:MM"),
    timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
    warmupEnabled: z.boolean(),
    warmupStart: z.number().int().min(1).max(500),
    warmupIncrement: z.number().int().min(0).max(100),
    signatureHtml: z.string().max(20000),
  }).parse({
    fromName: str(f, "fromName"), replyTo: str(f, "replyTo"),
    dailyLimit: int(f, "dailyLimit", 30), minGapSec: int(f, "minGapSec", 120), maxGapSec: int(f, "maxGapSec", 300),
    windowStart: str(f, "windowStart"), windowEnd: str(f, "windowEnd"), timezone: str(f, "timezone"),
    warmupEnabled: bool(f, "warmupEnabled"), warmupStart: int(f, "warmupStart", 5), warmupIncrement: int(f, "warmupIncrement", 2),
    signatureHtml: str(f, "signatureHtml") === "<p></p>" ? "" : str(f, "signatureHtml"),
  });
  if (r.maxGapSec < r.minGapSec) throw new Error("Maximum gap must be at least the minimum gap.");
  if (r.windowEnd <= r.windowStart) throw new Error("Window end must be after window start (same day).");
  if (!days.length) throw new Error("Pick at least one sending day.");
  return { ...r, replyTo: r.replyTo || null, sendDays: days };
}

/** The mailbox with this id if the user owns it (an admin: any), else null. */
async function ownMailbox(user: Viewer, id: string) {
  if (!isUuid(id)) return null;
  return (await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, id), owned(user, t.mailboxes.ownerId)) })) ?? null;
}

function smtpFields(f: FormData) {
  return z.object({
    email: z.email("Enter a valid email"),
    username: z.string(),
    smtpHost: z.string().min(3, "SMTP host is required"),
    smtpPort: z.number().int().min(1).max(65535),
    smtpSecure: z.boolean(),
    imapHost: z.string(),
    imapPort: z.number().int().min(1).max(65535),
    imapSecure: z.boolean(),
    saveSentCopy: z.boolean(),
  }).parse({
    email: str(f, "email").toLowerCase(), username: str(f, "username"),
    smtpHost: str(f, "smtpHost"), smtpPort: int(f, "smtpPort", 465), smtpSecure: bool(f, "smtpSecure"),
    imapHost: str(f, "imapHost"), imapPort: int(f, "imapPort", 993), imapSecure: bool(f, "imapSecure"),
    saveSentCopy: bool(f, "saveSentCopy"),
  });
}

export async function createSmtpMailbox(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let id = "";
  const res = await run(async () => {
    const conn = smtpFields(f);
    const r = rules(f);
    const password = str(f, "password");
    if (!password) throw new Error("Password / App Password is required.");
    const draft = {
      ...conn, ...r, provider: "smtp" as const, ownerId: user.id, secretEnc: encrypt(password),
      username: conn.username || conn.email, imapHost: conn.imapHost || null,
      warmupStartedAt: r.warmupEnabled ? new Date() : null,
    };
    // test the login before saving, so a wrong password never sits in the list
    await verifyMailbox({ ...draft, id: "new" } as unknown as Mailbox);
    const [row] = await db.insert(t.mailboxes).values(draft).returning({ id: t.mailboxes.id });
    id = row.id;
    await startFeed({ ...draft, id }, true).catch((e) => console.error("[all mail] could not start", e));
    await audit(user.id, "mailbox.create", { email: conn.email, provider: "smtp" });
  });
  if (res?.ok && id) redirect(`/mailboxes/${id}?created=1`);
  return res;
}

export async function updateMailboxRules(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    const mb = await ownMailbox(user, id);
    if (!mb) throw new Error("Mailbox not found.");
    const r = rules(f);
    await db.update(t.mailboxes).set({
      ...r, nextSendAt: null,
      warmupStartedAt: r.warmupEnabled ? (mb.warmupStartedAt ?? new Date()) : null,
    }).where(eq(t.mailboxes.id, id));
    await audit(user.id, "mailbox.update", { email: mb.email });
    return "Saved.";
  });
}

export async function updateSmtpConnection(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    const mb = await ownMailbox(user, id);
    if (!mb || mb.provider !== "smtp") throw new Error("Mailbox not found.");
    const conn = smtpFields(f);
    const password = str(f, "password");
    // the saved password may only go to the server and account it was saved for: anything new needs it typed again
    const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
    const moved = !same(conn.smtpHost, mb.smtpHost) || conn.smtpPort !== mb.smtpPort || conn.smtpSecure !== mb.smtpSecure
      || !same(conn.username || conn.email, mb.username || mb.email)
      || (!!conn.imapHost && (!same(conn.imapHost, mb.imapHost) || conn.imapPort !== mb.imapPort || conn.imapSecure !== mb.imapSecure));
    if (!password && moved) throw new Error("Enter the password again: it is needed when the server, port, TLS setting or username changes.");
    const next = {
      ...conn, username: conn.username || conn.email, imapHost: conn.imapHost || null,
      secretEnc: password ? encrypt(password) : mb.secretEnc,
    };
    await verifyMailbox({ ...mb, ...next });
    await db.update(t.mailboxes).set({ ...next, status: "active", lastError: null }).where(eq(t.mailboxes.id, id));
    if (!mb.imapHost && conn.imapHost) await startFeed({ ...mb, ...next }, true).catch((e) => console.error("[all mail] could not start", e)); // it can be read from now on
    await audit(user.id, "mailbox.connection", { email: conn.email });
    return "Connection works and is saved.";
  });
}

export async function testMailbox(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const mb = await ownMailbox(user, str(f, "id"));
    if (!mb) throw new Error("Mailbox not found.");
    forgetToken(mb.id);
    await verifyMailbox(mb);
    if (mb.status === "error") await db.update(t.mailboxes).set({ status: "active", lastError: null }).where(eq(t.mailboxes.id, mb.id));
    return mb.provider === "smtp" ? (mb.imapHost ? "SMTP and IMAP login work." : "SMTP login works. IMAP is not set, so replies and bounces cannot be detected.") : "Connected - the account accepts our access token.";
  });
}

export async function sendTestEmail(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const mb = await ownMailbox(user, str(f, "id"));
    if (!mb) throw new Error("Mailbox not found.");
    const to = z.email("Enter a valid address").parse(str(f, "to"));
    const html = `<p>This is a test email from ${mb.email}, sent by ${(await getSettings()).appName}.</p><p>If you received it, sending works.</p>${mb.signatureHtml ? `<div>${mb.signatureHtml}</div>` : ""}`;
    await sendMail(mb, {
      from: { name: mb.fromName, email: mb.email }, to: { email: to }, replyTo: mb.replyTo,
      subject: `Test email from ${(await getSettings()).appName}`, html, text: htmlToText(html),
      messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {},
    });
    await audit(user.id, "mailbox.test-email", { email: mb.email, to });
    return `Test email sent to ${to}. Check its inbox (and spam folder).`;
  });
}

export async function setMailboxStatus(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    const status = str(f, "status") === "paused" ? "paused" : "active";
    if (!(await ownMailbox(user, id))) throw new Error("Mailbox not found.");
    await db.update(t.mailboxes).set({ status, nextSendAt: null, ...(status === "active" ? { lastError: null } : {}) }).where(eq(t.mailboxes.id, id));
    await audit(user.id, "mailbox.status", { id, status });
  });
}

export async function deleteMailbox(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  const res = await run(async () => {
    const id = str(f, "id");
    const mb = await ownMailbox(user, id);
    if (!mb) throw new Error("Mailbox not found.");
    await db.delete(t.mailboxes).where(eq(t.mailboxes.id, id));
    await audit(user.id, "mailbox.delete", { email: mb.email });
  });
  if (res?.ok) redirect("/mailboxes");
  return res;
}

export type DnsState = (ActionResult & { checks?: Awaited<ReturnType<typeof checkDomain>> }) | null;
export async function runDnsCheck(_p: DnsState, f: FormData): Promise<DnsState> {
  await requireTool("outreach");
  const domain = str(f, "domain").toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return { ok: false, error: "Enter a domain like example.com" };
  try {
    return { ok: true, checks: await checkDomain(domain, str(f, "selector")) };
  } catch (e) {
    return { ok: false, error: "DNS lookup failed: " + (e as Error).message };
  }
}
