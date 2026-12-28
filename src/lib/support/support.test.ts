import assert from "node:assert/strict";
import test from "node:test";
import { TicketInput, cleanDoc } from "./input";
import { BODY_MAX, fileType } from "./tickets";

const p = (text: string, marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks && { marks }) }] });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const ticket = (o: object = {}) => TicketInput.safeParse({ subject: "Help", body: doc(p("It broke")), priority: "medium", issue: "gmb", files: [], ...o });
const problem = (o: object) => { const r = ticket(o); return r.success ? "" : r.error.issues[0].message; };

test("description: everything the editor writes is kept", () => {
  const d = doc(p("a", [{ type: "bold" }, { type: "italic" }]), { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [p("one"), { type: "bulletList", content: [{ type: "listItem", content: [p("two")] }] }] }] },
    { type: "paragraph", content: [{ type: "hardBreak" }] }, { type: "paragraph" });
  assert.deepEqual(cleanDoc(d), d);
});
test("description: a link keeps only a safe address", () => {
  const link = (href: string) => cleanDoc(doc(p("x", [{ type: "link", attrs: { href, target: "_self", onclick: "x" } }])))?.content?.[0].content?.[0].marks;
  assert.deepEqual(link("https://example.com"), [{ type: "link", attrs: { href: "https://example.com" } }]);
  assert.equal(link("javascript:alert(1)"), undefined);
});
test("description: unknown parts, wrong places and endless nesting are refused", () => {
  for (const bad of [null, "text", [], p("no doc"), doc({ type: "image" }), doc({ type: "text", text: "x" }), doc({ type: "paragraph", content: "x" }), doc({ type: "paragraph", content: [{ type: "text" }] })]) assert.equal(cleanDoc(bad), null);
  let deep: unknown = p("x");
  for (let i = 0; i < 5000; i++) deep = { type: "bulletList", content: [{ type: "listItem", content: [deep] }] };
  assert.equal(cleanDoc(doc(deep)), null);
});
test("a new ticket is checked like in the form", () => {
  assert.equal(problem({}), "");
  assert.equal(problem({ subject: " \n " }), "Write a short subject.");
  assert.match(problem({ subject: "x".repeat(121) }), /120/);
  assert.equal(problem({ body: doc(p("  ")) }), "Describe what you need help with.");
  assert.match(problem({ body: doc(p("x".repeat(BODY_MAX + 1))) }), /5,000/);
  assert.equal(problem({ priority: "now" }), "Choose a priority.");
  assert.equal(problem({ issue: "" }), "Choose an issue type.");
  assert.match(problem({ files: Array.from({ length: 6 }, () => crypto.randomUUID()) }), /5 files/);
  const id = crypto.randomUUID();
  assert.match(problem({ files: [id, id] }), /twice/);
  const r = ticket({ status: "closed", userId: "someone", userName: "Someone", userEmail: "someone@example.com", body: doc({ type: "paragraph" }, p("a\u0000b"), { type: "paragraph" }) });
  assert.deepEqual(r.data, { subject: "Help", body: doc(p("ab")), priority: "medium", issue: "gmb", files: [] }, "nothing else comes through, and empty lines around the text go");
});
test("files: the type comes from the ending", () => {
  assert.equal(fileType("Photo.JPG"), "image/jpeg");
  for (const no of ["a.svg", "a.html", "a.exe", "constructor", "a.toString", "a"]) assert.equal(fileType(no), null);
});
