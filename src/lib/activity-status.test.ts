import assert from "node:assert/strict";
import { test } from "node:test";
import { STATUS, statusOf } from "./activity-status";

test("an entry has the usual status of its action", () => {
  assert.equal(statusOf("campaign.create", "added", { name: "A" }), "added");
  assert.equal(statusOf("rank.rules", "changed", {}), "changed");
});
test("its own details can say more", () => {
  assert.equal(statusOf("reviews.autopilot", "changed", { on: true }), "on");
  assert.equal(statusOf("settings.payments", "changed", { on: false }), "off");
  assert.equal(statusOf("link.credits", "added", { amount: 20 }), "added");
  assert.equal(statusOf("link.credits", "added", { amount: -20 }), "removed");
  assert.equal(statusOf("credits.package", "changed", { name: "Growth", renews: true }), "changed");
  assert.equal(statusOf("credits.package", "changed", { name: "Growth", renews: false }), "cancelled");
  assert.equal(statusOf("credits.package", "changed", { name: "Growth", months: 3 }), "added");
  assert.equal(statusOf("credits.package", "changed", { name: "" }), "removed");
  assert.equal(statusOf("settings.creditsCard", "changed", { saved: true }), "added");
  assert.equal(statusOf("settings.creditsCard", "changed", { saved: false }), "removed");
  assert.equal(statusOf("inbox.compose", "sent", { planned: true }), "planned");
});
test("no two statuses share a word", () => {
  const words = Object.values(STATUS).map((x) => x.label);
  assert.equal(new Set(words).size, words.length);
});
