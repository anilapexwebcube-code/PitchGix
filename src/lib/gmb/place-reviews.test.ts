import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { fetchPlaceReviews, PLACE_REVIEWS_FIELDS, PlaceReviewsError, placesKeyUsable } from "./place-reviews";

const PLACE_ID = "ChIJN1t_tDeuEmsRUsoyG83frY4";

function withKey(context: TestContext) {
  const previous = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "server-test-key";
  context.after(() => {
    if (previous === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previous;
  });
}

test("reads the place and its reviews with one Place Details call", async (context) => {
  withKey(context);
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), `https://places.googleapis.com/v1/places/${PLACE_ID}`);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("X-Goog-Api-Key"), "server-test-key");
    assert.equal(headers.get("X-Goog-FieldMask"), PLACE_REVIEWS_FIELDS);
    return Response.json({
      id: PLACE_ID,
      displayName: { text: "Harbor Books" },
      formattedAddress: "1 Pike St, Seattle, WA",
      primaryTypeDisplayName: { text: "Book store" },
      rating: 4.6,
      userRatingCount: 212,
      googleMapsUri: "https://maps.google.com/?cid=123",
      businessStatus: "OPERATIONAL",
      reviews: [
        {
          name: `places/${PLACE_ID}/reviews/abc`,
          relativePublishTimeDescription: "a week ago",
          rating: 2,
          text: { text: "Friendly staff but the order was late.", languageCode: "en" },
          originalText: { text: "Personal amable pero el pedido llegó tarde.", languageCode: "es" },
          authorAttribution: { displayName: "Ana G.", uri: "https://www.google.com/maps/contrib/1" },
          publishTime: "2026-12-10T10:00:00Z",
          googleMapsUri: "https://www.google.com/maps/reviews/data=abc",
        },
        { rating: 5, authorAttribution: { displayName: "Sam", uri: "javascript:alert(1)" } },
      ],
    });
  });

  const { place, reviews } = await fetchPlaceReviews(PLACE_ID);
  assert.deepEqual(place, {
    placeId: PLACE_ID,
    name: "Harbor Books",
    address: "1 Pike St, Seattle, WA",
    category: "Book store",
    rating: 4.6,
    reviewCount: 212,
    mapsUrl: "https://maps.google.com/?cid=123",
    status: "open",
  });
  assert.equal(reviews.length, 2);
  // The customer's own words, not Google's translation.
  assert.equal(reviews[0].text, "Personal amable pero el pedido llegó tarde.");
  assert.equal(reviews[0].language, "es");
  assert.equal(reviews[0].authorUrl, "https://www.google.com/maps/contrib/1");
  assert.equal(reviews[0].googleMapsUrl, "https://www.google.com/maps/reviews/data=abc");
  // Rating-only review, and a link that isn't Google's is dropped.
  assert.equal(reviews[1].text, "");
  assert.equal(reviews[1].rating, 5);
  assert.equal(reviews[1].authorUrl, "");
  assert.equal(reviews[1].id, "review-1");
});

test("rejects an invalid Place ID without calling Google", async (context) => {
  withKey(context);
  const fetchMock = context.mock.method(globalThis, "fetch", async () => Response.json({}));
  await assert.rejects(fetchPlaceReviews("ChinaGardenRestaurant"), (error: unknown) => error instanceof PlaceReviewsError && error.code === "invalid_place_id");
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("turns Google's errors into clear messages", async (context) => {
  withKey(context);
  const cases: [number, string, PlaceReviewsError["code"]][] = [
    [404, "NOT_FOUND", "not_found"],
    [400, "INVALID_ARGUMENT", "invalid_place_id"],
    [429, "RESOURCE_EXHAUSTED", "quota"],
    [403, "PERMISSION_DENIED", "key_rejected"],
    [500, "INTERNAL", "unavailable"],
  ];
  for (const [status, googleStatus, code] of cases) {
    context.mock.method(globalThis, "fetch", async () => Response.json({ error: { status: googleStatus } }, { status }));
    await assert.rejects(fetchPlaceReviews(PLACE_ID), (error: unknown) => error instanceof PlaceReviewsError && error.code === code, googleStatus);
    context.mock.restoreAll();
  }
  context.mock.method(globalThis, "fetch", async () => { throw new TypeError("fetch failed"); });
  await assert.rejects(fetchPlaceReviews(PLACE_ID), (error: unknown) => error instanceof PlaceReviewsError && error.code === "unavailable");
});

test("a key Google refuses is paused for an hour, so pages stop offering the fetch", async (context) => {
  withKey(context);
  context.mock.method(globalThis, "fetch", async () => Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 }));
  context.mock.method(console, "warn", () => {});
  await assert.rejects(fetchPlaceReviews(PLACE_ID), (error: unknown) => error instanceof PlaceReviewsError && error.code === "key_rejected");
  assert.equal(placesKeyUsable(), false);
  const now = Date.now();
  context.mock.method(Date, "now", () => now + 61 * 60_000);
  assert.equal(placesKeyUsable(), true);
});
