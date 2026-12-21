import assert from "node:assert/strict";
import { test } from "node:test";
import { handleSearchPlaces } from "../../../../lib/gmb/handlers/search-places";
import { ToolRequestError } from "../../../../lib/gmb/tool-request";

// The rate limit behind the allowance is checked in scripts/selftest.ts (it needs the database); here every request may spend.
const POST = (request: Request) => handleSearchPlaces(request, async () => {});

const request = (body: unknown, origin?: string) => new Request("https://pitchgix.test/api/gmb/search-places", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(origin ? { origin } : {}),
  },
  body: JSON.stringify(body),
});

test("uses Places API (New) Text Search with the server-only key and returns selectable matches", async (context) => {
  const previousKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "server-test-key";
  context.after(() => {
    if (previousKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousKey;
  });
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), "https://places.googleapis.com/v1/places:searchText");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("X-Goog-Api-Key"), "server-test-key");
    assert.equal(headers.get("X-Goog-FieldMask"), "places.id,places.displayName,places.formattedAddress");
    assert.deepEqual(JSON.parse(String(init?.body)), { textQuery: "Harbor Books Seattle", pageSize: 5 });
    return Response.json({
      places: [
        {
          id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
          displayName: { text: "Harbor Books" },
          formattedAddress: "1 Pike St, Seattle, WA",
        },
        {
          id: "EicxMyBNYXJrZXQgU3QsIFdpbG1pbmd0b24",
          displayName: { text: "Harbor Books Annex" },
          formattedAddress: "2 Pike St, Seattle, WA",
        },
      ],
    });
  });

  const response = await POST(request({ query: "Harbor Books Seattle" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    places: [
      { placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", name: "Harbor Books", address: "1 Pike St, Seattle, WA" },
      { placeId: "EicxMyBNYXJrZXQgU3QsIFdpbG1pbmd0b24", name: "Harbor Books Annex", address: "2 Pike St, Seattle, WA" },
    ],
  });
});

test("rejects cross-origin searches without making a Places API request", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return Response.json({ places: [] });
  });

  const response = await POST(request({ query: "Harbor Books" }, "https://attacker.example"));
  assert.equal(response.status, 403);
  assert.equal(fetchCount, 0);
});

test("does not return Google API error details that could expose key configuration", async (context) => {
  const previousKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "server-test-key";
  context.after(() => {
    if (previousKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousKey;
  });
  context.mock.method(globalThis, "fetch", async () => Response.json({
    error: { status: "PERMISSION_DENIED", message: "private provider detail" },
  }, { status: 403 }));

  const response = await POST(request({ query: "Harbor Books" }));
  const result = await response.json() as { message: string };
  assert.equal(response.status, 502);
  assert.match(result.message, /Places API \(New\) is enabled/);
  assert.doesNotMatch(result.message, /private provider detail|server-test-key/);
});

const listingId = "ChIJj61dQgK6j4AR4GeTYWZsKWw";
const listingCid = "7793879817120868320";
const embedPage = (entry: unknown) => {
  const payload: unknown[] = Array(22).fill(null);
  payload[21] = [null, null, null, entry];
  return new Response(`<script>function onEmbedLoad() {initEmbed(${JSON.stringify(payload)});}</script><script>foo([1]);</script>`);
};
const embedEntry = (overrides: Record<number, unknown> = {}) => {
  const entry: unknown[] = Array(14).fill(null);
  entry[0] = ["0x808fba02425dad8f:0x6c296c66619367e0", "Joe's \"Best\" ]Cafe[, 1 Main St", [37.4, -122], listingCid];
  entry[1] = "Joe's \"Best\" ]Cafe[";
  entry[2] = ["1 Main St", "Springfield"];
  entry[12] = "Cafe";
  entry[13] = "1 Main St, Springfield, USA";
  return Object.assign(entry, overrides);
};
/** Sets the server key for one test, so no test depends on the database or on this computer’s settings. */
const useKey = (context: { after: (fn: () => void) => void }, key: string) => {
  const previousKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = key;
  context.after(() => {
    if (previousKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousKey;
  });
};

test("confirms a listing from the official Places API when a key is set", async (context) => {
  useKey(context, "server-test-key");
  let place: object = {
    id: listingId, displayName: { text: "Joe's Cafe" }, formattedAddress: "1 Main St", businessStatus: "CLOSED_PERMANENTLY",
    primaryTypeDisplayName: { text: "Cafe" }, types: ["cafe", "establishment"],
  };
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), `https://places.googleapis.com/v1/places/${listingId}`);
    assert.equal(new Headers(init?.headers).get("X-Goog-Api-Key"), "server-test-key");
    return Response.json(place);
  });
  let response = await POST(request({ placeId: listingId }));
  assert.deepEqual(await response.json(), {
    listing: {
      placeId: listingId, cid: listingCid, name: "Joe's Cafe", address: "1 Main St", category: "Cafe",
      status: "permanently_closed", placeIdChanged: false,
    },
  });

  place = { id: listingId, displayName: { text: "Springfield" }, types: ["locality", "political"] };
  response = await POST(request({ placeId: listingId }));
  assert.equal(response.status, 422);
  assert.equal((await response.json() as { code: string }).code, "not_a_business");
});

test("confirms a listing without the API when the key is rejected", async (context) => {
  useKey(context, "bad-key");
  let entry: unknown = embedEntry();
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.hostname === "places.googleapis.com") return Response.json({ error: { message: "private provider detail" } }, { status: 403 });
    assert.equal(url.searchParams.get("cid"), listingCid);
    return embedPage(entry);
  });
  const lookup = async (body: object) => (await (await POST(request(body))).json()) as { listing?: Record<string, unknown>; code?: string };

  const expected = {
    placeId: listingId, cid: listingCid, name: "Joe's \"Best\" ]Cafe[", address: "1 Main St, Springfield, USA", category: "Cafe",
    status: "unknown", placeIdChanged: false,
  };
  assert.deepEqual(await lookup({ placeId: listingId }), { listing: expected });
  assert.deepEqual(await lookup({ cid: listingCid }), { listing: expected });

  // A service-area business hides its address.
  entry = embedEntry({ 2: null, 12: "Plumber", 13: null });
  assert.deepEqual(await lookup({ placeId: listingId }), { listing: { ...expected, address: "", category: "Plumber" } });

  // Google now uses another Place ID for the same CID.
  entry = embedEntry({ 0: ["0x808fba02425dad00:0x6c296c66619367e0", "Joe's", null, listingCid] });
  const moved = await lookup({ placeId: listingId });
  assert.equal(moved.listing?.placeIdChanged, true);
  assert.notEqual(moved.listing?.placeId, listingId);

  // Towns and buildings have no CID.
  entry = embedEntry({ 0: ["0x808fba02425dad8f:0x6c296c66619367e0", "Springfield", null] });
  assert.equal((await lookup({ placeId: listingId })).code, "not_a_business");

  entry = null;
  assert.equal((await lookup({ placeId: listingId })).code, "not_found");
});

test("separates missing listings from outages, and rejects malformed IDs without a request", async (context) => {
  useKey(context, "server-test-key");
  let apiStatus = 404;
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    fetchCount++;
    if (String(input).startsWith("https://places.googleapis.com/")) return Response.json({}, { status: apiStatus });
    return new Response("Google changed this page", { status: 200 });
  });
  let response = await POST(request({ placeId: listingId }));
  assert.equal(response.status, 404);

  apiStatus = 500;
  response = await POST(request({ placeId: listingId }));
  assert.equal(response.status, 503);
  assert.equal((await response.json() as { code: string }).code, "unavailable");

  fetchCount = 0;
  for (const body of [{ placeId: "ChIJshort" }, { placeId: "../../v1/secrets" }, { cid: "0" }, { cid: "12abc" }, { name: "x" }]) {
    assert.equal((await POST(request(body))).status, 400);
  }
  assert.equal(fetchCount, 0);
});

test("finds one clear name match without the API", async (context) => {
  useKey(context, "bad-key");
  let entry: unknown = embedEntry();
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => (
    String(input).startsWith("https://places.googleapis.com/") ? Response.json({}, { status: 403 }) : embedPage(entry)
  ));
  let response = await POST(request({ query: "Joe's Cafe Springfield" }));
  assert.deepEqual(await response.json(), {
    places: [{ placeId: listingId, name: "Joe's \"Best\" ]Cafe[", address: "1 Main St, Springfield, USA" }],
  });

  entry = null;
  response = await POST(request({ query: "Cafe" }));
  assert.equal(response.status, 502);
});

test("spends the caller's allowance only for a well-formed search, and stops when it is used up", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return Response.json({ places: [] });
  });
  let spent = 0;
  const limited = (body: unknown) => handleSearchPlaces(request(body), async () => {
    spent++;
    throw new ToolRequestError("This free tool allows up to 30 business searches every 15 minutes from your network.", 429);
  });

  assert.equal((await limited({ nothing: "here" })).status, 400);
  assert.equal(spent, 0, "a bad request costs nothing");

  const response = await limited({ query: "Harbor Books Seattle" });
  assert.equal(response.status, 429);
  assert.match((await response.json() as { message: string }).message, /30 business searches/);
  assert.equal(spent, 1);
  assert.equal(fetchCount, 0, "no Google request once the allowance is used up");
});

test("suggests nothing for under 3 characters, without spending or asking Google", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => { fetchCount++; return Response.json({}); });
  let spent = 0;
  const response = await handleSearchPlaces(request({ suggest: " ab " }), async () => { spent++; });
  assert.deepEqual(await response.json(), { places: [] });
  assert.equal(spent, 0);
  assert.equal(fetchCount, 0);
});

test("suggestions spend their own allowance and stop before Google when it is used up", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => { fetchCount++; return Response.json({}); });
  const kinds: string[] = [];
  const response = await handleSearchPlaces(request({ suggest: "Harbor Books Limit Test" }), async (kind) => {
    kinds.push(kind);
    throw new ToolRequestError("Suggestions are paused for a few minutes. Press the search button instead.", 429);
  });
  assert.equal(response.status, 429);
  assert.deepEqual(kinds, ["suggest"]);
  assert.equal(fetchCount, 0);
});

test("a Google Maps outage gives a plain message, not Google's details", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 429 }));
  context.mock.method(globalThis, "setTimeout", (fn: () => void) => { fn(); return 0; });
  const response = await POST(request({ suggest: "Harbor Books Outage Test" }));
  assert.equal(response.status, 503);
  assert.match((await response.json() as { message: string }).message, /Suggestions aren’t available/);
});
