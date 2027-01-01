// Self-test of the logic that is hard to click through: template rendering, schedule windows,
// reply / auto-reply / bounce classification and what they do to campaigns.
//   npm run selftest
// Uses the database from .env: creates its own test rows (domain *.selftest.invalid) and deletes them afterwards.
import assert from "node:assert/strict";
import { loadEnv } from "../src/lib/env";
loadEnv();

const { render, variableValues } = await import("../src/lib/template");
const { inWindow, nextWindowStart } = await import("../src/lib/schedule");
const { looksLikeAutoReply, looksLikeBounce, looksLikeUnsubscribe, parseBounce } = await import("../src/lib/inbound");
const { isPublicBase } = await import("../src/lib/tracking");
const { domainAcceptsMail } = await import("../src/lib/email-check");
const { contentTips } = await import("../src/lib/content-check");
const { buildMaps, processInbound } = await import("../src/lib/engine/sync");
const { isSuppressed } = await import("../src/lib/suppression");
const { db, t, pool } = await import("../src/db");
const { and, eq, inArray, like, notInArray } = await import("drizzle-orm");
type InboundMail = import("../src/lib/mail/types").InboundMail;

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try { await fn(); passed++; console.log("  ok  ", name); }
  catch (e) { console.error("  FAIL", name, "\n      ", (e as Error).message); process.exitCode = 1; }
};

console.log("Templates");
const vals = variableValues({ email: "jo@site.com", firstName: "Jo", custom: { "Pages scanned": "6" } }, { name: "Aman Kumar", email: "a@me.com" });
await check("variables, fallbacks and custom fields", () => {
  const r = render("Hi {{first_name}}, {{company|your site}} ({{pages_scanned}}) - {{sender_first_name}}", vals, { html: false, seed: "x" });
  assert.equal(r.text, "Hi Jo, your site (6) - Aman");
  assert.deepEqual(r.missing, []);
});
await check("missing variable without fallback is reported", () => {
  assert.deepEqual(render("Hi {{last_name}}", vals, { html: false, seed: "x" }).missing, ["last_name"]);
});
await check("spintax is deterministic per seed and picks a real option", () => {
  const a = render("{Hi|Hello|Hey} there", vals, { html: false, seed: "s1" }).text;
  assert.equal(a, render("{Hi|Hello|Hey} there", vals, { html: false, seed: "s1" }).text);
  assert.ok(["Hi there", "Hello there", "Hey there"].includes(a));
});
await check("HTML values are escaped", () => {
  const r = render("<p>{{first_name}}</p>", variableValues({ email: "x@y.com", firstName: "<b>x</b>" }, {}), { html: true, seed: "x" });
  assert.equal(r.text, "<p>&lt;b&gt;x&lt;/b&gt;</p>");
});

console.log("Schedule");
const mbRules = { windowStart: "09:00", windowEnd: "18:00", sendDays: [1, 2, 3, 4, 5], timezone: "Asia/Kolkata",
  dailyLimit: 30, warmupEnabled: false, warmupStart: 5, warmupIncrement: 2, warmupStartedAt: null };
await check("inside / outside the sending window (Asia/Kolkata)", () => {
  assert.equal(inWindow(mbRules, new Date("2026-12-14T05:00:00Z")), true);   // Mon 10:30 IST
  assert.equal(inWindow(mbRules, new Date("2026-12-14T13:00:00Z")), false);  // Mon 18:30 IST
  assert.equal(inWindow(mbRules, new Date("2026-12-13T05:00:00Z")), false);  // Sun
});
await check("next window after Friday evening is Monday 09:00", () => {
  const next = nextWindowStart(mbRules, new Date("2026-12-18T13:00:00Z")); // Fri 18:30 IST
  assert.equal(next?.toISOString(), "2026-12-21T03:30:00.000Z");
});

console.log("Classifier");
const base = (p: Partial<InboundMail>): InboundMail => ({
  providerId: "x", fromEmail: "a@b.com", fromName: "", subject: "", snippet: "", receivedAt: new Date(), inReplyTo: [], headers: {}, bodyText: "", ...p,
});
await check("auto-reply by header and by subject; normal reply is not", () => {
  assert.equal(looksLikeAutoReply(base({ headers: { "auto-submitted": "auto-replied" } })), true);
  assert.equal(looksLikeAutoReply(base({ subject: "Out of Office: back Monday" })), true);
  assert.equal(looksLikeAutoReply(base({ subject: "Re: Guest post idea" })), false);
});
await check("DSN hard vs soft bounce", () => {
  const hard = base({ fromEmail: "mailer-daemon@googlemail.com", bodyText: "Final-Recipient: rfc822; x@y.com\nStatus: 5.1.1\n" });
  assert.equal(looksLikeBounce(hard), true);
  assert.equal(parseBounce(hard).hard, true);
  assert.deepEqual(parseBounce(hard).recipients, ["x@y.com"]);
  assert.equal(parseBounce(base({ fromEmail: "postmaster@x.com", bodyText: "Status: 4.2.2 mailbox full" })).hard, false);
});

await check("stop requests are recognised; normal replies are not", () => {
  assert.equal(looksLikeUnsubscribe(base({ subject: "unsubscribe" })), true);
  assert.equal(looksLikeUnsubscribe(base({ subject: "Re: Guest post idea", snippet: "Please remove me from your list. On Mon, X wrote:" })), true);
  assert.equal(looksLikeUnsubscribe(base({ subject: "Re: Guest post idea", snippet: "Sure, our price is $80. Do not hesitate to ask." })), false);
  assert.equal(looksLikeUnsubscribe(base({ subject: "Re: Guest post idea", snippet: "Not interested in removing links, but happy to talk" })), false);
});

console.log("No-domain mode and pre-send checks");
await check("public vs private app address", () => {
  assert.equal(isPublicBase("http://localhost:3000"), false);
  assert.equal(isPublicBase("http://192.168.1.5:3000"), false);
  assert.equal(isPublicBase("https://pitchgix.test"), false);
  assert.equal(isPublicBase("https://pitchgix.vercel.app"), true);
  assert.equal(isPublicBase("https://track.example-agency.com"), true);
});
await check("mail server check (live DNS): gmail.com yes, .invalid no", async () => {
  assert.equal(await domainAcceptsMail("gmail.com"), "yes");
  assert.equal(await domainAcceptsMail("no-such-domain.invalid"), "no");
});
await check("inbox tips flag shorteners, images and impersonal text", () => {
  const t1 = contentTips("FREE OFFER!!", '<p>Hi</p><img src="x.png"><a href="https://bit.ly/x">x</a>');
  assert.ok(t1.some((x) => /shorteners/.test(x.text)) && t1.some((x) => /image/.test(x.text)) && t1.some((x) => /personal/.test(x.text)) && t1.some((x) => /capitals/.test(x.text)));
  assert.deepEqual(contentTips("Guest post for {{domain}}", '<p>Hi {{first_name|there}}, I read <a href="https://a.com/post">https://a.com/post</a> today.</p>'), []);
});

console.log("Prices and reply text");
await check("prices are found only when a currency is written", async () => {
  const { findPrice } = await import("../src/lib/price");
  assert.deepEqual(findPrice("Our price is $80 per post"), { amount: 80, currency: "USD", text: "$80" });
  assert.equal(findPrice("It costs 150 USD, dofollow")?.amount, 150);
  assert.equal(findPrice("₹5,000 including GST")?.currency, "INR");
  assert.equal(findPrice("Rs. 4000 only")?.amount, 4000);
  assert.equal(findPrice("€ 99.50 per article")?.amount, 99.5);
  assert.equal(findPrice("we charge 120 dollars")?.currency, "USD");
  assert.equal(findPrice("I have 25 sites and 3 slots"), null);
});
await check("the quoted earlier email is removed from a reply", async () => {
  const { stripQuoted } = await import("../src/lib/price");
  assert.equal(stripQuoted("Yes, $50.\n\nOn Mon, 7 Dec 2026 at 10:00, Sam <s@x.com> wrote:\n> Hi there\n> pitch"), "Yes, $50.");
  assert.equal(stripQuoted("Sounds good\n\n-----Original Message-----\nFrom: me"), "Sounds good");
  assert.equal(stripQuoted("Line one\n> quoted\nLine two"), "Line one\nLine two");
});

console.log("Replies, auto-replies and bounces (database)");
{
  const { totpAt, verifyTotp, base32Encode, base32Decode, newRecoveryCodes, normalizeRecovery } = await import("../src/lib/totp");
  const { safeNext } = await import("../src/lib/safe-next");
  await check("TOTP matches the RFC 6238 test vector and refuses replays", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    assert.equal(base32Decode(secret).toString(), "12345678901234567890");
    assert.equal(totpAt(secret, 1), "287082");               // T = 59 s
    assert.equal(totpAt(secret, 37037036), "081804");        // T = 1111111109 s
    const now = 1111111109_000;
    assert.equal(verifyTotp(secret, "081804", null, now), 37037036);
    assert.equal(verifyTotp(secret, "081 804", null, now), 37037036);
    assert.equal(verifyTotp(secret, "081804", 37037036, now), null, "same code twice");
    assert.equal(verifyTotp(secret, "000000", null, now), null);
    assert.equal(verifyTotp(secret, totpAt(secret, 37037037), null, now), 37037037, "next step allowed (clock drift)");
    assert.equal(verifyTotp(secret, totpAt(secret, 37037039), null, now), null, "far future refused");
  });
  await check("recovery codes are unique and normalise", () => {
    const c = newRecoveryCodes();
    assert.equal(new Set(c).size, 10);
    assert.match(c[0], /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    assert.equal(normalizeRecovery(" " + c[0].toUpperCase().replace(/-/g, " ") + " "), c[0].replace(/-/g, ""));
  });
  await check("sign-in redirect stays on this site", () => {
    for (const ok of ["/", "/inbox", "/deals?x=1"]) assert.equal(safeNext(ok), ok);
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/\\/evil.com", "javascript:alert(1)", "/ok\\..", "/a b", ""]) assert.equal(safeNext(bad), "/", bad);
  });
}

const D = "selftest.invalid";
// two throw-away users: every row below belongs to `owner`; `rival` must never see or reach it
await db.delete(t.users).where(like(t.users.email, `%@${D}`));
const [owner, rival] = await db.insert(t.users).values([
  { email: `owner@${D}`, name: "Selftest Owner", passwordHash: "-", role: "member" as const },
  { email: `rival@${D}`, name: "Selftest Rival", passwordHash: "-", role: "member" as const },
]).returning();
// a throw-away mailbox row (never used to send) so this part runs on an empty database too
const [mb] = await db.insert(t.mailboxes).values({ provider: "smtp", email: `selftest@${D}`, timezone: "UTC", status: "paused", ownerId: owner.id }).returning();
{
  const cleanup = async () => {
    await db.delete(t.deals).where(like(t.deals.website, `%${D}`));
    await db.delete(t.campaigns).where(like(t.campaigns.name, "selftest %"));
    await db.delete(t.contacts).where(like(t.contacts.email, `%${D}`));
    await db.delete(t.suppressions).where(like(t.suppressions.value, `%${D}`));
  };
  const dropMailbox = () => db.delete(t.mailboxes).where(eq(t.mailboxes.id, mb.id));
  await cleanup();
  try {
    const settings = { trackOpens: true, trackClicks: true, includeUnsubscribe: true, stopOnReply: true, stopDomainOnReply: true, stopOnAutoReply: false, skipIfInOtherCampaign: true };
    const [camp] = await db.insert(t.campaigns).values({ name: "selftest campaign", status: "active", mailboxIds: [mb.id], settings, ownerId: owner.id }).returning();
    const [other] = await db.insert(t.campaigns).values({ name: "selftest other", status: "active", mailboxIds: [mb.id], settings, ownerId: owner.id }).returning();
    await db.insert(t.campaignSteps).values([0, 1].map((p) => ({ campaignId: camp.id, position: p, delayMinutes: p * 1440, subject: p ? "" : "Hi", bodyHtml: "<p>x</p>" })));
    const cs = await db.insert(t.contacts).values(["ann", "ben", "cat"].map((n) => ({ email: `${n}@${n === "cat" ? "c." : ""}${D}`, domain: n === "cat" ? `c.${D}` : D, createdBy: owner.id }))).returning();
    const [ann, ben, cat] = cs;
    const enr = await db.insert(t.enrollments).values(cs.map((c) => ({ campaignId: camp.id, contactId: c.id, mailboxId: mb.id, nextStep: 1, nextSendAt: new Date(Date.now() + 86400_000) }))).returning();
    const [annOther] = await db.insert(t.enrollments).values({ campaignId: other.id, contactId: ann.id, nextSendAt: new Date(Date.now() + 86400_000) }).returning();
    const msg = async (c: typeof ann, e: typeof enr[number]) => (await db.insert(t.messages).values({
      campaignId: camp.id, enrollmentId: e.id, stepPosition: 0, contactId: c.id, mailboxId: mb.id, toEmail: c.email,
      subject: "Hi", bodyHtml: "<p>x</p>", status: "sent", messageIdHeader: `<${e.id}@${D}>`,
    }).returning())[0];
    const annMsg = await msg(ann, enr[0]);
    await msg(ben, enr[1]);
    const catMsg = await msg(cat, enr[2]);
    const statusOf = async (id: string) => (await db.query.enrollments.findFirst({ where: eq(t.enrollments.id, id) }))!.status;
    const maps = await buildMaps(mb);

    await check("unrelated mail is ignored", async () => {
      assert.equal(await processInbound(mb, base({ providerId: "st-0", fromEmail: "stranger@nowhere.invalid", subject: "Hello" }), maps), false);
    });
    await check("auto-reply is recorded but does not stop the sequence (stopOnAutoReply off)", async () => {
      assert.equal(await processInbound(mb, base({ providerId: "st-1", fromEmail: cat.email, subject: "Automatic reply: away", headers: { "auto-submitted": "auto-replied" }, inReplyTo: [catMsg.messageIdHeader!] }), maps), true);
      assert.equal(await statusOf(enr[2].id), "active");
    });
    await check("reply stops the contact, their other campaign, and the same domain", async () => {
      assert.equal(await processInbound(mb, base({ providerId: "st-2", fromEmail: ann.email, subject: "Re: Hi", snippet: "Sure, price is $50", inReplyTo: [annMsg.messageIdHeader!] }), maps), true);
      assert.equal(await statusOf(enr[0].id), "replied");
      assert.equal(await statusOf(annOther.id), "stopped");
      assert.equal(await statusOf(enr[1].id), "stopped");          // ben@ same domain
      assert.equal(await statusOf(enr[2].id), "active");           // cat@ other domain
      assert.ok((await db.query.messages.findFirst({ where: eq(t.messages.id, annMsg.id) }))!.repliedAt);
    });
    await check("a reply opens a deal and its price becomes the quoted price", async () => {
      const d = await db.query.deals.findFirst({ where: eq(t.deals.contactId, ann.id) });
      assert.ok(d, "deal created");
      assert.equal(d!.stage, "price_received");
      assert.equal(Number(d!.quotedPrice), 50);
      assert.equal(d!.currency, "USD");
      assert.equal(d!.campaignId, camp.id);
      const acts = await db.select().from(t.dealActivity).where(eq(t.dealActivity.dealId, d!.id));
      assert.ok(acts.some((a) => a.kind === "created") && acts.some((a) => a.kind === "price"));
      const inb = await db.query.inboundMessages.findFirst({ where: eq(t.inboundMessages.providerId, "st-2") });
      assert.equal(inb!.priceMentioned, "$50");
    });
    await check("the same reply processed twice counts once", async () => {
      assert.equal(await processInbound(mb, base({ providerId: "st-2", fromEmail: ann.email, inReplyTo: [annMsg.messageIdHeader!] }), maps), false);
    });
    await check("a reply asking to stop unsubscribes the contact", async () => {
      const [dan] = await db.insert(t.contacts).values({ email: `dan@d.${D}`, domain: `d.${D}`, createdBy: owner.id }).returning();
      const [e] = await db.insert(t.enrollments).values({ campaignId: camp.id, contactId: dan.id, mailboxId: mb.id, nextStep: 1, nextSendAt: new Date(Date.now() + 86400_000) }).returning();
      const dm = await msg(dan, e);
      const fresh = await buildMaps(mb);
      assert.equal(await processInbound(mb, base({ providerId: "st-4", fromEmail: dan.email, subject: "Re: Hi", snippet: "Please remove me from your mailing list", inReplyTo: [dm.messageIdHeader!] }), fresh), true);
      assert.equal(await statusOf(e.id), "unsubscribed");
      assert.equal((await db.query.contacts.findFirst({ where: eq(t.contacts.id, dan.id) }))!.status, "unsubscribed");
      assert.ok(await isSuppressed(dan.email));
    });
    await check("hard bounce marks the contact bounced, suppresses it and stops the sequence", async () => {
      const dsn = base({ providerId: "st-3", fromEmail: "mailer-daemon@mx.invalid", subject: "Undelivered Mail Returned to Sender",
        headers: { "content-type": "multipart/report; report-type=delivery-status" },
        bodyText: `Final-Recipient: rfc822; ${cat.email}\nAction: failed\nStatus: 5.1.1\n\nMessage-ID: ${catMsg.messageIdHeader}\n` });
      assert.equal(await processInbound(mb, dsn, maps), true);
      assert.equal(await statusOf(enr[2].id), "bounced");
      assert.equal((await db.query.contacts.findFirst({ where: eq(t.contacts.id, cat.id) }))!.status, "bounced");
      assert.ok(await isSuppressed(cat.email));
    });
    await db.delete(t.inboundMessages).where(inArray(t.inboundMessages.providerId, ["st-1", "st-2", "st-3", "st-4"]));

    await check("each user's data is private; an admin sees everyone's", async () => {
      const scope = await import("../src/lib/scope");
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      // the same email can be a contact of two users
      const [rivalAnn] = await db.insert(t.contacts).values({ email: `ANN@${D}`, domain: D, createdBy: rival.id }).returning();
      assert.ok(await scope.canSeeContact(m, ann.id));
      assert.equal(await scope.canSeeContact(r, ann.id), false, "rival cannot open the owner's contact");
      assert.equal(await scope.canSeeContact(m, rivalAnn.id), false, "owner cannot open the rival's contact");
      assert.ok(await scope.canSeeContact(admin, ann.id), "admin sees it");
      assert.equal(await scope.canSeeCampaign(r, camp.id), false);
      assert.equal(await scope.canSeeMailbox(r, mb.id), false);
      assert.equal(await scope.canSeeContact(r, "not-a-uuid"), false);
      assert.deepEqual(await scope.ownedIds(r, "contacts", [ann.id, ben.id, rivalAnn.id]), [rivalAnn.id], "bulk ids keep only the rival's");
      const listed = await db.select({ id: t.contacts.id }).from(t.contacts).where(and(like(t.contacts.email, `%${D}`), scope.owned(r, scope.ownerOf.contacts)));
      assert.deepEqual(listed.map((x) => x.id), [rivalAnn.id], "a contact list shows only the rival's own");
      // a rival's campaign message sent from the owner's mailbox is never matched to the owner's inbox
      const [rc] = await db.insert(t.campaigns).values({ name: "selftest rival", status: "active", mailboxIds: [mb.id], settings, ownerId: rival.id }).returning();
      const [rm] = await db.insert(t.messages).values({ campaignId: rc.id, contactId: rivalAnn.id, mailboxId: mb.id, toEmail: rivalAnn.email, subject: "x", bodyHtml: "x", messageIdHeader: `<rival-${D}>`, status: "sent" }).returning();
      const maps = await buildMaps(mb);
      assert.equal(maps.byMsgId.get(rm.messageIdHeader!.toLowerCase()), undefined, "the rival's message is not matched in the owner's mailbox");
    });

    await check("businesses: scans join their business by Google ID, and only for its owner", async () => {
      const { listBusinesses, loadBusiness } = await import("../src/lib/gmb/businesses");
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      // the owner saved the listing by Place ID; the scans know it only by the CID inside that ID
      const [biz] = await db.insert(t.gmbClients).values({ name: "Selftest Cafe", placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", createdBy: owner.id }).returning();
      const business = { name: "Selftest Cafe", placeId: "", cid: "10281119596374313554", address: "1 Test Road, Testville, India", category: "Cafe", website: "", mapsUrl: "", rating: 4.5, reviews: 10, lat: 1, lng: 1, country: "IN" };
      const config = { business, lat: 1, lng: 1, unit: "km" as const, shape: "square" as const, size: 3, spacingM: 1000, polygon: [], points: Array.from({ length: 4 }, () => ({ lat: 1, lng: 1 })), skipped: [], keywords: ["cafe"] };
      const scans = await db.insert(t.gridScans).values([
        { config, status: "done" as const, createdBy: owner.id, finishedAt: new Date() },
        { config, status: "done" as const, createdBy: rival.id, finishedAt: new Date() },
      ]).returning();
      // owner: top 3 at 2 of 4 points; rival: everywhere
      const point = (rank: number | null) => ({ s: 1 as const, list: [], rank });
      await db.insert(t.gridResults).values([
        { scanId: scans[0].id, position: 0, keyword: "cafe", data: { biz: [], points: [point(1), point(3), point(8), point(null)] }, done: 4, avgRank: 8.3 },
        { scanId: scans[1].id, position: 0, keyword: "cafe", data: { biz: [], points: [point(1), point(1), point(1), point(1)] }, done: 4, avgRank: 1 },
      ]);
      const mine = await listBusinesses(m);
      const card = mine.businesses.find((b) => b.id === biz.id);
      assert.ok(card, "the owner sees the business");
      assert.equal(card.scans, 1, "only the owner's own scan is joined");
      assert.equal(card.map?.score, 25, "top 3 at 2 of 4 points = 25 of 50");
      assert.equal(mine.found.length, 0, "the owner's scan is not listed as a new business");
      const theirs = await listBusinesses(r);
      assert.equal(theirs.businesses.some((b) => b.id === biz.id), false, "the rival does not see the owner's business");
      assert.deepEqual(theirs.found.map((f) => f.scanId), [scans[1].id], "the rival's own scan is offered to add");
      assert.equal(await loadBusiness(r, biz.id), null, "the rival cannot open it by id");
      const all = await listBusinesses(admin);
      assert.equal(all.businesses.find((b) => b.id === biz.id)?.scans, 1, "an admin sees it, still with only its owner's scans");
      const one = await loadBusiness(m, biz.id);
      assert.equal(one?.scans.length, 1);
      assert.equal(one?.map.score, 25);
    });

    await check("birdeye view: rows, workspaces, filters and alerts stay with their owner", async () => {
      const { listBirdRows, listAlerts, saveFilters, savedFilters } = await import("../src/lib/gmb/birdeye/list");
      const w = await import("../src/lib/gmb/birdeye/workspaces");
      const { TOOLS } = await import("../src/lib/tools");
      const tools = TOOLS.map((x) => x.key);
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      const [a] = await db.insert(t.gmbClients).values({ name: "Birdeye mine", createdBy: owner.id }).returning();
      const [b] = await db.insert(t.gmbClients).values({ name: "Birdeye theirs", createdBy: rival.id }).returning();
      const ids = async (v: typeof m | typeof admin) => (await listBirdRows(v, tools, 30)).rows.map((x) => x.id);
      assert.deepEqual([(await ids(m)).includes(a.id), (await ids(m)).includes(b.id)], [true, false]);
      assert.deepEqual([(await ids(r)).includes(a.id), (await ids(admin)).includes(a.id)], [false, true]);
      const [au] = await db.insert(t.gmbAudits).values({ clientId: a.id, status: "done", profile: {} as never, score: 60, createdBy: owner.id }).returning();
      await db.insert(t.gmbIssues).values({ auditId: au.id, checkKey: "x" });
      assert.deepEqual((await listBirdRows(m, tools, 30)).rows.find((x) => x.id === a.id)?.todo.map((x) => x.href), [`/gmb/audit/report/${au.id}`], "open fixes lead to the audit's report");
      await w.addWorkspace(m, "Selftest  group");
      await assert.rejects(w.addWorkspace(m, "selftest group"), /already a workspace/);
      await w.addWorkspace(r, "Selftest group"); // the same name is fine for another user
      const [mine] = (await w.loadWorkspaces(m, null, "")).list, [theirs] = (await w.loadWorkspaces(r, null, "")).list;
      assert.equal(mine.name, "Selftest group");
      await w.moveBusiness(m, a.id, mine.id);
      await assert.rejects(w.moveBusiness(r, a.id, theirs.id), /no longer exists/, "a rival cannot move the owner's business");
      await assert.rejects(w.moveBusiness(m, a.id, theirs.id), /no longer exists/, "not into a rival's workspace");
      await assert.rejects(w.moveBusiness(admin, a.id, theirs.id), /belongs to/, "an admin keeps it with its owner");
      await assert.rejects(w.renameWorkspace(r, mine.id, "Taken over"), /no longer exists/);
      await assert.rejects(w.deleteWorkspace(r, mine.id), /no longer exists/);
      const ws = await w.loadWorkspaces(m, null, mine.id);
      assert.deepEqual([ws.picked, w.inWorkspace([{ id: a.id }, { id: b.id }], ws).map((x) => x.id)], [mine.id, [a.id]]);
      assert.equal((await w.loadWorkspaces(r, null, mine.id)).picked, "", "a rival's address cannot pick it");
      await w.deleteWorkspace(m, mine.id);
      assert.ok((await ids(m)).includes(a.id), "the business outlives its workspace");
      await saveFilters(owner.id, [{ id: "f1", name: "Low", match: "all", rules: [{ measure: "rating", op: "below", value: "4" }] }]);
      await assert.rejects(saveFilters(owner.id, [{ id: "f1", name: "Low", match: "all", rules: [{ measure: "x", op: "below", value: "4" }] }]), /not complete/);
      assert.deepEqual([(await savedFilters(owner.id)).length, (await savedFilters(rival.id)).length], [1, 0]);
      await db.insert(t.gbpAlerts).values({ clientId: a.id, kind: "drop", title: "Calls fell" });
      const seen = async (v: typeof m | typeof admin) => (await listAlerts(v, 30)).history.some((x) => x.clientId === a.id);
      assert.deepEqual([await seen(m), await seen(r), await seen(admin)], [true, false, true]);
    });

    await check("users: only admins list users and open their data; an admin starts with their own", async () => {
      const { ownersFor, viewAs } = await import("../src/lib/owners");
      const list = await import("../src/lib/users/list"), data = await import("../src/lib/users/data"), { refreshUserStats } = await import("../src/lib/users/stats");
      const member = { ...rival, role: "member" as const, name: "Rival" }, admin = { ...rival, role: "admin" as const, name: "Rival" };
      // whose data
      assert.equal(await ownersFor(member, owner.id), null, "a member's address changes nothing");
      assert.deepEqual(viewAs(member, null), { id: rival.id, role: "member" });
      const start = await ownersFor(admin, undefined), all = await ownersFor(admin, "all"), one = await ownersFor(admin, owner.id), odd = await ownersFor(admin, "no-such-user");
      assert.deepEqual([start, all, one, odd].map((o) => viewAs(admin, o)), [{ id: rival.id, role: "member" }, { id: rival.id, role: "admin" }, { id: owner.id, role: "member" }, { id: rival.id, role: "member" }]);
      // the users themselves
      const f = { q: owner.email, sort: "name" as const, dir: "asc" as const, page: 1 };
      await assert.rejects(list.listUsers(member, f), /Only an admin/);
      await assert.rejects(list.findUsers(member, ""), /Only an admin/);
      await assert.rejects(list.loadUser(member, owner.id), /Only an admin/);
      await assert.rejects(data.dataCounts(member, owner.id), /Only an admin/);
      await assert.rejects(data.dataRows(member, owner.id, "contacts", {}), /Only an admin/);
      await refreshUserStats([owner.id]);
      const found = await list.listUsers(admin, f), counts = await data.dataCounts(admin, owner.id);
      assert.deepEqual([found.total, found.rows[0].id, found.rows[0].businesses], [1, owner.id, counts.businesses]);
      assert.deepEqual((await list.findUsers(admin, owner.email)).people.map((x) => x.id), [owner.id]);
      // every kind of data reads, searches and turns the page, and its count is what the list holds
      for (const { key } of data.DATA_KINDS) {
        const { rows, next } = await data.dataRows(admin, owner.id, key, {});
        assert.equal(rows.length, Math.min(counts[key], data.DATA_PAGE), `${key}: as many rows as counted`);
        await data.dataRows(admin, owner.id, key, { q: "no such words", after: next ?? undefined });
      }
      assert.ok(counts.contacts > 0 && counts.scans > 0, "the test data shows");
      assert.equal((await data.dataRows(admin, rival.id, "businesses", {})).rows.some((x) => x.name === "Selftest Cafe"), false, "each user has only their own");
    });

    await check("business profiles: Google connections and invite links stay with their owner", async () => {
      const { listConnections, loadConnection, inviteLink, readInvite } = await import("../src/lib/gmb/gbp");
      const { encrypt } = await import("../src/lib/crypto");
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      const [c] = await db.insert(t.gbpConnections).values({ ownerId: owner.id, googleEmail: `gbp@${D}`, refreshEnc: encrypt("selftest-not-a-token") }).returning();
      assert.deepEqual((await listConnections(m)).map((x) => x.id), [c.id], "the owner sees their connection");
      assert.equal((await listConnections(r)).some((x) => x.id === c.id), false, "the rival does not see it");
      assert.equal(await loadConnection(r, c.id), null, "the rival cannot open it by id");
      assert.ok((await listConnections(admin)).some((x) => x.id === c.id), "an admin sees it");
      const first = await inviteLink(owner.id);
      const token = first.url.split("/r/connect/")[1];
      assert.equal((await readInvite(token))?.ownerId, owner.id, "the invite link names its owner");
      assert.equal(await readInvite(token.slice(0, -2) + "xx"), null, "a changed link is refused");
      await inviteLink(owner.id, true);
      assert.equal(await readInvite(token), null, "a new link ends the old one");
    });

    await check("reviews: private to the business's owner; edits and deletions are kept; links are signed", async () => {
      const s = await import("../src/lib/gmb/reviews/store");
      const w = await import("../src/lib/gmb/reviews/work");
      const { postImagePath, readPostImage } = await import("../src/lib/gmb/reviews/image-link");
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      const [biz] = await db.insert(t.gmbClients).values({ name: "Selftest Reviews", createdBy: owner.id }).returning();
      const at = new Date(Date.now() - 3 * 86_400_000);
      const row = (key: string, stars: number, comment: string, reply = "") => ({ key, reviewer: "Asha Verma", photo: "", stars, comment, at, exact: true, updatedAt: at, reply, replyAt: reply ? at : null, replyState: reply ? "live" as const : "" as const, replyReason: "", replyUrl: "" });
      await s.ensureInbox(biz.id, "google");
      assert.deepEqual(await s.saveReviews(biz.id, "google", [row("a", 5, "Great"), row("b", 1, "Bad"), row("c", 4, "Fine", "Thanks")], true), { added: 3, edited: 0, deleted: 0, replied: 0, changed: 0 });
      const all = { show: "all" as const, page: 1 };
      const mine = await s.listReviewItems(m, { ...all, business: biz.id });
      assert.equal(mine.total, 3);
      assert.equal((await s.listReviewItems(r, { ...all, business: biz.id })).total, 0, "the rival sees none of them");
      assert.equal((await s.listReviewItems(admin, { ...all, business: biz.id })).total, 3, "an admin does");
      assert.equal(await s.loadReview(r, mine.items[0].review.id), null, "the rival cannot open one by id");
      assert.equal(await s.loadClient(r, biz.id), null);
      const again = await s.saveReviews(biz.id, "google", [row("a", 2, "Not so great"), row("b", 1, "Bad", "Sorry")], false);
      assert.deepEqual([again.added, again.edited, again.deleted, again.replied], [0, 1, 0, 1], "a partial read deletes nothing");
      assert.equal((await s.saveReviews(biz.id, "google", [row("a", 2, "Not so great"), row("b", 1, "Bad", "Sorry")], true)).deleted, 1);
      const [gone] = (await s.listReviewItems(m, { show: "deleted", business: biz.id, page: 1 })).items;
      assert.equal(gone.review.comment, "Fine", "the deleted review's copy is kept");
      const [edited] = (await s.listReviewItems(m, { show: "edited", business: biz.id, page: 1 })).items;
      assert.deepEqual([edited.review.history[0].stars, edited.review.history[0].comment], [5, "Great"]);
      const full = (await s.loadReview(m, edited.review.id))!.review;
      await w.keepDraft(full, "Thank you.", "test");
      assert.equal((await s.waitingDrafts(m, biz.id)).length, 1);
      assert.equal((await s.waitingDrafts(r)).length, 0, "the rival sees no waiting reply");
      const [d] = await s.waitingDrafts(m, biz.id);
      const token = w.approvalLink(d.id, 0).split("/r/review-reply/")[1];
      assert.equal((await w.readApproval(token))?.draft.id, d.id);
      assert.equal(await w.readApproval(token.slice(0, -2) + "xx"), null, "a changed link is refused");
      assert.equal(await w.readApproval(w.approvalLink(d.id, 0, Date.now() - 1000).split("/r/review-reply/")[1]), null, "an old link is refused");
      const image = { stars: 5, quote: "बहुत बढ़िया", name: "Asha", business: "Selftest" };
      const pic = postImagePath(image).split("/r/post-image/")[1];
      assert.deepEqual(readPostImage(pic), image);
      assert.equal(readPostImage(pic.replace(/^./, "x")), null);
    });

    await check("get reviews: private to the business's owner; nobody twice; stops and likely reviews are found", async () => {
      const a = await import("../src/lib/gmb/asks/store");
      const w = await import("../src/lib/gmb/asks/work");
      const { readAskPage } = await import("../src/lib/gmb/asks/page");
      const { ensureInbox, loadClient, saveReviews } = await import("../src/lib/gmb/reviews/store");
      const { suppress } = await import("../src/lib/suppression");
      const m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      const [biz] = await db.insert(t.gmbClients).values({ name: "Selftest Asks", placeId: "ChIJi66dXhW3bTkRjlG2imORc7c", createdBy: owner.id }).returning();
      const has = async (v: typeof m | typeof admin) => (await a.listAskBusinesses(v)).list.some((b) => b.id === biz.id);
      assert.deepEqual([await has(m), await has(r), await has(admin)], [true, false, true]);
      assert.equal(await loadClient(r, biz.id), null);
      let ask = await a.ensureAsk(biz.id);
      assert.equal((await a.ensureAsk(biz.id)).pageToken, ask.pageToken, "made once");
      assert.equal((await readAskPage(ask.pageToken))?.client.id, biz.id);
      assert.equal(await readAskPage(ask.pageToken.slice(0, -1) + "_x"), null);
      const one = (name: string, mail: string) => ({ name, email: `${mail}@${D}`, phone: "", timezone: "", jobDate: "2026-01-05" });
      assert.deepEqual(await a.addCustomers(ask, [one("Asha Verma", "asha"), one("Ravi Nair", "ravi"), one("Asha V", "asha")], "csv"), { added: 2, skipped: 1 });
      assert.deepEqual(await a.addCustomers(ask, [one("Asha Verma", "asha")], "hook"), { added: 0, skipped: 1 }, "nobody twice");
      const list = async () => Object.fromEntries((await a.listCustomers(biz.id, { group: "all", q: "", page: 1 })).rows.map((c) => [c.email.split("@")[0], c]));
      assert.equal((await list()).asha.nextAt, null, "nothing is planned while the automation is off");
      [ask] = await db.update(t.gmbReviewAsks).set({ enabled: true }).where(eq(t.gmbReviewAsks.clientId, biz.id)).returning();
      await a.replan(ask);
      assert.ok(new Date((await list()).asha.nextAt!) > new Date(), "an old job is planned from the next morning");
      await assert.rejects(w.sendRequest({ client: biz, ask, customer: null, name: "Asha", email: `asha@${D}`, by: owner.id, auto: false }), /mailbox/, "no mailbox, no email");
      try {
        await suppress("email", `ravi@${D}`, "unsubscribed", "selftest");
        await w.applyStops(biz.id);
        assert.deepEqual([(await list()).ravi.status, (await list()).ravi.nextAt], ["unsubscribed", null]);
        assert.deepEqual((await a.knownEmails(biz.id, [`ravi@${D}`])).blocked, [`ravi@${D}`]);
      } finally { await db.delete(t.suppressions).where(eq(t.suppressions.value, `ravi@${D}`)); }
      const askedAt = new Date(Date.now() - 5 * 86_400_000), c = (await list()).asha;
      await db.update(t.gmbReviewCustomers).set({ status: "asked", askedAt }).where(eq(t.gmbReviewCustomers.id, c.id));
      await db.insert(t.gmbReviewRequests).values({ clientId: biz.id, customerId: c.id, channel: "email", name: c.name, email: c.email, status: "sent", createdAt: askedAt });
      await ensureInbox(biz.id, "google");
      const at = new Date(Date.now() - 3 * 86_400_000);
      await saveReviews(biz.id, "google", [{ key: "x", reviewer: "Asha V.", photo: "", stars: 2, comment: "Slow", at, exact: true, updatedAt: at, reply: "", replyAt: null, replyState: "", replyReason: "", replyUrl: "" }], true);
      assert.equal(await w.findLikelyReviews(biz.id), 1);
      assert.equal(await w.findLikelyReviews(biz.id), 0, "a review counts once");
      assert.equal((await list()).asha.status, "reviewed");
      const s = await a.askStats(ask);
      assert.deepEqual([s.asked, s.likely, Math.round(s.medianHours!)], [1, 1, 48]);
    });

    await check("posts calendar: private to the business's owner; plan days are written once; the client's answers count", async () => {
      const s = await import("../src/lib/gmb/posts/store");
      const w = await import("../src/lib/gmb/posts/work");
      const a = await import("../src/lib/gmb/posts/approval");
      const { dayIn } = await import("../src/lib/gmb/posts/rules");
      const sharp = (await import("sharp")).default;
      const P = t.gmbPosts, m = { id: owner.id, role: "member" as const }, r = { id: rival.id, role: "member" as const }, admin = { id: rival.id, role: "admin" as const };
      const [biz] = await db.insert(t.gmbClients).values({ name: "Selftest Posts", createdBy: owner.id }).returning();
      const has = async (v: typeof m | typeof admin) => (await s.listPostBusinesses(v)).list.some((b) => b.id === biz.id);
      assert.deepEqual([await has(m), await has(r), await has(admin)], [true, false, true]);
      let plan = await s.ensurePlan(biz.id);
      assert.deepEqual([plan.enabled, plan.saved, plan.approve], [false, false, true], "off until it is set up, and people approve first");
      const photo = await s.savePhoto({ clientId: biz.id, userId: owner.id, library: true, source: "upload", data: await s.toJpeg(await sharp({ create: { width: 900, height: 700, channels: 3, background: "#123456", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).png().toBuffer()) });
      const token = photo.path.split("/").at(-1)!;
      assert.equal((await sharp((await s.readPhoto(token))!).metadata()).format, "jpeg");
      assert.equal(await s.readPhoto(token.slice(0, -1) + "_x"), null, "a changed address is refused");
      await assert.rejects(s.toJpeg(Buffer.from("not a picture")));
      [plan] = await db.update(t.gmbPostPlans).set({ days: [1, 2, 3, 4, 5, 6, 7], saved: true, timezone: "UTC" }).where(eq(t.gmbPostPlans.clientId, biz.id)).returning();
      const days = await s.planQueue(plan);
      assert.ok(days.length >= 28 && days[0].day > dayIn(new Date(), "UTC") && days.every((d) => d.state === "open"));
      const at = (n: number) => new Date(Date.now() + n * 3_600_000), text = "We clean teeth gently and explain each step before we start.";
      const add = async (o: Partial<typeof P.$inferInsert>) => (await db.insert(P).values({ clientId: biz.id, createdBy: owner.id, text, ...o }).returning())[0];
      const one = await add({ source: "plan", status: "draft", planDay: days[0].day, scheduledAt: at(2), photoId: photo.id }), two = await add({ source: "plan", status: "draft", scheduledAt: at(3) });
      assert.equal((await db.insert(P).values({ clientId: biz.id, text, planDay: days[0].day }).onConflictDoNothing().returning()).length, 0, "one post for a day of the plan");
      assert.equal((await s.planQueue(plan))[0].state, "written");
      assert.equal(await s.loadPost(r, one.id), null, "the rival cannot open it");
      assert.equal((await s.loadPost(m, one.id))?.photo?.id, photo.id);
      const month = dayIn(at(2), "UTC").slice(0, 7), sameMonth = dayIn(at(3), "UTC").startsWith(month);
      const old = await a.makeApproval(biz, owner.id, { month, email: "", note: "" }), link = await a.makeApproval(biz, owner.id, { month, email: "", note: "" });
      assert.equal(await a.readApproval(old.token), "gone", "a new link turns the old one off");
      assert.equal(await a.readApproval(link.token.slice(0, -1) + "_x"), null);
      const view = await a.readApproval(link.token);
      assert.ok(view && view !== "gone" && view.posts.length === (sameMonth ? 2 : 1));
      assert.equal(await a.answerPosts(view, [one.id, crypto.randomUUID()], false, "Wrong price"), 1);
      const state = async (id: string) => { const p = (await s.loadPost(m, id))!.post; return [p.status, p.returnReason]; };
      assert.deepEqual(await state(one.id), ["draft", "Wrong price"]);
      assert.deepEqual(await w.approvePosts(biz.id, "all", biz.name), { done: 1, skipped: 0 }, "a post the client sent back is not approved in bulk");
      assert.deepEqual([(await state(one.id))[0], (await state(two.id))[0]], ["draft", "scheduled"]);
      assert.equal(await a.answerPosts(view, [one.id], true, ""), 1, "the client can change the answer");
      assert.deepEqual(await state(one.id), ["scheduled", ""]);
      await db.update(P).set({ scheduledAt: at(-1) }).where(eq(P.id, one.id));
      await w.postsTick(Date.now() + 10_000, one.id);
      assert.equal((await state(one.id))[0], "due", "without a connected profile a person puts it up");
    });

    await check("everything the background worker uses loads outside a web page", async () => {
      const { readFileSync } = await import("node:fs");
      const files = [...readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8").matchAll(/import\("(\.\.\/src\/[^"]+)"\)/g)].map((x) => x[1]);
      assert.ok(files.length > 5);
      for (const f of files) await import(f);
    });
    await check("a stopped map scan: the points left are not measured, and no grid credits are used for them", async () => {
      const { stopScan } = await import("../src/lib/gmb/grid/run");
      const { credits } = await import("../src/lib/gmb/grid/credits");
      const { FAILED, OK, TODO } = await import("../src/lib/gmb/grid/types");
      type Config = import("../src/lib/gmb/grid/types").GridConfig;
      const spot = { lat: 1, lng: 1 }, config = { business: { name: "Selftest Scan" }, points: [spot, spot, spot], keywords: ["shop"] } as unknown as Config;
      const [scan] = await db.insert(t.gridScans).values({ config, createdBy: owner.id }).returning();
      const at = (s: typeof OK | typeof TODO) => ({ s, list: [], rank: null });
      await db.insert(t.gridResults).values({ scanId: scan.id, position: 0, keyword: "shop", done: 1, data: { biz: [], points: [at(OK), at(TODO), at(TODO)] } });
      const { used } = await credits(owner.id);
      await stopScan(scan.id);
      const [now] = await db.select().from(t.gridScans).where(eq(t.gridScans.id, scan.id)), [r] = await db.select().from(t.gridResults).where(eq(t.gridResults.scanId, scan.id));
      assert.equal(now.status, "done");
      assert.deepEqual([r.data.points.map((x) => x.s), r.done], [[OK, FAILED, FAILED], 3]);
      assert.equal((await credits(owner.id)).used, used);
    });

    await check("my links as CSV: only admins, until an admin allows a user", async () => {
      const { allowLinkDownload, linkDownloaders, mayDownloadLinks } = await import("../src/lib/link-building/csv-access");
      const me = { id: owner.id, role: "member" as const }, other = { id: rival.id, role: "member" as const };
      assert.equal(await mayDownloadLinks(me), false, "off for everyone at first");
      assert.equal(await mayDownloadLinks({ ...me, role: "admin" }), true, "an admin always may");
      try {
        await allowLinkDownload(me.id, true);
        await allowLinkDownload(me.id, true);
        assert.equal(await mayDownloadLinks(me), true);
        assert.equal(await mayDownloadLinks(other), false, "only the user it was given to");
        assert.deepEqual([...await linkDownloaders([me.id, other.id])], [me.id]);
      } finally { await allowLinkDownload(me.id, false); }
      assert.equal(await mayDownloadLinks(me), false, "taken back");
    });

    await check("support tickets: a user has only their own, an admin everyone's", async () => {
      const s = await import("../src/lib/support/store");
      const me = { id: owner.id, role: "member" as const, name: "Owner", email: owner.email }, other = { id: rival.id, role: "member" as const, name: "Rival", email: rival.email }, admin = { ...other, role: "admin" as const };
      const told = (userId: string) => db.select({ title: t.notifications.title, body: t.notifications.body, href: t.notifications.href }).from(t.notifications).where(and(eq(t.notifications.userId, userId), eq(t.notifications.kind, "support"))).orderBy(t.notifications.createdAt);
      const subject = `Help ${D}`, body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "It broke" }] }] };
      const ticket = (files: string[] = []) => ({ subject, body, priority: "high" as const, issue: "gmb" as const, files });
      const file = await s.addFile(me, { name: "a.txt", size: 6 }, Buffer.from("abc"));
      await assert.rejects(s.createTicket(me, ticket([file.id])), /did not arrive/, "a file that is not complete");
      assert.equal((await s.listTickets(me, "mine")).length, 0, "no ticket without its file");
      await assert.rejects(s.addPart(other, file.id, 3, Buffer.from("def")), /not complete/, "only its user adds to a file");
      await s.addPart(me, file.id, 3, Buffer.from("def"));
      await assert.rejects(s.addPart(me, file.id, 3, Buffer.from("def")), /not complete/, "the same part twice");
      await assert.rejects(s.createTicket(other, ticket([file.id])), /did not arrive/, "someone else's file");
      assert.equal(await s.readFile(me, file.id), null, "not on a ticket yet");
      // the bell tells the admins: the rival is one for this moment. The notes to the real admins of this database are taken out again
      await db.update(t.users).set({ role: "admin" }).where(eq(t.users.id, rival.id));
      let id = 0, theirs = 0;
      try { id = await s.createTicket(me, ticket([file.id])); theirs = await s.createTicket(other, ticket()); } finally {
        await db.update(t.users).set({ role: "member" }).where(eq(t.users.id, rival.id));
        await db.delete(t.notifications).where(and(eq(t.notifications.kind, "support"), like(t.notifications.body, `${subject}%`), notInArray(t.notifications.userId, [owner.id, rival.id])));
      }
      assert.deepEqual(await told(rival.id), [{ title: `New support ticket #${id} from Owner`, body: `${subject}\nGMB tools, high priority`, href: "/support/all" }], "an admin is told, but not about their own ticket");
      assert.deepEqual(await told(owner.id), [], "a member is not told about new tickets");
      const saved = await db.select({ userId: t.supportTickets.userId, name: t.supportTickets.userName, email: t.supportTickets.userEmail }).from(t.supportTickets).where(eq(t.supportTickets.id, id));
      assert.deepEqual(saved, [{ userId: owner.id, name: "Owner", email: owner.email }], "the ticket itself says who opened it");
      await assert.rejects(s.createTicket(me, ticket([file.id])), /did not arrive/, "a file is on one ticket only");
      await assert.rejects(s.addFile(me, { name: "a.svg", size: 1 }, Buffer.from("x")), /not accepted/);

      const [mine] = await s.listTickets(me, "mine"), ids = async (v: Parameters<typeof s.listTickets>[0], scope: "mine" | "all") => (await s.listTickets(v, scope)).map((x) => x.id).filter((x) => x === id || x === theirs);
      assert.deepEqual([mine.id, mine.status, mine.customer, mine.body, mine.files.map((x) => [x.name, x.size, x.type])], [id, "open", null, body, [["a.txt", 6, "text/plain"]]]);
      assert.deepEqual(await ids(me, "all"), [id], "a member who asks for all still gets their own");
      assert.deepEqual(await ids(admin, "all"), [theirs, id]);
      assert.deepEqual(await ids(admin, "mine"), [theirs]);
      assert.equal((await s.listTickets(admin, "all")).find((x) => x.id === id)?.customer?.email, owner.email);
      assert.equal(await s.readFile(other, file.id), null, "the rival cannot open the file");
      assert.equal((await s.readFile(me, file.id))?.data.toString(), "abcdef");
      assert.equal((await s.readFile(admin, file.id))?.data.toString(), "abcdef");

      await assert.rejects(s.setTicketStatus(me, id, "closed"), /Only an admin/, "not even their own");
      await s.setTicketStatus(admin, id, "resolved");
      await s.setTicketStatus(admin, id, "resolved");
      await s.setTicketStatus(admin, theirs, "closed");
      assert.deepEqual(await told(owner.id), [{ title: `Your support ticket #${id} is now resolved`, body: subject, href: "/support" }], "told once, not again for the same status");
      assert.equal((await told(rival.id)).length, 1, "not told about a change of their own");
      const [after] = await s.listTickets(me, "mine");
      assert.deepEqual([after.status, after.priority, after.openedAt], ["resolved", "high", mine.openedAt]);
      assert.ok(after.updatedAt > mine.updatedAt);
      await assert.rejects(s.setTicketStatus(admin, 2_147_483_647, "open"), /no longer exists/);

      await assert.rejects(s.deleteTicket(me, id), /Only an admin/, "not even their own");
      assert.deepEqual(await ids(admin, "all"), [theirs, id], "a refused delete deletes nothing");
      assert.deepEqual(await s.deleteTicket(admin, id), { userName: "Owner" });
      assert.deepEqual(await ids(admin, "all"), [theirs], "only that ticket");
      assert.equal(await db.$count(t.supportFiles, eq(t.supportFiles.id, file.id)), 0, "its file is gone too");
      await assert.rejects(s.deleteTicket(admin, id), /no longer exists/, "deleted twice");
      await s.deleteTicket(admin, theirs);
      assert.deepEqual(await ids(admin, "all"), [], "an admin's own ticket");
    });
  } finally {
    await cleanup();
    await dropMailbox();
    // businesses and scans keep their rows when a user is deleted: remove the test ones first
    await db.delete(t.gridScans).where(inArray(t.gridScans.createdBy, [owner.id, rival.id]));
    await db.delete(t.gmbClients).where(inArray(t.gmbClients.createdBy, [owner.id, rival.id]));
    await db.delete(t.users).where(like(t.users.email, `%@${D}`));
  }
  await check("five wrong passwords lock the account key; clearing unlocks it", async () => {
    const { LIMITS, lockedFor, recordFailure, clearFailures } = await import("../src/lib/rate-limit");
    const key = "selftest:login:email:x@selftest.invalid";
    try {
      for (let i = 1; i < LIMITS.email.max; i++) assert.equal(await recordFailure(key, LIMITS.email), false, `fail ${i}`);
      assert.equal(await lockedFor([key, "selftest:other"]), 0);
      assert.equal(await recordFailure(key, LIMITS.email), true, "5th locks");
      assert.equal(await lockedFor([key]), LIMITS.email.lockMin);
      await clearFailures([key]);
      assert.equal(await lockedFor([key]), 0);
    } finally {
      await clearFailures([key]);
    }
  });
  await check("free tool allowance: allows max uses, then locks; other keys are separate", async () => {
    const { consumeRateLimit, clearFailures } = await import("../src/lib/rate-limit");
    const key = "selftest:free-tool:x", other = "selftest:free-tool:y";
    const limit = { max: 3, windowMin: 15, lockMin: 15 };
    try {
      for (let i = 1; i <= limit.max; i++) assert.equal(await consumeRateLimit(key, limit), true, `use ${i}`);
      assert.equal(await consumeRateLimit(key, limit), false, "one more is refused");
      assert.equal(await consumeRateLimit(key, limit), false, "and stays refused while locked");
      assert.equal(await consumeRateLimit(other, limit), true, "another network is not affected");
    } finally {
      await clearFailures([key, other]);
    }
  });
  await check("engine lease: only one run at a time, free again after it finishes", async () => {
    const { takeLease, finish } = await import("../src/lib/engine/tick");
    const key = "selftest-engine";
    try {
      assert.equal(await takeLease(60, key), true);
      assert.equal(await takeLease(60, key), false);
      await finish({ lastTickAt: new Date().toISOString() }, key);
      assert.equal(await takeLease(60, key), true);
    } finally {
      await db.delete(t.settings).where(eq(t.settings.key, key));
    }
  });
}

console.log("Report branding (database)");
{
  const { randomUUID } = await import("node:crypto");
  const { brandUseOf, saveUse } = await import("../src/lib/report-brand/store");
  const { dropLink, linkInfo, setEnds, setPassword } = await import("../src/lib/share-links/store");
  await check("two branding settings saved at the same moment both stay", async () => {
    const id = randomUUID();
    try {
      await saveUse(id, { passwords: false });
      await Promise.all([saveUse(id, { passwords: true }), saveUse(id, { campaigns: true })]);
      const use = await brandUseOf(id);
      assert.deepEqual([use.passwords, use.campaigns], [true, true]);
    } finally {
      await db.delete(t.settings).where(eq(t.settings.key, `brand:use:${id}`));
    }
  });
  await check("a link password and a last day set at the same moment both stay", async () => {
    const token = `selftest${randomUUID()}`;
    try {
      await setEnds(token, "2030-01-01");
      await Promise.all([setPassword(token, true), setEnds(token, "2030-02-02")]);
      const link = await linkInfo("audit", token, "x", null);
      assert.ok(link?.pass, "the password stays");
      assert.equal(link?.ends, "2030-02-02");
    } finally {
      await dropLink(token);
    }
  });
}

console.log("Map rank grid");
{
  const { areaKm2, distanceM, dotsIn, insidePolygon, makePoints } = await import("../src/lib/gmb/grid/geo");
  const { change, insights, myRanks, rankStats, ranksBefore } = await import("../src/lib/gmb/grid/stats");
  const { nextRun } = await import("../src/lib/gmb/grid/schedule");
  type GridConfig = import("../src/lib/gmb/grid/types").GridConfig;
  type KeywordData = import("../src/lib/gmb/grid/types").KeywordData;
  const centre = { lat: 12.97, lng: 77.59 };
  await check("square and round grids: number of points and equal spacing", () => {
    for (const size of [3, 5, 13]) for (const shape of ["square", "round"] as const) {
      const pts = makePoints({ shape, centre, size, spacingM: 1000, polygon: [] });
      assert.equal(pts.length, dotsIn(shape, size), `${shape} ${size}`);
      const near = Math.min(...pts.slice(1).map((p) => distanceM(pts[0], p)));
      assert.ok(Math.abs(near - 1000) < 10, `${shape} ${size}: ${near}`);
    }
  });
  await check("a drawn area is filled inside its edges only", () => {
    const polygon = [{ lat: 12.95, lng: 77.57 }, { lat: 12.95, lng: 77.61 }, { lat: 12.99, lng: 77.61 }];
    const pts = makePoints({ shape: "draw", centre, size: 5, spacingM: 500, polygon });
    assert.ok(pts.length > 10 && pts.every((p) => insidePolygon(p, polygon)));
    assert.ok(Math.abs(areaKm2({ shape: "draw", size: 5, spacingM: 500, polygon }) - 9.66) < 0.2);
  });
  const points = makePoints({ shape: "square", centre, size: 3, spacingM: 1000, polygon: [] });
  const biz = (name: string, cid: string) => ({ name, cid, placeId: "", address: "", category: "Shop", rating: 4.5, reviews: 10, lat: null, lng: null });
  const business = { ...biz("Mine", "1"), website: "", mapsUrl: "", country: "IN" };
  const grid: GridConfig = { business, ...centre, unit: "km", shape: "square", size: 3, spacingM: 1000, polygon: [], points, skipped: [], keywords: ["shop"] };
  // rank 1 at three points, 5 at three, missing at two, one not measured
  const ranks = [1, 1, 1, 5, 5, 5, null, null];
  const data: KeywordData = { biz: [biz("Mine", "1"), biz("Other", "2")], points: [...ranks.map((rank) => ({ s: 1 as const, rank, list: rank === 1 ? [0, 1] : [1] })), { s: 2 as const, rank: null, list: [] }] };
  await check("average rank counts a missing point as 21 and skips unmeasured ones", () => {
    const s = rankStats(myRanks(data));
    assert.equal(s.measured, 8);
    assert.equal(s.avg, 7.5); // (3*1 + 3*5 + 2*21) / 8
    assert.deepEqual([s.top3Pct, s.visiblePct, s.best, s.worst, s.quickWins], [38, 75, 1, 5, 3]);
  });
  await check("insights name the business and its rival", () => {
    const x = insights(grid, data);
    assert.equal(x.others.length, 1);
    assert.equal(x.leader?.name, "Other");
    assert.deepEqual(x.categories.map((c) => [c.name, c.n, c.rating, c.top[0].name]), [["Shop", 1, 4.5, "Other"]]);
    assert.ok(x.actions.length > 0);
  });
  await check("comparison matches points by place, not by order", () => {
    const old = { ...grid, points: [...points].reverse() }, oldData = { ...data, points: [...data.points].reverse() };
    assert.deepEqual(ranksBefore(grid, old, oldData), myRanks(data));
    assert.deepEqual([change(3, 8), change(null, 5), change(undefined, 5)], [5, -16, null]);
  });
  await check("next run: weekly, every 2 weeks, monthly and the clock change", () => {
    const r = { frequency: "weekly", weekday: 1, monthday: 1, time: "09:00", timezone: "Asia/Kolkata" } as const;
    const thu = new Date("2026-12-17T06:00:00Z");
    assert.equal(nextRun(r, thu).toISOString(), "2026-12-21T03:30:00.000Z");
    assert.equal(nextRun({ ...r, frequency: "biweekly" }, new Date("2026-12-21T03:31:00Z"), new Date("2026-12-21T03:30:00Z")).toISOString(), "2027-01-04T03:30:00.000Z");
    assert.equal(nextRun({ ...r, frequency: "monthly" }, thu).toISOString(), "2027-01-01T03:30:00.000Z");
    assert.equal(nextRun({ ...r, frequency: "daily", timezone: "America/New_York" }, new Date("2026-03-07T15:00:00Z")).toISOString(), "2026-03-08T13:00:00.000Z");
  });
}

console.log(process.exitCode ? "\nSome checks FAILED." : `\nAll ${passed} checks passed.`);
await pool().end();
