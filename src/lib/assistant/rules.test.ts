import assert from "node:assert/strict";
import test from "node:test";
import { canStart, changedFor, endOf, joinScan, mapsLinkIn, nameIn, newAsk, readPlainly, reviewIn, shortOf, tidyIntent, totals, urlIn, wholeIntent, wordsIn } from "./rules";
import { PAGES, canOpen } from "./pages";
import type { Plan, Step, StepKind } from "./types";

const kinds = (text: string, name = "") => readPlainly(text, name).asks.map((a) => a.kind);
const step = (kind: StepKind, more: Partial<Step> = {}): Step => ({
  kind, title: kind, detail: "", cost: [], later: "", locked: "", off: false, ask: newAsk(kind), state: "waiting", done: 0, total: 1, result: "", error: "", href: "", ...more,
});
const plan = (steps: Step[], more: Partial<Plan> = {}): Plan => ({ intent: wholeIntent({}), business: null, answers: [], notes: [], needs: [], steps, left: { grid: 100, audit: null }, ...more });

test("reads each kind of work from plain words", () => {
  assert.deepEqual(kinds("Run a map scan"), ["scan"]);
  assert.deepEqual(kinds("7x7 grid for \"dentist pune\""), ["scan"]);
  assert.deepEqual(kinds("Run a deep audit"), ["deep"]);
  assert.deepEqual(kinds("Audit the website"), ["crawl"]);
  assert.deepEqual(kinds("Do a site audit and an audit of the profile"), ["deep", "crawl"]);
  assert.deepEqual(kinds("Draft replies to my unanswered reviews"), ["replies"]);
  assert.deepEqual(kinds("Can you answer the new reviews?"), ["replies"]);
  assert.deepEqual(kinds("Write posts for the next 2 weeks"), ["posts"]);
  assert.deepEqual(kinds("Draft a link building campaign for 3 months"), ["links"]);
  assert.deepEqual(kinds("Do the monthly routine"), ["scan", "crawl", "replies", "posts"]);
  assert.deepEqual(kinds("Sing me a song"), []);
});
test("does not start what was ruled out", () => {
  assert.deepEqual(kinds("Scan the map but do not write posts"), ["scan"]);
  assert.deepEqual(kinds("Write posts, without a scan"), ["posts"]);
});
test("a question is answered, not turned into work", () => {
  const q = (s: string) => { const i = readPlainly(s); return [i.asks.length, ...i.questions]; };
  assert.deepEqual(q("How many calls did we get in the last 30 days?"), [0, "calls"]);
  assert.deepEqual(q("How many reviews need a reply?"), [0, "reviews"]);
  assert.deepEqual(q("What should I do next?"), [0, "next"]);
  assert.deepEqual(q("How many grid credits are left?"), [0, "credits"]);
  const both = readPlainly("How do we rank? Then run a 5x5 scan.");
  assert.deepEqual([both.questions, both.asks.map((a) => a.kind)], [["rank"], ["scan"]]);
});
test("the business's own name never starts a step", () => {
  assert.deepEqual(kinds("Run a map scan for Grid Post Audit Ltd", "Grid Post Audit Ltd"), ["scan"]);
});
test("reads sizes, distances, words and weeks", () => {
  const [scan] = readPlainly("9 x 9 grid, 2 km apart, for “plumber” and “emergency plumber”").asks;
  assert.deepEqual([scan.size, scan.spacing, scan.unit, scan.words], [9, 2, "km", ["plumber", "emergency plumber"]]);
  assert.equal(readPlainly("a 30-day post plan").asks[0].weeks, 4, "no more than the calendar plans ahead");
  assert.equal(readPlainly("write posts for next week").asks[0].weeks, 1);
  assert.equal(readPlainly("a 6 month link campaign").asks[0].months, 6);
  assert.deepEqual(wordsIn("keywords: roofer, roof repair and gutters."), ["roofer", "roof repair", "gutters"]);
  assert.deepEqual(wordsIn("Scan the map for my client's shop, it's new"), [], "an apostrophe is not a quote");
});
test("only values the tools accept are left", () => {
  const i = tidyIntent({ business: "  A   B ", near: "", pages: [], questions: [], cannot: ["", "make tea"], say: "", asks: [newAsk("scan", { size: 50, spacing: 90, words: ["a", "x1", "X1", "x2", "x3", "x4", "x5", "x6"] }), newAsk("scan", { size: 8 }), newAsk("posts", { weeks: 52 })] });
  assert.deepEqual([i.business, i.asks.length, i.cannot], ["A B", 2, ["make tea"]]);
  assert.deepEqual([i.asks[0].size, i.asks[0].spacing, i.asks[0].words.length, i.asks[1].weeks], [13, 8, 5, 4]);
});
test("a deep audit takes the scan in, when it can", () => {
  const i = readPlainly("Deep audit and a 7x7 grid for \"dentist\"");
  const one = joinScan(i, true);
  assert.deepEqual([one.joined, one.intent.asks.map((a) => [a.kind, a.size, a.words])], [true, [["deep", 7, ["dentist"]]]]);
  assert.equal(joinScan(i, false).joined, false, "without the tool the scan still runs");
  assert.equal(joinScan(readPlainly("audit and a 13x13 grid"), true).joined, false);
});
test("adds up only the steps that run, and says what is missing", () => {
  const steps = [step("scan", { cost: [{ unit: "grid", n: 81 }] }), step("deep", { cost: [{ unit: "grid", n: 49 }, { unit: "audit", n: 1 }] })];
  assert.deepEqual(totals(steps), [{ unit: "grid", n: 130 }, { unit: "audit", n: 1 }]);
  assert.match(shortOf(plan(steps)), /130 grid credits and 100 are left/);
  assert.equal(canStart(plan(steps)), false);
  assert.equal(canStart(plan([steps[0], { ...steps[1], off: true }])), true);
  assert.equal(canStart(plan([{ ...steps[0], locked: "no tool" }])), false);
  assert.equal(canStart(plan(steps, { left: { grid: null, audit: null } })), true, "no limit");
  assert.equal(canStart(plan([steps[0]], { needs: [{ field: "words", text: "" }] })), false);
});
test("a dearer plan or a lost tool is shown before the start", () => {
  const old = plan([step("scan", { cost: [{ unit: "grid", n: 49 }] })]), at = (n: number, locked = "") => plan([step("scan", { cost: [{ unit: "grid", n }], locked })]);
  assert.equal(changedFor(old, at(49)), "");
  assert.equal(changedFor(old, at(25)), "");
  assert.match(changedFor(old, at(81)), /81 grid credits/);
  assert.match(changedFor(old, at(49, "No tool.")), /can no longer run/);
});
test("how a run ended", () => {
  const s = (...states: Step["state"][]) => endOf(states.map((state) => step("scan", { state })));
  assert.equal(s("done", "waiting"), "running");
  assert.equal(s("done", "done"), "done");
  assert.equal(s("done", "failed"), "partly");
  assert.equal(s("failed"), "failed");
  assert.equal(s("done", "skipped"), "stopped");
  assert.equal(endOf([step("scan", { state: "done" }), step("posts", { off: true })]), "done");
});

test("reads the other tools' work, also short and misspelled", () => {
  for (const [text, want] of Object.entries({
    "run map scans": ["scan"], "Link campaigns": ["links"], "create a  link building campagin": ["links"], "Draft a link campaign for 3 months": ["links"], "get me some backlinks": ["links"],
    "Scan the map every Monday": ["schedule"], "weekly map scan for Smile Dental": ["schedule"], "check my websit": ["crawl"], "crawl example.com": ["crawl"], "run a site audit of https://example.com/a": ["crawl"],
    "Make a review link for Smile Dental": ["reviewlink"], "I need a QR code for reviews": ["reviewlink"], "Is there a risk of suspension? Check the suspension risk": ["suspension"], "check suspention risk for Smile Dental": ["suspension"],
    "Write meta tags for example.com/page": ["tags"], "meta description for example.com": ["tags"], "Write an email to a blogger to ask for a link": ["email"], "Draft an email about our new audit": ["email"],
    "Reply to this review: The scan was late and the audit was rude": ["reply"], "Write a reply to a 2 star review": ["reply"], "draft replies to all unanswered reviews": ["replies"],
    "every friday measure where Smile Dental in Pune ranks for dentist pune and root canal": ["schedule"], "I need a title and description for https://example.com/about": ["tags"], "write to a travel blogger and ask about a guest post": ["email"],
    "write a post about monsoon tips for Smile Dental": ["posts"], "Scan the map, write posts and draft a link campaign for Smile Dental in Pune": ["scan", "posts", "links"],
  })) assert.deepEqual(kinds(text), want, text);
});
test("finds the business that is named, and nothing else", () => {
  const n = (s: string) => { const x = nameIn(s); return x.near ? [x.name, x.near] : x.name; };
  assert.deepEqual(n("Run a map scan for Smile Dental in Pune"), ["Smile Dental", "Pune"]);
  assert.deepEqual(n("scan the map for Joe's Pizza, New York and write posts for the next 2 weeks"), ["Joe's Pizza", "New York"]);
  assert.equal(n("Draft a link campaign for Harbour Sports and Injury Clinic for 3 months"), "Harbour Sports and Injury Clinic");
  assert.equal(n("7x7 grid for \"dentist\" for The Coffee House every week"), "The Coffee House");
  assert.equal(n("How many reviews does Smile Dental have?"), "Smile Dental");
  assert.deepEqual([n("check whether Harbour Cafe in Leeds could get suspended"), n("Scan Smile Dental"), n("Audit The Tea Room in Bath, then write posts")], [["Harbour Cafe", "Leeds"], "Smile Dental", ["The Tea Room", "Bath"]]);
  for (const s of ["Run a Map Rank Grid Scan", "Open Google Business Profile", "Do Link Building", "How many calls did we get?", "Is Google on?", "Do I have new reviews?", "Write posts for the next 2 weeks", "Draft a link campaign for 3 months", "map scan for my business", "crawl for example.com", "meta tags for https://example.com/x", "replies for all reviews", "Do the monthly routine"]) assert.equal(n(s), "", s);
  const far = readPlainly("every friday measure where Smile Dental in Pune ranks for dentist pune and root canal");
  assert.deepEqual([far.business, far.near, far.asks[0].words], ["Smile Dental", "Pune", ["dentist pune", "root canal"]]);
  const link = "https://maps.app.goo.gl/AbC123";
  assert.deepEqual([mapsLinkIn(`scan ${link}, please`), urlIn(`scan ${link}`), readPlainly(`scan the map for ${link}`).business], [link, "", link]);
});
test("takes addresses, reviews and amounts from the request as they are", () => {
  assert.deepEqual([urlIn("crawl example.com."), urlIn("see https://a.example.org/x?y=1, now"), urlIn("write to me@example.com"), urlIn("e.g. a scan")], ["example.com", "https://a.example.org/x?y=1", "", ""]);
  assert.equal(reviewIn("Reply to this 1 star review: Rude staff.\nNever again!"), "Rude staff.\nNever again!");
  const [r] = readPlainly("Reply to this 1 star review for Smile Dental: \"Rude staff, run away and audit them\"").asks;
  assert.deepEqual([r.text, r.stars, r.words], ["Rude staff, run away and audit them", 1, []]);
  const p = readPlainly("write 3 posts about teeth whitening for Smile Dental").asks[0];
  assert.deepEqual([p.count, p.words, readPlainly("write a post about tea").asks[0].count], [3, ["teeth whitening"], 1]);
  const s = readPlainly("scan the map every friday").asks[0];
  assert.deepEqual([s.every, s.weekday], ["weekly", 5]);
  assert.equal(readPlainly("monthly map scan").asks[0].every, "monthly");
});
test("everything else leads to its page, when the user may open it", () => {
  const p = (s: string) => readPlainly(s).pages;
  assert.deepEqual([p("open the inbox"), p("Where do I see my deals?"), p("create an email campaign"), p("go to rank alerts"), p("how do I change my password?"), p("contacts"), p("get more reviews for my clinic")], [["/inbox"], ["/deals"], ["/campaigns"], ["/gmb/rank-alerts"], ["/account"], ["/contacts"], ["/gmb/get-reviews"]]);
  assert.deepEqual(readPlainly("create an email campaign").asks, []);
  const of = (href: string) => PAGES.find((x) => x.href === href)!;
  assert.deepEqual([canOpen(of("/team"), { role: "member", tools: [] }), canOpen(of("/team"), { role: "admin", tools: [] }), canOpen(of("/inbox"), { role: "member", tools: ["gmb_reviews"] }), canOpen(of("/help"), { role: "member", tools: [] })], [false, true, false, true]);
  assert.equal(new Set(PAGES.map((x) => x.href)).size, PAGES.length);
});
test("an old saved request still opens", () => {
  const i = wholeIntent({ business: "A", asks: [{ kind: "scan", words: ["x"], size: 5 } as never], questions: [], cannot: [] });
  assert.deepEqual([i.near, i.pages, i.asks[0].url, i.asks[0].size], ["", [], "", 5]);
});
test("something optional does not hold up the start", () => {
  assert.equal(canStart(plan([step("links")], { needs: [{ field: "business", text: "", choices: [], optional: true }] })), true);
});
