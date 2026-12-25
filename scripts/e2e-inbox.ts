// Local end-to-end check of the inbox: drafts, files, undo, send later, answers and forwards, folders, labels, snooze, search.
// Needs the test SMTP server (npm run test-mail). Only runs on a local database and deletes what it made.
//   npm run e2e:inbox
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/env";
loadEnv();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("DATABASE_URL is not a local database. Nothing was run.");

const { db, t, pool } = await import("../src/db");
const { encrypt } = await import("../src/lib/crypto");
const { sendComposed } = await import("../src/lib/compose");
const { buildMaps, processInbound } = await import("../src/lib/engine/sync");
const { needsReplyCount } = await import("../src/lib/inbox-queries");
const { deleteDrafts, listDrafts, openDraft, queueDraft, saveDraft, sendDueDrafts, sendQueued } = await import("../src/lib/webmail/drafts");
const { addFile, addPart, draftFiles, copyFiles, readFile, removeFile, sentFiles } = await import("../src/lib/webmail/files");
const { listMail, listUpdates, mailCounts } = await import("../src/lib/webmail/list");
const { parseSearch } = await import("../src/lib/webmail/search");
const { NEW_OPTIONS } = await import("../src/lib/webmail/shared");
const { actOnThreads, deleteLabel, labelThreads, myLabels, saveLabel, snoozeThreads, wakeSnoozed } = await import("../src/lib/webmail/threads");
const { simpleParser } = await import("mailparser");
const { eq, like } = await import("drizzle-orm");
type Folder = import("../src/lib/webmail/shared").Folder;
type ListAsk = import("../src/lib/webmail/list").ListAsk;

const MAILDIR = path.join(process.cwd(), ".data", "test-mail"), tag = "inbox-" + Date.now();
const at = (who: string) => `${who}.${tag}@gmail.com`;
const [me, other] = await db.insert(t.users).values(["me", "other"].map((n) => ({ email: `${n}@${tag}.test`, name: n, passwordHash: "-", role: "member" as const }))).returning();
const box = (ownerId: string, name: string, more = {}) => ({
  ownerId, provider: "smtp" as const, email: `${name}@${tag}.test`, fromName: "Asha Rao", smtpHost: "127.0.0.1", smtpPort: Number(process.env.TEST_SMTP_PORT || 2525), smtpSecure: false,
  username: "x", secretEnc: encrypt("x"), saveSentCopy: false, dailyLimit: 50, timezone: "Asia/Kolkata", warmupEnabled: false, signatureHtml: "<p>Asha, Digi</p>", ...more,
});
const [mb, theirs] = await db.insert(t.mailboxes).values([box(me.id, "mine"), box(other.id, "theirs")]).returning();
const v = { id: me.id, role: "member" as const }, v2 = { id: other.id, role: "member" as const };
const draft = (o: object = {}) => ({ id: crypto.randomUUID(), mailboxId: mb.id, to: at("ann"), cc: "", bcc: "", subject: "Hello", html: "<p>Hi Ann</p>", options: NEW_OPTIONS, ...o });
async function caught(run: () => Promise<unknown>) {
  const names = () => new Set(fs.readdirSync(MAILDIR));
  const before = names();
  await run();
  const raw = [...names()].filter((f) => !before.has(f)).map((f) => fs.readFileSync(path.join(MAILDIR, f)));
  return Promise.all(raw.map((r) => simpleParser(r))).then((ms) => ms.filter((m) => JSON.stringify([m.from, m.to]).includes(tag)));
}
const queueNow = async (d: ReturnType<typeof draft>) => { await saveDraft(me.id, d); await queueDraft(me.id, d.id, new Date(Date.now() + 5000), false); };
const list = (o: Partial<ListAsk> = {}, who: { id: string; role: "member" } = v) => listMail(who, { folder: "inbox" as Folder, page: 1, size: 50, labels: [], ...o });
const emails = async (o: Partial<ListAsk> = {}) => (await list(o)).rows.map((r) => r.email.split(".")[0]);
const find = async (q: string) => emails({ folder: "all", search: parseSearch(q), labels: await myLabels(me.id) });
const answer = async (who: string, o: object = {}, maps?: Awaited<ReturnType<typeof buildMaps>>) => processInbound(mb, {
  providerId: crypto.randomUUID(), fromEmail: at(who), fromName: who, subject: "Re: Hello", snippet: `Answer of ${who}`, receivedAt: new Date(), inReplyTo: [] as string[], headers: { "message-id": `<${crypto.randomUUID()}@gmail.com>` }, bodyText: `Answer of ${who}`, ...o,
}, maps ?? await buildMaps(mb));
const contact = async (who: string) => (await db.query.contacts.findFirst({ where: eq(t.contacts.email, at(who)) }))!;

try {
  // ---- drafts and files ----
  const a = draft({ to: `Ann Lee <${at("ann")}>, ${at("bea")}` });
  await saveDraft(me.id, a);
  await assert.rejects(saveDraft(other.id, a), /already waiting/);
  assert.equal(await openDraft(other.id, a.id), null, "nobody opens someone else's draft");
  const big = crypto.randomBytes(5_000_000), part = 3 * 1024 * 1024;
  const meta = { draftId: a.id, name: "Price list.pdf", mime: "application/pdf", size: big.length, inline: false };
  await assert.rejects(addFile(other.id, meta, big.subarray(0, part)), /not a draft/);
  await assert.rejects(addFile(me.id, { ...meta, name: "run.exe" }, big.subarray(0, part)), /programs/);
  await assert.rejects(addFile(me.id, { ...meta, size: 21 * 1024 * 1024 }, big.subarray(0, part)), /20\.0 MB/);
  await assert.rejects(addFile(me.id, { ...meta, inline: true }, big.subarray(0, part)), /pictures/);
  const f = await addFile(me.id, meta, big.subarray(0, part));
  assert.deepEqual(await draftFiles(a.id), [], "an unfinished upload is not a file");
  await assert.rejects(addPart(other.id, f.id, part, big.subarray(part)), /interrupted/);
  await addPart(me.id, f.id, part, big.subarray(part));
  await assert.rejects(addPart(me.id, f.id, part, big.subarray(part)), /interrupted/, "a part sent twice is not added twice");
  assert.ok((await readFile(me.id, f.id))!.data!.equals(big));
  assert.equal(await readFile(other.id, f.id), null);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const pic = await addFile(me.id, { draftId: a.id, name: "logo.png", mime: "image/png", size: png.length, inline: true }, png);
  const unused = await addFile(me.id, { draftId: a.id, name: "old.png", mime: "image/png", size: png.length, inline: true }, png);
  const gone = await addFile(me.id, { ...meta, name: "gone.txt", size: 3 }, Buffer.from("abc"));
  await removeFile(other.id, gone.id);
  assert.equal((await draftFiles(a.id)).length, 4);
  await removeFile(me.id, gone.id);
  a.html = `<p style="text-align: center">Hi <span style="color: #b91c1c">Ann</span></p><p></p><p><img src="/api/mail/files/${pic.id}" alt="logo"></p>`;
  await saveDraft(me.id, a);
  assert.equal((await listDrafts(me.id, false, "", 1, 50)).total, 1);
  console.log("  drafts and files: ok");

  // ---- send, undo, send later ----
  assert.equal((await caught(async () => {
    await queueDraft(me.id, a.id, new Date(Date.now() + 5000), false);
    await assert.rejects(saveDraft(me.id, a), /already waiting/);
    assert.equal(await sendQueued(other.id, a.id), null);
    assert.ok(await openDraft(me.id, a.id), "Undo opens it again");
    assert.equal(await sendQueued(me.id, a.id), null, "and it does not go out");
  })).length, 0);
  await queueDraft(me.id, a.id, new Date(Date.now() + 5000), false);
  const [mail, ...extra] = await caught(() => Promise.all([sendQueued(me.id, a.id), sendQueued(me.id, a.id)]));
  assert.ok(mail && !extra.length, "two callers, one email");
  assert.match(JSON.stringify(mail.to), new RegExp(`Ann Lee.*${at("bea")}`), "both are in To");
  assert.deepEqual(mail.attachments.map((x) => [x.filename, x.size, !!x.related]).sort(), [["Price list.pdf", big.length, false], ["logo.png", png.length, true]], "the picture that was taken out of the text is not sent");
  assert.ok(mail.attachments.find((x) => x.filename === "Price list.pdf")!.content.equals(big));
  assert.match(String(mail.headers.get("content-type") && mail.html), /text-align: center[\s\S]*#b91c1c[\s\S]*Asha, Digi/);
  assert.doesNotMatch(String(mail.html), /api\/mail\/files/);
  assert.equal(await openDraft(me.id, a.id), null, "sent: no draft any more");
  await assert.rejects(saveDraft(me.id, a), /already sent/);
  assert.equal((await db.query.mailFiles.findFirst({ where: eq(t.mailFiles.id, f.id) }))!.messageId, a.id);
  void unused;
  const later = draft({ to: at("cat"), subject: "Planned", options: { ...NEW_OPTIONS, signature: false, plain: true }, html: "<p>One &lt;b&gt;</p><p>Two</p>" });
  await saveDraft(me.id, later);
  await assert.rejects(queueDraft(me.id, later.id, new Date(Date.now() - 1000), true), /still to come/);
  await queueDraft(me.id, later.id, new Date(Date.now() + 7_200_000), true);
  const quiet = () => {}, soon = () => Date.now() + 20_000;
  assert.equal((await caught(() => sendDueDrafts(quiet, soon()))).length, 0, "not yet");
  assert.equal((await mailCounts(v)).scheduled, 1);
  await db.update(t.mailDrafts).set({ sendAt: new Date(Date.now() - 1000) }).where(eq(t.mailDrafts.id, later.id));
  const [planned] = await caught(() => sendDueDrafts(quiet, soon()));
  assert.equal(planned.subject, "Planned");
  assert.doesNotMatch(String(planned.html), /Asha, Digi/, "without the signature");
  assert.match(String(planned.html), /&lt;b&gt;/);
  const bad = draft({ to: at("bounce") });
  await queueNow(bad);
  await db.update(t.mailDrafts).set({ sendAt: new Date(Date.now() - 1000) }).where(eq(t.mailDrafts.id, bad.id));
  await sendDueDrafts(quiet, soon());
  assert.match((await openDraft(me.id, bad.id))!.error ?? "", /refused/i, "back in Drafts with the reason");
  assert.ok(await db.query.notifications.findFirst({ where: eq(t.notifications.userId, me.id) }));
  assert.equal(await deleteDrafts(other.id, [bad.id]), 0);
  assert.equal(await deleteDrafts(me.id, [bad.id]), 1);
  console.log("  undo, send later, failed: ok");

  // ---- answers, forwards ----
  for (const who of ["dan", "eve"]) await sendComposed(me.id, { ...draft({ to: at(who) }) });
  for (const who of ["ann", "cat", "dan"]) assert.ok(await answer(who));
  await answer("eve", { fromName: "Eve", subject: "Out of office", snippet: "I am away until Monday", bodyText: "I am away", headers: { "auto-submitted": "auto-replied" } });
  const ann = await contact("ann"), cat = await contact("cat"), dan = await contact("dan"), eve = await contact("eve");
  const got = (await db.query.inboundMessages.findFirst({ where: eq(t.inboundMessages.contactId, ann.id) }))!;
  const re = draft({ html: "<p>Thanks</p>", subject: "Re: Hello", options: { ...NEW_OPTIONS, mode: "reply", source: { kind: "in", id: got.id } } });
  await queueNow(re);
  const [reply] = await caught(() => sendQueued(me.id, re.id));
  assert.equal(reply.inReplyTo, got.messageIdHeader);
  assert.match(String(reply.html), /Thanks[\s\S]*Asha, Digi[\s\S]*wrote:[\s\S]*Answer of ann/);
  assert.ok((await db.query.inboundMessages.findFirst({ where: eq(t.inboundMessages.id, got.id) }))!.readAt, "answered, so it is read");
  const fw = draft({ to: at("fay"), html: "<p>See below</p>", options: { ...NEW_OPTIONS, mode: "forward", source: { kind: "in", id: got.id } } });
  await queueNow(fw);
  const [forward] = await caught(() => sendQueued(me.id, fw.id));
  assert.match(String(forward.html), /See below[\s\S]*Forwarded message[\s\S]*Answer of ann/);
  assert.equal(forward.inReplyTo, undefined);
  const fw2 = draft({ to: at("fay"), html: "<p>With its files</p>", options: { ...NEW_OPTIONS, mode: "forward", source: { kind: "out", id: a.id } } });
  await saveDraft(me.id, fw2);
  assert.deepEqual(await sentFiles(other.id, a.id, a.html), []);
  assert.deepEqual(await copyFiles(me.id, fw2.id, await sentFiles(me.id, a.id, (await db.query.messages.findFirst({ where: eq(t.messages.id, a.id) }))!.bodyHtml)), []);
  await queueDraft(me.id, fw2.id, new Date(Date.now() + 5000), false);
  const [again] = await caught(() => sendQueued(me.id, fw2.id));
  assert.deepEqual(again.attachments.map((x) => x.filename).sort(), ["Price list.pdf", "logo.png"], "a forwarded email keeps its files");
  assert.doesNotMatch(String(again.html), /api\/mail\/files/);
  await saveDraft(other.id, { ...draft({ mailboxId: theirs.id, to: at("x") }), id: fw.id.replace(/^.{8}/, "0badcafe"), options: { ...NEW_OPTIONS, mode: "forward", source: { kind: "in", id: got.id } } });
  await assert.rejects(queueDraft(other.id, fw.id.replace(/^.{8}/, "0badcafe"), new Date(Date.now() + 5000), false), /no longer here/, "nobody forwards someone else's email");
  console.log("  answer and forward: ok");

  // ---- folders ----
  assert.deepEqual((await emails()).sort(), ["ann", "cat", "dan"]);
  assert.deepEqual(await emails({ tab: "needs" }), ["dan", "cat"]);
  assert.deepEqual((await emails({ folder: "sent" })).sort(), ["ann", "cat", "dan", "eve", "fay"]);
  assert.equal((await listUpdates(v, 1, 50)).rows[0].kind, "auto_reply");
  assert.equal((await list({}, v2)).total, 0);
  await assert.rejects(actOnThreads(other.id, [ann.id], "star"), /not found/);
  await actOnThreads(me.id, [ann.id, dan.id], "star");
  assert.deepEqual((await emails({ folder: "starred" })).sort(), ["ann", "dan"]);
  await actOnThreads(me.id, [ann.id], "important");
  assert.deepEqual(await emails({ folder: "important" }), ["ann"]);
  await actOnThreads(me.id, [cat.id], "archive");
  assert.deepEqual([await emails({ folder: "archived" }), await emails({ tab: "needs" }), await needsReplyCount(v)], [["cat"], ["dan"], 1]);
  await answer("cat");
  assert.ok((await emails()).includes("cat"), "a new reply brings it back");
  await actOnThreads(me.id, [cat.id], "trash");
  assert.deepEqual([await emails({ folder: "trash" }), (await emails({ folder: "all" })).includes("cat"), await needsReplyCount(v)], [["cat"], false, 1]);
  await answer("cat");
  assert.deepEqual([await emails({ folder: "trash" }), (await emails()).includes("cat")], [[], true]);
  await actOnThreads(me.id, [cat.id], "spam");
  const notes = async () => (await db.select().from(t.notifications).where(eq(t.notifications.userId, me.id))).length, before = await notes();
  await answer("cat");
  assert.deepEqual([await emails({ folder: "spam" }), (await emails()).includes("cat"), await needsReplyCount(v), await notes()], [["cat"], false, 1, before], "spam stays away and is not announced");
  await actOnThreads(me.id, [cat.id], "notspam");
  assert.ok((await emails()).includes("cat"));
  await actOnThreads(me.id, [ann.id, cat.id, dan.id], "read");
  assert.equal((await mailCounts(v)).unread, 0);
  await actOnThreads(me.id, [dan.id], "unread");
  assert.deepEqual([(await mailCounts(v)).unread, await emails({ tab: "unread" })], [1, ["dan"]]);
  console.log("  folders: ok");

  // ---- snooze ----
  await assert.rejects(snoozeThreads(me.id, [dan.id], new Date(0)), /still to come/);
  await snoozeThreads(me.id, [dan.id], new Date(Date.now() + 3_600_000));
  assert.deepEqual([await emails({ folder: "snoozed" }), (await emails()).includes("dan"), await wakeSnoozed()], [["dan"], false, 0]);
  await db.update(t.mailThreads).set({ snoozedUntil: new Date(Date.now() - 1000) }).where(eq(t.mailThreads.contactId, dan.id));
  assert.equal(await wakeSnoozed(), 1);
  assert.deepEqual([await emails({ folder: "snoozed" }), (await emails()).includes("dan")], [[], true]);
  await snoozeThreads(me.id, [dan.id], new Date(Date.now() + 3_600_000));
  await answer("dan");
  assert.deepEqual([await emails({ folder: "snoozed" }), (await emails()).includes("dan")], [[], true], "an answer wakes it");
  console.log("  snooze: ok");

  // ---- labels ----
  const top = await saveLabel(me.id, { name: " Clients ", color: "blue" }), sub = await saveLabel(me.id, { name: "Clients / Acme", color: "nope" });
  assert.deepEqual([top.name, sub.name, sub.color], ["Clients", "Clients/Acme", "gray"]);
  await assert.rejects(saveLabel(me.id, { name: "clients", color: "red" }), /already have/);
  await assert.rejects(saveLabel(me.id, { id: top.id, name: "Clients/Acme/In", color: "red" }), /inside itself/);
  await assert.rejects(labelThreads(other.id, [ann.id], top.id, true), /not found/);
  await labelThreads(me.id, [ann.id, dan.id], sub.id, true);
  await labelThreads(me.id, [dan.id], sub.id, false);
  assert.deepEqual([await emails({ labelIds: [sub.id] }), await find("label:clients")], [["ann"], ["ann"]]);
  await saveLabel(me.id, { id: top.id, name: "Kunden", color: "red" });
  assert.deepEqual((await myLabels(me.id)).map((l) => l.name), ["Kunden", "Kunden/Acme"]);
  assert.deepEqual((await list({ labelIds: [sub.id] })).rows[0].labels.map((l) => l.name), ["Kunden/Acme"]);
  await assert.rejects(deleteLabel(other.id, top.id), /not found/);
  await deleteLabel(me.id, top.id);
  assert.deepEqual(await myLabels(me.id), []);
  console.log("  labels: ok");

  // ---- search ----
  assert.deepEqual(await find('from:ann "Answer of ann"'), ["ann"]);
  assert.deepEqual(await find("has:attachment"), ["fay", "ann"]);
  assert.deepEqual(await find("subject:planned"), ["cat"]);
  assert.deepEqual((await find("hello -planned -thanks -below")).sort(), ["dan", "eve"]);
  assert.deepEqual([await find("100%"), await find("before:2020/01/01"), await find("is:nonsense")], [[], [], []]);
  assert.deepEqual((await find("is:starred")).sort(), ["ann", "dan"]);
  void eve;
  console.log("  search: ok\n\nE2E inbox: all checks passed.");
} catch (e) {
  console.error("\nE2E inbox FAILED:", e); process.exitCode = 1;
} finally {
  for (const u of [me.id, other.id]) await db.delete(t.deals).where(eq(t.deals.ownerId, u));
  await db.delete(t.suppressions).where(like(t.suppressions.value, `%${tag}%`));
  await db.delete(t.messages).where(like(t.messages.toEmail, `%${tag}%`));
  await db.delete(t.contacts).where(like(t.contacts.email, `%${tag}%`));
  await db.delete(t.mailboxes).where(like(t.mailboxes.email, `%${tag}%`));
  await db.delete(t.users).where(like(t.users.email, `%${tag}%`));
  await pool().end();
}
