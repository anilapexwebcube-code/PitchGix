import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_THEMES, contrast } from "@/lib/look/theme";
import { redrawLogo } from "@/lib/look/logo";
import { NO_BRAND, NO_OFFER, NO_USE, OFFER_MAX, brandCss, brandVars, cleanBooking, cleanName, cleanWebsite, coverVars, fitLogo, hasClientLinks, makesReports, offerButton, offerFor, preparedBy, readBrand, readOffer, readUse, siteLabel } from "./rules";

test("a website is a normal web address or nothing", () => {
  assert.equal(cleanWebsite("  "), "");
  assert.equal(cleanWebsite("agency.com"), "https://agency.com");
  assert.equal(cleanWebsite("HTTP://www.Agency.com/"), "http://www.agency.com");
  assert.equal(cleanWebsite("agency.com/en?x=1"), "https://agency.com/en?x=1");
  for (const bad of ["agency", "javascript:alert(1)", "data:text/html,x", "mailto:a@b.com", "ftp://agency.com", "https://user:pw@agency.com", "https://", "a b.com", `a.com/${"x".repeat(300)}`]) assert.equal(cleanWebsite(bad), null, bad);
  assert.equal(siteLabel("https://www.agency.com/en"), "agency.com");
  assert.equal(siteLabel(""), "");
});

test("link settings need a tool with client links", () => {
  assert.equal(makesReports(["link_building"]), true);
  assert.equal(hasClientLinks(["link_building"]), false);
  assert.equal(hasClientLinks(["gmb_rank_alerts"]), true);
  assert.equal(makesReports(["outreach"]), false);
});

test("a name is one line without hidden characters", () => assert.equal(cleanName("  Acme\n\u202eMedia \u0000 Ltd "), "Acme Media Ltd"));

test("a missing or broken row is no branding", () => {
  for (const x of [null, undefined, "x", 3, [], {}, { name: 1, website: "javascript:alert(1)", accent: "red;}" }]) assert.deepEqual(readBrand(x), NO_BRAND);
  assert.deepEqual(readBrand({ name: "Acme", website: "https://acme.com", accent: "#FF0000" }), { name: "Acme", website: "https://acme.com", accent: "#ff0000", hide: false });
  assert.equal(readBrand({ hide: "yes" }).hide, false);
  assert.equal(readBrand({ hide: true }).hide, true);
});

test("the style sheet holds only colours, and only for a checked one", () => {
  for (const look of DEFAULT_THEMES) {
    for (const bad of ["", "red", "#fff", "#12345g", "#000000}body{display:none"]) assert.equal(brandCss(look, bad), "");
    const css = brandCss(look, "#0a7d5a");
    assert.match(css, /^html:root:root:root\{(--[\w-]+:[^{};<>]+;?)+\}html:root:root:root\.dark\{(--[\w-]+:[^{};<>]+;?)+\}$/);
    assert.ok(!css.includes("--pgx-side"));
  }
});

test("text in the colour reads, also for a very light or dark one", () => {
  for (const look of DEFAULT_THEMES) for (const hex of ["#ffff00", "#ffffff", "#000000", "#52e9b2", "#7f22fe"]) {
    const ink = brandVars(look, hex, false)["--color-brand-600"];
    if (ink) assert.ok(contrast(ink, "#ffffff") >= 4.5, `${hex} on white`);
    const cover = coverVars(hex);
    assert.equal(Object.keys(cover).length, 5);
    for (const k of ["--pgx-cover-1", "--pgx-cover-2", "--pgx-cover-3"] as const) assert.ok(contrast("#ffffff", cover[k]) >= 7, `${hex} ${k}`);
  }
});

test("a logo keeps its shape and is never made larger", () => {
  assert.deepEqual(fitLogo({ width: 480, height: 120 }, 160, 40), { width: 160, height: 40 });
  assert.deepEqual(fitLogo({ width: 100, height: 160 }, 160, 40), { width: 25, height: 40 });
  assert.deepEqual(fitLogo({ width: 20, height: 10 }, 160, 40), { width: 20, height: 10 });
});

test("a booking link is a web page or an email address", () => {
  assert.equal(cleanBooking(" "), "");
  assert.equal(cleanBooking("calendly.com/me/intro"), "https://calendly.com/me/intro");
  assert.equal(cleanBooking("sam@agency.com"), "mailto:sam@agency.com");
  assert.equal(cleanBooking("MAILTO:sam@agency.com"), "mailto:sam@agency.com");
  for (const bad of ["javascript:alert(1)", "mailto:", "mailto:sam@agency.com?bcc=x@y.com", "call me", "tel:123", "https://user:pw@a.com"]) assert.equal(cleanBooking(bad), null, bad);
});

test("an offer shows only with a service name, on the picked reports", () => {
  assert.deepEqual(readOffer(null), NO_OFFER);
  const o = readOffer({ service: "Plan", includes: ["a", "", 3, ...Array(20).fill("b")], url: "javascript:alert(1)", on: ["rank", "nope"] });
  assert.equal(o.includes.length, OFFER_MAX.lines);
  assert.equal(o.url, "");
  assert.deepEqual(o.on, ["rank"]);
  assert.equal(offerFor({ offer: o }, "rank"), o);
  assert.equal(offerFor({ offer: o }, "audit"), null);
  assert.equal(offerFor({ offer: { ...o, service: "" } }, "rank"), null);
  assert.equal(offerFor({ offer: null }, "rank"), null);
  assert.equal(offerButton({ ...o, url: "mailto:a@b.com" }), "Email us");
  assert.equal(offerButton({ ...o, button: "Start" }), "Start");
});

test("everything that changes how links and emails work is off until it is turned on", () => {
  for (const x of [null, "x", {}, { passwords: 1, campaigns: "true", send: "x" }]) assert.deepEqual(readUse(x), NO_USE);
  assert.equal(readUse({ send: { on: true, name: "Acme" } }).send.on, false, "no mailbox, nothing to send from");
  assert.equal(preparedBy({ name: "" }), "");
  assert.equal(preparedBy({ name: "Acme" }), " · Prepared by Acme");
});

test("an SVG logo becomes a picture, and one that reads other files is refused", async () => {
  const svg = (inner: string, head = "") => Buffer.from(`${head}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300" height="100">${inner}</svg>`);
  const { data: png } = await redrawLogo(svg('<rect width="300" height="100" fill="#0a7d5a"/><script>alert(1)</script>'), 600, 200);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  await assert.rejects(async () => redrawLogo(svg("&x;", '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>'), 600, 200));
  await assert.rejects(async () => redrawLogo(Buffer.from("not a picture"), 600, 200));
});
