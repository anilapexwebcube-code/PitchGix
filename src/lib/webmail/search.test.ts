import test from "node:test";
import assert from "node:assert/strict";
import { parseSearch, writeSearch } from "./search";

test("search words", () => {
  const s = parseSearch('from:ann subject:"price list" has:attachment is:unread label:Clients/Acme after:2026/01/31 guest post -draft');
  assert.deepEqual([s.from, s.subject, s.attachment, s.is, s.label, s.words, s.not], [["ann"], ["price list"], true, ["unread"], ["Clients/Acme"], ["guest", "post"], ["draft"]]);
  assert.equal(s.after?.toISOString(), "2026-01-31T00:00:00.000Z");
});

test("search: what is not an operator stays a word", () => {
  assert.deepEqual(parseSearch("https://site.com 10:30").words, ["https://site.com", "10:30"]);
  assert.equal(parseSearch("after:2026/02/31").after, null);
  assert.deepEqual(parseSearch('"  "').words, []);
  assert.deepEqual(parseSearch('say "hello there').words, ["say", '"hello', "there"]);
});

test("search: older and newer", () => {
  const now = Date.UTC(2026, 0, 10);
  assert.equal(parseSearch("newer_than:2d", now).after?.getTime(), Date.UTC(2026, 0, 8));
  assert.equal(parseSearch("older_than:1w", now).before?.getTime(), Date.UTC(2026, 0, 3));
});

test("the search form writes the same words", () => {
  const q = writeSearch({ from: "ann@site.com", subject: "price list", not: "draft old", within: "7d", attachment: true });
  assert.equal(q, 'from:ann@site.com subject:"price list" -draft -old newer_than:7d has:attachment');
  assert.deepEqual(parseSearch(q).not, ["draft", "old"]);
});
