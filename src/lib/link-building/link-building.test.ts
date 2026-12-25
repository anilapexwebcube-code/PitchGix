import assert from "node:assert/strict";
import test from "node:test";
import { IMAGE_MAX, imageType, measure } from "./images";
import { readPage } from "./page-check";
import { addDays, planLinks } from "./plan";
import { canChange, canRequest, decisionsFor, letsEdit, requestOpen, stepsFor } from "./status";
import { NEW_STRATEGY, anchorAdvice, checkStrategy, cityOpen, newTarget, summarise, type Strategy, type Terms } from "./strategy-data";
import { EMPTY, checkBusiness, galleryLinks, parseUrl, type BusinessSetup } from "./wizard-data";

const TARGET = "https://client.example/services";
const page = (body: string, expected: string | null = "best plumber") => readPage(`<html><head><title>A post</title></head><body>${body}</body></html>`, "https://blog.example/post", TARGET, expected, "niche");

test("page check: a link with the right words is fine, whatever the www, slash or protocol", () => {
  const r = page(`<p>See the <a href="http://www.client.example/services/">Best  Plumber</a></p>`);
  assert.equal(r.health, "ok");
  assert.equal(r.check.found, "exact");
  assert.equal(r.check.title, "A post");
});
test("page check: other words, nofollow and another page of the website are warnings", () => {
  assert.equal(page(`<a href="${TARGET}">click here</a>`).health, "warning");
  assert.deepEqual(page(`<a rel="nofollow noopener" href="${TARGET}">best plumber</a>`).check.rel, ["nofollow"]);
  assert.equal(page(`<a href="https://client.example/other">best plumber</a>`).check.found, "domain");
});
test("page check: a link inside a comment, or none at all, is broken", () => {
  assert.equal(page(`<!-- <a href="${TARGET}">best plumber</a> -->`).health, "broken");
  assert.equal(page(`<!-- never closed <a href="${TARGET}">best plumber</a>`).health, "broken");
  assert.equal(page("<p>nothing</p>").health, "broken");
  assert.equal(page(`<!-- note --><a href="${TARGET}">best plumber</a><!-- end -->`).health, "ok");
});
test("page check: a hostile page is read in no time", () => {
  const start = Date.now();
  page("<!--".repeat(200_000)); page("<a ".repeat(200_000)); page(`<!-- x -->${"<a href='/x'>".repeat(100_000)}`);
  assert.ok(Date.now() - start < 3_000, `${Date.now() - start} ms`);
});

test("addresses: only full http and https links", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "client.example", "ftp://client.example", ""]) assert.equal(parseUrl(bad), null, bad);
  assert.ok(parseUrl("https://client.example/a?b=c"));
  assert.deepEqual(galleryLinks("https://a.example/1.jpg, https://a.example/2.jpg\nhttps://a.example/3.jpg").length, 3);
});

const business: BusinessSetup = { ...EMPTY, name: "Client", slug: "client", siteCategory: "Services", address: "1 Road", city: "Pune", country: "India", phone: "+91 98765 43210", website: "https://client.example" };
const terms: Terms = { modules: { citation: { limit: 50, credits: 1 }, niche: { limit: 50, credits: 5 }, city: { limit: 50, credits: 8 } }, cities: [], balance: 100 };
const target = { ...newTarget(null), keywords: { primary: ["plumber"], generic: ["click here"], branded: ["Client"], partial: ["plumber in Pune", "local plumber"] } };
const strategy: Strategy = { ...NEW_STRATEGY, months: [
  { id: "first", drip: 10, target, lines: [{ id: "a", kind: "citation", quantity: 5, delay: 0, page: "main" }, { id: "b", kind: "niche", quantity: 10, delay: 2, page: "main" }] },
  { id: "second", drip: 0, target, lines: [{ id: "c", kind: "niche", quantity: 2, delay: 0, page: "main" }, { id: "d", kind: "city", quantity: 4, delay: 0, page: "main" }] },
] };

test("plan: one row for each link, with its day, page and anchor text", () => {
  assert.deepEqual(checkBusiness(business), {});
  assert.deepEqual(checkStrategy(strategy, business, terms), []);
  const links = planLinks(strategy, business, terms, "2026-12-30");
  assert.equal(links.length, 17, "City Blog is locked: its city is not in the network");
  assert.equal(summarise(strategy, business, terms).links, 17);
  assert.equal(summarise(strategy, business, terms).credits, 5 + 12 * 5);
  assert.ok(links.every((l) => l.dueOn >= "2026-12-30" && l.targetUrl === "https://client.example"));
  assert.ok(links.filter((l) => l.kind === "citation").every((l) => l.anchorText === null));
  assert.ok(links.filter((l) => l.kind === "niche").every((l) => !!l.anchorText));
  assert.equal(links.filter((l) => l.month === 1 && l.anchorType === "primary").length, 2, "20% of 10, as in the mix");
  assert.equal(links.find((l) => l.month === 2)?.dueOn, "2027-01-29");
  assert.equal(planLinks(strategy, business, { ...terms, cities: ["pune"] }, "2026-12-30").length, 21);
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
});

test("City Blog opens only for a city in the network, in any script", () => {
  const net = { ...terms, cities: ["São Paulo", "पुणे"] };
  for (const city of ["sao paulo", " São-Paulo ", "पुणे", " पुणे "]) assert.ok(cityOpen(net, city), city);
  for (const city of ["", " ", "मुंबई", "दिल्ली", "Pune"]) assert.ok(!cityOpen(net, city), city);
});

test("a user changes a campaign until it is submitted; every step belongs to an admin", () => {
  assert.equal(canChange("draft", false), true);
  assert.equal(canChange("rejected", false), true);
  for (const s of ["submitted", "review", "approved", "active", "paused", "completed"] as const) {
    assert.equal(canChange(s, false), false, s);
    assert.deepEqual(stepsFor(s, false, 5), [], s);
  }
  assert.deepEqual(stepsFor("completed", true, 0), []);
  assert.ok(stepsFor("approved", true, 5).includes("start"));
});

test("a user asks an admin only for what they can no longer do themselves", () => {
  for (const s of ["draft", "submitted", "review", "approved", "rejected", "active", "paused", "completed"] as const) assert.equal(canRequest(s), !canChange(s, false), s);
});
test("a request is decided once; only an approved improvement is still to be completed", () => {
  for (const kind of ["improvement", "deletion"] as const) {
    assert.deepEqual(decisionsFor(kind, "pending"), ["approve", "reject"], kind);
    for (const s of ["rejected", "completed", "closed"] as const) assert.equal(requestOpen(kind, s), false, `${kind} ${s}`);
  }
  assert.deepEqual(decisionsFor("improvement", "approved"), ["complete"]);
  assert.deepEqual(decisionsFor("deletion", "approved"), []);
});

test("only an approved improvement lets a user edit a submitted campaign, until it is completed", () => {
  for (const kind of ["improvement", "deletion"] as const) for (const status of ["pending", "approved", "rejected", "completed", "closed"] as const) {
    assert.equal(letsEdit({ kind, status }), kind === "improvement" && status === "approved", `${kind} ${status}`);
  }
});

test("images are known by their content, not their name, and fit in one request to the hosting", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  assert.equal(imageType(png), "image/png");
  assert.deepEqual([measure(png).width, measure(png).height], [1, 1]);
  assert.equal(imageType(Buffer.from("<svg onload=alert(1)>")), null);
  assert.ok(IMAGE_MAX <= 4.5 * 1000 * 1000);
});

test("a new campaign does not start with an anchor mix its own advice warns about", () => {
  assert.equal(anchorAdvice(newTarget(null)).mix, "");
});
