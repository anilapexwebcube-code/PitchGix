import assert from "node:assert/strict";
import { test } from "node:test";
import { GbpError, actionsScore, fetchDailyMetrics, listLocations, parseDailyMetrics, plainGbpError, replyToReview, totals } from "./gbp-api";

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
