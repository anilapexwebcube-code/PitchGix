import { test } from "node:test";
import assert from "node:assert/strict";
import { NOTIFY_CHOICES, choicesFor, readPrefs, setKind, wants } from "./notify-prefs";
import { ALL_TOOLS } from "./tools";

test("everything is on until it is switched off, also when the saved row is broken", () => {
  for (const saved of [undefined, null, "x", 3, [], {}, { off: "reply" }, { paused: "yes", off: [1, null, "nope"] }]) {
    const p = readPrefs(saved);
    assert.deepEqual(p, { paused: false, off: [] });
    for (const c of NOTIFY_CHOICES) assert.ok(wants(p, c.kind));
  }
});

test("one kind off leaves the others on, and can come back", () => {
  const p = setKind(setKind(readPrefs(null), "rank", false), "rank", false);
  assert.deepEqual(p.off, ["rank"]);
  assert.equal(wants(p, "rank"), false);
  assert.ok(wants(p, "reply"));
  assert.ok(wants(setKind(p, "rank", true), "rank"));
});

test("a pause holds everything back and keeps the choices", () => {
  const p = readPrefs({ paused: true, off: ["rank"] });
  for (const c of NOTIFY_CHOICES) assert.equal(wants(p, c.kind), false);
  assert.deepEqual({ ...p, paused: false }, { paused: false, off: ["rank"] });
});

test("mailbox and email problems, and kinds added later, always arrive", () => {
  const p = readPrefs({ paused: true, off: ["mailbox_error", "mail", "something_new"] });
  assert.deepEqual(p.off, []);
  for (const kind of ["mailbox_error", "mail", "something_new"]) assert.ok(wants(p, kind));
});

test("people see only the kinds of their own tools", () => {
  assert.equal(choicesFor(ALL_TOOLS).length, NOTIFY_CHOICES.length);
  assert.deepEqual(choicesFor(["outreach"]).map((c) => c.kind), ["reply"]);
  assert.deepEqual(choicesFor([]), []);
});
