import assert from "node:assert/strict";
import { test } from "node:test";
import { searchGuides, type SearchItem } from "./search";

const item = (slug: string, title: string, summary: string, words = ""): SearchItem => ({ slug, title, summary, words, icon: "star", category: "Reviews", steps: 5 });
const ITEMS = [
  item("replies", "Answer reviews with AI", "Get a reply to edit.", "respond stars"),
  item("link", "Make a review link", "A link and a QR code.", "print poster"),
  item("scan", "Scan the map", "Ranks near a review of the area.", "grid"),
];
const slugs = (q: string) => searchGuides(ITEMS, q).map((x) => x.slug);

test("an empty search finds nothing", () => assert.deepEqual(slugs("  "), []));
test("the start of a word is enough, a middle is not", () => {
  assert.deepEqual(slugs("post"), ["link"]);
  assert.deepEqual(slugs("oster"), []);
});
test("every word has to match", () => assert.deepEqual(slugs("review qr"), ["link"]));
test("a title match comes first, and case and punctuation do not matter", () => assert.deepEqual(slugs("REVIEW!"), ["replies", "link", "scan"]));
