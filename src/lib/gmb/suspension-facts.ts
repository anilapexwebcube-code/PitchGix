// Gathers the public facts the suspension check judges (see suspension.ts): the listing on Google Maps,
// whether its own name finds it, listings around it, its website's home page, and a sample of reviews.
// Every read is best-effort: a step that fails leaves its part "not checked" instead of failing the check.
import "server-only";
import { ListingLookupError, lookupListing } from "@/lib/gmb/listing-lookup";
import { fetchPlaceReviews, placesKeyUsable } from "@/lib/gmb/place-reviews";
import { findListings, MapsLimitError, rankedNear, type PlaceDetails } from "@/lib/gmb/places";
import { pageText, decode } from "@/lib/gmb/site-check";
import { safeGet } from "@/lib/gmb/safe-fetch";
import { placesKey } from "@/lib/gmb/listing-lookup";
import type { Facts, ListingFacts, Neighbour, ReviewFacts, ReviewSample, WebsiteFacts } from "@/lib/gmb/suspension";

export class SuspensionCheckError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SuspensionCheckError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toListing(p: PlaceDetails): ListingFacts {
  return {
    placeId: p.placeId, cid: p.cid, name: p.name, address: p.address, city: p.city, country: p.country ?? "",
    phone: p.phone, website: p.website, mapsUrl: p.mapsUrl, categories: p.categories.slice(0, 15),
    rating: p.rating, reviews: p.reviews, hours: p.hours, description: p.description,
    lat: p.lat, lng: p.lng, photo: p.photo ?? "",
    claimable: typeof p.claimable === "boolean" ? p.claimable : null,
    closed: p.closed ?? "", reviewNotice: p.reviewNotice ?? "",
  };
}

const toNeighbour = (p: PlaceDetails): Neighbour => ({
  placeId: p.placeId, name: p.name, address: p.address, phone: p.phone, website: p.website, category: p.category, lat: p.lat, lng: p.lng,
});

const same = (p: PlaceDetails, placeId: string, cid: string | null) => (placeId && p.placeId === placeId) || (cid && p.cid === cid);

/** Search Google Maps; a limit or an outage gives null ("not asked") rather than an error. */
async function search(q: string): Promise<PlaceDetails[] | null> {
  try { return await findListings(q); } catch (e) {
    if (!(e instanceof MapsLimitError)) console.warn("[gmb/suspension] search", (e as Error).message);
    return null;
  }
}

function metaContent(html: string, prop: string): string {
  const re = new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*["']${prop}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0] ?? "";
  return decode(tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] ?? "").trim();
}

async function readWebsite(url: string): Promise<WebsiteFacts> {
  const base: WebsiteFacts = { requested: url, finalUrl: url, status: 0, error: "", title: "", siteName: "", text: "", tel: [] };
  try {
    const page = await safeGet(url, { timeoutMs: 10_000, maxBytes: 2_000_000 });
    const html = page.body;
    return {
      ...base,
      finalUrl: page.url,
      status: page.status,
      title: decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      siteName: (metaContent(html, "og:site_name") || metaContent(html, "application-name")).slice(0, 120),
      text: pageText(html).slice(0, 60_000),
      tel: [...html.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)].map((m) => m[1].replace(/\D/g, "")).filter((d) => d.length >= 7).slice(0, 20),
    };
  } catch (e) {
    return { ...base, error: (e as Error).message?.slice(0, 200) || "The website could not be reached." };
  }
}

/** Reviews read by the PitchGix extension in the person's browser, already validated by the route. */
export type ClientReviews = { sortedNewest: boolean; items: ReviewSample[] };

async function apiReviews(placeId: string): Promise<ReviewFacts | null> {
  if (!placesKeyUsable() || !(await placesKey())) return null;
  try {
    const { reviews } = await fetchPlaceReviews(placeId);
    const now = Date.now();
    return {
      source: "api",
      sortedNewest: false,
      items: reviews.map((r) => {
        const t = Date.parse(r.publishTime);
        return { stars: r.rating, text: r.text.slice(0, 2000), ageDays: Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null };
      }),
    };
  } catch {
    return null;
  }
}

export async function gatherFacts(placeId: string, clientReviews: ClientReviews | null): Promise<Facts> {
  const facts: Facts = {
    placeId, lookup: "unavailable", apiStatus: "unknown", placeIdChanged: false, basic: { name: "", address: "", category: "" },
    listing: null, inSearch: null, neighbours: [], website: null, reviews: null, checkedAt: new Date().toISOString(),
  };

  let cid: string | null = null;
  try {
    const found = await lookupListing({ placeId });
    facts.lookup = "found";
    facts.apiStatus = found.status;
    facts.placeIdChanged = found.placeIdChanged;
    facts.basic = { name: found.name, address: found.address, category: found.category };
    facts.placeId = found.placeId;
    cid = found.cid;
  } catch (e) {
    if (!(e instanceof ListingLookupError)) throw e;
    if (e.code === "not_found") facts.lookup = "missing";
    else if (e.code === "unavailable") facts.lookup = "unavailable";
    else throw new SuspensionCheckError(e.message, e.status);
  }
  if (facts.lookup !== "found") return facts;

  // The listing as Google Maps search shows it, first for its name and address, then its name alone.
  const { name, address } = facts.basic;
  let results = await search(`${name} ${address}`.trim());
  let me = results?.find((p) => same(p, facts.placeId, cid)) ?? null;
  const pool: PlaceDetails[] = [...(results ?? [])];
  if (!me) {
    await sleep(300);
    const byName = await search(name);
    if (byName) pool.push(...byName);
    me = byName?.find((p) => same(p, facts.placeId, cid)) ?? null;
    if (!byName && !results) results = null;
    else results = [...(results ?? []), ...(byName ?? [])];
  }
  facts.inSearch = results == null ? null : Boolean(me);
  if (me) facts.listing = toListing(me);

  // Listings of the same kind right around it: duplicates and shared phone numbers show up here.
  const lat = me?.lat, lng = me?.lng;
  const near = lat != null && lng != null
    ? await rankedNear(me?.category || name, lat, lng, 1200, me?.country || undefined).catch(() => [] as PlaceDetails[])
    : [];
  const seen = new Set<string>([facts.placeId]);
  for (const p of [...pool, ...near]) {
    const key = p.placeId || p.cid || `${p.name}|${p.address}`;
    if (seen.has(key) || same(p, facts.placeId, cid)) continue;
    seen.add(key);
    facts.neighbours.push(toNeighbour(p));
  }
  facts.neighbours = facts.neighbours.slice(0, 40);

  const [website, reviews] = await Promise.all([
    me?.website ? readWebsite(me.website) : Promise.resolve(null),
    clientReviews ? Promise.resolve<ReviewFacts>({ source: "extension", ...clientReviews }) : apiReviews(facts.placeId),
  ]);
  facts.website = website;
  facts.reviews = reviews;
  return facts;
}
