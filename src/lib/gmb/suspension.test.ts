import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, brandPart, numberKind, reportFileName, reportText, websiteBrand, type Facts, type ListingFacts } from "./suspension";
import { suspensionHtml } from "./suspension-html";

const week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function listing(over: Partial<ListingFacts> = {}): ListingFacts {
  return {
    placeId: "ChIJ_test", cid: "123", name: "Sharma Sweets", address: "12 MI Road, C Scheme, Jaipur, Rajasthan 302001", city: "Jaipur", country: "IN",
    phone: "0141 222 3333", website: "https://sharmasweets.example.com/", mapsUrl: "https://maps.google.com/?cid=123",
    categories: ["Sweet shop", "Bakery"], rating: 4.4, reviews: 210,
    hours: week.map((day) => ({ day, text: "9 AM–10 PM", minutes: 780 })), description: "Fresh sweets and namkeen since 1985.",
    lat: 26.9, lng: 75.8, photo: "", claimable: false, closed: "", reviewNotice: "", ...over,
  };
}

function facts(over: Partial<Facts> = {}, l: Partial<ListingFacts> = {}): Facts {
  return {
    placeId: "ChIJ_test", lookup: "found", apiStatus: "unknown", placeIdChanged: false,
    basic: { name: "Sharma Sweets", address: "12 MI Road, Jaipur", category: "Sweet shop" },
    listing: listing(l), inSearch: true,
    neighbours: [{ placeId: "ChIJ_other", name: "Gupta Bakers", address: "40 MI Road, Jaipur", phone: "0141 555 6666", website: "", category: "Bakery", lat: 26.901, lng: 75.801 }],
    website: { requested: "https://sharmasweets.example.com/", finalUrl: "https://sharmasweets.example.com/", status: 200, error: "",
      title: "Sharma Sweets | Sweet shop in Jaipur", siteName: "Sharma Sweets", text: "Sharma Sweets sweet shop, 12 MI Road Jaipur 302001. Call 0141 222 3333.", tel: ["01412223333"] },
    reviews: null, checkedAt: "2026-12-22T10:00:00.000Z", ...over,
  };
}

const verdict = (f: Facts, key: string) => assess(f).checks.find((c) => c.key === key)?.verdict;

test("a clean listing scores low and every check names its basis", () => {
  const r = assess(facts());
  assert.equal(r.state, "live");
  assert.equal(r.level, "low");
  assert.ok(r.score < 15, `score ${r.score}`);
  for (const c of r.checks) {
    assert.ok(c.basis.length > 0, c.key);
    assert.ok(c.basis.every((b) => b.url.startsWith("https://")), c.key);
    assert.ok(c.limits.length > 10, c.key);
  }
});

test("a listing Google Maps can't open is reported as removed, not guessed further", () => {
  const r = assess(facts({ lookup: "missing", listing: null, inSearch: null, neighbours: [], website: null }));
  assert.equal(r.state, "missing");
  assert.equal(r.score, 100);
  assert.equal(r.level, "severe");
  assert.ok(r.recovery.urgent);
  assert.equal(verdict(facts({ lookup: "missing", listing: null }), "duplicates"), "unknown");
});

test("keyword stuffing in the name is caught, a plain name passes", () => {
  assert.equal(verdict(facts({}, { name: "Best Plumber Jaipur 24x7 | Call 98290 12345" }), "name"), "risk");
  assert.equal(verdict(facts({}, { name: "Sharma Sweets | C Scheme, Jaipur" }), "name"), "warn");
  assert.equal(verdict(facts(), "name"), "pass");
  assert.equal(brandPart("Domino's Pizza | Malviya Nagar, Jaipur"), "Domino's Pizza");
  assert.equal(websiteBrand({ siteName: "Domino", title: "Domino’s Pizza – Order Online", error: "" }), "Domino’s Pizza");
});

test("PO boxes and virtual offices are flagged; a hidden service-area address is fine", () => {
  assert.equal(verdict(facts({}, { address: "PO Box 1234, Jaipur 302001" }), "address_kind"), "risk");
  assert.equal(verdict(facts({}, { address: "Regus, 5th Floor, Tonk Road, Jaipur 302015" }), "address_kind"), "warn");
  const sab = facts({}, { address: "Jaipur, Rajasthan", categories: ["Plumber"] });
  assert.equal(verdict(sab, "address_kind"), "pass");
  assert.equal(verdict(sab, "service_area"), "pass");
  assert.equal(verdict(facts({}, { categories: ["Plumber"] }), "service_area"), "warn");
});

test("phone: toll-free and foreign numbers are flagged", () => {
  assert.equal(verdict(facts({}, { phone: "1800 208 1234" }), "phone"), "warn");
  assert.equal(verdict(facts({}, { phone: "+1 415 555 0100" }), "phone"), "warn");
  assert.equal(verdict(facts(), "phone"), "pass");
  // an Indian mobile written with a leading 0 is not a UK premium number
  assert.equal(verdict(facts({}, { phone: "095490 98119" }), "phone"), "pass");
  assert.equal(numberKind("+44 909 879 0000", "IN")?.premium, true);
  assert.equal(numberKind("0909 879 0000", "GB")?.premium, true);
  assert.equal(numberKind("(800) 555-0100", "US")?.kind, "a North American toll-free number");
  assert.equal(numberKind("098290 12345", "IN"), null);
});

test("duplicates: same name next door is a risk; a shared phone on another business is a warning", () => {
  const dup = facts({ neighbours: [{ placeId: "ChIJ_dup", name: "Sharma Sweets & Bakery", address: "12 MI Road", phone: "", website: "", category: "Sweet shop", lat: 26.9001, lng: 75.8001 }] });
  assert.equal(verdict(dup, "duplicates"), "risk");
  const shared = facts({ neighbours: [{ placeId: "ChIJ_x", name: "Royal Caterers", address: "2 Park St", phone: "0141 222 3333", website: "", category: "Caterer", lat: 26.91, lng: 75.81 }] });
  assert.equal(verdict(shared, "duplicates"), "warn");
  assert.equal(verdict(facts(), "duplicates"), "pass");
});

test("reviews: bursts, rewards and gating", () => {
  const burst = facts({ reviews: { source: "extension", sortedNewest: true, items: Array.from({ length: 12 }, () => ({ stars: 5, text: "", ageDays: 3 })) } }, { reviews: 30 });
  assert.equal(verdict(burst, "review_pattern"), "risk");
  const calm = facts({ reviews: { source: "extension", sortedNewest: true, items: Array.from({ length: 12 }, (_, i) => ({ stars: 4, text: "Nice", ageDays: 20 + i * 15 })) } });
  assert.equal(verdict(calm, "review_pattern"), "pass");
  const paid = facts({ reviews: { source: "api", sortedNewest: false, items: [
    { stars: 5, text: "Got 10% discount for leaving this review!", ageDays: 5 },
    { stars: 5, text: "They gave me a free sweet box in exchange for a 5 star rating", ageDays: 9 },
  ] } });
  assert.equal(verdict(paid, "review_incentive"), "risk");
  assert.equal(verdict(facts({ reviews: { source: "api", sortedNewest: false, items: [{ stars: 5, text: "Lovely kaju katli, fair price.", ageDays: 5 }] } }), "review_incentive"), "pass");
  const gated = facts();
  gated.website!.text += " If you were happy with our service please leave us a Google review. If you were not satisfied, please contact us directly.";
  assert.equal(verdict(gated, "review_gating"), "risk");
  const offer = facts();
  offer.website!.text += " Leave us a review and get 10% off your next order.";
  assert.equal(verdict(offer, "review_gating"), "risk");
});

test("a review notice from Google puts the profile in the restricted state", () => {
  const r = assess(facts({}, { reviewNotice: "This business's reviews are paused due to suspicious activity" }));
  assert.equal(r.state, "restricted");
  assert.ok(r.recovery.urgent);
});

test("24/7 hours on a shop are questioned, on a hotel they are not", () => {
  const allDay = week.map((day) => ({ day, text: "Open 24 hours", minutes: 1440 }));
  assert.equal(verdict(facts({}, { hours: allDay }), "hours"), "warn");
  assert.equal(verdict(facts({}, { hours: allDay, categories: ["Hotel"] }), "hours"), "pass");
});

test("hidden from search and unclaimed are reported as states", () => {
  assert.equal(assess(facts({ inSearch: false })).state, "hidden");
  assert.equal(assess(facts({}, { claimable: true })).state, "unclaimed");
  assert.equal(assess(facts({}, { closed: "permanently" })).state, "closed");
});

test("the text report has the verdicts and the business", () => {
  const text = reportText(assess(facts({}, { phone: "1800 208 1234" })), "https://example.com/r");
  assert.match(text, /Sharma Sweets/);
  assert.match(text, /\[Check\] Phone is a local number/);
  assert.match(text, /https:\/\/example\.com\/r$/);
});

test("the PDF document escapes listing text and the file name is safe", () => {
  const r = assess(facts({}, { name: "<script>alert(1)</script> | Sweets/Shop", website: "javascript:alert(1)" }));
  const html = suspensionHtml(r, "https://pitchgix.example/gbp-suspension-checker?place=ChIJ_test");
  assert.ok(!html.includes("<script>"), "no raw script tag");
  assert.ok(html.includes("&#60;script&#62;"), "the name is shown, escaped");
  assert.ok(!/href="javascript:/i.test(html), "no javascript: links");
  assert.equal(html.match(/<h2>/g)?.length, 2, "checks and the recovery plan");
  assert.match(reportFileName(r, "pdf"), /^Suspension check - script alert\(1\) script Sweets Shop - \d{4}-\d{2}-\d{2}\.pdf$/);
});
