// Local end-to-end check of Compose (one email written by hand) against the test SMTP server (npm run test-mail).
// Only runs on a local database: it makes its own users, mailboxes and contacts and deletes them afterwards.
//   npm run e2e:compose
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/env";
loadEnv();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("DATABASE_URL is not a local database. Nothing was run.");

const { db, t, pool } = await import("../src/db");
const { encrypt } = await import("../src/lib/crypto");
const { composeSetup, fillTemplate, sendComposed, suggestPeople } = await import("../src/lib/compose");
const { buildMaps, processInbound } = await import("../src/lib/engine/sync");
const { inboxBase, needsReplyCount } = await import("../src/lib/inbox-queries");
const { sendInboxReply } = await import("../src/lib/inbox");
const { isSuppressed, suppress } = await import("../src/lib/suppression");
const { eq, like, sql } = await import("drizzle-orm");

const MAILDIR = path.join(process.cwd(), ".data", "test-mail");
const tag = "compose-" + Date.now();
// gmail.com has a real mail server (passes the MX check); the mail only goes to the local capture server
const at = (who: string) => `${who}.${tag}@gmail.com`;
const [me, other, admin] = await db.insert(t.users).values(["me", "other", "admin"].map((n) => ({ email: `${n}@${tag}.test`, name: n, passwordHash: "-", role: n === "admin" ? "admin" as const : "member" as const }))).returning();
const box = (ownerId: string, name: string, more = {}) => ({
  ownerId, provider: "smtp" as const, email: `${name}@${tag}.test`, fromName: "Asha Rao", smtpHost: "127.0.0.1", smtpPort: Number(process.env.TEST_SMTP_PORT || 2525), smtpSecure: false,
  username: "x", secretEnc: encrypt("x"), saveSentCopy: false, dailyLimit: 50, timezone: "Asia/Kolkata", warmupEnabled: false, signatureHtml: "<p>Asha, Digi</p>", ...more,
});
const [mb, theirs, paused, full] = await db.insert(t.mailboxes).values([box(me.id, "mine"), box(other.id, "theirs"), box(me.id, "paused", { status: "paused" }), box(me.id, "full", { dailyLimit: 0 })]).returning();
const mail = (v: object = {}) => ({ id: crypto.randomUUID(), mailboxId: mb.id, to: at("ann"), cc: "", bcc: "", subject: "Hello", html: "<p>Hi Ann</p><p></p><p>See you.</p>", ...v });
const files = () => new Set(fs.existsSync(MAILDIR) ? fs.readdirSync(MAILDIR) : []);
/** The emails `run` made the server receive. */
async function caught(run: () => Promise<unknown>) {
  const before = files();
  await run();
  return [...files()].filter((f) => !before.has(f)).map((f) => fs.readFileSync(path.join(MAILDIR, f), "utf8").replace(/=\r?\n/g, "").replace(/\r?\n[ \t]+/g, " ")).filter((x) => x.includes(tag)); // another check may run at the same time
}
const refuses = async (v: object, why: RegExp, user = me.id) => assert.equal((await caught(() => assert.rejects(sendComposed(user, mail(v)), why))).length, 0, "nothing was sent");
const contact = (email: string) => db.query.contacts.findFirst({ where: eq(t.contacts.email, email) });
const member = { id: me.id, role: "member" as const };
const rows = async () => (await db.execute<{ email: string; last_in: Date | null }>(sql`SELECT c.email, i.last_in ${inboxBase(member, undefined, true)} ORDER BY i.last_at DESC`)).rows;
const inbound = (v: object) => ({ providerId: crypto.randomUUID(), fromEmail: at("ann"), fromName: "Ann", subject: "Re: Hello", snippet: "Sounds good", receivedAt: new Date(), inReplyTo: [] as string[], headers: {}, bodyText: "Sounds good", ...v });

try {
  // ---- it goes out, once, with the copies and the signature ----
  const first = mail({ to: `Ann Lee <${at("ann")}>`, cc: at("cat"), bcc: at("bob") });
  const [eml, ...more] = await caught(() => sendComposed(me.id, first));
  assert.ok(eml && !more.length, "one email");
  assert.match(eml, new RegExp(`^To: Ann Lee <${at("ann")}>`, "m"));
  assert.match(eml, new RegExp(`^Cc: ${at("cat")}`, "m"));
  assert.ok(!eml.includes(at("bob")), "nobody sees the Bcc");
  assert.match(eml, /Asha, Digi/);
  assert.doesNotMatch(eml, /List-Unsubscribe|\/t\/o\//, "no tracking");
  assert.equal((await caught(async () => assert.ok((await sendComposed(me.id, first)).again))).length, 0, "Send pressed again sends nothing");
  const ann = (await contact(at("ann")))!;
  assert.deepEqual([ann.firstName, ann.lastName, ann.createdBy], ["Ann", "Lee", me.id]);
  const saved = (await db.query.messages.findFirst({ where: eq(t.messages.id, first.id) }))!;
  assert.deepEqual([saved.status, saved.sentByUserId, saved.contactId], ["sent", me.id, ann.id]);
  assert.deepEqual((await rows()).map((r) => [r.email, r.last_in]), [[at("ann"), null]], "in the inbox before there is an answer");
  assert.equal(await needsReplyCount(member), 0);
  console.log("  send, copies, inbox: ok");

  // ---- a copy that bounces, or asks to stop, never counts against Ann ----
  const maps = async () => buildMaps(mb);
  const report = (to: string) => inbound({ fromEmail: "mailer-daemon@gmail.com", subject: "Undelivered", inReplyTo: [saved.messageIdHeader!], bodyText: `Final-Recipient: rfc822; ${to}\nStatus: 5.1.1\n` });
  await processInbound(mb, report(at("cat")), await maps());
  await processInbound(mb, inbound({ fromEmail: at("bob"), snippet: "Unsubscribe", bodyText: "Unsubscribe", inReplyTo: [saved.messageIdHeader!] }), await maps());
  assert.equal((await contact(at("ann")))!.status, "active");
  assert.equal((await db.query.messages.findFirst({ where: eq(t.messages.id, first.id) }))!.status, "sent");
  assert.ok(await isSuppressed(at("cat")) && await isSuppressed(at("bob")) && !(await isSuppressed(at("ann"))));
  console.log("  copies that bounce or stop: ok");

  // ---- the answer is a conversation, and can be answered ----
  await processInbound(mb, inbound({ inReplyTo: [saved.messageIdHeader!], headers: { "message-id": `<r-${tag}@gmail.com>` } }), await maps());
  assert.equal(await needsReplyCount(member), 1);
  assert.ok((await rows())[0].last_in, "one row, now with an answer");
  assert.equal((await rows()).length, 1);
  const [reply] = await caught(() => sendInboxReply({ contactId: ann.id, text: "Great", user: member }));
  assert.match(reply, /^Subject: Re: Hello/m);
  assert.equal(await needsReplyCount(member), 0);
  console.log("  answer and reply: ok");

  // ---- what must not go out ----
  await refuses({ mailboxId: theirs.id }, /your own mailboxes/);
  await refuses({ mailboxId: theirs.id }, /your own mailboxes/, admin.id);
  await refuses({ mailboxId: paused.id }, /paused/);
  await refuses({ mailboxId: full.id }, /emails for today/);
  await refuses({ to: "" }, /Add the email address/);
  await refuses({ to: "ann" }, /Not a valid email/);
  await refuses({ cc: at("cat") }, /do-not-contact/);
  await refuses({ bcc: at("bob") }, /do-not-contact/);
  await refuses({ cc: Array.from({ length: 11 }, (_, i) => at(`c${i}`)).join(",") }, /11 people/);
  await refuses({ to: `x@${tag}.invalid` }, /takes no email/);
  await refuses({ html: "<p></p>" }, /Write a message/);
  await refuses({ html: "<p>Hi [first_name?]</p>" }, /\[first_name\?\]/);
  await refuses({ subject: "{{company}}" }, /\{\{company\}\}/);
  await refuses({ id: first.id }, /could not be read/, other.id);
  await db.update(t.contacts).set({ status: "unsubscribed" }).where(eq(t.contacts.id, ann.id));
  await refuses({}, /unsubscribed/);
  await refuses({ to: at("bounce") }, /refused bounce/i);
  assert.equal(await contact(at("bounce")), undefined, "a refused address leaves no contact behind");
  await suppress("email", at("blocked"), "manual");
  await refuses({ to: at("blocked") }, /do-not-contact/);
  assert.equal(await contact(at("blocked")), undefined);
  console.log("  refusals: ok");

  // ---- the server takes some and refuses others ----
  const part = mail({ to: at("dan"), cc: at("bounce2") });
  assert.deepEqual((await sendComposed(me.id, part)).refused, [at("bounce2")]);
  const lost = mail({ to: at("bounce3"), cc: at("dan") });
  assert.deepEqual((await sendComposed(me.id, lost)).refused, [at("bounce3")]);
  assert.equal((await db.query.messages.findFirst({ where: eq(t.messages.id, lost.id) }))!.status, "bounced");
  console.log("  partly refused: ok");

  // ---- the window's data is the user's own ----
  const [tpl] = await db.insert(t.templates).values({ name: "T", subject: "For {{first_name}}", bodyHtml: "<p>{{first_name}} {{company}} {{sender_name}}</p>", createdBy: me.id }).returning();
  assert.deepEqual(await fillTemplate(me.id, { templateId: tpl.id, to: at("ann"), mailboxId: mb.id }), { subject: "For Ann", html: "<p>Ann [company?] Asha Rao</p>" });
  await assert.rejects(fillTemplate(other.id, { templateId: tpl.id, to: "", mailboxId: "" }), /not found/);
  const setup = await composeSetup(me.id);
  assert.deepEqual(setup.mailboxes.map((m) => m.id).sort(), [mb.id, paused.id, full.id].sort());
  assert.equal(setup.mailboxes.find((m) => m.id === mb.id)!.left, 50 - 3);
  assert.deepEqual((await suggestPeople(me.id, "ann l")).map((p) => [p.email, p.blocked]), [[at("ann"), true]]);
  assert.deepEqual(await suggestPeople(other.id, "ann"), []);
  assert.deepEqual(await suggestPeople(me.id, "%%"), []);
  console.log("  setup, templates, suggestions: ok\n\nE2E Compose: all checks passed.");
} catch (e) {
  console.error("\nE2E Compose FAILED:", e); process.exitCode = 1;
} finally {
  await db.delete(t.deals).where(eq(t.deals.ownerId, me.id));
  await db.delete(t.suppressions).where(like(t.suppressions.value, `%${tag}%`));
  await db.delete(t.messages).where(like(t.messages.toEmail, `%${tag}%`));
  await db.delete(t.contacts).where(like(t.contacts.email, `%${tag}%`));
  await db.delete(t.templates).where(eq(t.templates.createdBy, me.id));
  await db.delete(t.mailboxes).where(like(t.mailboxes.email, `%${tag}%`));
  await db.delete(t.users).where(like(t.users.email, `%${tag}%`));
  await pool().end();
}
