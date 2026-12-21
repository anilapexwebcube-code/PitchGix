import assert from "node:assert/strict";
import { test } from "node:test";
import { handleResolveMapsLink } from "../../../../lib/gmb/handlers/resolve-maps-link";
import { ToolRequestError } from "../../../../lib/gmb/tool-request";

// The rate limit behind the allowance is checked in scripts/selftest.ts (it needs the database); here every request may spend.
const POST = (request: Request) => handleResolveMapsLink(request, async () => {});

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
  assert.equal(fetchCount, 1); // The redirect already names the listing, so the Maps page isn’t downloaded.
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

const feature = "0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52"; // The same listing as placeId.
const cid = "10281119596374313554";
const redirectTo = (location: string) => new Response(null, { status: 302, headers: { location } });

test("reads the listing from each redirect format that Google short links use", async (context) => {
  const listingUrl = `https://www.google.com/maps/place/Business/@-33.8,151.1,17z/data=!4m6!3m5!1s${feature}!8m2!3d-33.8!4d151.1?entry=tts`;
  const destinations: [string, object][] = [
    [listingUrl, { placeId }],
    [`https://maps.google.com?ftid=${feature}&entry=gps&g_st=ic`, { placeId }],
    [`https://maps.google.com/maps?q=Business,+Sydney&ftid=${feature.replace(":", "%3A")}&hl=en-GB`, { placeId }],
    [`https://consent.google.com/m?continue=${encodeURIComponent(listingUrl)}&gl=DE&m=0`, { placeId }],
    [`https://www.google.com/search?q=Business&ludocid=${cid}&source=sh`, { cid }],
  ];
  let destination = "";
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return redirectTo(destination);
  });
  for (const host of ["https://maps.app.goo.gl/kQVhXDfC6TqMsuBE9", "https://goo.gl/maps/AbCdEf123", "https://share.google/AbCdEf123"]) {
    for (const [location, expected] of destinations) {
      destination = location;
      fetchCount = 0;
      const response = await POST(request(host));
      const result = await response.json() as Record<string, unknown>;
      assert.equal(response.status, 200, location);
      delete result.reviewUrl;
      assert.deepEqual(result, expected, location);
      assert.equal(fetchCount, 1);
    }
  }
});

test("reports expired short links instead of searching for the error page's title", async (context) => {
  const responses = [
    () => new Response("<title>Dynamic Link Not Found</title>", { status: 404 }),
    () => redirectTo("https://share.google/error"),
    () => redirectTo("https://www.google.com/"),
  ];
  let respond = responses[0];
  context.mock.method(globalThis, "fetch", async () => respond());
  for (respond of responses) {
    const response = await POST(request(shortUrl));
    assert.equal(response.status, 404);
    assert.match((await response.json() as { message: string }).message, /expired or wasn’t copied completely/);
  }

  respond = () => new Response("<title>Invalid Dynamic Link</title>", { status: 200 });
  assert.equal((await POST(request(shortUrl))).status, 422);
});

test("explains when Google blocks the server or the short-link host can't be reached", async (context) => {
  let respond: () => Response = () => redirectTo("https://www.google.com/sorry/index?continue=https://www.google.com/maps");
  context.mock.method(globalThis, "fetch", async () => respond());
  let response = await POST(request(shortUrl));
  assert.equal(response.status, 503);
  assert.match((await response.json() as { message: string }).message, /temporarily limiting/);

  respond = () => { throw new TypeError("fetch failed"); };
  response = await POST(request(shortUrl));
  assert.equal(response.status, 502);
  assert.match((await response.json() as { message: string }).message, /maps\.app\.goo\.gl.*copy the full address/);
});

test("keeps the CID from a link when Google can't be reached", async (context) => {
  context.mock.method(globalThis, "fetch", async () => { throw new TypeError("fetch failed"); });
  const response = await POST(request(`https://www.google.com/maps?cid=${cid}`));
  assert.deepEqual(await response.json(), { cid });
});

const testRequest = (testUrl: string) => new Request("https://pitchgix.test/api/gmb/resolve-maps-link", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ testUrl }),
});
const reviewForm = `https://search.google.com/local/writereview?placeid=${placeId}`;

test("tests where a review link leads", async (context) => {
  const routes: Record<string, () => Response> = {
    [reviewForm]: () => redirectTo(`https://accounts.google.com/ServiceLogin?continue=${reviewForm}`),
    "https://g.page/r/CeBnk2FmbClsEBM/review": () => redirectTo(reviewForm),
    "https://g.page/r/CAAAAAAAAAAAEBM/review": () => redirectTo("https://www.google.com/"),
    "https://www.google.com/": () => new Response("Google", { status: 200 }),
    "https://g.page/r/elsewhere/review": () => redirectTo("https://127.0.0.1/admin"),
    "https://g.page/r/busy/review": () => new Response(null, { status: 429 }),
  };
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const respond = routes[String(input)];
    assert.ok(respond, `Unexpected request to ${input}`);
    return respond();
  });
  const run = async (url: string) => (await POST(testRequest(url))).json();
  const opens = { result: "opens", placeId, signInRequired: true };
  assert.deepEqual(await run(reviewForm), opens);
  assert.deepEqual(await run("https://g.page/r/CeBnk2FmbClsEBM/review"), opens);
  assert.deepEqual(await run("https://g.page/r/CAAAAAAAAAAAEBM/review"), { result: "broken" });
  assert.deepEqual(await run("https://g.page/r/elsewhere/review"), { result: "broken" });
  assert.deepEqual(await run("https://g.page/r/busy/review"), { result: "unavailable" });
});

test("only tests Google review links", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response("unexpected");
  });
  for (const url of ["https://example.com/", "http://search.google.com/local/writereview?placeid=x", "https://www.google.com/maps", "not a url"]) {
    assert.equal((await POST(testRequest(url))).status, 400);
  }
  assert.equal(fetchCount, 0);
});

test("opens no link once the caller's allowance is used up", async (context) => {
  let fetchCount = 0;
  context.mock.method(globalThis, "fetch", async () => {
    fetchCount++;
    return new Response("Google Maps page", { status: 200 });
  });
  const response = await handleResolveMapsLink(request(shortUrl), async () => {
    throw new ToolRequestError("This free tool checks up to 30 Maps links every 15 minutes from your network.", 429);
  });
  assert.equal(response.status, 429);
  assert.equal(fetchCount, 0);
});
