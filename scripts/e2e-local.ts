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

const MAILDIR = path.join(process.cwd(), ".data", "test-mail");
const before = new Set(fs.existsSync(MAILDIR) ? fs.readdirSync(MAILDIR) : []);
const tag = "e2e-" + Date.now();

const [mb] = await db.insert(t.mailboxes).values({
  provider: "smtp", email: `sender+${tag}@pitchgix-e2e.com`, fromName: "E2E Sender", smtpHost: "127.0.0.1", smtpPort: 2525, smtpSecure: false,
  username: "x", secretEnc: encrypt("x"), saveSentCopy: false, dailyLimit: 50, minGapSec: 0, maxGapSec: 0,
  windowStart: "00:00", windowEnd: "23:59", sendDays: [1, 2, 3, 4, 5, 6, 7], timezone: "Asia/Kolkata", warmupEnabled: false,
}).returning();
const [camp] = await db.insert(t.campaigns).values({
  name: `e2e ${tag}`, status: "active", mailboxIds: [mb.id], startedAt: new Date(),
  settings: { trackOpens: true, trackClicks: true, includeUnsubscribe: true, stopOnReply: true, stopDomainOnReply: false, stopOnAutoReply: false, skipIfInOtherCampaign: false },
}).returning();
await db.insert(t.campaignSteps).values({ campaignId: camp.id, position: 0, delayMinutes: 0, subject: "Guest post for {{domain}}", bodyHtml: '<p>Hi {{first_name|there}}, see <a href="https://example.com/samples">samples</a>.</p>' });
// gmail.com has a real mail server (passes the MX check); the mail only goes to the local capture server.
const [good, dead] = await db.insert(t.contacts).values([
  { email: `pitchgix.e2e.${tag}@gmail.com`, firstName: "Ann", domain: "gmail.com" },
  { email: `someone@${tag}-no-such-domain.invalid`, domain: `${tag}-no-such-domain.invalid` },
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
  console.log("\nE2E no-domain mode: all checks passed.");
} catch (e) {
  console.error("\nE2E FAILED:", (e as Error).message); process.exitCode = 1;
} finally {
  await db.delete(t.campaigns).where(eq(t.campaigns.id, camp.id));
  await db.delete(t.contacts).where(like(t.contacts.email, `%${tag}%`));
  await db.delete(t.mailboxes).where(eq(t.mailboxes.id, mb.id));
  await pool().end();
}
