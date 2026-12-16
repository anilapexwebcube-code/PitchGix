import assert from "node:assert/strict";
import { test } from "node:test";
import {
  generateGoogleReviewLink,
  isGooglePlaceId,
  isGoogleMapsShortUrl,
  placeIdFromGoogleUrl,
  searchQueryFromGoogleMapsUrl,
} from "./review-link";

const placeId = "ChIJN1t_tDeuEmsRUsoyG83frY4";
const alternatePlaceId = "EicxMyBNYXJrZXQgU3QsIFdpbG1pbmd0b24";
const reviewUrl = `https://search.google.com/local/writereview?placeid=${placeId}`;

test("extracts Place IDs from Google Maps path and query forms", () => {
  const mapsPath = new URL(`https://www.google.com/maps/place/Business/data=!4m1!1s${placeId}`);
  const mapsQuery = new URL(`https://maps.google.com/?q=placeid:${placeId}`);
  const mapsPlaceQuery = new URL(`https://www.google.com/maps?query_place_id=${placeId}`);
  const alternateIdQuery = new URL(`https://www.google.co.uk/maps?place_id=${alternatePlaceId}`);
  const cidOnly = new URL("https://www.google.com/maps/place/Business/data=!4m1!1s0x891234567890abcd");

  assert.equal(placeIdFromGoogleUrl(mapsPath), placeId);
  assert.equal(placeIdFromGoogleUrl(mapsQuery), placeId);
  assert.equal(placeIdFromGoogleUrl(mapsPlaceQuery), placeId);
  assert.equal(placeIdFromGoogleUrl(alternateIdQuery), alternatePlaceId);
  assert.equal(placeIdFromGoogleUrl(cidOnly), null);
});

test("generates direct review URLs from Place IDs and preserves existing review links", () => {
  assert.equal(generateGoogleReviewLink(placeId), reviewUrl);
  assert.equal(isGooglePlaceId(alternatePlaceId), true);
  assert.equal(
    generateGoogleReviewLink(alternatePlaceId),
    `https://search.google.com/local/writereview?placeid=${alternatePlaceId}`,
  );
  assert.equal(generateGoogleReviewLink("https://g.page/r/AbCdEf/review"), "https://g.page/r/AbCdEf/review");
});

test("does not mistake business names or search terms for Place IDs", () => {
  for (const value of ["ApexWebCube", "coffee shop", "123 Main Street Seattle"]) {
    assert.equal(isGooglePlaceId(value), false);
    assert.throws(() => generateGoogleReviewLink(value), /not valid|complete Google Maps/i);
  }
});

test("recognizes supported short Maps link formats only", () => {
  assert.equal(isGoogleMapsShortUrl("https://maps.app.goo.gl/kQVhXDfC6TqMsuBE9"), true);
  assert.equal(isGoogleMapsShortUrl("https://goo.gl/maps/AbCdEf123"), true);
  assert.equal(isGoogleMapsShortUrl("https://share.google/AbCdEf123"), true);
  assert.equal(isGoogleMapsShortUrl("https://goo.gl/AbCdEf123"), false);
  assert.equal(isGoogleMapsShortUrl("http://maps.app.goo.gl/kQVhXDfC6TqMsuBE9"), false);
});

test("extracts business search text from Maps URLs without an exposed Place ID", () => {
  assert.equal(
    searchQueryFromGoogleMapsUrl(new URL("https://www.google.com/maps/place/Blue+Bottle+Coffee,+Seattle/")),
    "Blue Bottle Coffee, Seattle",
  );
  assert.equal(
    searchQueryFromGoogleMapsUrl(new URL("https://maps.google.com/?q=Northwind+Cafe+Portland")),
    "Northwind Cafe Portland",
  );
  assert.equal(
    searchQueryFromGoogleMapsUrl(new URL("https://www.google.com/maps?cid=123456")),
    null,
  );
  assert.equal(
    searchQueryFromGoogleMapsUrl(new URL("https://www.google.com/maps/@25.6311283,58.5616843,3z?entry=ttu")),
    "business near 25.6311283, 58.5616843",
  );
  assert.equal(
    searchQueryFromGoogleMapsUrl(new URL("https://www.google.com/maps/@91,181,3z")),
    null,
  );
});

test("rejects Maps URLs without an extractable Place ID", () => {
  assert.throws(
    () => generateGoogleReviewLink("https://www.google.com/maps?cid=123456"),
    /doesn’t include a Place ID/,
  );
});
