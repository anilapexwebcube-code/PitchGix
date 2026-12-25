import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMime } from "./mail/compose";
import { copiesText, movePerson, parseRecipients, personText, readCopies } from "./recipients";

test("addresses are read as people type them", () => {
  assert.deepEqual(parseRecipients('Ann@Site.com, "Roy, Bob" <bob@site.com>; cat@site.com\nann@site.com'), {
    people: [{ email: "ann@site.com", name: "" }, { email: "bob@site.com", name: "Roy Bob" }, { email: "cat@site.com", name: "" }], bad: [],
  });
  assert.equal(parseRecipients("a@site.com b@site.com").people.length, 2);
  assert.deepEqual(parseRecipients(" , "), { people: [], bad: [] });
});

test("what is not an address is named, not dropped", () => {
  assert.deepEqual(parseRecipients("ann, bob@site, Cat <cat@site.com>").bad, ["ann", "bob@site"]);
});

test("a chosen contact reads back as the same person", () => {
  const p = { email: "ann@site.com", name: 'Ann "A", Lee' };
  assert.equal(parseRecipients(personText(p) + ", ").people[0].email, "ann@site.com");
  assert.deepEqual(parseRecipients(personText(p)).bad, []);
});

test("copies are kept and read back", () => {
  assert.deepEqual(readCopies(copiesText(["a@x.com", "b@y.com"], ["c@z.com"])), { also: [], cc: ["a@x.com", "b@y.com"], bcc: ["c@z.com"] });
  assert.deepEqual(readCopies(copiesText([], ["c@z.com"], ["d@x.com"])), { also: ["d@x.com"], cc: [], bcc: ["c@z.com"] });
  assert.deepEqual(readCopies(copiesText([], ["c@z.com"])), { also: [], cc: [], bcc: ["c@z.com"] });
  assert.equal(copiesText([], []), "");
  assert.deepEqual(readCopies("Step 1"), { also: [], cc: [], bcc: [] });
});

test("Bcc is written only for providers that read it from the headers", async () => {
  const mail = {
    from: { name: "Me", email: "me@site.com" }, to: { email: "ann@site.com" }, cc: [{ email: "cc@site.com" }], bcc: [{ email: "hidden@site.com" }],
    subject: "Hi", html: "<p>Hi</p>", text: "Hi", messageId: "<1@site.com>", headers: {},
  };
  const smtp = (await buildMime(mail)).toString(), api = (await buildMime(mail, true)).toString();
  assert.match(smtp, /^Cc: cc@site\.com$/m);
  assert.doesNotMatch(smtp, /hidden@site\.com/);
  assert.match(api, /^Bcc: hidden@site\.com$/m);
});

test("an address moves between To, Cc and Bcc", () => {
  const v = { to: "Ann <ann@a.com>, bob@b.com, ", cc: "cat@c.com, ty", bcc: "" };
  assert.deepEqual(movePerson(v, "bob@b.com", "cc", 0, { field: "to", i: 1 }), { to: "Ann <ann@a.com>, ", cc: "bob@b.com, cat@c.com, ty", bcc: "" }, "what is being typed stays");
  assert.deepEqual(movePerson(v, "Ann <ann@a.com>", "to", 2, { field: "to", i: 0 }).to, "bob@b.com, Ann <ann@a.com>, ", "a new order in the same line");
  assert.deepEqual(movePerson(v, "Ann <ann@a.com>", "to", 0, { field: "to", i: 0 }), v, "dropped where it was");
  assert.equal(movePerson({ ...v, bcc: "ann@a.com, " }, "Ann <ann@a.com>", "bcc", undefined, { field: "to", i: 0 }).bcc, "ann@a.com, ", "nobody is there twice");
  assert.equal(movePerson(v, "dan@d.com", "bcc").bcc, "dan@d.com, ", "from another window");
});
