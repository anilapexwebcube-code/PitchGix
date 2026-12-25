import test from "node:test";
import assert from "node:assert/strict";
import { linkAddress } from "./link-address";

test("what is typed becomes a full address", () => {
  assert.deepEqual(["site.com/a", " https://x.com ", "asha@x.com", "mailto:a@b.co", "tel:+911", "//cdn.x.com", "{{website}}", ""].map(linkAddress),
    ["https://site.com/a", "https://x.com", "mailto:asha@x.com", "mailto:a@b.co", "tel:+911", "https://cdn.x.com", "{{website}}", ""]);
});
