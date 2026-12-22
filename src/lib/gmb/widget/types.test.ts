import { test } from "node:test";
import assert from "node:assert/strict";
import { embedCode, isThrowawayEmail, lookText, onColor, siteOrigin } from "./types";

test("siteOrigin keeps only the website's origin", () => {
  assert.equal(siteOrigin("agency.com/contact?x=1"), "https://agency.com");
  assert.equal(siteOrigin("http://www.agency.com:8080/a"), "http://www.agency.com:8080");
  assert.equal(siteOrigin("javascript:alert(1)"), null);
  assert.equal(siteOrigin("https://user:pw@agency.com"), null);
  assert.equal(siteOrigin("localhost"), null);
  assert.equal(siteOrigin(""), null);
});

test("onColor picks readable text", () => {
  assert.equal(onColor("#006cd9"), "#ffffff");
  assert.equal(onColor("#facc15"), "#0f172a");
  assert.equal(onColor("not a colour"), "#ffffff");
});

test("embedCode only listens to its own form's messages", () => {
  const code = embedCode("https://app.example.com", "abcDEF1234567890xyz");
  assert.match(code, /src="https:\/\/app\.example\.com\/embed\/audit\/abcDEF1234567890xyz"/);
  assert.match(code, /e\.origin !== "https:\/\/app\.example\.com"/);
  assert.match(code, /e\.data\.key !== "abcDEF1234567890xyz"/);
  assert.match(code, /Math\.min\(Math\.max\(e\.data\.height, 320\), 4000\)/);
});

test("throwaway inboxes are spotted, real ones are not", () => {
  assert.equal(isThrowawayEmail("a@mailinator.com"), true);
  assert.equal(isThrowawayEmail("a@YopMail.com"), true);
  assert.equal(isThrowawayEmail("owner@sharmasweets.in"), false);
});

test("empty texts fall back to the defaults", () => {
  const t = lookText({ brandName: "", brandColor: "#000000", logoUrl: "", heading: "  ", intro: "", buttonText: "Audit me", thanksText: "", askPhone: false, mode: "instant" });
  assert.equal(t.buttonText, "Audit me");
  assert.ok(t.heading.length > 10);
});
