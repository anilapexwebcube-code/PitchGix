import assert from "node:assert/strict";
import { test } from "node:test";
import { extractPage } from "./meta-tag-analysis";

const body = "<main><h1>Page heading</h1><p>This is enough readable webpage content for metadata analysis and suggestions.</p></main>";

test("extracts page content and counts canonical and social metadata", () => {
  const page = extractPage(`<title>Page &amp; title</title>
    <meta name="description" content="A useful description">
    <link href="/page" rel="alternate canonical">
    <meta property="og:title" content="Social title">
    <meta property="og:description" content="Social description">${body}`);

  assert.equal(page.title, "Page & title");
  assert.equal(page.description, "A useful description");
  assert.equal(page.h1, "Page heading");
  assert.equal(page.metadata.titleCount, 1);
  assert.equal(page.metadata.descriptionCount, 1);
  assert.equal(page.metadata.canonicalCount, 1);
  assert.equal(page.metadata.openGraphTitleCount, 1);
  assert.equal(page.metadata.openGraphDescriptionCount, 1);
  assert.equal(page.wordCount, 13);
});

test("reports missing tags and preserves duplicate counts", () => {
  const page = extractPage(`<title>First title</title><title>Second title</title>
    <meta name="description" content="First"><meta name="description" content="Second">${body}`);

  assert.equal(page.metadata.titleCount, 2);
  assert.equal(page.metadata.descriptionCount, 2);
  assert.equal(page.metadata.canonicalCount, 0);
  assert.equal(page.metadata.openGraphTitleCount, 0);
  assert.equal(page.metadata.openGraphDescriptionCount, 0);
});

test("rejects pages without enough readable text", () => {
  assert.throws(() => extractPage("<title>Short</title><main>Too short</main>"), /doesn't contain enough readable text/);
});
