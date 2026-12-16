import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "./route";

const shortUrl = "https://maps.app.goo.gl/kQVhXDfC6TqMsuBE9";
const placeId = "ChIJN1t_tDeuEmsRUsoyG83frY4";
const request = (url: string, origin?: string) => new Request("https://pitchgix.test/api/gmb/resolve-maps-link", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(origin ? { origin } : {}),
  },
  body: JSON.stringify({ url }),
});

test("resolves a Google Maps short link through an allowed redirect", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    if (fetchCount === 1) {
      return new Response(null, {
        status: 302,
        headers: { location: `https://www.google.com/maps/place/Business/data=!4m1!1s${placeId}` },
      });
    }
    return new Response("Google Maps page", { status: 200 });
  });

  const response = await POST(request(shortUrl));
  assert.equal(response.status, 200);
  assert.equal(fetchCount, 2);
  assert.deepEqual(await response.json(), {
    placeId,
    reviewUrl: `https://search.google.com/local/writereview?placeid=${placeId}`,
  });
});

test("resolves a legacy goo.gl/maps link when the destination page contains a Place ID", async (context) => {
  let fetchedUrl = "";
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    fetchedUrl = String(input);
    return new Response(`<a href="https://www.google.com/maps/place/Business/data=!4m1!1s${placeId}">Business</a>`, {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  });

  const response = await POST(request("https://goo.gl/maps/AbCdEf123"));
  assert.equal(response.status, 200);
  assert.equal(fetchedUrl, "https://goo.gl/maps/AbCdEf123");
  assert.deepEqual(await response.json(), {
    placeId,
    reviewUrl: `https://search.google.com/local/writereview?placeid=${placeId}`,
  });
});

test("follows a Google-hosted HTML redirect when no Location header is present", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    if (fetchCount === 1) {
      return new Response(
        '<meta http-equiv="refresh" content="0; url=https://www.google.com/maps/place/Business">',
        { status: 200, headers: { "content-type": "text/html" } },
      );
    }
    return new Response(`Google Maps page !1s${placeId}`, { status: 200 });
  });

  const response = await POST(request(shortUrl));
  assert.equal(response.status, 200);
  assert.equal(fetchCount, 2);
  assert.deepEqual(await response.json(), {
    placeId,
    reviewUrl: `https://search.google.com/local/writereview?placeid=${placeId}`,
  });
});

test("does not fetch an HTML redirect to a non-Google host", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response('<meta http-equiv="refresh" content="0;url=https://127.0.0.1/admin">', { status: 200 });
  });

  const response = await POST(request(shortUrl));
  assert.equal(response.status, 422);
  assert.equal(fetchCount, 1);
});

test("resolves a full Maps URL from the destination page when it has no embedded Place ID", async (context) => {
  let fetchedUrl = "";
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    fetchedUrl = String(input);
    return new Response(`<script>window.location.href="https://www.google.com/maps/place/Business/data=!4m1!1s${placeId}"</script>`, {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  });

  const fullUrl = "https://www.google.com/maps?cid=123456";
  const response = await POST(request(fullUrl));
  assert.equal(response.status, 200);
  assert.equal(fetchedUrl, fullUrl);
  assert.deepEqual(await response.json(), {
    placeId,
    reviewUrl: `https://search.google.com/local/writereview?placeid=${placeId}`,
  });
});

test("uses a full Maps URL business name when its page cannot be fetched", async (context) => {
  context.mock.method(globalThis, "fetch", async () => {
    throw new Error("network unavailable");
  });

  const response = await POST(request("https://www.google.com/maps/place/Harbor+Books,+Seattle/"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { searchQuery: "Harbor Books, Seattle" });
});

test("sends coordinate-only Maps URLs to business search without fetching the generic map page", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    throw new Error("network unavailable");
  });

  const response = await POST(request("https://www.google.com/maps/@25.6311283,58.5616843,3z?entry=ttu"));
  assert.equal(response.status, 200);
  assert.equal(fetchCount, 0);
  assert.deepEqual(await response.json(), { searchQuery: "business near 25.6311283, 58.5616843" });
});

test("returns a business search query when a short link resolves without an exposed Place ID", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    if (fetchCount === 1) {
      return new Response(null, {
        status: 302,
        headers: { location: "https://www.google.com/maps/place/Harbor+Books,+Seattle/" },
      });
    }
    return new Response("<title>Harbor Books, Seattle - Google Maps</title>", { status: 200 });
  });

  const response = await POST(request("https://share.google/AbCdEf123"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { searchQuery: "Harbor Books, Seattle" });
});

test("does not treat a business name in Google Maps HTML as a Place ID", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response(
    "<title>ApexWebCube - Google Maps</title><script>const name = '!1sApexWebCube'</script>",
    { status: 200 },
  ));

  const response = await POST(request(shortUrl));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { searchQuery: "ApexWebCube" });
});

test("does not follow a Google Maps short link to a non-Google host", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response(null, {
      status: 302,
      headers: { location: "https://127.0.0.1/admin" },
    });
  });

  const response = await POST(request(shortUrl));
  assert.equal(response.status, 422);
  assert.equal(fetchCount, 1);
});

test("rejects non-Google short URLs without making an outbound request", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response("unexpected", { status: 200 });
  });

  const response = await POST(request("https://example.com/kQVhXDfC6TqMsuBE9"));
  assert.equal(response.status, 400);
  assert.equal(fetchCount, 0);
});

test("rejects cross-origin link resolution without making an outbound request", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response("unexpected", { status: 200 });
  });

  const response = await POST(request(shortUrl, "https://attacker.example"));
  assert.equal(response.status, 403);
  assert.equal(fetchCount, 0);
});
