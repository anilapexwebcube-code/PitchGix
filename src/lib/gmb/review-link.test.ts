import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cidFromGoogleUrl,
  cidFromPlaceId,
  generateGoogleReviewLink,
  isGoogleHost,
  isGooglePlaceId,
  isGoogleMapsShortUrl,
  parseFeatureId,
  parseReviewInput,
  placeIdFromGoogleUrl,
  ReviewLinkInputError,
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

const googleplexId = "ChIJj61dQgK6j4AR4GeTYWZsKWw";
const googleplexCid = "7793879817120868320";
const googleplexFeature = "0x808fba02425dad8f:0x6c296c66619367e0";
const inputError = (input: string) => {
  try {
    parseReviewInput(input);
  } catch (error) {
    if (error instanceof ReviewLinkInputError) return error;
    throw error;
  }
  assert.fail(`Expected an error for ${input}`);
};

test("converts between feature IDs, CIDs, and Place IDs without an API", () => {
  assert.deepEqual(parseFeatureId(googleplexFeature), { placeId: googleplexId, cid: googleplexCid });
  assert.equal(cidFromPlaceId(googleplexId), googleplexCid);
  assert.deepEqual(parseFeatureId("0x0:0x6c296c66619367e0"), { placeId: null, cid: googleplexCid });
  assert.equal(parseFeatureId("0x808fba02425dad8f:0x0"), null);
  assert.equal(cidFromPlaceId(alternatePlaceId), null);
});

test("recognizes every listing URL format", () => {
  const encoded = googleplexFeature.replace(":", "%3A");
  const withPlaceId = [
    `https://www.google.com/maps/place/Googleplex/@37.42,-122.08,17z/data=!3m1!4b1!4m6!3m5!1s${googleplexFeature}!8m2!3d37.42!4d-122.08!16s%2Fm%2F03bby1?entry=ttu`,
    `https://www.google.com/maps/place/Googleplex/@37.42,-122.08,17z/data=!4m10!1m2!2m1!1sgoogle+offices!3m6!1s${encoded}!8m2!3d37.42`,
    `https://www.google.co.in/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`,
    `https://www.google.com.au/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`,
    `https://www.google.com/maps/place//data=!4m3!3m2!1s${googleplexFeature}!12e1`,
    `https://maps.google.com?ftid=${googleplexFeature}&entry=gps`,
    `https://maps.google.com/maps?q=Googleplex&ftid=${encoded}&hl=en`,
    `http://maps.google.com/?ftid=${googleplexFeature}`,
    `www.google.com/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`,
    `google.com/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`,
    `Googleplex\n1600 Amphitheatre Pkwy\nhttps://www.google.com/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`,
    `<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3168!2d-122!3d37!3m3!1m2!1s${encoded}!2sGoogleplex!5e0" width="600"></iframe>`,
    `https://www.google.com/search?q=Googleplex#lrd=${googleplexFeature},3,,,`,
    `https://www.google.com/maps/dir/My+Home/Googleplex/data=!4m14!4m13!1m5!1m1!1s0x111:0x222!2m2!1d1!2d2!1m5!1m1!1s${googleplexFeature}!2m2!1d1!2d2`,
    `https://consent.google.com/m?continue=${encodeURIComponent(`https://www.google.com/maps/place/Googleplex/data=!4m2!3m1!1s${googleplexFeature}`)}&gl=DE`,
    `https://www.google.com/url?q=${encodeURIComponent(`https://www.google.com/maps/place/?q=place_id:${googleplexId}`)}`,
    `https://www.google.com/maps/place/?q=place_id:${googleplexId}`,
    `https://www.google.com/maps/search/?api=1&query=Googleplex&query_place_id=${googleplexId}`,
    `https://search.google.com/local/writereview?placeid=${googleplexId}`,
    `https://search.google.com/local/reviews?placeid=${googleplexId}&q=*`,
    `  ${googleplexId}​ `,
    `place_id:${googleplexId}`,
    `Place ID: ${googleplexId}`,
  ];
  for (const input of withPlaceId) {
    const parsed = parseReviewInput(input);
    assert.equal(parsed.kind === "listing" && parsed.placeId, googleplexId, input);
  }
  const withCid = [
    `https://www.google.com/maps?cid=${googleplexCid}`,
    `https://maps.google.com/?cid=${googleplexCid}&entry=gps`,
    `https://www.google.com/search?q=Googleplex&ludocid=${googleplexCid}`,
    "https://www.google.com/maps/place/Googleplex/data=!4m2!3m1!1s0x0:0x6c296c66619367e0",
    googleplexCid,
    `CID: ${googleplexCid}`,
  ];
  for (const input of withCid) {
    assert.deepEqual(parseReviewInput(input), { kind: "listing", placeId: null, cid: googleplexCid }, input);
  }
});

test("sends links that hide their listing to the resolver", () => {
  const review = "https://g.page/r/CeBnk2FmbClsEBM/review";
  assert.deepEqual(parseReviewInput(review), { kind: "resolve", url: review, reviewUrl: review });
  assert.equal(cidFromGoogleUrl(new URL(review)), googleplexCid);
  assert.deepEqual(parseReviewInput("g.page/r/CeBnk2FmbClsEAE"), { kind: "resolve", url: "https://g.page/r/CeBnk2FmbClsEAE", reviewUrl: null });
  for (const link of ["https://maps.app.goo.gl/kQVhXDfC6TqMsuBE9", "https://goo.gl/maps/AbCdEf123", "https://share.google/AbCdEf123"]) {
    const expected = { kind: "resolve", url: link, reviewUrl: null };
    assert.deepEqual(parseReviewInput(link), expected);
    assert.deepEqual(parseReviewInput(link.replace("https://", "http://")), expected);
    assert.deepEqual(parseReviewInput(link.replace("https://", "")), expected);
    assert.deepEqual(parseReviewInput(`Check out Harbor Books! ${link}.`), expected);
  }
  assert.equal(parseReviewInput("https://maps.app.goo.gl/kQVhXDfC6TqMsuBE9?g_st=ic").kind, "resolve");
});

test("treats business names as searches, even when they resemble IDs or domains", () => {
  for (const name of ["ChinaGardenRestaurant", "Einstein-Bagels-Denver", "ElectricalContractorsLondonWest", "Booking.com", "24/7 Plumbing", "7-Eleven", "A1 Taxis", "東京ラーメン"]) {
    assert.deepEqual(parseReviewInput(name), { kind: "search", query: name });
  }
  assert.deepEqual(parseReviewInput("https://www.google.com/search?q=Harbor+Books+Seattle"), { kind: "search", query: "Harbor Books Seattle" });
});

test("explains unsupported links and invalid Place IDs", () => {
  const cases: [string, string, RegExp][] = [
    ["   ", "empty", /Enter a Google Maps URL/],
    ["x", "invalid_input", /at least two characters/],
    ["https://maps.apple.com/?q=Cafe", "unsupported_url", /Apple Maps/],
    ["https://www.yelp.com/biz/cafe", "unsupported_url", /Yelp/],
    ["https://example.com/maps/place/Cafe", "unsupported_url", /isn’t a Google link/],
    ["https://google.com.evil.example/maps", "unsupported_url", /isn’t a Google link/],
    ["https://user:pass@www.google.com/maps/place/Cafe", "unsupported_url", /isn’t a Google link/],
    ["ftp://www.google.com/maps/place/Cafe", "unsupported_url", /isn’t a Google link/],
    ["https://www.google.com/url?q=https://example.com/", "unsupported_url", /another website/],
    ["https://business.google.com/n/123/profile", "unsupported_url", /dashboard/],
    ["https://www.google.com/maps/d/viewer?mid=abc", "unsupported_url", /My Maps/],
    ["https://www.google.com/maps/dir/Home/Work/", "unsupported_url", /directions/],
    ["https://www.google.com/maps", "unsupported_url", /no business/],
    ["https://www.google.com/intl/en/about", "unsupported_url", /doesn’t point to a business/],
    [googleplexId.slice(0, 20), "invalid_place_id", /cut off/],
    [googleplexId.toLowerCase(), "invalid_place_id", /case-sensitive/],
    [`${googleplexId.slice(0, 14)}zzz${googleplexId.slice(17)}`, "invalid_place_id", /isn’t valid/],
    [`https://search.google.com/local/writereview?placeid=${googleplexId.slice(0, 20)}`, "invalid_place_id", /cut off/],
    [alternatePlaceId, "not_a_business", /street address/],
    ["GhIJQWDl0CIeQUARxks3icF8U8A", "not_a_business", /street address or map point/],
    ["99999999999999999999", "invalid_input", /CID isn’t valid/],
  ];
  for (const [input, code, message] of cases) {
    const error = inputError(input);
    assert.equal(error.code, code, input);
    assert.match(error.message, message, input);
  }
});

test("fetches only from Google's own hosts", () => {
  for (const host of ["www.google.com", "maps.google.com", "google.co.uk", "www.google.com.au", "google.de", "maps.app.goo.gl", "g.page", "share.google"]) {
    assert.ok(isGoogleHost(host), host);
  }
  for (const host of ["google.xyz", "maps.google.xyz", "google.com.evil.example", "evilgoogle.com", "goo.gl.evil.example"]) {
    assert.equal(isGoogleHost(host), false, host);
  }
});
