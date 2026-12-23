import assert from "node:assert/strict";
import { test } from "node:test";
import { GbpError, actionsScore, createLocalPost, deleteLocalPost, fetchDailyMetrics, listLocations, listOwnPhotos, listSearchTerms, listServices, parseDailyMetrics, plainGbpError, replyToReview, totals } from "./gbp-api";

const json = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test("daily metrics become flat rows; a missing value is 0", () => {
  const rows = parseDailyMetrics({
    multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [
      { dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 1 }, value: "3" }, { date: { year: 2026, month: 12, day: 2 } }] } },
      { dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_MAPS", timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 1 }, value: "200" }] } },
    ] }],
  });
  assert.deepEqual(rows[0], { date: "2026-12-01", metric: "CALL_CLICKS", value: 3 });
  assert.equal(rows[1].value, 0);
  assert.deepEqual(totals(rows), { views: 200, calls: 3, websiteClicks: 0, directions: 0 });
});

test("customer actions score: 20 actions per 100 views is full marks", () => {
  assert.equal(actionsScore({ views: 0, calls: 5, websiteClicks: 0, directions: 0 }), null);
  assert.equal(actionsScore({ views: 1000, calls: 50, websiteClicks: 30, directions: 20 }), 25);
  assert.equal(actionsScore({ views: 100, calls: 40, websiteClicks: 0, directions: 0 }), 50);
});

test("the request asks for every metric and the date range, with the token only in the header", async () => {
  let seen: { url: string; auth: string | null } | null = null;
  const f = (async (url: string, init: RequestInit) => {
    seen = { url, auth: new Headers(init.headers).get("authorization") };
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  await fetchDailyMetrics("tok", "locations/42", new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 30)), f);
  const u = new URL(seen!.url);
  assert.equal(u.pathname, "/v1/locations/42:fetchMultiDailyMetricsTimeSeries");
  assert.ok(u.searchParams.getAll("dailyMetrics").includes("WEBSITE_CLICKS"));
  assert.equal(u.searchParams.get("dailyRange.start_date.month"), "11");
  assert.equal(u.searchParams.get("dailyRange.end_date.day"), "30");
  assert.equal(seen!.auth, "Bearer tok");
  assert.ok(!seen!.url.includes("tok"));
});

test("Google errors become plain words and never carry the token", async () => {
  await assert.rejects(listLocations("secret-token", "accounts/1", json(403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } })), (e: unknown) => {
    assert.ok(e instanceof GbpError);
    assert.equal(e.reason, "SERVICE_DISABLED");
    assert.ok(!e.message.includes("secret-token"));
    assert.match(plainGbpError(e), /not switched on/);
    return true;
  });
  assert.match(plainGbpError(new GbpError(401, "UNAUTHENTICATED", "x")), /Reconnect Google/);
});

test("bad names and empty replies are refused before any request", async () => {
  await assert.rejects(listLocations("t", "accounts/../x"));
  await assert.rejects(fetchDailyMetrics("t", "accounts/1", new Date(), new Date()));
  await assert.rejects(replyToReview("t", "accounts/1/locations/2/reviews/abc", "   "));
});

const L = "accounts/1/locations/2";
test("a post carries its button; Call has no link, the others need one", async () => {
  const sent: Record<string, unknown>[] = [];
  const f = (async (_: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ name: `${L}/localPosts/9` })); }) as unknown as typeof fetch;
  await createLocalPost("t", L, { text: " Hello ", button: { type: "CALL", url: "https://x.example" } }, f);
  await createLocalPost("t", L, { text: "Hello", imageUrl: "https://x.example/a.jpg", button: { type: "BOOK", url: "https://x.example" } }, f);
  assert.deepEqual([sent[0].summary, sent[0].callToAction, sent[0].media], ["Hello", { actionType: "CALL" }, undefined]);
  assert.deepEqual([sent[1].callToAction, sent[1].media], [{ actionType: "BOOK", url: "https://x.example" }, [{ mediaFormat: "PHOTO", sourceUrl: "https://x.example/a.jpg" }]]);
  await assert.rejects(createLocalPost("t", L, { text: "Hello", button: { type: "BOOK" } }, f), /no link/);
});

test("events and offers go out with their days; an offer has no button", async () => {
  const sent: Record<string, unknown>[] = [];
  const f = (async (_: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ name: `${L}/localPosts/9` })); }) as unknown as typeof fetch;
  const h = { title: "Open day", from: "2026-12-24", fromTime: "09:30", to: "2026-12-25", toTime: "17:00", coupon: "", terms: "", link: "" }, button = { type: "BOOK", url: "https://x.example" };
  await createLocalPost("t", L, { text: "Come", button, happening: { ...h, kind: "event" } }, f);
  await createLocalPost("t", L, { text: "Come", button, happening: { ...h, kind: "offer", coupon: "W20", terms: "New customers", link: "https://x.example/w" } }, f);
  const schedule = { startDate: { year: 2026, month: 12, day: 24 }, startTime: { hours: 9, minutes: 30, seconds: 0, nanos: 0 }, endDate: { year: 2026, month: 12, day: 25 }, endTime: { hours: 17, minutes: 0, seconds: 0, nanos: 0 } };
  assert.deepEqual([sent[0].topicType, sent[0].event, sent[0].offer, sent[0].callToAction], ["EVENT", { title: "Open day", schedule }, undefined, { actionType: "BOOK", url: "https://x.example" }]);
  assert.deepEqual([sent[1].topicType, sent[1].event, sent[1].offer, sent[1].callToAction], ["OFFER", { title: "Open day", schedule }, { couponCode: "W20", redeemOnlineUrl: "https://x.example/w", termsConditions: "New customers" }, undefined]);
  await assert.rejects(createLocalPost("t", L, { text: "Come", happening: { ...h, kind: "event", to: "" } }, f), /start and an end/);
  assert.equal(sent.length, 2);
});

test("only a post of this very profile can be deleted", async () => {
  let n = 0;
  const f = (async () => { n++; return new Response("{}"); }) as unknown as typeof fetch;
  for (const bad of ["accounts/1/locations/3/localPosts/9", `${L}/localPosts/../media/9`, `${L}/localPosts/`, `${L}/reviews/9`]) await assert.rejects(deleteLocalPost("t", L, bad, f));
  assert.equal(n, 0);
  await deleteLocalPost("t", L, `${L}/localPosts/9`, f);
  assert.equal(n, 1);
});

test("own photos leave out logos, covers, small ones, videos and customers' photos", async () => {
  const m = (name: string, o: object = {}) => ({ name, mediaFormat: "PHOTO", googleUrl: `https://lh3.example/${name}`, createTime: "2026-01-01", ...o });
  const got = await listOwnPhotos("t", L, json(200, { mediaItems: [m("old"), m("new", { createTime: "2026-02-01" }), m("logo", { locationAssociation: { category: "LOGO" } }), m("cover", { locationAssociation: { category: "COVER" } }), m("tiny", { dimensions: { widthPixels: 200, heightPixels: 900 } }), m("video", { mediaFormat: "VIDEO" }), m("guest", { attribution: { profileName: "A" } })] }));
  assert.deepEqual(got.map((x) => x.name), ["new", "old"]);
});

test("services and searches come back as plain words", async () => {
  assert.deepEqual(await listServices("t", "locations/2", json(200, { serviceItems: [{ structuredServiceItem: { serviceTypeId: "job_type_id:teeth_whitening" } }, { freeFormServiceItem: { label: { displayName: "Braces" } } }, {}] })), ["teeth whitening", "Braces"]);
  assert.deepEqual(await listSearchTerms("t", "locations/2", new Date("2026-02-10"), json(200, { searchKeywordsCounts: [{ searchKeyword: "b", insightsValue: { value: "3" } }, { searchKeyword: "a", insightsValue: { value: "30" } }, { searchKeyword: "c", insightsValue: {} }] })), ["a", "b", "c"]);
});
