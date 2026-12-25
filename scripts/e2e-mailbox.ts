// Local end-to-end check of all Gmail mail in the inbox, bulk emails written in Compose, tracking and the spam test.
// Google is played by this script. Needs the test SMTP server (npm run test-mail). Only runs on a local database and
// deletes what it made.
//   npm run e2e:mailbox
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/env";
process.env.APP_URL = "https://mail.pitchgix-e2e.com"; // a public name, so tracking is on; nothing is ever loaded from it
loadEnv();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("DATABASE_URL is not a local database. Nothing was run.");

// ---------- Google ----------
type G = { id: string; threadId: string; labelIds: string[]; internalDate: string; snippet: string; from: string; to: string; subject: string; text: string };
const google = new Map<string, G>(), history: object[] = [];
const gLabels = new Map([["Label_7", "AT Updates"], ["Label_8", "AT Updates/PPT"]]);
let calls = 0, forget = false, refuse = false;
/** What PitchGix changes in Google; Google then tells it as a change, too. */
function change(id: string, add: string[], drop: string[]) {
  const g = google.get(id);
  if (!g) return;
  g.labelIds = [...new Set([...g.labelIds, ...add])].filter((l) => !drop.includes(l));
  history.push({ labelsAdded: [{ message: { id }, labelIds: add }], labelsRemoved: [{ message: { id }, labelIds: drop }] });
}
const mail = (id: string, thread: string, minutes: number, o: Partial<G> = {}) => {
  const g: G = { id, threadId: thread, labelIds: ["INBOX", "UNREAD"], internalDate: String(Date.now() - minutes * 60_000), snippet: `Preview &amp; ${id}`, from: `Dev Roy <dev@${tag}.example>`, to: `me@${tag}.gmail.test`, subject: `Subject ${thread}`, text: `Whole text of ${id}`, ...o };
  google.set(id, g);
  return g;
};
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input instanceof Request ? input.url : input));
  if (u.host === "oauth2.googleapis.com") return json({ access_token: "x", expires_in: 3600 });
  if (u.host !== "gmail.googleapis.com") { if (u.hostname === "127.0.0.1") return realFetch(input, init); throw new Error(`No internet in this test: ${u.host}`); }
  calls++;
  const p = u.pathname.replace("/gmail/v1/users/me", ""), q = u.searchParams;
  if (p === "/labels" && init?.method !== "POST") return json({ labels: [{ id: "INBOX", name: "INBOX", type: "system" }, ...[...gLabels].map(([id, name]) => ({ id, name, type: "user", color: { backgroundColor: "#16a765" } }))] });
  if (init?.method) {
    if (refuse) return json({ error: { message: "Request had insufficient authentication scopes." } }, 403);
    const body = init.body ? JSON.parse(String(init.body)) : {}, [, kind, id, what] = p.split("/");
    if (kind === "labels" && init.method === "POST") { gLabels.set("Label_9", body.name); return json({ id: "Label_9", name: body.name }); }
    if (kind === "labels" && init.method === "PATCH") { gLabels.set(id, body.name); return json({ id }); }
    if (kind === "labels" && init.method === "DELETE") { gLabels.delete(id); return new Response(null, { status: 204 }); }
    if (id === "batchModify") { for (const x of body.ids) change(x, body.addLabelIds, body.removeLabelIds); return new Response(null, { status: 204 }); }
    if (what === "trash") { change(id, ["TRASH"], ["INBOX"]); return json({ id }); }
    if (what === "untrash") { change(id, [], ["TRASH"]); return json({ id }); }
    throw new Error(`Google does not know ${init.method} ${p}`);
  }
  if (p === "/profile") return json({ historyId: String(1000 + history.length), messagesTotal: google.size });
  if (p === "/history") {
    if (forget) return json({ error: { message: "Requested entity was not found." } }, 404);
    return json({ historyId: String(1000 + history.length), history: history.slice(Number(q.get("startHistoryId")) - 1000).map((h, i) => ({ id: String(1001 + i), ...h })) });
  }
  if (p === "/messages") {
    const words = q.get("q") ?? "", id = /rfc822msgid:(\S+)/.exec(words)?.[1];
    const all = [...google.values()].filter((g) => (id ? id === `${g.id}@g.example` : words.startsWith("-in:") || g.text.includes(words))).sort((a, b) => Number(b.internalDate) - Number(a.internalDate));
    const from = Number(q.get("pageToken") ?? 0), size = Math.min(50, Number(q.get("maxResults")));
    return json({ messages: all.slice(from, from + size).map((g) => ({ id: g.id })), ...(from + size < all.length ? { nextPageToken: String(from + size) } : {}) });
  }
  const g = google.get(p.split("/")[2]);
  if (!g) return json({ error: { message: "Not found" } }, 404);
  const headers = [["From", g.from], ["To", g.to], ["Subject", g.subject], ["Message-ID", `<${g.id}@g.example>`], ["Content-Type", "multipart/mixed; boundary=x"]];
  if (q.get("format") === "raw") return json({ raw: Buffer.from(`From: ${g.from}\r\nTo: ${g.to}\r\nSubject: ${g.subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/html\r\n\r\n<p>${g.text}</p><img src="https://spy.example/p.gif">`).toString("base64url") });
  return json({ id: g.id, threadId: g.threadId, labelIds: g.labelIds, snippet: g.snippet, internalDate: g.internalDate, payload: { headers: headers.map(([name, value]) => ({ name, value })) } });
}) as typeof fetch;

const { db, t, pool } = await import("../src/db");
const { encrypt } = await import("../src/lib/crypto");
const { sendComposed } = await import("../src/lib/compose");
const { recordClick, recordOpen } = await import("../src/lib/track-events");
const box = await import("../src/lib/webmail/box");
const { planBulk, startBulk } = await import("../src/lib/webmail/bulk");
const { listMail, mailCounts } = await import("../src/lib/webmail/list");
const { originalOf, showOriginal } = await import("../src/lib/webmail/original");
const { parseSearch } = await import("../src/lib/webmail/search");
const { NEW_BULK, NEW_OPTIONS } = await import("../src/lib/webmail/shared");
const { startSpamTest, spamTest } = await import("../src/lib/webmail/spam-test");
const { actOnThreads, labelThreads, saveLabel, snoozeThreads, wakeSnoozed } = await import("../src/lib/webmail/threads");
const { trackPage } = await import("../src/lib/webmail/track");
const { sendTick } = await import("../src/lib/engine/send");
const { simpleParser } = await import("mailparser");
const { and, eq, like, sql } = await import("drizzle-orm");
type ListAsk = import("../src/lib/webmail/list").ListAsk;

const MAILDIR = path.join(process.cwd(), ".data", "test-mail"), tag = "mbx-" + Date.now();
const [me, other] = await db.insert(t.users).values(["me", "other"].map((n) => ({ email: `${n}@${tag}.test`, name: n, passwordHash: "-", role: "admin" as const }))).returning();
const common = { fromName: "Asha Rao", secretEnc: encrypt("x"), dailyLimit: 50, timezone: "UTC", warmupEnabled: false, windowStart: "00:00", windowEnd: "23:59", sendDays: [1, 2, 3, 4, 5, 6, 7], minGapSec: 0, maxGapSec: 0 };
const [gm, smtp] = await db.insert(t.mailboxes).values([
  { ...common, ownerId: me.id, provider: "gmail" as const, email: `me@${tag}.gmail.test` },
  { ...common, ownerId: me.id, provider: "smtp" as const, email: `sales@${tag}.test`, smtpHost: "127.0.0.1", smtpPort: Number(process.env.TEST_SMTP_PORT || 2525), smtpSecure: false, username: "x", saveSentCopy: false },
]).returning();
const { getSettings, saveSettings } = await import("../src/lib/settings");
const hadSettings = await db.query.settings.findFirst({ where: eq(t.settings.key, "workspace") }), before = await getSettings();
await saveSettings({ googleClientId: "test", googleClientSecretEnc: encrypt("test"), trackingBaseUrl: "" });
const v = { id: me.id, role: "member" as const }, soon = (s = 40) => Date.now() + s * 1000;
const list = (o: Partial<ListAsk> = {}) => listMail(v, { own: true, folder: "inbox", page: 1, size: 50, labels: [], ...o });
const subjects = async (o: Partial<ListAsk> = {}) => (await list(o)).rows.map((r) => r.subject);
const read = async () => (await box.readFeed((await db.query.mailboxes.findFirst({ where: eq(t.mailboxes.id, gm.id) }))!, soon()))!;
async function caught(run: () => Promise<unknown>) {
  const names = () => new Set(fs.readdirSync(MAILDIR)), before = names();
  await run();
  const all = await Promise.all([...names()].filter((f) => !before.has(f)).map((f) => simpleParser(fs.readFileSync(path.join(MAILDIR, f)))));
  return all.filter((m) => JSON.stringify([m.from, m.to]).includes(tag));
}

try {
  // ---- reading the mailbox ----
  for (let i = 0; i < 120; i++) mail(`m${i}`, `t${i}`, 1000 + i, i % 3 === 0 ? { labelIds: ["INBOX", "CATEGORY_PROMOTIONS"] } : {});
  mail("a1", "talk", 30); mail("a2", "talk", 20, { from: `Me <me@${tag}.gmail.test>`, to: `dev@${tag}.example`, labelIds: ["SENT"] }); mail("a3", "talk", 10, { text: "the zebra price" });
  mail("s1", "junk", 5, { labelIds: ["SPAM", "UNREAD"] }); mail("d1", "draft", 1, { labelIds: ["DRAFT"], from: `me@${tag}.gmail.test`, to: `Dev Roy <dev@${tag}.example>`, subject: "Half written", text: "I wanted to say" });
  google.get("m5")!.labelIds.push("Label_8");
  assert.deepEqual(await box.feedsOf(me.id).then((x) => x.map((f) => f.on)), [false], "off until the owner turns it on");
  assert.equal((await list()).total, 0);
  await assert.rejects(box.switchFeed(other.id, gm.id, true), /not found/);
  await box.switchFeed(me.id, gm.id, true);
  const began = Date.now(), first = await read();
  assert.ok(first.complete, "all of it was read");
  assert.equal((await db.select({ n: sql<number>`count(*)::int` }).from(t.boxMails).where(eq(t.boxMails.mailboxId, gm.id)))[0].n, 125, "all, with the draft and the spam");
  console.log(`  reading 125 emails: ok, ${((Date.now() - began) / 1000).toFixed(1)} s`);

  // ---- the list ----
  const top = (await list({ tab: "primary" })).rows[0];
  assert.deepEqual([top.box, top.n, top.unread, top.snippet, top.files], [true, 3, 2, "Preview & a3", true]);
  assert.match(top.name, /Dev/);
  assert.equal((await list({ tab: "primary" })).total, 81);
  assert.equal((await list({ tab: "promotions" })).total, 40);
  assert.equal((await list({ tab: "primary", page: 2 })).rows.length, 31);
  assert.deepEqual(await subjects({ folder: "spam" }), ["Subject junk"]);
  assert.deepEqual(await subjects({ folder: "sent" }), ["Subject talk"]);
  const c = await mailCounts(v, true);
  assert.deepEqual([c.box, c.primary, c.promotions, c.spam, c.unread], [true, 81, 0, 1, 81]);
  assert.equal((await listMail(v, { folder: "inbox", page: 1, size: 50, labels: [] })).total, 0, "an admin who looks at this user does not see it");
  assert.equal((await mailCounts(v)).box, false);
  assert.equal((await listMail({ id: other.id, role: "member" }, { own: true, folder: "all", page: 1, size: 50, labels: [] })).total, 0);
  assert.deepEqual(await subjects({ folder: "all", search: parseSearch("zebra") }), ["Subject talk"], "found inside the text, by Google");
  assert.deepEqual(await subjects({ folder: "all", search: parseSearch("subject:talk is:unread") }), ["Subject talk"]);
  console.log("  list, tabs, counts, search, privacy: ok");

  // ---- opening, and what the user does ----
  const talk = (await box.openBox(me.id, top.id))!;
  assert.deepEqual(talk.mails.map((m) => m.providerId), ["a1", "a2", "a3"]);
  assert.equal(await box.openBox(other.id, top.id), null);
  const shown = await showOriginal(me.id, talk.mails[2].id);
  assert.ok(/zebra/.test(shown.html) && !/spy\.example/.test(shown.html) && shown.remote, "pictures on other websites wait for a click");
  assert.match((await showOriginal(me.id, talk.mails[2].id, true)).html, /spy\.example/);
  await assert.rejects(originalOf(other.id, talk.mails[2].id), /not found/);
  await saveLabel(me.id, { name: "Friends", color: "blue" });
  const label = (await db.query.mailLabels.findFirst({ where: and(eq(t.mailLabels.ownerId, me.id), eq(t.mailLabels.name, "Friends")) }))!;
  await labelThreads(me.id, [top.id], label.id, true);
  await actOnThreads(me.id, [top.id], "read");
  await actOnThreads(me.id, [top.id], "star");
  assert.equal((await list({ folder: "starred" })).rows[0].labels[0].name, "Friends");
  assert.equal((await list({ labelIds: [label.id] })).rows[0].unread, 0);
  await assert.rejects(actOnThreads(other.id, [top.id], "trash"), /not found/);
  assert.deepEqual(await subjects({ folder: "trash" }), [], "nobody touches someone else's mail");
  await snoozeThreads(me.id, [top.id], new Date(Date.now() + 3_600_000));
  assert.deepEqual([await subjects({ folder: "snoozed" }), (await list({ tab: "primary" })).total], [["Subject talk"], 80]);
  await db.update(t.boxThreads).set({ snoozedUntil: new Date(Date.now() - 1000) }).where(eq(t.boxThreads.id, top.id));
  await wakeSnoozed();
  assert.equal((await list({ tab: "primary" })).total, 81);
  await actOnThreads(me.id, [top.id], "archive");
  assert.equal((await list({ tab: "primary" })).total, 80);
  console.log("  open, labels, star, snooze, archive: ok");

  // ---- drafts and labels that are in Gmail, and what is done here is done there ----
  const { listDrafts, openDraft, deleteDrafts } = await import("../src/lib/webmail/drafts");
  const { deleteLabel, labelTable } = await import("../src/lib/webmail/threads");
  const g = (id: string) => google.get(id)!.labelIds, rowOf = async (subject: string, o: Partial<ListAsk> = {}) => (await list({ folder: "all", search: parseSearch(`subject:"${subject}"`), ...o })).rows.find((x) => x.subject === subject)!;
  assert.equal((await db.select().from(t.mailChanges)).length, 0, "without the permission nothing waits for Google");
  assert.ok(g("a3").includes("INBOX") && g("a3").includes("UNREAD"));
  const table = await labelTable(me.id), ppt = table.find((l) => l.name === "AT Updates/PPT")!;
  assert.deepEqual(table.map((l) => [l.name, l.n, l.where.length]), [["AT Updates", 0, 1], ["AT Updates/PPT", 1, 1], ["Friends", 1, 0]]);
  assert.deepEqual(await subjects({ folder: "all", labelIds: [ppt.id] }), ["Subject t5"]);
  await box.startFeed(gm, true);
  assert.deepEqual((await box.feedsOf(me.id)).map((f) => [f.on, f.write]), [[true, true]], "an SMTP mailbox without IMAP cannot be read");
  const five = await rowOf("Subject t5");
  await actOnThreads(me.id, [five.id], "star"); await actOnThreads(me.id, [five.id], "read"); await actOnThreads(me.id, [five.id], "archive");
  await labelThreads(me.id, [five.id], label.id, true); await labelThreads(me.id, [five.id], ppt.id, false);
  await box.pushMine(me.id);
  assert.deepEqual([g("m5").sort(), gLabels.get("Label_9")], [["Label_9", "STARRED"], "Friends"], "star, read, archive and a new label");
  await actOnThreads(me.id, [five.id], "trash"); await box.pushMine(me.id);
  assert.ok(g("m5").includes("TRASH"));
  assert.deepEqual(await subjects({ folder: "trash" }), ["Subject t5"]);
  await actOnThreads(me.id, [five.id], "restore"); await actOnThreads(me.id, [five.id], "unread"); await actOnThreads(me.id, [five.id], "unstar"); await box.pushMine(me.id);
  assert.deepEqual(g("m5").sort(), ["INBOX", "Label_9", "UNREAD"]);
  await actOnThreads(me.id, [(await rowOf("Subject junk", { folder: "spam" })).id], "notspam"); await box.pushMine(me.id);
  assert.ok(g("s1").includes("INBOX") && !g("s1").includes("SPAM"));
  await actOnThreads(me.id, [(await rowOf("Subject junk")).id], "spam"); await box.pushMine(me.id);
  assert.ok(g("s1").includes("SPAM") && !g("s1").includes("INBOX"));
  await saveLabel(me.id, { id: label.id, name: "Good friends", color: "blue" });
  assert.equal(gLabels.get("Label_9"), "Good friends", "a new name goes to Google");
  await deleteLabel(me.id, label.id);
  assert.ok(!gLabels.has("Label_9"));
  const [dr] = (await listDrafts(me.id, false, "", 1, 50)).rows;
  assert.deepEqual([dr.subject, dr.mailbox, (await mailCounts(v, true)).drafts], ["Half written", gm.email, 1]);
  assert.equal(await openDraft(other.id, dr.id), null);
  const opened = (await openDraft(me.id, dr.id))!;
  assert.ok(/I wanted to say/.test(opened.html) && opened.to.includes(`dev@${tag}.example`) && opened.mailboxId === gm.id);
  assert.deepEqual((await listDrafts(me.id, false, "", 1, 50)).rows.map((x) => [x.id, x.mailbox]), [[dr.id, null]], "it is listed once");
  await deleteDrafts(me.id, [dr.id]); await box.pushMine(me.id);
  assert.ok(g("d1").includes("TRASH"));
  assert.equal((await listDrafts(me.id, false, "", 1, 50)).total, 0);
  assert.deepEqual((await list({ folder: "all" })).rows.filter((x) => x.subject === "Half written"), [], "a draft is no conversation");
  const kept = await db.select().from(t.boxTexts);
  assert.ok(kept.some((x) => x.mailId === talk.mails[2].id && /zebra/.test(x.html)), "an opened email is kept");
  refuse = true;
  await actOnThreads(me.id, [five.id], "star");
  const quietly = console.error; console.error = () => {}; await box.pushMine(me.id); console.error = quietly;
  refuse = false;
  assert.deepEqual([(await box.feedsOf(me.id))[0].write, (await db.select().from(t.mailChanges)).length], [false, 0], "the permission was taken away: it asks to connect again");
  await read();
  assert.equal((await list({ tab: "primary" })).total, 80, "Google's own report of these changes changes nothing");
  console.log("  drafts, labels and changes in Gmail: ok");

  // ---- what happens in Gmail ----
  mail("n1", "fresh", 0); history.push({ messagesAdded: [{ message: { id: "n1", labelIds: ["INBOX"] } }] });
  history.push({ labelsRemoved: [{ message: { id: "m1" }, labelIds: ["UNREAD"] }] }, { messagesDeleted: [{ message: { id: "m2" } }] });
  calls = 0;
  const again = await read();
  assert.ok(again.fresh === 3 && calls <= 3, `only what changed is read (${calls} calls)`);
  assert.equal((await list({ tab: "primary" })).rows[0].subject, "Subject fresh");
  assert.deepEqual([(await list({ folder: "all", search: parseSearch("subject:t1 is:read") })).rows.some((r) => r.subject === "Subject t1"), (await subjects({ folder: "all", search: parseSearch("subject:t2") })).includes("Subject t2")], [true, false]);
  forget = true; mail("late", "late", 0);
  assert.ok((await read()).complete);
  forget = false;
  assert.equal((await list({ tab: "primary" })).rows[0].subject, "Subject late", "after a long break nothing is missing");
  const [r1, r2] = await Promise.all([read(), read()]);
  assert.ok([r1, r2].filter(Boolean).length === 1, "two readers never work on one mailbox");
  console.log("  new, changed and deleted in Gmail: ok");

  // ---- an answer from here: the conversation goes on with a contact ----
  const draft = (o: object = {}) => ({ id: crypto.randomUUID(), mailboxId: smtp.id, to: "", cc: "", bcc: "", subject: "Hello", html: '<p>Hi, see <a href="https://site.example/offer?a=1&amp;b=2">this</a></p>', options: { ...NEW_OPTIONS }, ...o });
  const freshRow = (await list({ tab: "primary" })).rows.find((r) => r.subject === "Subject fresh")!, freshMail = (await box.openBox(me.id, freshRow.id))!.mails[0];
  await db.update(t.boxMails).set({ fromEmail: `dev.${tag}@gmail.com` }).where(eq(t.boxMails.id, freshMail.id));
  const reply = draft({ to: `dev.${tag}@gmail.com`, subject: "Re: Subject fresh", options: { ...NEW_OPTIONS, mode: "reply", source: { kind: "box", id: freshMail.id } } });
  const [out] = await caught(() => sendComposed(me.id, reply));
  assert.match(String(out.html), /Whole text of n1/, "their email is quoted from Google");
  const person = (await db.query.contacts.findFirst({ where: eq(t.contacts.email, `dev.${tag}@gmail.com`) }))!;
  const after = (await list({ folder: "all" })).rows.filter((r) => r.subject.includes("fresh"));
  assert.deepEqual(after.map((r) => [r.box, r.id]), [[false, person.id]], "one conversation, not two");
  assert.equal(after[0].answered, true);
  await box.startFeed(gm, true);
  await actOnThreads(me.id, [person.id], "trash"); await box.pushMine(me.id);
  assert.ok(google.get("n1")!.labelIds.includes("TRASH"), "a conversation with a contact goes to the trash in Gmail too");
  await actOnThreads(me.id, [person.id], "restore"); await box.pushMine(me.id);
  assert.ok(google.get("n1")!.labelIds.includes("INBOX"));
  console.log("  answering a Gmail conversation: ok");

  // ---- tracking ----
  const saved = (await db.query.messages.findFirst({ where: eq(t.messages.id, reply.id) }))!;
  assert.match(String(out.html), new RegExp(`/t/o/${reply.id}`));
  assert.match(String(out.html), new RegExp(`/t/c/${reply.id}`));
  assert.doesNotMatch(saved.bodyHtml, /\/t\/[oc]\//, "what is kept here never counts as an open");
  const quiet = draft({ to: `eva.${tag}@gmail.com`, options: { ...NEW_OPTIONS, track: false } });
  assert.doesNotMatch(String((await caught(() => sendComposed(me.id, quiet)))[0].html), /\/t\/[oc]\//);
  await db.update(t.messages).set({ sentAt: new Date(Date.now() - 3_600_000) }).where(eq(t.messages.id, reply.id));
  const chrome = { ip: null, ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/140", method: "GET" };
  await recordOpen(reply.id, chrome); await recordOpen(reply.id, { ...chrome, ua: "Barracuda" }); await recordClick(reply.id, "https://site.example/offer?a=1&b=2", chrome);
  const ask = { days: 30, kind: "all" as const, show: "all" as const, q: "", page: 1, size: 50 };
  const tr = await trackPage(v, ask);
  assert.deepEqual([tr.totals.sent, tr.totals.tracked, tr.totals.opened, tr.totals.clicked], [2, 1, 1, 1]);
  assert.deepEqual([tr.links.map((l) => [l.url, l.people]), tr.services.map((s) => s.service)], [[["https://site.example/offer?a=1&b=2", 1]], ["Gmail"]]);
  assert.deepEqual(tr.rows.map((r) => [r.tracked, r.opens, r.clicks, r.events.length]), [[false, 0, 0, 0], [true, 1, 1, 2]]);
  assert.deepEqual([(await trackPage(v, { ...ask, show: "opened" })).total, (await trackPage(v, { ...ask, show: "unopened" })).total, (await trackPage(v, { ...ask, kind: "bulk" })).totals.sent, (await trackPage({ id: other.id, role: "member" }, ask)).totals.sent], [1, 0, 0, 0]);
  assert.equal((await list({ folder: "sent" })).rows.find((r) => r.id === person.id)!.clicks, 1);
  console.log("  tracking of written emails: ok");

  // ---- one email to many ----
  const people = await db.insert(t.contacts).values(["ana", "ben", "cem", "off", "blk"].map((n) => ({ email: `${n}.${tag}@gmail.com`, firstName: n === "ben" ? "" : n, domain: "gmail.com", createdBy: me.id, status: n === "off" ? "unsubscribed" as const : "active" as const }))).returning();
  await db.insert(t.suppressions).values({ kind: "email", value: `blk.${tag}@gmail.com`, reason: "manual" });
  const [mine, foreign] = await db.insert(t.lists).values([{ name: tag, createdBy: me.id }, { name: tag, createdBy: other.id }]).returning();
  await db.insert(t.listContacts).values(people.map((p) => ({ listId: mine.id, contactId: p.id })));
  const bulk = (o: object = {}, b: object = {}) => draft({ subject: "News for {{first_name|there}}", html: '<p>Hi {{first_name|there}}, <a href="https://site.example/news">read</a></p><p></p>', to: `New Person <new.${tag}@gmail.com>, ana.${tag}@gmail.com, nonsense`, options: { ...NEW_OPTIONS, track: true, bulk: { ...NEW_BULK, kind: "offer", lists: [mine.id, foreign.id], mailboxes: [smtp.id], follow: [{ days: 2, text: "Did you see it?\n\nAsha" }], ...b } }, ...o });
  const b1 = bulk(), plan = await planBulk(me.id, b1);
  assert.deepEqual([plan.people, plan.fresh, plan.bad, plan.skipped.map((s) => s.n), plan.days, plan.missing, plan.tracked], [4, 1, ["nonsense"], [1, 1], 1, [], true]);
  assert.deepEqual((await planBulk(me.id, bulk({ subject: "Hi {{first_name}}" }))).missing, [{ key: "first_name", n: 1 }], "ben has no name");
  await assert.rejects(startBulk(me.id, bulk({ subject: "Hi {{first_name}}" }), null), /first_name\|there/);
  await assert.rejects(planBulk(me.id, bulk({}, { mailboxes: [] })), /mailbox/);
  await assert.rejects(planBulk(other.id, b1), /mailbox/, "nobody sends from someone else's mailbox");
  await assert.rejects(planBulk(me.id, bulk({}, { follow: [{ days: 1, text: " " }] })), /follow-up is empty/);
  const [go, twice] = await Promise.allSettled([startBulk(me.id, b1, null), startBulk(me.id, b1, null)]);
  assert.ok([go, twice].some((x) => x.status === "fulfilled" && x.value.queued === 4));
  assert.equal((await startBulk(me.id, b1, null)).again, true, "pressing it again starts nothing new");
  const got = await caught(async () => { for (let i = 0; i < 6; i++) { await db.update(t.mailboxes).set({ nextSendAt: null }).where(eq(t.mailboxes.id, smtp.id)); await sendTick(() => {}, soon(20)); } });
  assert.deepEqual(got.map((m) => [JSON.stringify(m.to).match(/"address":"(\w+)\./)?.[1], m.subject]).sort(), [["ana", "News for ana"], ["ben", "News for there"], ["cem", "News for cem"], ["new", "News for New"]]);
  assert.ok(got.every((m) => /\/t\/o\//.test(String(m.html)) && /unsubscribe/i.test(String(m.html)) && m.headers.has("list-unsubscribe" as never) || m.headers.has("list")), "each with a way to unsubscribe");
  const next = await db.select().from(t.enrollments).where(eq(t.enrollments.campaignId, b1.id));
  assert.ok(next.length === 4 && next.every((e) => e.nextStep === 1 && e.status === "active" && Math.abs(e.nextSendAt!.getTime() - Date.now() - 2 * 86_400_000) < 120_000), "the follow-up waits 2 days");
  const plannedOne = bulk({ to: "" }), when = new Date(Date.now() + 86_400_000);
  await startBulk(me.id, plannedOne, when);
  assert.equal((await caught(async () => { await db.update(t.mailboxes).set({ nextSendAt: null }).where(eq(t.mailboxes.id, smtp.id)); await sendTick(() => {}, soon(20)); })).length, 0, "planned for tomorrow");
  assert.equal((await db.query.campaigns.findFirst({ where: eq(t.campaigns.id, b1.id) }))!.settings.kind, "offer");
  assert.equal((await trackPage(v, { ...ask, kind: "bulk" })).totals.sent, 4);
  console.log("  one email to many, follow-ups, planned: ok");

  // ---- spam test ----
  await assert.rejects(startSpamTest(me.id, { mailboxId: gm.id, subject: "x", html: "<p>x</p>" }), /second mailbox/);
  const test = await startSpamTest(me.id, { mailboxId: smtp.id, subject: "Hi {{first_name}}", html: "<p>Test {{company}}</p>" });
  assert.deepEqual(test.results.map((r) => r.place), ["waiting"]);
  google.set("probe", { ...mail("probe", "probe", 0, { labelIds: ["SPAM"] }), id: test.results[0].id.replace(/[<>]/g, "").replace("@g.example", "") });
  const id = test.results[0].id.replace(/[<>]/g, "");
  const match = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => (decodeURIComponent(String(i)).includes(`rfc822msgid:${id}`) ? json({ messages: [{ id: "probe" }] }) : match(i, init))) as typeof fetch;
  assert.equal((await spamTest(me.id, test.id))!.results[0].place, "spam");
  assert.equal(await spamTest(other.id, test.id), null);
  console.log("  spam test: ok");

  // ---- off again ----
  await box.switchFeed(me.id, gm.id, false);
  assert.equal((await db.select({ id: t.boxThreads.id }).from(t.boxThreads).where(eq(t.boxThreads.ownerId, me.id))).length, 0, "nothing is left");
  assert.ok((await list({ folder: "all" })).rows.some((r) => r.id === person.id), "the conversation with the contact stays");

  console.log("  switched off: ok\n\nE2E mailbox: all checks passed.");
} catch (e) {
  console.error("\nE2E mailbox FAILED:", e); process.exitCode = 1;
} finally {
  if (hadSettings) await saveSettings(before); else await db.delete(t.settings).where(eq(t.settings.key, "workspace"));
  await db.delete(t.campaigns).where(eq(t.campaigns.ownerId, me.id));
  await db.delete(t.suppressions).where(like(t.suppressions.value, `%${tag}%`));
  await db.delete(t.messages).where(like(t.messages.toEmail, `%${tag}%`));
  await db.delete(t.contacts).where(like(t.contacts.email, `%${tag}%`));
  await db.delete(t.lists).where(eq(t.lists.name, tag));
  await db.delete(t.mailboxes).where(like(t.mailboxes.email, `%${tag}%`));
  await db.delete(t.users).where(like(t.users.email, `%${tag}%`));
  await pool().end();
}
