import { test } from "node:test";
import assert from "node:assert/strict";
import { areaLabel, costText, embedCode, formLink, isThrowawayEmail, onColor, siteOrigin } from "./types";
import { rivalRanks } from "./rivals";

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
  assert.match(code, /Math\.min\(Math\.max\(e\.data\.height, 420\), 4000\)/);
});

test("throwaway inboxes are spotted, real ones are not", () => {
  assert.equal(isThrowawayEmail("a@mailinator.com"), true);
  assert.equal(isThrowawayEmail("a@YopMail.com"), true);
  assert.equal(isThrowawayEmail("owner@sharmasweets.in"), false);
});

test("the form link opens the same form as the code", () => {
  assert.equal(formLink("https://app.example.com", "k".repeat(24)), `https://app.example.com/embed/audit/${"k".repeat(24)}`);
});

test("areas map back to their names in both units", () => {
  assert.equal(areaLabel("km", 2.4), "Citywide");
  assert.equal(areaLabel("mi", 0.805), "Nearby");
  assert.equal(areaLabel("km", 99), "Local");
});

test("cost lines follow the mode", () => {
  assert.match(costText("free", 50, 10).perAudit, /no grid credits/);
  assert.match(costText("manual", 50, 10).perDay, /until you press Approve/);
  assert.match(costText("auto", 5, 10).perDay, /Up to 5 full audits/);
  assert.match(costText("auto", 50, 0).perDay, /set to 0/);
});

test("rivalRanks finds the picked competitors in the same search", () => {
  const res = (name: string, placeId: string) => ({ name, placeId, cid: "", rating: null, reviews: null, category: "", categories: 1, hoursPerWeek: null, you: false });
  const rank = { lat: 0, lng: 0, span: 3000, keywords: [{ keyword: "dentist", position: 3, results: [res("A", "pa"), res("B", "pb"), res("Me", "pm"), res("C", "pc")] }] };
  const out = rivalRanks(rank, { placeId: "pm", name: "Me" }, [
    { name: "C", placeId: "pc", cid: "", address: "", category: "", rating: null, reviews: null },
    { name: "Far away", placeId: "px", cid: "", address: "", category: "", rating: null, reviews: null },
  ]);
  assert.deepEqual(out, [{ keyword: "dentist", you: 3, top3: ["A", "B", "Me"], rivals: [{ name: "C", position: 4 }, { name: "Far away", position: null }] }]);
  assert.deepEqual(rivalRanks(null, { placeId: "pm", name: "Me" }, []), []);
});
