import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_FILTER, PAY, daysOf, filterParams, isFiltered, payStatus, readFilter } from "./filter";

test("what a payment came to", () => {
  const x = (status: Parameters<typeof payStatus>[0]["status"], refunded = 0) => payStatus({ status, price: 100, refunded });
  assert.deepEqual([x("paid"), x("paid", 40), x("paid", 100), x("created"), x("charging"), x("failed"), x("expired")], ["paid", "part", "refunded", "pending", "pending", "failed", "expired"]);
  const words = Object.values(PAY).map((p) => p.label);
  assert.equal(new Set(words).size, words.length);
});
test("an address is read and written the same way", () => {
  const f = { ...NO_FILTER, q: "ann", buyer: "11111111-1111-4111-8111-111111111111", product: "package:Growth", pay: "part" as const, when: "custom" as const, from: "2026-12-01", to: "2026-12-31", page: 3 };
  assert.deepEqual(readFilter(filterParams(f)), f);
  assert.deepEqual(filterParams(NO_FILTER), {});
  assert.equal(isFiltered({ ...NO_FILTER, page: 4 }), false);
  assert.equal(isFiltered({ ...NO_FILTER, pay: "paid" }), true);
});
test("nonsense in an address is ignored", () => {
  assert.deepEqual(readFilter({ buyer: "x' or 1=1", product: "car", pay: "constructor", when: "toString", from: "2026-12-01", pp: "-4", pq: ["a", "b"] }), NO_FILTER);
  const f = readFilter({ when: "custom", from: "2026-02-31", to: "2026-13-01" });
  assert.deepEqual([f.from, f.to], ["", ""]);
});
test("the days a choice stands for", () => {
  const of = (when: Parameters<typeof daysOf>[0]["when"], from = "", to = "") => daysOf({ when, from, to }, "2027-01-03");
  assert.deepEqual(of("today"), { from: "2027-01-03", to: "2027-01-03" });
  assert.deepEqual(of("7d"), { from: "2026-12-28", to: "2027-01-03" });
  assert.deepEqual(of("year"), { from: "2027-01-01", to: "2027-01-03" });
  assert.deepEqual(of("custom", "2026-12-31", "2026-12-01"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(of("custom", "2026-12-31"), { from: "2026-12-31", to: "" });
  assert.deepEqual(of(""), { from: "", to: "" });
});
