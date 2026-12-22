import { test } from "node:test";
import assert from "node:assert/strict";
import { rowOf, safeHttpUrl, safeMapsUrl } from "./gbp-rows";

test("rowOf turns a Business Profile location into a list row", () => {
  const r = rowOf({
    name: "locations/111",
    title: " Apex Web Cube ",
    storefrontAddress: { addressLines: ["12 MI Road"], locality: "Jaipur", administrativeArea: "Rajasthan", postalCode: "302001", regionCode: "IN" },
    websiteUri: "https://apexwebcube.com/",
    phoneNumbers: { primaryPhone: "+91 98290 00000" },
    categories: { primaryCategory: { displayName: "Internet marketing service" } },
    metadata: { placeId: "ChIJi66dXhW3bTkRjlG2imORc7c", mapsUri: "https://maps.google.com/maps?cid=123", hasVoiceOfMerchant: true },
    openInfo: { status: "OPEN" },
  }, "accounts/9", "Apex team");
  assert.equal(r.title, "Apex Web Cube");
  assert.equal(r.address, "12 MI Road, Jaipur, Rajasthan 302001");
  assert.equal(r.city, "Jaipur");
  assert.equal(r.account, "accounts/9");
  assert.equal(r.accountName, "Apex team");
  assert.equal(r.category, "Internet marketing service");
  assert.equal(r.placeId, "ChIJi66dXhW3bTkRjlG2imORc7c");
  assert.equal(r.mapsUrl, "https://maps.google.com/maps?cid=123");
  assert.equal(r.verified, true);
  assert.equal(r.serviceAreaOnly, false);
});

test("rowOf: a service-area business with no address, and missing fields", () => {
  const r = rowOf({ name: "locations/2", title: "Plumber", serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY" }, metadata: {} }, "accounts/1", "");
  assert.equal(r.address, "");
  assert.equal(r.serviceAreaOnly, true);
  assert.equal(r.verified, null);
  assert.equal(r.placeId, "");
  assert.equal(r.status, "");
});

test("links from a profile are only web and Google Maps addresses", () => {
  assert.equal(safeHttpUrl("javascript:alert(1)"), "");
  assert.equal(safeHttpUrl("data:text/html,hi"), "");
  assert.equal(safeHttpUrl("http://example.com"), "http://example.com/");
  assert.equal(safeMapsUrl("https://evil.example/maps"), "");
  assert.equal(safeMapsUrl("https://www.google.com/maps/place/x"), "https://www.google.com/maps/place/x");
  assert.equal(safeMapsUrl("https://maps.app.goo.gl/abc"), "https://maps.app.goo.gl/abc");
  const r = rowOf({ name: "locations/3", title: "X", websiteUri: "javascript:alert(1)", metadata: { placeId: "<script>" } }, "accounts/1", "");
  assert.equal(r.website, "");
  assert.equal(r.placeId, "");
});
