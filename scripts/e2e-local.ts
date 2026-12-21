// Local end-to-end check of no-domain mode against the test SMTP server (npm run test-mail).
// Creates a test mailbox + campaign, sends via the real send engine, then inspects the captured .eml files.
//   npx tsx scripts/e2e-local.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/env";
loadEnv();

const { db, t, pool } = await import("../src/db");
const { encrypt } = await import("../src/lib/crypto");
const { sendTick } = await import("../src/lib/engine/send");
const { eq, like } = await import("drizzle-orm");
const { buildMaps, processInbound } = await import("../src/lib/engine/sync");
const { sendInboxReply } = await import("../src/lib/inbox");

const MAILDIR = path.join(process.cwd(), ".data", "test-mail");
const before = new Set(fs.existsSync(MAILDIR) ? fs.readdirSync(MAILDIR) : []);
const tag = "e2e-" + Date.now();

// every row belongs to one test user (data is private per user)
const [user] = await db.insert(t.users).values({ email: `user-${tag}@pitchgix-e2e.com`, name: "E2E User", passwordHash: "-" }).returning();
const [mb] = await db.insert(t.mailboxes).values({
  ownerId: user.id, provider: "smtp", email: `sender+${tag}@pitchgix-e2e.com`, fromName: "E2E Sender", smtpHost: "127.0.0.1", smtpPort: 2525, smtpSecure: false,
  username: "x", secretEnc: encrypt("x"), saveSentCopy: false, dailyLimit: 50, minGapSec: 0, maxGapSec: 0,
  windowStart: "00:00", windowEnd: "23:59", sendDays: [1, 2, 3, 4, 5, 6, 7], timezone: "Asia/Kolkata", warmupEnabled: false,
}).returning();
const [camp] = await db.insert(t.campaigns).values({
  ownerId: user.id, name: `e2e ${tag}`, status: "active", mailboxIds: [mb.id], startedAt: new Date(),
  settings: { trackOpens: true, trackClicks: true, includeUnsubscribe: true, stopOnReply: true, stopDomainOnReply: false, stopOnAutoReply: false, skipIfInOtherCampaign: false },
}).returning();
await db.insert(t.campaignSteps).values({ campaignId: camp.id, position: 0, delayMinutes: 0, subject: "Guest post for {{domain}}", bodyHtml: '<p>Hi {{first_name|there}}, see <a href="https://example.com/samples">samples</a>.</p>' });
// gmail.com has a real mail server (passes the MX check); the mail only goes to the local capture server.
const [good, dead] = await db.insert(t.contacts).values([
  { email: `pitchgix.e2e.${tag}@gmail.com`, firstName: "Ann", domain: "gmail.com", createdBy: user.id },
  { email: `someone@${tag}-no-such-domain.invalid`, domain: `${tag}-no-such-domain.invalid`, createdBy: user.id },
]).returning();
const enr = await db.insert(t.enrollments).values([good, dead].map((c) => ({ campaignId: camp.id, contactId: c.id, nextSendAt: new Date(Date.now() - 1000) }))).returning();

const log = (m: string) => console.log("   ", m);
for (let i = 0; i < 4; i++) { await sendTick(log); await new Promise((r) => setTimeout(r, 300)); }

try {
  const fresh = fs.readdirSync(MAILDIR).filter((f) => !before.has(f));
  const emls = fresh.map((f) => fs.readFileSync(path.join(MAILDIR, f), "utf8")).filter((s) => s.includes(good.email));
  assert.equal(emls.length, 1, "one email captured for the good contact");
  const eml = emls[0];
  const unfold = eml.replace(/\r?\n[ \t]+/g, " ");
  const lu = unfold.match(/^List-Unsubscribe: (.*)$/im)?.[1] || "";
  console.log("  List-Unsubscribe:", lu);
  assert.match(lu, /^<mailto:sender\+e2e-\d+@pitchgix-e2e\.com\?subject=unsubscribe>$/);
  assert.doesNotMatch(unfold, /List-Unsubscribe-Post/i, "no one-click header without a public address");
  assert.doesNotMatch(eml, /\/t\/o\/|\/t\/c\//, "no open pixel or click redirect");
  assert.match(eml, /https:\/\/example\.com\/samples/, "original link kept as is");
  assert.match(eml.replace(/=\r?\n/g, ""), /reply (=22|")unsubscribe/i, "reply-to-unsubscribe footer");
  assert.match(eml.replace(/=\r?\n/g, ""), /Sheridan, WY 82801/, "postal address in footer");
  const deadEnr = await db.query.enrollments.findFirst({ where: eq(t.enrollments.id, enr[1].id) });
  const deadC = await db.query.contacts.findFirst({ where: eq(t.contacts.id, dead.id) });
  console.log("  dead-domain enrollment:", deadEnr?.status, "-", deadEnr?.statusReason);
  assert.equal(deadEnr?.status, "failed");
  assert.equal(deadC?.status, "invalid");
  assert.ok(!fresh.some((f) => fs.readFileSync(path.join(MAILDIR, f), "utf8").includes(dead.email)), "nothing sent to the dead domain");
  console.log("  no-domain mode: ok");

  // --- Inbox: their reply arrives, we answer from PitchGix ---
  const sent = await db.query.messages.findFirst({ where: eq(t.messages.contactId, good.id) });
  const theirId = `<their-reply-${tag}@gmail.com>`;
  await processInbound(mb, {
    providerId: `e2e-${tag}`, fromEmail: good.email, fromName: "Ann", subject: "Re: Guest post for gmail.com",
    snippet: "Sure! Our price is $120 per post.", receivedAt: new Date(), inReplyTo: [sent!.messageIdHeader!],
    headers: { "message-id": theirId }, bodyText: "Sure! Our price is $120 per post.\n\nOn Mon, someone wrote:\n> Hi Ann",
  }, await buildMaps(mb));
  const deal = await db.query.deals.findFirst({ where: eq(t.deals.contactId, good.id) });
  console.log("  deal:", deal?.stage, deal?.quotedPrice, deal?.currency);
  assert.equal(deal?.stage, "price_received");
  assert.equal(Number(deal?.quotedPrice), 120);
  const before2 = new Set(fs.readdirSync(MAILDIR));
  await sendInboxReply({ contactId: good.id, text: "Thanks Ann!\n\nWould $90 work for one post?", user: { id: user.id, role: "member" } }); // a member answers their own conversation
  const reply = fs.readdirSync(MAILDIR).filter((f) => !before2.has(f)).map((f) => fs.readFileSync(path.join(MAILDIR, f), "utf8"))[0] ?? "";
  const r = reply.replace(/\r?\n[ \t]+/g, " ");
  console.log("  reply subject:", r.match(/^Subject: (.*)$/im)?.[1]);
  assert.match(r, /^Subject: Re: Guest post for gmail\.com$/im);
  assert.equal(r.match(/^In-Reply-To: (.*)$/im)?.[1].trim(), theirId);
  const refs = r.match(/^References: (.*)$/im)?.[1] || "";
  assert.ok(refs.includes(sent!.messageIdHeader!) && refs.includes(theirId), "References has our first email and their reply");
  assert.doesNotMatch(r, /List-Unsubscribe|\/t\/o\//, "a personal reply carries no tracking or list headers");
  assert.match(reply.replace(/=\r?\n/g, ""), /Would \$90 work/);
  assert.match(reply.replace(/=\r?\n/g, ""), /> Sure! Our price is \$120/, "their message quoted");
  const mine = await db.query.messages.findFirst({ where: eq(t.messages.toEmail, good.email), orderBy: (m, { desc }) => desc(m.sentAt) });
  assert.equal(mine?.sentByUserId, user.id, "reply stored as written in the inbox");
  console.log("  inbox reply: ok");
  console.log("\nE2E: all checks passed.");
} catch (e) {
  console.error("\nE2E FAILED:", (e as Error).message); process.exitCode = 1;
} finally {
  await db.delete(t.deals).where(eq(t.deals.contactId, good.id));
  await db.delete(t.users).where(like(t.users.email, `%${tag}%`));
  await db.delete(t.campaigns).where(eq(t.campaigns.id, camp.id));
  await db.delete(t.contacts).where(like(t.contacts.email, `%${tag}%`));
  await db.delete(t.mailboxes).where(eq(t.mailboxes.id, mb.id));
  await pool().end();
}
