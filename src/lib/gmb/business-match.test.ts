import assert from "node:assert/strict";
import { test } from "node:test";
import { keywordTrends, listingIds, listingIndex, listingKey, mapScore, overallMapScore, plainName, sameGrid, sameListing, type KeywordRun } from "./business-match";

const PLACE = "ChIJN1t_tDeuEmsRUsoyG83frY4";
const CID = "10281119596374313554";

test("a Place ID and the CID inside it are the same listing", () => {
  const client = listingIds({ placeId: PLACE, name: "Sydney office" });
  const scanned = listingIds({ placeId: "", cid: CID, name: "Google Sydney" });
  assert.equal(client.cid, CID);
  assert.ok(sameListing(client, scanned));
});

test("a Maps link with ?cid= matches the scan's CID", () => {
  const client = listingIds({ mapsUrl: `https://maps.google.com/?cid=${CID}`, name: "x" });
  assert.ok(sameListing(client, listingIds({ cid: CID, name: "y" })));
});

test("different Google IDs never match, even with the same name", () => {
  const a = listingIds({ cid: "123", name: "Apex Web Cube" });
  const b = listingIds({ cid: "456", name: "Apex Web Cube" });
  assert.equal(sameListing(a, b), false);
  assert.equal(sameListing(listingIds({ placeId: "ChIJaaaaaaaaaaaa", name: "A" }), listingIds({ placeId: "ChIJbbbbbbbbbbbb", name: "A" })), false);
});

test("the name is used only when one side has no Google ID", () => {
  assert.ok(sameListing(listingIds({ name: "Café  Roma!" }), listingIds({ cid: "9", name: "cafe roma" })));
  assert.equal(sameListing(listingIds({ name: "Cafe Roma" }), listingIds({ cid: "9", name: "Cafe Romano" })), false);
  assert.equal(sameListing(listingIds({ name: "" }), listingIds({ name: "" })), false);
  assert.equal(plainName("Café  Roma!"), "cafe roma");
});

test("listing keys prefer the CID", () => {
  assert.equal(listingKey(listingIds({ placeId: PLACE, name: "a" })), `cid:${CID}`);
  assert.equal(listingKey(listingIds({ placeId: "short_id", name: "a" })), "pid:short_id");
  assert.equal(listingKey(listingIds({ name: "A B" })), "name:a b");
});

test("map score is the top-3 share out of 50", () => {
  assert.equal(mapScore(0, 0), null);
  assert.equal(mapScore(25, 49), 26);
  assert.equal(mapScore(49, 49), 50);
  assert.equal(overallMapScore([{ top3: 10, measured: 49 }, { top3: 39, measured: 49 }]), 25);
});

const grid = { size: 7, spacingM: 1000, shape: "square", lat: 28.6, lng: 77.2, points: 49 };
const run = (id: string, day: number, keyword: string, g = grid, top3 = 10): KeywordRun =>
  ({ scanId: id, at: new Date(2026, 11, day), keyword, grid: g, top3, measured: 49, avgRank: 5 });

test("a grid is the same only with the same size, spacing, shape, points and centre", () => {
  assert.ok(sameGrid(grid, { ...grid, lat: grid.lat + 0.0005 }));
  assert.equal(sameGrid(grid, { ...grid, lat: grid.lat + 0.01 }), false);
  assert.equal(sameGrid(grid, { ...grid, size: 9 }), false);
  assert.equal(sameGrid(grid, { ...grid, spacingM: 1500 }), false);
});

test("trends compare the latest run with the first run on the same grid", () => {
  const out = keywordTrends([
    run("c", 20, "dentist"), run("a", 1, "Dentist", { ...grid, size: 9 }), run("b", 5, "dentist"), run("d", 18, "dental clinic"),
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].keyword, "dentist");
  assert.equal(out[0].latest.scanId, "c");
  assert.equal(out[0].first?.scanId, "b");
  assert.equal(out[1].first, null);
});

test("the index finds a business by Place ID, CID or, without IDs, by name", () => {
  const items = [
    { id: "1", ids: listingIds({ placeId: PLACE, name: "Sydney" }) },
    { id: "2", ids: listingIds({ name: "Corner Bakery" }) },
    { id: "3", ids: listingIds({ cid: "777", name: "Corner Bakery" }) },
  ];
  const find = listingIndex(items);
  assert.equal(find(listingIds({ cid: CID, name: "whatever" }))?.id, "1");
  assert.equal(find(listingIds({ placeId: PLACE, name: "whatever" }))?.id, "1");
  assert.equal(find(listingIds({ cid: "777", name: "Corner Bakery" }))?.id, "3");
  assert.equal(find(listingIds({ cid: "888", name: "Corner Bakery" }))?.id, "2");
  assert.equal(find(listingIds({ cid: "999", name: "Unknown" })), null);
});
