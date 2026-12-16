import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "./route";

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
