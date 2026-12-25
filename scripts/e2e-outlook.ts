// Local end-to-end check of all mail of an Outlook mailbox: every folder, changes on both sides, categories, drafts.
// Microsoft is played by this script. Only runs on a local database and deletes what it made.
//   npm run e2e:outlook
import assert from "node:assert/strict";
import { loadEnv } from "../src/lib/env";
loadEnv();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("DATABASE_URL is not a local database. Nothing was run.");

type M = { id: string; folder: string; conversationId: string; subject: string; bodyPreview: string; isRead: boolean; isDraft: boolean; flag: { flagStatus: string }; importance: string; categories: string[]; from: object; toRecipients: object[]; ccRecipients: object[]; receivedDateTime: string; internetMessageId: string; hasAttachments: boolean };
const tag = "olk-" + Date.now(), box = new Map<string, M>(), log: { folder: string; id: string; gone?: boolean; part?: object }[] = [];
const names: Record<string, string> = { inbox: "F-in", sentitems: "F-sent", drafts: "F-draft", junkemail: "F-junk", deleteditems: "F-trash", archive: "F-arch", outbox: "F-out" };
const folders = [...Object.entries(names).map(([n, id]) => ({ id, displayName: n, parentFolderId: "root" })), { id: "F-cl", displayName: "Clients", parentFolderId: "F-in" }, { id: "F-acme", displayName: "Acme", parentFolderId: "F-cl" }];
const who = (address: string, name = "") => ({ emailAddress: { address, name } });
function mail(id: string, folder: string, o: Partial<M> = {}) {
  box.set(id, { id, folder, conversationId: `c-${id}`, subject: `Subject ${id}`, bodyPreview: `Preview ${id}`, isRead: false, isDraft: false, flag: { flagStatus: "notFlagged" }, importance: "normal", categories: [], from: who(`dev@${tag}.example`, "Dev Roy"), toRecipients: [who(`me@${tag}.outlook.test`)], ccRecipients: [], receivedDateTime: new Date(Date.now() - box.size * 60_000).toISOString(), internetMessageId: `<${id}@o.example>`, hasAttachments: false, ...o });
  log.push({ folder, id });
}
const shape = (m: M) => ({ ...m, folder: undefined, parentFolderId: m.folder });
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
let calls = 0, expired = "";
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input instanceof Request ? input.url : input));
  if (u.host === "login.microsoftonline.com") return json({ access_token: "x", expires_in: 3600 });
  if (u.host !== "graph.microsoft.com") throw new Error(`No internet in this test: ${u.host}`);
  calls++;
  const p = u.pathname.replace("/v1.0", ""), body = init?.body ? JSON.parse(String(init.body)) : {};
  if (p === "/me/mailFolders/delta") return json({ value: folders.map((f) => ({ ...f, totalItemCount: [...box.values()].filter((m) => m.folder === f.id).length })) });
  let x = /^\/me\/mailFolders\/([^/]+)$/.exec(p);
  if (x) return names[x[1]] ? json({ id: names[x[1]] }) : json({ error: { code: "ErrorItemNotFound", message: "not there" } }, 404);
  x = /^\/me\/mailFolders\/([^/]+)\/messages\/delta$/.exec(p);
  if (x) {
    assert.match(new Headers(init?.headers).get("Prefer") ?? "", /ImmutableId/);
    const folder = x[1], since = u.searchParams.get("since"), skip = Number(u.searchParams.get("skip") ?? 0), size = 100, here = `https://graph.microsoft.com/v1.0${p}`;
    if (since !== null && folder === expired) { expired = ""; return json({ error: { code: "SyncStateNotFound", message: "gone" } }, 410); }
    const at = Number(u.searchParams.get("at") ?? log.length);
    const all = since === null ? [...box.values()].filter((m) => m.folder === folder).map(shape) : log.slice(Number(since)).filter((l) => l.folder === folder).map((l) => (l.gone ? { id: l.id, "@removed": { reason: "deleted" } } : l.part ? { id: l.id, ...l.part } : shape(box.get(l.id)!)));
    return json({ value: all.slice(skip, skip + size), ...(skip + size < all.length ? { "@odata.nextLink": `${here}?skip=${skip + size}&at=${at}` } : { "@odata.deltaLink": `${here}?since=${at}` }) });
  }
  x = /^\/me\/messages\/([^/]+)(\/move|\/\$value)?$/.exec(p);
  const m = x && box.get(decodeURIComponent(x[1]));
  if (!m) return json({ error: { code: "ErrorItemNotFound", message: "not there" } }, 404);
  if (x![2] === "/$value") return new Response(`From: Dev Roy <dev@${tag}.example>\r\nTo: Eva <eva@${tag}.example>\r\nSubject: ${m.subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/html\r\n\r\n<p>Whole ${m.id}</p>`);
  if (x![2] === "/move") { const to = names[body.destinationId] ?? body.destinationId; log.push({ folder: m.folder, id: m.id, gone: true }, { folder: to, id: m.id }); m.folder = to; return json(shape(m), 201); }
  if (init?.method === "PATCH") { Object.assign(m, body); log.push({ folder: m.folder, id: m.id, part: body }); return json(shape(m)); }
  return json(shape(m));
}) as typeof fetch;

const { db, t, pool } = await import("../src/db");
const { encrypt } = await import("../src/lib/crypto");
const all = await import("../src/lib/webmail/box");
const { listMail, mailCounts } = await import("../src/lib/webmail/list");
const { listDrafts, openDraft, deleteDrafts } = await import("../src/lib/webmail/drafts");
const { showOriginal } = await import("../src/lib/webmail/original");
const { actOnThreads, labelTable, labelThreads, saveLabel } = await import("../src/lib/webmail/threads");
const { getSettings, saveSettings } = await import("../src/lib/settings");
const { eq, like } = await import("drizzle-orm");
type ListAsk = import("../src/lib/webmail/list").ListAsk;

const [me] = await db.insert(t.users).values({ email: `me@${tag}.test`, name: "me", passwordHash: "-", role: "admin" }).returning();
const [mb] = await db.insert(t.mailboxes).values({ ownerId: me.id, provider: "microsoft", email: `me@${tag}.outlook.test`, fromName: "Asha", secretEnc: encrypt("x"), dailyLimit: 50, timezone: "UTC", warmupEnabled: false, windowStart: "00:00", windowEnd: "23:59", sendDays: [1], minGapSec: 0, maxGapSec: 0 }).returning();
const hadSettings = await db.query.settings.findFirst({ where: eq(t.settings.key, "workspace") }), before = await getSettings();
await saveSettings({ microsoftClientId: "test", microsoftClientSecretEnc: encrypt("test") });
const v = { id: me.id, role: "member" as const }, read = async () => (await all.readFeed((await db.query.mailboxes.findFirst({ where: eq(t.mailboxes.id, mb.id) }))!, Date.now() + 30_000))!;
const list = (o: Partial<ListAsk> = {}) => listMail(v, { own: true, folder: "inbox", page: 1, size: 50, labels: [], ...o });
const subjects = async (o: Partial<ListAsk> = {}) => (await list(o)).rows.map((r) => r.subject).sort();
const row = async (s: string, folder: ListAsk["folder"] = "all") => (await list({ folder })).rows.find((r) => r.subject === s)!;

try {
  for (let i = 0; i < 230; i++) mail(`in${i}`, "F-in", i === 0 ? { flag: { flagStatus: "flagged" }, importance: "high", categories: ["Red"] } : {});
  mail("s1", "F-sent", { from: who(mb.email), toRecipients: [who(`dev@${tag}.example`, "Dev Roy")], conversationId: "c-in1", isRead: true, receivedDateTime: new Date().toISOString() });
  mail("j1", "F-junk"); mail("x1", "F-trash"); mail("ar", "F-arch"); mail("ac", "F-acme"); mail("ob", "F-out");
  mail("d1", "F-draft", { isDraft: true, isRead: true, from: who(mb.email), subject: "Half written" });
  await all.startFeed(mb, true);
  const first = await read();
  assert.ok(first.complete, "everything was read");
  const f = (await all.feedsOf(me.id))[0];
  assert.deepEqual([f.on, f.write, f.complete, f.error, f.loaded], [true, true, true, null, 236], "the outbox is no mail");
  assert.equal((await list({ tab: "primary" })).total, 230);
  assert.deepEqual([await subjects({ folder: "spam" }), await subjects({ folder: "trash" }), await subjects({ folder: "starred" }), await subjects({ folder: "sent" })], [["Subject j1"], ["Subject x1"], ["Subject in0"], ["Subject in1"]]);
  assert.deepEqual((await labelTable(me.id)).map((l) => [l.name, l.n]), [["Clients", 0], ["Clients/Acme", 1], ["Red", 1]], "folders and categories are labels");
  assert.equal((await mailCounts(v, true)).drafts, 1);
  console.log("  every folder of Outlook: ok");

  const in2 = await row("Subject in2", "inbox");
  await actOnThreads(me.id, [in2.id], "star"); await actOnThreads(me.id, [in2.id], "read"); await actOnThreads(me.id, [in2.id], "archive"); await all.pushMine(me.id);
  assert.deepEqual([box.get("in2")!.folder, box.get("in2")!.isRead, box.get("in2")!.flag.flagStatus], ["F-arch", true, "flagged"]);
  await actOnThreads(me.id, [in2.id], "trash"); await all.pushMine(me.id);
  assert.equal(box.get("in2")!.folder, "F-trash");
  await actOnThreads(me.id, [in2.id], "restore"); await all.pushMine(me.id);
  assert.equal(box.get("in2")!.folder, "F-in");
  const spam = await row("Subject in3", "inbox");
  await actOnThreads(me.id, [spam.id], "spam"); await all.pushMine(me.id);
  assert.equal(box.get("in3")!.folder, "F-junk");
  const acme = (await labelTable(me.id)).find((l) => l.name === "Clients/Acme")!, in4 = await row("Subject in4", "inbox");
  await labelThreads(me.id, [in4.id], acme.id, true); await all.pushMine(me.id);
  assert.equal(box.get("in4")!.folder, "F-acme", "a folder label moves it there");
  const vip = await saveLabel(me.id, { name: "VIP", color: "red" }), in5 = await row("Subject in5", "inbox");
  await labelThreads(me.id, [in5.id], vip.id, true); await all.pushMine(me.id);
  assert.deepEqual(box.get("in5")!.categories, ["VIP"]);
  assert.ok((await read()).complete);
  assert.deepEqual([(await row("Subject in4")).labels.map((l) => l.name), (await row("Subject in5")).labels.map((l) => l.name), await subjects({ folder: "trash" })], [["Clients/Acme"], ["VIP"], ["Subject x1"]], "Outlook's own report changes nothing");
  console.log("  what is done here is done in Outlook: ok");

  mail("new", "F-in", { receivedDateTime: new Date().toISOString() });
  Object.assign(box.get("in6")!, { isRead: true }); log.push({ folder: "F-in", id: "in6", part: { isRead: true } });
  box.delete("in7"); log.push({ folder: "F-in", id: "in7", gone: true });
  box.get("in8")!.folder = "F-trash"; log.push({ folder: "F-in", id: "in8", gone: true }, { folder: "F-trash", id: "in8" });
  calls = 0;
  await read();
  assert.ok(calls < 20, `only what changed is read (${calls} calls)`);
  assert.equal((await list({ tab: "primary" })).rows[0].subject, "Subject new");
  assert.deepEqual([(await row("Subject in6")).unread, await row("Subject in7"), await subjects({ folder: "trash" })], [0, undefined, ["Subject in8", "Subject x1"]]);
  expired = "F-in";
  const n = (await list({ tab: "primary" })).total;
  await read(); await read();
  assert.equal((await list({ tab: "primary" })).total, n, "a lost position reads the folder again");
  console.log("  new, read, moved and deleted in Outlook: ok");

  const open = (await all.openBox(me.id, (await row("Subject new")).id))!;
  assert.match((await showOriginal(me.id, open.mails[0].id)).html, /Whole new/);
  const [dr] = (await listDrafts(me.id, false, "", 1, 50)).rows, d = (await openDraft(me.id, dr.id))!;
  assert.ok(dr.mailbox === mb.email && /Whole d1/.test(d.html) && d.to.includes("eva@"));
  await deleteDrafts(me.id, [dr.id]); await all.pushMine(me.id);
  assert.equal(box.get("d1")!.folder, "F-trash");
  console.log("  opening, drafts: ok\n\nE2E Outlook: all checks passed.");
} catch (e) {
  console.error("\nE2E Outlook FAILED:", e); process.exitCode = 1;
} finally {
  if (hadSettings) await saveSettings(before); else await db.delete(t.settings).where(eq(t.settings.key, "workspace"));
  await db.delete(t.mailboxes).where(like(t.mailboxes.email, `%${tag}%`));
  await db.delete(t.users).where(like(t.users.email, `%${tag}%`));
  await pool().end();
}
