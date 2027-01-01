// Local end-to-end check of the assistant: making a plan, its costs and access, starting it, doing it step by step, stopping, trying again and
// who can see it, and everything it does for someone who has no business saved. OpenAI and Google are played by this script; the only real address
// that is read is example.com. It makes its own database next to the one in .env and drops it again.
//   npm run e2e:assistant
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadEnv } from "../src/lib/env";
loadEnv();

const url = new URL(process.env.DATABASE_URL!), NAME = "pitchgix_e2e_assistant";
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("This check only runs next to a local database.");
const main = new Client({ connectionString: url.toString() });
await main.connect();
await main.query(`drop database if exists ${NAME} with (force)`);
await main.query(`create database ${NAME}`);
url.pathname = `/${NAME}`;
process.env.DATABASE_URL = url.toString();
process.env.APP_URL = "http://localhost:3999";
const setup = new Pool({ connectionString: url.toString(), max: 1 });
await migrate(drizzle(setup), { migrationsFolder: path.join(process.cwd(), "drizzle") });
await setup.end();

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try { await fn(); passed++; console.log("  ok  ", name); }
  catch (e) { console.error("  FAIL", name, "\n      ", (e as Error).stack?.split("\n").slice(0, 7).join("\n       ")); process.exitCode = 1; }
};

// Some of the code also knows about page visits, which do not exist in a script.
const need = createRequire(import.meta.url), nav = need.resolve("next/navigation");
need.cache[nav] = { id: nav, filename: nav, loaded: true, exports: { redirect: () => { throw new Error("redirect"); }, notFound: () => { throw new Error("not found"); } } } as never;

// ---------- Google Maps and OpenAI, played here; nothing else may be reached ----------
const placeId = (n: number) => Buffer.from([10, 18, 9, n, 1, 1, 1, 1, 1, 1, 1, 17, n, 2, 2, 2, 2, 2, 2, 2]).toString("base64url"), [HARBOUR, TWIN_A, TWIN_B] = [1, 2, 3].map(placeId);
const PLACES = [
  { id: HARBOUR, name: "Harbour Dental", address: "1 Quay Road, Pune, Maharashtra 411001", site: "https://example.com/", n: 1 },
  { id: TWIN_A, name: "Twin Cafe", address: "5 North Street, Pune", site: "", n: 2 }, { id: TWIN_B, name: "Twin Cafe", address: "9 South Street, Pune", site: "", n: 3 },
];
/** A search answer in Google's own form, filled only where the listing reader looks. */
const mapsAnswer = (to: URL) => {
  const q = to.searchParams.get("q")!.toLowerCase(), hit = PLACES.filter((p) => q.includes(p.name.toLowerCase()) && (!/street/.test(q) || q.includes(p.address.toLowerCase().slice(0, 8)))), branches = hit.length > 1 && !to.searchParams.get("pb");
  const row = (p: (typeof PLACES)[number]) => {
    const i: unknown[] = [];
    i[4] = Object.assign([], { 7: 4.6, 8: 120 }); i[7] = [p.site]; i[9] = [null, null, 18.5 + p.n / 100, 73.8]; i[10] = `0x1:0x${p.n}f`; i[11] = p.name; i[13] = ["Dental clinic"]; i[39] = p.address; i[78] = p.id; i[178] = [["020 5550 0101"]]; i[183] = [null, [null, null, null, "Pune"]]; i[243] = "IN";
    return Object.assign([], { 14: i });
  };
  const all: unknown[] = [[null, branches ? [[null]] : hit.map(row)]];
  if (branches) { const seven: unknown[] = []; seven[11] = [null, null, hit.map((p) => p.id)]; all[16] = [[[null, null, null, null, null, null, null, seven]]]; }
  return new Response(`)]}'\n${JSON.stringify(all)}`);
};
let intent: object = {}, failReplies = false, busyTimes = 0, spent = false;
const asked: { name: string; input: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const to = String(input instanceof Request ? input.url : input);
  if (to.startsWith("https://www.google.com/search?tbm=map")) return mapsAnswer(new URL(to));
  if (!to.startsWith("https://api.openai.com/")) throw new TypeError(`blocked: ${to}`);
  const body = JSON.parse(String(init?.body)) as { text: { format: { name: string } }; input: { content: string }[] }, name = body.text.format.name;
  asked.push({ name, input: body.input[1].content });
  const answers: Record<string, object> = {
    assistant_request: intent,
    review_reply: { sentiment: "positive", feelings: [], summary: "", positives: [], complaints: [], risk_flags: [], risk_advice: "", reply: "Thank you for the kind words. We hope to see you again." },
    meta_tag_options: { primary_keyword: "example", options: [1, 2, 3].map((n) => ({ title: `Example page ${n} for everyone`, description: `A page to read, number ${n}. It shows how an example looks and what it is for.` })) },
    email: { subject: "A link to our guide", paragraphs: ["Hello,", "We liked your article & wrote a guide on <teeth>."] },
    calendar_post: { topic: "Check-ups", text: "A regular check-up keeps small problems small. Our team takes the time to explain what we see and what can wait. Book a visit when it suits you and bring your questions along." },
  };
  if (spent) return Response.json({ error: { message: "Rate limit reached for x in organization org-x on requests per day (RPD): Limit 50, Used 50, Requested 1.", code: "rate_limit_exceeded" } }, { status: 429, headers: { "retry-after-ms": "1" } });
  if (busyTimes > 0 && name !== "assistant_request") { busyTimes--; return Response.json({ error: { message: "slow down", code: "rate_limit_exceeded" } }, { status: 429, headers: { "retry-after-ms": "1" } }); }
  if (failReplies && name === "review_reply") return Response.json({ error: { message: "no", code: "insufficient_quota" } }, { status: 429 });
  return Response.json({ id: "r", object: "response", status: "completed", model: "x", usage: { input_tokens: 1, output_tokens: 1 }, output: [{ type: "message", role: "assistant", id: "m", status: "completed", content: [{ type: "output_text", annotations: [], text: JSON.stringify(answers[name]) }] }] });
}) as typeof fetch;

const { and, eq, sql } = await import("drizzle-orm");
const { db, pool, t } = await import("../src/db");
const store = await import("../src/lib/assistant/store"), { suggestFor } = await import("../src/lib/assistant/suggest");
const { encrypt } = await import("../src/lib/crypto"), { saveSettings } = await import("../src/lib/settings");
const { credits } = await import("../src/lib/gmb/grid/credits");
const { accountOf } = await import("../src/lib/link-building/credit-accounts");
const { ALL_TOOLS } = await import("../src/lib/tools");
type User = Parameters<typeof store.ask>[0];
type Run = Awaited<ReturnType<typeof store.getRun>>;
/** One message on its own: a new conversation. */
const ask = async (u: User, text: string, businessId: string): Promise<Run> => (await store.ask(u, { text, chatId: "", businessId })).runs.at(-1)!;

const person = async (name: string, role: "admin" | "member", tools = ALL_TOOLS): Promise<User> => {
  const [u] = await db.insert(t.users).values({ email: `${name.toLowerCase()}@e2e.invalid`, name, role, passwordHash: "x" }).returning();
  return { id: u.id, email: u.email, name, role, tools, totpEnabled: false, sessionId: "", teamId: null, teamName: null } as User;
};
const Ann = await person("Ann", "member"), Ben = await person("Ben", "member", ["gmb_reviews"]), Boss = await person("Boss", "admin");
const client = async (u: User, name: string, more = {}) => (await db.insert(t.gmbClients).values({ name, placeId: `P${name.replace(/\W/g, "")}`, city: "Pune", website: "", keywords: ["dentist pune"], createdBy: u.id, ...more }).returning())[0];
const smile = await client(Ann, "Smile Dental"), spa = await client(Ann, "Spa");
const points = Array.from({ length: 9 }, (_, i) => ({ lat: 18.5 + i / 1000, lng: 73.8 }));
const config = (b: typeof smile) => ({
  business: { name: b.name, placeId: b.placeId, cid: "", address: "", category: "Dentist", website: "", mapsUrl: "", rating: 4.5, reviews: 9, lat: 18.5, lng: 73.8, country: "IN", photo: "" },
  lat: 18.5, lng: 73.8, unit: "km" as const, shape: "square" as const, size: 3, spacingM: 1000, polygon: [], points, skipped: [], keywords: ["dentist pune", "teeth cleaning"],
});
await db.insert(t.gridScans).values({ config: config(smile), createdBy: Ann.id, status: "done", finishedAt: new Date(Date.now() - 45 * 86_400_000), createdAt: new Date(Date.now() - 45 * 86_400_000) });
const reviewsOf = async (b: typeof smile, n: number) => {
  await db.insert(t.gmbReviewInboxes).values({ clientId: b.id, source: "extension" });
  await db.insert(t.gmbReviews).values(Array.from({ length: n }, (_, i) => ({ clientId: b.id, source: "extension" as const, key: `${b.name}${i}`, reviewer: "Asha", stars: 5, comment: `Lovely visit ${i}`, reviewedAt: new Date(Date.now() - i * 3_600_000) })));
};
await reviewsOf(smile, 6);

const kinds = (r: Run) => r.plan.steps.map((s) => `${s.kind}${s.locked ? "-" : ""}`);
const step = (r: Run, kind: string) => r.plan.steps.find((s) => s.kind === kind)!;
const finish = async (u: User, r: Run) => { let n = 0; for (; r.status === "running" && n < 200; n++) { r = await store.next(u, r.id); if (r.plan.steps.some((s) => s.state === "working" && s.pause)) await new Promise((x) => setTimeout(x, 250)); } return { r, calls: n }; };
const scans = () => db.$count(t.gridScans), waiting = () => db.$count(t.gmbReviewDrafts, eq(t.gmbReviewDrafts.status, "waiting"));
const left = async (u: User) => (await credits(u.id)).left;

try {
  console.log("Without AI");
  await check("a clear request becomes a plan with its cost, and nothing is started", async () => {
    const r = await ask(Ann, "Run a map scan for Smile Dental", "");
    assert.deepEqual([r.status, r.plan.business?.name, kinds(r), step(r, "scan").cost], ["planned", "Smile Dental", ["scan"], [{ unit: "grid", n: 18 }]]);
    assert.match(step(r, "scan").detail, /same 9 points as your last scan/);
    assert.deepEqual([await scans(), await left(Ann)], [1, 250]);
  });
  await check("a size in the request makes a new grid, and a change is counted again", async () => {
    const r = await ask(Ann, "7x7 grid for \"dentist\" for Smile Dental", "");
    assert.deepEqual(step(r, "scan").cost, [{ unit: "grid", n: 49 }]);
    const c = await store.change(Ann, r.id, { words: ["a1", "b2", "A1"], size: 9 });
    assert.deepEqual([step(c, "scan").cost[0].n, step(c, "scan").ask.words], [162, ["a1", "b2"]]);
  });
  await check("without a name it asks which business, and one with a wrong name too", async () => {
    const r = await ask(Ann, "Run a map scan", "");
    assert.deepEqual([r.plan.needs.map((n) => n.field), r.plan.steps.length], [["business"], 0]);
    const c = await store.change(Ann, r.id, { businessId: smile.id });
    assert.deepEqual([c.plan.needs, kinds(c)], [[], ["scan"]]);
    assert.equal((await ask(Ann, "I can spare an hour, run a map scan", "")).plan.business, null, "\"Spa\" is not in \"spare\"");
    assert.equal((await ask(Ann, "Run a map scan for Spa", smile.id)).plan.business?.name, "Spa", "a name wins over the page");
  });
  await check("someone else's business cannot be picked, and nobody else sees a request", async () => {
    const r = await ask(Boss, "Run a map scan", smile.id);
    assert.equal(r.plan.business, null);
    const a = await ask(Ann, "Run a map scan for Smile Dental", "");
    for (const u of [Ben, Boss]) for (const go of [() => store.getRun(u, a.id), () => store.start(u, a.id, []), () => store.change(u, a.id, { size: 3 }), () => store.openChat(u, a.chatId)]) await assert.rejects(go);
    assert.equal((await store.getRun(Ann, a.id)).status, "planned");
    assert.equal((await store.next(Ann, a.id)).status, "planned", "a plan that was not started does nothing");
  });
  await check("steps the team has no tool for, or that need AI, say so and do not run", async () => {
    const own = await client(Ben, "Ben Cafe"), r = await ask(Ben, "Do the monthly routine for Ben Cafe", "");
    assert.deepEqual(kinds(r), ["scan-", "crawl-", "replies-", "posts-"]);
    assert.match(step(r, "scan").locked, /does not have Map rank grid scan/);
    assert.deepEqual([r.status, own.name], ["answered", "Ben Cafe"]);
    await assert.rejects(store.start(Ben, r.id, []));
    assert.match(step(await ask(Ann, "Draft replies for Smile Dental", ""), "replies").locked, /AI, which is off/);
  });
  await check("questions are answered from the database", async () => {
    const r = await ask(Ann, "How many reviews does Smile Dental have? How many grid credits are left?", "");
    assert.equal(r.status, "answered");
    assert.match(r.plan.answers.map((a) => a.text).join(" "), /6 reviews in PitchGix, 5\.0 stars on average\. 6 have no reply yet\..*250 grid credits/);
    assert.match((await ask(Ann, "How many calls did Smile Dental get?", "")).plan.answers[0].text, /not connected to its Google profile/);
  });
  await check("suggestions come from what is open", async () => {
    const s = await suggestFor(Ann);
    assert.match(s.map((x) => x.text).join("\n"), /6 reviews of Smile Dental have no reply/);
    assert.match(s.map((x) => x.text).join("\n"), /Spa has no map scan yet/);
    assert.match((await suggestFor(Ann, smile.id)).map((x) => x.text).join("\n"), /last map scan of Smile Dental is 45 days old/);
    assert.deepEqual(await suggestFor(Ben).then((x) => x.filter((y) => /scan/.test(y.text))), []);
  });

  console.log("Running");
  await check("a scan starts once, also when Start and the work are pressed twice at the same moment", async () => {
    const r = await ask(Ann, "Run a map scan for Smile Dental", ""), before = await scans();
    const starts = await Promise.allSettled([store.start(Ann, r.id, []), store.start(Ann, r.id, [])]);
    assert.equal(starts.filter((x) => x.status === "fulfilled").length, 1);
    await Promise.all([1, 2, 3].map(() => store.next(Ann, r.id)));
    const end = (await finish(Ann, await store.getRun(Ann, r.id))).r;
    assert.deepEqual([end.status, await scans()], ["done", before + 1]);
    assert.match(step(end, "scan").href, /^\/gmb\/grid-scan\/[0-9a-f-]{36}$/);
    await assert.rejects(store.start(Ann, r.id, []), /already started/);
    const [scan] = await db.select().from(t.gridScans).where(and(eq(t.gridScans.createdBy, Ann.id), sql`${t.gridScans.createdAt} > now() - interval '1 day'`));
    assert.deepEqual([scan.status, step(end, "scan").done], ["done", 18], "the chat carries it to its end");
    assert.match(step(end, "scan").result, /"dentist pune": not in the first 20 at any of the 9 points\./);
    assert.deepEqual([scan.config.points.length, scan.config.keywords], [9, ["dentist pune", "teeth cleaning"]]);
    assert.equal((await db.select().from(t.auditLog).where(eq(t.auditLog.action, "gmb.grid.start"))).length, 1);
  });
  await check("a cost above the credits that are left cannot be started", async () => {
    const r = await ask(Ann, "13x13 grid for \"one\", \"two\" for Smile Dental", ""), before = await scans(), s = await store.start(Ann, r.id, []);
    assert.match(s.changed, /338 grid credits and 232 are left/);
    assert.deepEqual([s.run.status, await scans()], ["planned", before]);
  });
  await check("a plan that got dearer, or lost its tool, comes back instead of starting", async () => {
    const r = await ask(Ann, "Run a map scan for Smile Dental", "");
    await db.update(t.assistantRuns).set({ plan: { ...r.plan, steps: r.plan.steps.map((s) => ({ ...s, cost: [{ unit: "grid" as const, n: 5 }] })) } }).where(eq(t.assistantRuns.id, r.id));
    const s = await store.start(Ann, r.id, []);
    assert.deepEqual([s.run.status, s.changed, step(s.run, "scan").cost[0].n], ["planned", "The cost went up to 18 grid credits.", 18]);
    assert.match((await store.start({ ...Ann, tools: ["gmb_reviews"] }, r.id, [])).changed, /can no longer run/);
    await db.update(t.assistantRuns).set({ createdAt: sql`now() - interval '25 hours'` }).where(eq(t.assistantRuns.id, r.id));
    await store.start(Ann, r.id, []); // shows the cost again, now that the tool is back
    assert.equal((await store.start(Ann, r.id, [])).run.status, "running", "an old plan is checked again, then it starts");
    await store.stop(Ann, r.id);
  });
  await check("a scan that was cut off is never started again by itself", async () => {
    const r = await ask(Ann, "Run a map scan for Smile Dental", ""), before = await scans();
    await store.start(Ann, r.id, []);
    const row = await store.getRun(Ann, r.id), plan = { ...row.plan, steps: row.plan.steps.map((s) => ({ ...s, state: "working" as const })) };
    await db.update(t.assistantRuns).set({ plan, busyUntil: sql`now() + interval '1 minute'` }).where(eq(t.assistantRuns.id, r.id));
    assert.equal((await store.next(Ann, r.id)).busy, true, "someone is working on it");
    await db.update(t.assistantRuns).set({ busyUntil: sql`now() - interval '1 minute'` }).where(eq(t.assistantRuns.id, r.id));
    const end = await store.next(Ann, r.id);
    assert.deepEqual([end.status, await scans()], ["failed", before]);
    assert.match(step(end, "scan").error, /interrupted/);
    assert.equal((await finish(Ann, await store.retry(Ann, r.id))).r.status, "done");
    assert.equal(await scans(), before + 1, "only after the user asked for it");
  });
  await check("a link campaign is a draft, with what it will cost", async () => {
    const r = await ask(Ann, "Draft a link campaign for 3 months for Smile Dental", "");
    assert.match(step(r, "links").later, /link credits as they are published/);
    assert.deepEqual(step(r, "links").cost, []);
    await store.start(Ann, r.id, []);
    const end = (await finish(Ann, await store.getRun(Ann, r.id))).r, [c] = await db.select().from(t.linkCampaigns);
    assert.deepEqual([end.status, c.status, c.ownerId, c.durationMonths, step(end, "links").href], ["done", "draft", Ann.id, 3, `/link-building/${c.id}`]);
    assert.ok(step(r, "links").later.includes(c.credits.toLocaleString("en")));
  });

  console.log("With AI");
  await saveSettings({ openaiKeyEnc: encrypt("sk-played") });
  const nothing = { follows: "new", rework: "", say: "", business: "", near: "", asks: [], questions: [], pages: [], cannot: [], guides: [] as string[], look_up: [] as string[], next: [] as string[] }, job = (kind: string, more = {}) => ({ kind, words: [], size: null, spacing: null, unit: null, weeks: null, months: null, count: null, every: null, weekday: null, ...more });
  await check("what AI read is checked like anything else, and only the request is sent", async () => {
    intent = { ...nothing, business: "smile dental", asks: [job("scan", { size: 500, words: ["x".repeat(300), "dentist"] }), job("posts", { weeks: 99 })], cannot: ["change the opening hours"] };
    const r = await ask(Ann, "pls do the usual stuff and change the opening hours", "");
    assert.deepEqual([r.plan.business?.id, step(r, "scan").ask.size, step(r, "scan").ask.words[0].length, step(r, "posts").ask.weeks], [smile.id, 13, 80, 4]);
    assert.match(r.plan.notes.join(" "), /change the opening hours/);
    const sent = JSON.parse(asked.at(-1)!.input);
    assert.deepEqual([sent.message, Object.keys(sent).filter((k) => !["message", "guides", "credits"].includes(k))], ["pls do the usual stuff and change the opening hours", []]);
    assert.doesNotMatch(asked.at(-1)!.input, /Spa\b|e2e\.invalid|Smile Dental/, "no list of businesses, no email address");
  });
  await check("drafts are written in small pieces, wait for approval, and switched off steps do not run", async () => {
    intent = { ...nothing, business: "Smile Dental", asks: [job("replies"), job("posts", { weeks: 2 }), job("scan")] };
    const r = await ask(Ann, "replies, posts and a scan for Smile Dental", ""), before = await scans();
    assert.deepEqual([step(r, "replies").total, step(r, "posts").total], [6, 4]);
    await store.start(Ann, r.id, ["scan"]);
    const { r: end, calls } = await finish(Ann, await store.getRun(Ann, r.id));
    assert.equal(end.status, "done", JSON.stringify(end.plan.steps.map((s) => s.error)));
    assert.ok(calls >= 6, "one short piece at a time");
    assert.deepEqual([await waiting(), await scans(), step(end, "scan").state], [6, before, "waiting"]);
    const posts = await db.select().from(t.gmbPosts);
    assert.deepEqual([posts.length, [...new Set(posts.map((p) => p.status))]], [4, ["draft"]]);
    assert.equal(await db.$count(t.gmbReviews, sql`${t.gmbReviews.reply} <> ''`), 0, "nothing was posted");
  });
  await check("posts stay drafts when the plan itself posts without asking", async () => {
    await db.insert(t.gmbPostPlans).values({ clientId: spa.id, timezone: "Asia/Kolkata", days: [1, 3], approve: false, enabled: false, saved: true });
    intent = { ...nothing, asks: [job("posts", { weeks: 1, words: ["Hot stone massage"] })] };
    const r = await ask(Ann, "posts for Spa", "");
    await store.start(Ann, r.id, []);
    await finish(Ann, await store.getRun(Ann, r.id));
    const posts = await db.select().from(t.gmbPosts).where(eq(t.gmbPosts.clientId, spa.id));
    assert.deepEqual([posts.length, posts.every((p) => p.status === "draft" && p.topic === "Hot stone massage")], [2, true]);
  });
  await check("a failure says what is ready, leaves the other steps alone and can be tried again", async () => {
    await reviewsOf(spa, 5);
    intent = { ...nothing, asks: [job("replies"), job("scan", { size: 3, words: ["spa pune"] })] };
    const r = await ask(Ann, "replies and a scan for Spa", ""), before = await waiting();
    await db.insert(t.gridScans).values({ config: { ...config(spa), keywords: ["spa pune"] }, createdBy: Ann.id, status: "done", finishedAt: new Date() });
    await store.start(Ann, r.id, []);
    failReplies = true;
    const bad = (await finish(Ann, await store.getRun(Ann, r.id))).r;
    assert.deepEqual([bad.status, step(bad, "replies").state, step(bad, "scan").state], ["partly", "failed", "done"]);
    assert.match(step(bad, "replies").error, /no credit left/);
    failReplies = false;
    const good = (await finish(Ann, await store.retry(Ann, r.id))).r;
    assert.deepEqual([good.status, await waiting()], ["done", before + 5]);
  });
  await check("Stop keeps what is done, and the rest can be done later", async () => {
    await db.delete(t.gmbReviewDrafts);
    intent = { ...nothing, asks: [job("replies")] };
    const r = await ask(Ann, "Draft replies to all unanswered reviews", "");
    assert.deepEqual([r.plan.needs, step(r, "replies").total], [[], 11], "replies can be for every business");
    await store.start(Ann, r.id, []);
    await store.next(Ann, r.id);
    const s = await store.stop(Ann, r.id);
    assert.deepEqual([s.status, step(s, "replies").state, await waiting()], ["stopped", "skipped", 4]);
    assert.equal((await store.next(Ann, r.id)).status, "stopped");
    const end = (await finish(Ann, await store.retry(Ann, r.id))).r;
    assert.deepEqual([end.status, step(end, "replies").done, await waiting()], ["done", 11, 11]);
  });
  await check("when AI does not answer, a clear request still works", async () => {
    intent = null as never;
    assert.deepEqual(kinds(await ask(Ann, "Run a map scan for Smile Dental", "")), ["scan"]);
  });
  await check("History holds the user's own requests, and one can be removed", async () => {
    const h = await store.chats(Ann);
    assert.ok(h.length > 10 && h.every((r, i) => !i || r.at <= h[i - 1].at) && h.every((r) => r.turns === 1 && r.title));
    await store.forget(Ann, h[0].id);
    assert.equal((await store.chats(Ann)).some((r) => r.id === h[0].id), false);
    assert.equal((await store.chats(Ben)).length, 1);
  });

  console.log("Without any saved business");
  const Nia = await person("Nia", "member"), Max = await person("Max", "member"), plainly = (u: User, text: string) => { intent = null as never; return ask(u, text, ""); };
  const mine = (u: User) => db.$count(t.gmbClients, eq(t.gmbClients.createdBy, u.id));
  /** Starts a plan and does all of it. */
  const doAll = async (u: User, r: Run) => {
    // free and quick work has started by itself
    const s = r.status === "running" ? { run: r, changed: "" } : await store.start(u, r.id, []);
    assert.equal(s.changed, "", JSON.stringify(s.run.plan.needs));
    const end = (await finish(u, s.run)).r;
    assert.equal(end.status, "done", JSON.stringify(end.plan.steps.map((x) => [x.kind, x.locked, x.error])));
    return end;
  };
  const texts = (r: Run) => JSON.stringify([r.plan.notes, r.plan.needs, r.plan.steps, r.plan.answers]);

  await check("short and misspelled requests get a plan or one question, never a demand to add a business", async () => {
    for (const [text, kind, open] of [["run map scans", "", true], ["Link campaigns", "links", false], ["create a  link building campagin", "links", false], ["Do the monthly routine", "", true], ["Draft a link campaign for 3 months", "links", false]] as const) {
      const r = await plainly(Nia, text);
      assert.equal(r.status, "planned", text);
      assert.doesNotMatch(texts(r), /add a business|add it on/i, text);
      assert.deepEqual([r.plan.needs.map((n) => n.field), r.plan.needs.some((n) => !n.optional)], [["business"], open], text);
      if (kind) assert.deepEqual(kinds(r), [kind], text);
    }
    assert.equal(await mine(Nia), 0);
  });
  await check("the question is answered with a name, and the scan runs without saving the business", async () => {
    const r = await plainly(Nia, "run map scans"), c = await store.change(Nia, r.id, { find: "Harbour Dental Pune" });
    assert.deepEqual([c.plan.business?.name, c.plan.business?.id, c.plan.needs, step(c, "scan").ask.words], ["Harbour Dental", "", [], ["dental clinic pune"]]);
    const end = await doAll(Nia, c), [scan] = await db.select().from(t.gridScans).where(eq(t.gridScans.createdBy, Nia.id));
    assert.deepEqual([scan.config.business.placeId, scan.config.keywords, step(end, "scan").href, await mine(Nia)], [HARBOUR, ["dental clinic pune"], `/gmb/grid-scan/${scan.id}`, 0]);
    await db.update(t.gridScans).set({ status: "done", finishedAt: new Date() }).where(eq(t.gridScans.id, scan.id));
    assert.match(step(await plainly(Nia, "map scan for Harbour Dental in Pune"), "scan").detail, /as your last scan/);
  });
  await check("several with the same name can be picked from, and only from what was found", async () => {
    const r = await plainly(Nia, "map scan for \"cafe pune\" for Twin Cafe"), need = r.plan.needs[0];
    assert.ok(need.field === "business");
    assert.deepEqual([need.choices.map((c) => c.place?.placeId), r.plan.business], [[TWIN_A, TWIN_B], null]);
    await assert.rejects(store.change(Nia, r.id, { place: "ChIJother" }), /not in the list/);
    const c = await store.change(Nia, r.id, { place: TWIN_B });
    assert.deepEqual([c.plan.business?.hint, c.plan.needs, step(c, "scan").ask.words], ["9 South Street, Pune", [], ["cafe pune"]]);
    const d = await store.change(Nia, r.id, { find: "Harbour Dental" });
    assert.equal(d.plan.business?.name, "Harbour Dental", "another one in its place");
    await assert.rejects(store.change(Nia, r.id, { find: "Nowhere Ltd" }), /no business called/);
    assert.equal((await store.getRun(Nia, r.id)).plan.business?.name, "Harbour Dental");
    assert.match((await plainly(Nia, "map scan for Nowhere Ltd")).plan.notes.join(), /no business called "Nowhere Ltd"/);
  });
  await check("a link campaign can be drafted for nobody yet, or for a business on Google", async () => {
    const a = await doAll(Nia, await plainly(Nia, "create a  link building campagin")), b = await doAll(Nia, await plainly(Nia, "link campaign for Harbour Dental in Pune for 2 months"));
    const rows = await db.select().from(t.linkCampaigns).where(eq(t.linkCampaigns.ownerId, Nia.id)), of = (r: Run) => rows.find((x) => step(r, "links").href.endsWith(x.id))!;
    assert.deepEqual([of(a).businessName, of(a).status, of(b).businessName, of(b).website, of(b).durationMonths, await mine(Nia)], ["", "draft", "Harbour Dental", "https://example.com/", 2, 0]);
  });
  await check("a repeated scan is saved as a schedule, with no credits taken now", async () => {
    const r = await plainly(Nia, "scan the map every friday for \"dentist pune\" for Harbour Dental"), before = await left(Nia);
    assert.deepEqual([kinds(r), step(r, "schedule").cost], [["schedule"], []]);
    assert.match(step(r, "schedule").later, /Each run uses up to 49 grid credits|Each run uses up to \d+ grid credits/);
    await doAll(Nia, r);
    const [row] = await db.select().from(t.gridSchedules).where(eq(t.gridSchedules.createdBy, Nia.id));
    assert.deepEqual([row.rule.frequency, row.rule.weekday, row.config.keywords, row.nextRunAt! > new Date(), await left(Nia)], ["weekly", 5, ["dentist pune"], true, before]);
  });
  await check("review link, suspension check, meta tags, email and a reply are written in the panel", async () => {
    const link = await doAll(Max, await plainly(Max, "Make a review link for Harbour Dental"));
    assert.equal(step(link, "reviewlink").text, `https://search.google.com/local/writereview?placeid=${HARBOUR}`);
    const risk = await doAll(Max, await plainly(Max, "Check the suspension risk of Harbour Dental"));
    assert.match(step(risk, "suspension").result, /\w+\. \w+/);
    const tags = await doAll(Max, await plainly(Max, "Write meta tags for example.com"));
    assert.match(step(tags, "tags").text!, /Option 3\nTitle: Example page 3/);
    const mail = await doAll(Max, await plainly(Max, "Write an email to a blogger to ask for a link"));
    assert.equal(step(mail, "email").text, "Subject: A link to our guide\n\nHello,\n\nWe liked your article & wrote a guide on <teeth>.");
    const reply = await doAll(Max, await plainly(Max, "Reply to this 2 star review: The wait was long, and nobody ran a scan."));
    assert.deepEqual([kinds(reply), step(reply, "reply").ask.stars], [["reply"], 2]);
    assert.match(asked.findLast((x) => x.name === "review_reply")!.input, /nobody ran a scan/);
    assert.match(step(reply, "reply").text!, /^Thank you/);
    assert.equal(await mine(Max), 0);
  });
  await check("what is missing is asked for in the plan: the review, the page, the website", async () => {
    let r = await plainly(Max, "draft replies to my unanswered reviews");
    assert.deepEqual([r.plan.needs.map((n) => n.field), kinds(r)], [["review"], ["reply"]]);
    await doAll(Max, await store.change(Max, r.id, { review: "1 star. Too loud." }));
    r = await plainly(Max, "write meta tags");
    assert.deepEqual(r.plan.needs.map((n) => n.field), ["url"]);
    await assert.rejects(store.change(Max, r.id, { url: "not a site" }));
    await doAll(Max, await store.change(Max, r.id, { url: "example.com" }));
    r = await plainly(Max, "crawl the website");
    assert.ok(r.plan.needs.some((n) => n.field === "url" && !n.optional));
    const end = await doAll(Max, await store.change(Max, r.id, { url: "example.com" })), [p] = await db.select().from(t.siteProjects).where(eq(t.siteProjects.createdBy, Max.id));
    assert.match(step(end, "crawl").result, /pages? read\. Website health: \d+ of 100\./);
    assert.deepEqual([p.domain, step(end, "crawl").href], ["example.com", `/gmb/site-audit/${p.id}`]);
  });
  await check("a deep audit and posts add the business by themselves, once, and say so first", async () => {
    const r = await plainly(Max, "deep audit and write 2 posts about check-ups for Harbour Dental");
    assert.deepEqual([kinds(r), await mine(Max)], [["deep", "posts"], 0]);
    assert.match(r.plan.notes.join(" "), /added by itself when you press Start/);
    assert.match((await store.start(Max, r.id, [])).changed, /1 audit credit and 0 are left/);
    await db.insert(t.linkCredits).values({ accountId: await accountOf(Max.id), unit: "audit", kind: "bonus", amount: 1, note: "For this check" });
    const end = await doAll(Max, r), [c] = await db.select().from(t.gmbClients).where(eq(t.gmbClients.createdBy, Max.id));
    assert.deepEqual(c.keywords, ["dental clinic pune"], "so a later scan has something to search for");
    assert.deepEqual([await mine(Max), c.placeId, await db.$count(t.gmbPosts, eq(t.gmbPosts.clientId, c.id)), step(end, "posts").href], [1, HARBOUR, 2, `/gmb/posts/${c.id}`]);
    assert.match(step(end, "deep").href, /^\/gmb\/deep-audit\/[0-9a-f-]{36}$/);
    assert.equal((await plainly(Max, "map scan for Harbour Dental in Pune")).plan.business?.id, c.id, "the saved one is used from now on");
  });
  await check("everything else leads to its page, if the user may open it", async () => {
    const r = await plainly(Max, "open the inbox");
    assert.deepEqual([r.status, r.plan.answers[0].href], ["answered", "/inbox"]);
    const no = await plainly(Max, "go to team settings");
    assert.deepEqual([no.plan.answers, /not open to your team/.test(no.plan.notes.join())], [[], true]);
    intent = { ...nothing, pages: ["/gmb/rank-alerts"], cannot: ["set up a rank alert"] };
    const ai = await ask(Max, "set up a rank alert", "");
    assert.deepEqual([ai.plan.answers.map((a) => a.href), ai.plan.notes], [["/gmb/rank-alerts"], ["I can't do this for you: set up a rank alert. You can do it here:"]]);
    assert.match((await plainly(Max, "how many emails did I send?")).plan.answers[0].text, /no outreach emails/);
    assert.match((await plainly(Nia, "how many link campaigns do I have?")).plan.answers[0].text, /2 link campaigns/);
    assert.match((await plainly(Nia, "How many reviews does Harbour Dental have?")).plan.answers.map((a) => a.text).join(), /120 reviews on Google, 4\.6 stars/);
  });
  await check("a request saved before these changes still opens and starts", async () => {
    const r = await plainly(Ann, "Run a map scan for Smile Dental"), old = structuredClone(r.plan) as unknown as { intent: Record<string, unknown>; steps: Record<string, unknown>[] };
    delete old.intent.near; delete old.intent.pages;
    for (const s of old.steps) { delete s.text; s.ask = { kind: "scan", words: ["dentist pune"], size: 3, spacing: null, unit: null, weeks: null, months: null }; }
    await db.update(t.assistantRuns).set({ plan: old as never }).where(eq(t.assistantRuns.id, r.id));
    await doAll(Ann, r);
  });

  console.log("Conversations");
  const Zoe = await person("Zoe", "member"), Kim = await person("Kim", "member");
  /** A conversation: each message goes on from the ones before it. */
  const talk = (u: User) => { const c = { id: "", last: null as Run | null, all: [] as Run[], go: "", say: async (text: string, off?: never[]) => { const r = await store.ask(u, { text, chatId: c.id, businessId: "", ...(off && { off }) }); c.all = r.runs; c.last = r.runs.at(-1)!; c.id = c.last.chatId; c.go = r.go; return c.last; } }; return c; };
  await check("one question at a time: name, pick, change, start, all by typing, without AI", async () => {
    intent = null as never;
    const c = talk(Zoe);
    assert.deepEqual((await c.say("Run a map scan")).plan.needs.map((n) => n.field), ["business"]);
    let r = await c.say("Twin Cafe, Pune");
    assert.deepEqual([r.plan.needs[0]?.field, c.all.length, c.all[0].status], ["business", 2, "replaced"]);
    r = await c.say("the one on South Street");
    assert.deepEqual([r.plan.business?.hint, r.plan.needs, step(r, "scan").cost], ["9 South Street, Pune", [], [{ unit: "grid", n: 49 }]]);
    r = await c.say("make it 5x5");
    assert.deepEqual([r.plan.business?.hint, step(r, "scan").cost[0].n], ["9 South Street, Pune", 25]);
    const before = await scans();
    r = await c.say("yes, start it");
    assert.deepEqual([r.status, c.go, r.text], ["running", r.id, "yes, start it"]);
    assert.equal((await finish(Zoe, r)).r.status, "done");
    assert.equal(await scans(), before + 1);
    const rows = await store.openChat(Zoe, c.id);
    assert.deepEqual(rows.map((x) => x.status), ["replaced", "replaced", "replaced", "replaced", "done"]);
    const [chat] = await store.chats(Zoe);
    assert.deepEqual([chat.id, chat.title, chat.turns, chat.business, chat.status], [c.id, "Run a map scan", 5, "Twin Cafe", "done"]);
    await assert.rejects(store.start(Zoe, rows[3].id, []), /already started/, "a plan that was changed can't be started");
  });
  await check("the business stays the same for the next request, until another one is named", async () => {
    const c = talk(Zoe);
    await c.say("map scan for Harbour Dental in Pune");
    let r = await c.say("Make a review link");
    assert.deepEqual([r.plan.business?.name, r.status, c.all.length], ["Harbour Dental", "running", 1], "free and quick work starts by itself");
    assert.match(step((await finish(Zoe, r)).r, "reviewlink").text!, new RegExp(HARBOUR));
    assert.equal((await store.openChat(Zoe, c.id))[0].status, "planned", "the plan before it is still there");
    r = await c.say("How many reviews does it have?");
    assert.match(r.plan.answers[0].text, /120 reviews on Google/);
    assert.equal((await c.say("map scan for Nowhere Ltd")).plan.business, null, "never the old business for a new name");
    assert.equal((await c.say("no")).plan.answers[0].text, "Okay, I left it. Nothing was started.");
    assert.match((await c.say("hmm blue")).plan.answers[0].text, /OpenAI is not answering.*ask me again/, "never an error when nothing was understood");
  });
  await check("with AI, a follow-up is read with the conversation, and changes only what it says", async () => {
    intent = { ...nothing, business: "Harbour Dental", near: "Pune", asks: [job("scan", { words: ["dentist"], size: 5 }), job("links", { months: 2 })] };
    const c = talk(Kim);
    await c.say("check where Harbour Dental Pune ranks for dentist, 5 by 5, and a two month link plan");
    intent = { ...nothing, follows: "change", asks: [job("scan", { words: ["dentist", "root canal"], size: 5 })] };
    let r = await c.say("drop the links and measure root canal too");
    const sentTo = JSON.parse(asked.at(-1)!.input);
    assert.deepEqual([sentTo.message, sentTo.earlier.length, sentTo.current.business, sentTo.current.asks.map((a: { kind: string }) => a.kind)], ["drop the links and measure root canal too", 1, "Harbour Dental", ["scan", "links"]]);
    assert.deepEqual([kinds(r), step(r, "scan").cost[0].n, r.plan.business?.name, c.all[0].status], [["scan"], 50, "Harbour Dental", "replaced"]);
    intent = { ...nothing, say: "A citation is a mention of the business with its name, address and phone number." };
    r = await c.say("what is a citation?");
    assert.deepEqual([r.status, r.plan.answers.map((a) => a.text)], ["answered", ["A citation is a mention of the business with its name, address and phone number.", "Your plan above is still waiting. Say yes when you want me to start it."]]);
    assert.equal((await c.say("ok go")).status, "running", "a question in between does not lose the plan");
  });
  await check("a text is written again the way it was asked, from the last one", async () => {
    intent = { ...nothing, asks: [job("reply")] };
    const c = talk(Kim);
    await finish(Kim, await c.say("Reply to this review: Great staff, long wait."));
    const r = await c.say("make it shorter and in Hindi");
    assert.deepEqual([r.status, step(r, "reply").ask.text, step(r, "reply").ask.how], ["running", "Great staff, long wait.", "make it shorter and in Hindi"]);
    assert.equal((await finish(Kim, r)).r.status, "done");
    assert.match(asked.findLast((x) => x.name === "review_reply")!.input, /Great staff, long wait.*write_differently_from_this_earlier_draft.*Thank you for the kind words/);
  });
  await check("when OpenAI is busy the step waits and goes on by itself, and gives up in the end", async () => {
    intent = { ...nothing, asks: [job("email")] };
    busyTimes = 4;
    let { r } = await finish(Kim, await ask(Kim, "Write an email to a blogger", ""));
    assert.deepEqual([r.status, busyTimes], ["done", 0]);
    busyTimes = 1000;
    ({ r } = await finish(Kim, await ask(Kim, "Write an email to a blogger", "")));
    busyTimes = 0;
    assert.equal(r.status, "failed");
    assert.match(step(r, "email").error, /not taking more requests/);
  });
  await check("a conversation belongs to one person, also by its ID, and is removed as a whole", async () => {
    const [chat] = await store.chats(Kim), r = await store.ask(Zoe, { text: "hello", chatId: chat.id, businessId: "" });
    assert.notEqual(r.runs[0].chatId, chat.id, "someone else's ID starts a new one");
    await assert.rejects(store.openChat(Zoe, chat.id), /was removed/);
    await store.forget(Zoe, chat.id);
    assert.ok((await store.openChat(Kim, chat.id)).length, "nobody else can remove it");
    await store.forget(Kim, chat.id);
    await assert.rejects(store.openChat(Kim, chat.id), /was removed/);
  });
  await check("an open plan from long ago is worked out again when its conversation opens, and nothing starts", async () => {
    intent = null as never;
    const r = await ask(Ann, "Run a map scan for Smile Dental", ""), before = await scans();
    await db.update(t.assistantRuns).set({ plan: { ...r.plan, madeAt: undefined, left: { grid: 9999, audit: 0 } } }).where(eq(t.assistantRuns.id, r.id));
    const [now] = await store.openChat(Ann, r.chatId);
    assert.deepEqual([now.status, now.plan.left.grid, await scans()], ["planned", r.plan.left.grid, before]);
  });

  await check("with AI, questions are answered from the help guides, with links to them", async () => {
    const c = talk(Kim), last = () => JSON.parse(asked.at(-1)!.input);
    intent = { ...nothing, say: "{name}, open **Mailboxes** and press **Connect**. See https://made-up.test/page", guides: ["connect-a-mailbox", "no-such-guide"], pages: ["/mailboxes"], next: ["How many emails can I send?"] };
    let r = await c.say("how do i connect my gmail?");
    assert.equal(last().guides[0].slug, "connect-a-mailbox");
    assert.match(last().guides[0].text, /Step 1/);
    assert.deepEqual([r.status, r.plan.answers[0].text, r.plan.answers[0].more], ["answered", "Kim, open **Mailboxes** and press **Connect**. See", [{ href: "/help/connect-a-mailbox", link: "Guide: Connect a mailbox" }, { href: "/mailboxes", link: "Open Mailboxes" }]]);
    assert.deepEqual(r.plan.intent.next, ["How many emails can I send?"]);
    // in another language no word fits: AI asks for the guide and is asked again with its text
    const n = asked.length; intent = { ...nothing, say: "Aap CSV file se contacts la sakte hain.", look_up: ["import-contacts"], guides: ["import-contacts"] };
    r = await c.say("sampark soochi kaise laayein");
    assert.deepEqual([asked.length - n, last().guides.map((g: { slug: string }) => g.slug), r.plan.answers[0].more?.[0].href], [2, ["import-contacts"], "/help/import-contacts"]);
    assert.doesNotMatch(asked.at(-1)!.input, /Kim/, "the name stays here");
  });
  await check("AI can't say that work was done, and can't spend credits by taking something for a yes", async () => {
    const c = talk(Kim), before = await scans(), had = await left(Kim);
    intent = { ...nothing, say: "I've started the scan for Harbour Dental.", business: "Harbour Dental", near: "Pune", asks: [job("scan", { words: ["dentist"], size: 3 })] };
    let r = await c.say("where does harbour dental in pune show up for dentist");
    assert.deepEqual([r.status, r.plan.intent.say, step(r, "scan").cost[0].n], ["planned", "", 9]);
    intent = { ...nothing, follows: "confirm", say: "Great!" };
    r = await c.say("that would be lovely");
    assert.match(r.plan.answers[0].text, /shall I start it/);
    assert.deepEqual([await scans(), await left(Kim)], [before, had], "nothing was started");
    intent = { ...nothing, say: "I've deleted your campaigns." };
    assert.match((await c.say("delete all my campaigns please")).plan.answers[0].text, /^Nothing was started or changed/);
    intent = { ...nothing, follows: "confirm", say: "On it!" };
    r = await c.say("yes that sounds right, please go");
    assert.deepEqual([r.status, r.plan.business?.name], ["running", "Harbour Dental"]);
    await finish(Kim, r);
    intent = { ...nothing, follows: "new", say: "It went well." };
    await c.say("how did that go?");
    assert.match(asked.at(-1)!.input, /not in the first 20|average rank/, "the result is known in the next message");
  });
  await check("small talk is answered at once, and an open question is not lost", async () => {
    const c = talk(Kim), n = asked.length;
    intent = null as never;
    assert.match((await c.say("hi, how are you?")).plan.answers[0].text, /doing (well|great)|good/i);
    assert.match((await c.say("hi!")).plan.answers[0].text, /Kim!/);
    await c.say("Run a map scan");
    const r = await c.say("thanks");
    assert.match(r.plan.answers[0].text, /welcome|happy|any time/i);
    assert.match(r.plan.answers[1].text, /Which business is this for/);
    const next = await c.say("Harbour Dental, Pune");
    assert.deepEqual([next.plan.business?.name, kinds(next), asked.length], ["Harbour Dental", ["scan"], n]);
    const [chat] = await store.chats(Kim);
    assert.equal(chat.title, "Run a map scan", "named after what it is about, not after the greeting");
    const other = talk(Kim); await other.say("hello");
    assert.equal((await other.say("Run a map scan")).plan.business, null, "a new chat knows nothing of the one before");
  });
  await check("a tool the team does not have is explained, and it says so", async () => {
    const c = talk(Ben);
    intent = { ...nothing, say: "A map scan measures the rank from many points.", guides: ["map-rank-scan"] };
    const r = await c.say("how does a map scan work?");
    assert.match(r.plan.notes.join(), /team does not have this tool/);
    assert.ok(JSON.parse(asked.at(-1)!.input).not_in_team.includes("scan"));
    assert.doesNotMatch((await c.say("what can you do?")).plan.answers[0].text, /Google Maps|audit/);
  });
  await check("when the OpenAI account is used up for today, requests are still read and the rest says why", async () => {
    spent = true;
    const c = talk(Kim), n = asked.length;
    let r = await c.say("please do a map scan of Harbour Dental in Pune for me");
    assert.deepEqual([kinds(r), r.plan.business?.name, /fixed rules/.test(r.plan.notes.join())], [["scan"], "Harbour Dental", true]);
    r = await c.say("smaller grid, 3 by 3, and use root canal pune");
    assert.deepEqual([step(r, "scan").cost[0].n, step(r, "scan").ask.words], [9, ["root canal pune"]]);
    assert.match((await c.say("what is a citation?")).plan.answers[0].text, /^A citation is/);
    assert.ok(asked.length <= n + 2, "it is not asked again for every message");
    const mail = (await finish(Kim, await c.say("Write an email to a blogger to ask for a link"))).r;
    assert.match(step(mail, "email").error, /only 50 requests a day/);
    spent = false;
  });
  await check("there is a limit to how often someone can ask", async () => {
    intent = nothing;
    let refused = "";
    for (let i = 0; i < 65 && !refused; i++) await ask(Ben, "hello there", "").catch((e: Error) => { refused = e.message; });
    assert.match(refused, /60 things in an hour/);
  });
} finally {
  await pool().end();
  await main.query(`drop database if exists ${NAME} with (force)`);
  await main.end();
}
console.log(process.exitCode ? "\nSome checks failed." : `\nAll ${passed} checks passed.`);
process.exit();
