import assert from "node:assert/strict";
import { test } from "node:test";
import { actOf, answerOf, changeOf, EXAMPLES, followsPlainly, isOffered, joined, lastBusiness, lastPlan, nextFor, pickOf } from "./chat";
import { helpFor } from "./guides";
import { newAsk, readPlainly, wholeIntent } from "./rules";
import { STEP_KINDS, type Ask, type Need, type Run, type RunState, type Step } from "./types";

let n = 0;
const step = (ask: Ask, more: Partial<Step> = {}): Step => ({ kind: ask.kind, title: ask.kind, detail: "", cost: [], later: "", locked: "", off: false, ask, state: "waiting", done: 0, total: 1, result: "", error: "", text: "", href: "", ...more });
/** A turn with these jobs. `typed`: what the person said themselves, when that is less than what the plan filled in. */
const turn = (status: RunState, asks: Ask[], o: { needs?: Need[]; typed?: Ask[]; steps?: Step[]; business?: string; text?: string } = {}): Run => ({
  id: String(++n), chatId: "c", text: o.text ?? "x", status, at: "", busy: false,
  plan: { intent: wholeIntent({ asks: o.typed ?? asks }), business: o.business ? { id: "b", name: o.business, hint: "" } : null, answers: [], notes: [], needs: o.needs ?? [], steps: o.steps ?? asks.map((a) => step(a)), left: { grid: null, audit: null } },
});
const follow = (text: string, last: Run, turns = [last]) => { const r = changeOf(text, last, turns) ?? followsPlainly(text, last); return { r, intent: joined(r, last, turns, text) }; };

test("yes starts only a plan that waits, and never by a longer sentence", () => {
  const open = turn("planned", [newAsk("scan")]);
  for (const x of ["yes", "Yes, start it", "ok", "go ahead", "start", "please run it now", "haan", "yes please", "Looks good, go"]) assert.equal(actOf(x, open), "start", x);
  for (const x of ["yes but only 5x5", "start with the posts", "run a map scan", "start a crawl of example.com", "how do I start?", ""]) assert.equal(actOf(x, open), null, x);
  assert.equal(actOf("yes", turn("done", [newAsk("scan")])), null);
  assert.equal(actOf("yes", null), null);
  assert.equal(actOf("no", open), "cancel");
  assert.equal(actOf("stop", turn("running", [newAsk("posts")])), "stop");
  assert.equal(actOf("try again", turn("failed", [newAsk("posts")])), "retry");
});
test("a changed plan is not the newest one any more", () => {
  const a = turn("replaced", [newAsk("scan")]), b = turn("planned", [newAsk("scan")], { business: "Apex" }), c = turn("answered", []);
  assert.equal(lastPlan([a, b, c]), b);
  assert.equal(lastPlan([a, c]), null);
  assert.equal(lastBusiness([a, b, c])?.name, "Apex");
});
test("one of the businesses on the screen is picked by number or by its own words", () => {
  const list = [{ id: "", name: "Smile Dental Care", hint: "Baner, Pune" }, { id: "", name: "Smile Dental Hub", hint: "Kothrud, Pune" }];
  assert.equal(pickOf("2", list), list[1]);
  assert.equal(pickOf("the first one", list), list[0]);
  assert.equal(pickOf("the one in Kothrud", list), list[1]);
  assert.equal(pickOf("Smile Dental", list), null, "both have it");
  assert.equal(pickOf("7", list), null);
});
test("what was asked for is answered by typing it", () => {
  const need = (field: "business" | "words" | "url" | "review") => turn("planned", [newAsk("scan")], { needs: [field === "business" ? { field, text: "", choices: [] } : { field, text: "" }] });
  assert.deepEqual(answerOf("Smile Dental, Pune", need("business"), true), { find: "Smile Dental, Pune" });
  assert.deepEqual(answerOf("it's Smile Dental", need("business"), false), { find: "Smile Dental" });
  assert.equal(answerOf("what can you do?", need("business"), true), null);
  assert.equal(answerOf("write posts for next week", need("business"), true), null);
  assert.deepEqual(answerOf("dentist pune, teeth cleaning", need("words"), true), { words: ["dentist pune", "teeth cleaning"] });
  assert.deepEqual(answerOf("example.com", need("url"), true), { url: "example.com" });
  assert.deepEqual(answerOf("Very slow service and the food was cold. 2 stars", need("review"), true), { review: "Very slow service and the food was cold. 2 stars" });
  assert.equal(answerOf("Smile Dental", turn("planned", [newAsk("scan")]), true), null, "nothing is open");
});
test("short changes keep everything else in the plan", () => {
  const open = turn("planned", [newAsk("scan", { words: ["dentist"], size: 7 }), newAsk("links", { months: 3 }), newAsk("posts", { weeks: 2 })]);
  const size = follow("make it 9x9", open).intent.asks;
  assert.deepEqual(size.map((a) => [a.kind, a.size, a.words.join(), a.months]), [["scan", 9, "dentist", null], ["links", null, "", 3], ["posts", null, "", null]]);
  assert.equal(follow("Use a 5 × 5 grid", open).intent.asks[0].size, 5);
  assert.equal(follow("6 months", open).intent.asks[1].months, 6);
  assert.equal(follow("only 3 posts", open).intent.asks[2].count, 3);
  const weekly = follow("Repeat it every week", open).intent.asks;
  assert.deepEqual([weekly[0].kind, weekly[0].every, weekly[0].words.join(), weekly.some((a) => a.kind === "scan"), weekly.length], ["schedule", "weekly", "dentist", false, 3]);
  assert.equal(follow("repeat it every friday", open).intent.asks[0].weekday, 5);
});
test("without AI, jobs are added, left out and moved to another business", () => {
  const open = turn("planned", [newAsk("scan", { words: ["dental clinic pune"] }), newAsk("crawl")], { typed: [newAsk("scan"), newAsk("crawl")], business: "Apex" });
  assert.deepEqual(follow("also write posts for 2 weeks", open).intent.asks.map((a) => a.kind).sort(), ["crawl", "posts", "scan"]);
  assert.deepEqual(follow("without the crawl", open).intent.asks.map((a) => a.kind), ["scan"]);
  const other = follow("do the same for Bright Smiles in Delhi", open).intent;
  assert.deepEqual([other.business, other.near, other.asks.length], ["Bright Smiles", "Delhi", 2]);
  assert.deepEqual(other.asks.find((a) => a.kind === "scan")?.words, [], "searches nobody typed stay with the old business");
  assert.equal(follow("write a reply to this review: great food", open).r.follows, "new");
});
test("of work that already ran, only what is meant is done again", () => {
  const done = turn("done", [newAsk("scan", { words: ["dentist"] }), newAsk("crawl")]);
  assert.deepEqual(follow("9x9", done).intent.asks.map((a) => [a.kind, a.size]), [["scan", 9]]);
});
test("a text is written again from the one before it", () => {
  const ask = newAsk("email", { text: "write an email to a blogger" }), done = turn("done", [ask], { steps: [step(ask, { state: "done", text: "Subject: Hi" })] });
  for (const x of ["make it shorter", "Shorter", "translate it to Hindi", "give me another version"]) {
    const [a] = follow(x, done).intent.asks;
    assert.deepEqual([a.kind, a.draft, a.how, a.text], ["email", "Subject: Hi", x, "write an email to a blogger"], x);
  }
  const scan = turn("done", [newAsk("scan")]);
  assert.equal(changeOf("make it shorter", scan, [scan]), null);
  // a second change goes on from the newest text
  const again = turn("done", [ask], { steps: [step(ask, { state: "done", text: "Subject: Hey" })] });
  assert.equal(follow("longer", again, [done, again]).intent.asks[0].draft, "Subject: Hey");
});
test("every offered message is understood by the fixed rules", () => {
  for (const [kind, x] of EXAMPLES) { const i = readPlainly(x); assert.ok(kind === "any" ? i.questions.includes("next") : i.asks.length === 1 && i.asks[0].kind === kind, x); }
  const all = [newAsk("scan", { words: ["a b"] }), newAsk("links", { months: 3 }), newAsk("posts", { weeks: 2 })], open = turn("planned", all, { steps: all.map((a) => step(a, { total: 4 })) });
  const offers = nextFor(open, STEP_KINDS);
  assert.equal(offers.length, 3);
  for (const x of [...offers, "Only 3 posts"]) assert.equal(changeOf(x, open, [open])?.follows, "change", x);
  for (const kind of STEP_KINDS) {
    const done = turn("done", [newAsk(kind)], { steps: [step(newAsk(kind), { state: "done", text: "text" })] });
    for (const x of nextFor(done, STEP_KINDS)) assert.ok(changeOf(x, done, [done]) || readPlainly(x).asks.length === 1, `${kind}: ${x}`);
  }
  assert.deepEqual(nextFor(turn("failed", all), STEP_KINDS), [], "its own button is there");
  assert.deepEqual(nextFor(null, ["tags"]), ["What should I do next?"]);
});
test("without AI, a longer change is read whole: the grid, the searches and one more job", () => {
  const open = turn("planned", [newAsk("scan", { words: ["dental clinic jaipur"] })], { typed: [newAsk("scan")], business: "Dr. Smile" });
  const { r, intent } = follow("smaller grid, 3 by 3, and use root canal jaipur. also i want a review link for them", open);
  assert.deepEqual([r.follows, intent.business, intent.asks.map((a) => [a.kind, a.size, a.words.join()])], ["change", "", [["scan", 3, "root canal jaipur"], ["reviewlink", null, ""]]]);
  assert.deepEqual(follow("use teeth cleaning and braces instead", open).intent.asks[0].words, ["teeth cleaning", "braces"]);
  const weekly = turn("planned", [newAsk("schedule", { every: "weekly", words: ["dentist"] })]);
  assert.deepEqual(follow("3 by 3 points please, 2 km apart", weekly).intent.asks.map((a) => [a.kind, a.size, a.spacing, a.every]), [["schedule", 3, 2, "weekly"]]);
  const other = follow("what about for Bright Smiles in Delhi?", open).intent;
  assert.deepEqual([other.business, other.near, other.asks.map((a) => a.kind)], ["Bright Smiles", "Delhi", ["scan"]]);
  assert.equal(follow("crawl example.com", open).r.follows, "new");
  assert.equal(follow("how many credits do I have?", open).r.follows, "new");
});
test("searches that come with a grid change are taken, or it says they were not", () => {
  const last = turn("planned", [newAsk("scan", { words: ["dental clinic jaipur"], size: 7 })]);
  last.plan.business = { id: "b", name: "Dr.Smile Complete Dental Solution", hint: "Dental clinic · Sector 26, Pratap Nagar, Jaipur, Rajasthan 302033" };
  const of = (text: string) => { const { r, intent } = follow(text, last); return [r.follows, intent.asks[0]?.words.join("|"), intent.asks[0]?.size, r.note ? "said" : ""]; };
  for (const x of ["dentist pratap nagar, and make it 3 by 3", "3x3 and dentist pratap nagar", "3 by 3, search for dentist pratap nagar please"]) assert.deepEqual(of(x), ["change", "dentist pratap nagar", 3, ""], x);
  assert.deepEqual(of("dentist pratap nagar"), ["change", "dentist pratap nagar", 7, ""]);
  assert.deepEqual(of("root canal, make it 3 by 3"), ["change", "dental clinic jaipur", 3, "said"]);
  for (const x of ["yes but 3 by 3", "ok make it 3 by 3 please", "smaller grid, 3 by 3"]) assert.deepEqual(of(x), ["change", "dental clinic jaipur", 3, ""], x);
  for (const x of ["that would be lovely", "what is a citation?", "hmm blue", "is that dental clinic good?"]) assert.notEqual(of(x)[0], "change", x);
});
test("general questions are answered without AI", () => {
  assert.match(helpFor("what is a citation in local seo?")!.text, /^A citation is/);
  assert.equal(helpFor("how do I connect a mailbox?")?.slug, "connect-a-mailbox");
  assert.equal(helpFor("how do I import contacts?")?.slug, "import-contacts");
  for (const x of ["blue banana", "why is the sky blue?", "run a map scan"]) assert.equal(helpFor(x), null, x);
});
test("the app's own suggestions need no AI", () => {
  assert.ok(isOffered("Run a map scan") && isOffered("Run a map scan for Smile Dental", "Smile Dental") && isOffered("Draft replies to the unanswered reviews of Spa", "Spa"));
  assert.ok(!isOffered("Run a map scan for Smile Dental") && !isOffered("run a scan of everything"));
});
