import assert from "node:assert/strict";
import { test } from "node:test";
import { ableText, firstName, smallTalk, talkOf, withName } from "./talk";
import { findGuides, guideText, helpFor, mayUse } from "./guides";
import { followsPlainly, meansYes } from "./chat";
import { alone } from "./read";
import { cleanSay, newAsk, wholeIntent } from "./rules";
import { GUIDES } from "../help";
import type { Run, Step } from "./types";

const ann = { name: "Ann Lee", tools: ["gmb_grid_scan", "gmb_posts"] as const };
const planned = (cost: number): Run => ({ id: "1", chatId: "c", text: "x", status: "planned", at: "", busy: false, plan: { intent: wholeIntent({}), business: null, answers: [], notes: [], needs: [], left: { grid: null, audit: null }, steps: [{ kind: "scan", ask: newAsk("scan"), cost: cost ? [{ unit: "grid", n: cost }] : [], off: false, locked: "" } as unknown as Step] } });

test("small talk is known, and only when a message says nothing else", () => {
  const want: [string, ReturnType<typeof talkOf>][] = [
    ["hello", "hello"], ["Hi there!", "hello"], ["hey 👋", "hello"], ["Good morning", "hello"], ["Hi, how are you?", "how"], ["what can you do?", "able"], ["help", "able"], ["How can you help me?", "able"], ["who are you", "who"], ["are you a robot?", "who"],
    ["Thanks so much!", "thanks"], ["ok thanks, bye", "thanks"], ["good night", "bye"], ["great", "fine"], ["Got it.", "fine"],
    ["help me scan the map", null], ["hello, run a scan", null], ["thanks, now write posts", null], ["what can you do about bad reviews?", null], ["hi, what is a grid credit?", null], ["", null],
  ];
  for (const [text, kind] of want) assert.equal(talkOf(text), kind, text);
});
test("it answers as a person would, and only offers what the team has", () => {
  assert.match(withName(smallTalk("hi", ann, [])!, ann.name), /^Hi Ann! /);
  assert.equal(withName("Hi {name}! Good", "x@y"), "Hi! Good");
  assert.equal(withName("You're welcome, {name}! More?", ""), "You're welcome! More?");
  assert.equal(firstName("ravi.k99"), "");
  const able = ableText(ann);
  assert.match(able, /ranks on Google Maps/); assert.match(able, /draft Google posts/i);
  assert.doesNotMatch(able, /email|audit|link campaign/i);
  assert.notEqual(smallTalk("thanks", ann, []), smallTalk("thanks", ann, [planned(0)]));
});
test("the right guide is found by plain words", () => {
  const first: [string, string][] = [["how do I connect my gmail?", "connect-a-mailbox"], ["how can I add my team member", "team-and-access"], ["my review replies should go out automatically", "review-autopilot"], ["what does the health score mean", "site-audit"], ["i forgot my password", "sign-in-and-security"], ["embed audit form on my website", "audit-widget"], ["can I get a weekly rank report", "scheduled-scans"]];
  for (const [q, slug] of first) assert.equal(findGuides(q)[0]?.slug, slug, q);
  assert.equal(findGuides("and how do I pause it?", "how do I create a campaign?")[0] !== undefined, true);
  for (const g of GUIDES) { assert.ok(guideText(g).length > 500 && !guideText(g).includes("**"), g.slug); assert.ok(findGuides(`${g.title} ${g.keywords[0]}`).includes(g), g.title); }
});
test("without AI a how-to gives the steps, and nothing is made up", () => {
  const a = helpFor("how do I import contacts?")!;
  assert.match(a.text, /\n1\. .+\n2\. /);
  assert.equal(helpFor("i forgot my password")?.slug, "sign-in-and-security");
  assert.match(helpFor("how do I build links?")!.text, /submit it for approval/);
  assert.equal(helpFor("how does a map scan work?")?.slug, "map-rank-scan");
  assert.equal(helpFor("how to get more reviews", "/gmb/get-reviews")?.slug, "ask-for-reviews");
  assert.equal(helpFor("is there a mobile app?"), null);
});
test("the whole answer without AI: questions start no work, and what can't be done is said", () => {
  const to = (text: string) => alone(text, followsPlainly(text, null), "busy", ["Grid credits: one is one search."]).intent, kinds = (text: string) => to(text).asks.map((a) => a.kind).join();
  for (const x of ["how does a map scan work?", "How do I plan Google posts?", "what is a deep audit?", "how do I answer reviews?"]) assert.deepEqual([kinds(x), to(x).say.length > 40], ["", true], x);
  for (const [x, kind] of [["run a map scan", "scan"], ["can you run a map scan?", "scan"], ["write posts for my cafe", "posts"], ["I want a deep audit for Apex", "deep"]]) assert.equal(kinds(x), kind, x);
  assert.match(to("can you post on facebook for me?").say, /can't post on Facebook/);
  assert.match(to("what uses credits?").say, /one is one search/);
  assert.deepEqual([to("how many credits do I have?").questions, to("how many emails did I send?").questions], [["credits"], ["emails"]]);
  assert.match(to("is there a mobile app?").say, /OpenAI is not answering/);
});
test("a guide says who may use it", () => {
  const of = (slug: string) => GUIDES.find((g) => g.slug === slug)!;
  assert.deepEqual([mayUse(of("map-rank-scan"), { role: "member", tools: [] }), mayUse(of("map-rank-scan"), { role: "member", tools: ["gmb_grid_scan"] }), mayUse(of("team-and-access"), { role: "member", tools: [] }), mayUse(of("team-and-access"), { role: "admin", tools: [] }), mayUse(of("dashboard"), { role: "member", tools: [] })], [false, true, false, true, true]);
});
test("AI can't claim that something was done, and can't make up links", () => {
  const plans = { plans: true, worked: false, known: "" }, chat = { plans: false, worked: false, known: "" };
  for (const x of ["I've started the map scan for you.", "I have scheduled your posts.", "Your scan is now running.", "The posts have been published.", "I'm running the scan now."]) assert.equal(cleanSay(x, plans), "", x);
  assert.equal(cleanSay("I’ve deleted that campaign.", chat), "");
  for (const x of ["Sure, I'll set up a map scan for Smile Dental.", "Happy to help with that."]) assert.equal(cleanSay(x, plans), x);
  assert.equal(cleanSay("Once the campaign is started, press **Pause**.", chat), "Once the campaign is started, press **Pause**.");
  assert.equal(cleanSay("I've finished the scan: your rank is 4.", { ...chat, worked: true }), "I've finished the scan: your rank is 4.");
  assert.equal(cleanSay("See [the page](https://evil.test/x) or https://evil.test/y now", chat), "See the page or now");
  assert.equal(cleanSay("Open https://example.com/a", { ...chat, known: "look at https://example.com/a" }), "Open https://example.com/a");
});
test("a yes that AI saw spends credits only when a yes is really there", () => {
  assert.ok(meansYes("yes that sounds right, please go", planned(9)));
  assert.ok(!meansYes("that would be lovely", planned(9)));
  assert.ok(meansYes("that would be lovely", planned(0)));
  for (const x of ["yes but only the posts", "ok, how much is it?", "go with 5x5", "don't start", "sure, later"]) for (const cost of [0, 9]) assert.ok(!meansYes(x, planned(cost)), x);
});
