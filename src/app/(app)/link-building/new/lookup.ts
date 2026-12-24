// Business lookup for the campaign wizard: the GMB Review Link generator's own routes and link checks,
// then the listing's details turned into the fields of Step 1.
import { cidFromPlaceId, isBusinessPlaceId, parseReviewInput, ReviewLinkInputError } from "@/lib/gmb/review-link";
import type { DayHours, PlaceDetails } from "@/lib/gmb/places";
import { getListing } from "./actions";
import { DAYS, EMPTY, buildSchema, slugify, type BusinessSetup, type Hours } from "@/lib/link-building/wizard-data";

export type Place = { placeId: string; name: string; address: string; category?: string };
/** Either one business, or several to choose from. */
export type Lookup = { place: Place } | { choices: Place[] };
/** What a listing fills in. Fields Google has no details for (email, products, social links…) are not part of it. */
export type Listing = { fields: Partial<BusinessSetup> & { name: string }; note: string };

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isPlace = (v: unknown): v is Place => record(v) && typeof v.placeId === "string" && typeof v.name === "string" && typeof v.address === "string";

/** Is this a business name, rather than a link, a Place ID or embed code? */
export function isBusinessName(text: string): boolean {
  if (text.includes("\n") || text.trim().length > 120) return false;
  try { return parseReviewInput(text).kind === "search"; } catch { return false; }
}

async function post(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  let data: unknown, ok = false;
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    ok = res.ok;
    data = await res.json();
  } catch {
    throw new ReviewLinkInputError("Google Maps could not be reached. Try again, or fill the fields by hand.");
  }
  if (ok && record(data)) return data;
  throw new ReviewLinkInputError(record(data) && typeof data.message === "string" ? data.message : "Google Maps could not process this. Try again, or fill the fields by hand.");
}

/** Finds the business behind a name, a Google Maps link, a review link or a Place ID. Throws a ReviewLinkInputError to show. */
export async function findBusiness(input: string): Promise<Lookup> {
  const parsed = parseReviewInput(input);
  let placeId = parsed.kind === "listing" ? parsed.placeId : null;
  let cid = parsed.kind === "listing" ? parsed.cid : null;
  let query = parsed.kind === "search" ? parsed.query : null;
  if (parsed.kind === "resolve") {
    const data = await post("/api/gmb/resolve-maps-link", { url: parsed.url });
    if (typeof data.placeId === "string") placeId = data.placeId;
    else if (typeof data.cid === "string") cid = data.cid;
    else if (typeof data.searchQuery === "string") query = data.searchQuery;
  }
  if (placeId || cid) {
    const { listing } = await post("/api/gmb/search-places", placeId ? { placeId } : { cid: cid ?? "" });
    if (!isPlace(listing)) throw new ReviewLinkInputError("Google Maps returned an unexpected response. Try again.");
    return { place: listing };
  }
  if (!query) throw new ReviewLinkInputError("No business could be found from that link. Type the business name and city instead.");
  const { places } = await post("/api/gmb/search-places", { query });
  const choices = (Array.isArray(places) ? places : []).filter(isPlace).filter((p) => isBusinessPlaceId(p.placeId));
  if (!choices.length) throw new ReviewLinkInputError(`No business matched "${query}". Add the city or street and try again.`);
  return { choices };
}

/** "9 AM–5 PM", "9 AM–1 PM, 2–6 PM", "Open 24 hours" or "Closed" as one opening and one closing time; null when not understood. */
export function parseHours(text: string): Hours | null {
  if (/open 24 hours/i.test(text)) return { open: true, from: "00:00", to: "23:59" };
  if (/^closed$/i.test(text.trim())) return { ...EMPTY.hours[0], open: false };
  const times = [...text.matchAll(/(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?/gi)].map((m) => ({ h: Number(m[1]), m: m[2] ?? "00", half: m[3]?.toLowerCase() as string | undefined }));
  if (times.length < 2 || times.length % 2) return null;
  // "2–6 PM": the first time of a pair shares the second one's AM or PM
  times.forEach((t, i) => { if (!t.half && i % 2 === 0) t.half = times[i + 1].half; });
  const clock = (t: (typeof times)[number]) => `${String(t.half ? (t.h % 12) + (t.half === "p" ? 12 : 0) : t.h).padStart(2, "0")}:${t.m}`;
  return { open: true, from: clock(times[0]), to: clock(times[times.length - 1]) };
}

function weekHours(days: DayHours[]): Hours[] | null {
  const week = DAYS.map((d) => parseHours(days.find((x) => x.day === d)?.text ?? ""));
  return week.every((h) => h !== null) ? week : null;
}

const countryName = (code: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? ""; } catch { return ""; } };

/** Google gives the address as one line, and the city and country apart. The rest is read around the city. */
export function splitAddress(full: string, city: string, country: string) {
  const parts = full.split(",").map((x) => x.trim()).filter(Boolean), last = parts.at(-1)?.toLowerCase();
  if (parts.length > 1 && last && [country.toLowerCase(), "usa", "uk", "uae"].includes(last)) parts.pop();
  const whole = { address: parts.join(", "), region: "", postcode: "" };
  const c = city.toLowerCase();
  // the city can share its part with a postal code: "London SE1 2AB", "10115 Berlin"
  const at = c ? parts.findLastIndex((x) => { const p = x.toLowerCase(); return p === c || (p.startsWith(`${c} `) && /\d/.test(p)) || (p.endsWith(` ${c}`) && /^\d/.test(p)); }) : -1;
  if (at < 1) return whole;
  const part = parts[at], beside = part.toLowerCase().startsWith(c) ? part.slice(city.length) : part.slice(0, -city.length);
  const rest = [beside.trim(), ...parts.slice(at + 1)].filter(Boolean).join(" ");
  const m = rest.match(/^(\D*?)\s*((?:[A-Z]{1,2}\d|\d)[A-Z\d -]*)?$/);
  return m ? { address: parts.slice(0, at).join(", "), region: m[1].trim(), postcode: m[2]?.trim() ?? "" } : whole;
}

/** The first match wins, so narrower words come first. Anything else is left for the person to choose. */
const SITE_CATEGORY: [RegExp, string][] = [
  [/real estate|property|letting|apartment/i, "Real Estate"],
  [/\b(car|auto|tyre|tire|motor|vehicle)/i, "Automotive"],
  [/restaurant|cafe|café|coffee|bakery|\bbar\b|pub\b|food|cater|pizza|bistro/i, "Food & Drink"],
  [/salon|\bspa\b|beauty|barber|nail|hair|massage/i, "Beauty & Wellness"],
  [/dent|doctor|clinic|hospital|medical|physio|optic|pharmac|health|orthodont/i, "Health & Medical"],
  [/plumb|electric|roof|heating|hvac|clean|garden|landscap|locksmith|pest|carpenter|painter/i, "Home Services"],
  [/law|attorney|solicitor|account|tax|financ|insurance|mortgage|\bbank/i, "Legal & Finance"],
  [/hotel|travel|tour|gym|fitness|resort|hostel/i, "Travel & Leisure"],
  [/store|shop|market|florist|boutique|supplier/i, "Retail & Shopping"],
];

type Details = Pick<PlaceDetails, "cid" | "name" | "address" | "city" | "phone" | "website" | "category" | "categories" | "rating" | "reviews" | "hours" | "description" | "lat" | "lng" | "country" | "photo">;
/** The fields of Step 1 that a Google listing answers. A detail the listing lacks comes back empty (hours: as on a new form), so nothing of an earlier business is left. */
export function toFields(p: Details): Listing["fields"] {
  const country = p.country ? countryName(p.country) : "";
  const hours = weekHours(p.hours);
  const fields = {
    name: p.name, slug: slugify(p.name), description: p.description.slice(0, 750),
    siteCategory: SITE_CATEGORY.find(([words]) => words.test(p.category))?.[1] ?? "", niche: p.category, gbpCategories: p.categories,
    phone: p.phone, website: p.website, rating: p.rating?.toString() ?? "", reviewCount: p.reviews?.toString() ?? "",
    ...splitAddress(p.address, p.city, country), city: p.city, country,
    latitude: p.lat?.toString() ?? "", longitude: p.lng?.toString() ?? "", logoUrl: p.photo ?? "",
    hours: hours ?? EMPTY.hours,
    mapEmbed: p.cid ? `<iframe src="https://www.google.com/maps?cid=${p.cid}&amp;output=embed" width="600" height="450" style="border:0" loading="lazy"></iframe>` : "",
  };
  return { ...fields, schema: buildSchema({ ...EMPTY, ...fields, hours: hours ?? [] }) };
}

/** Everything Google shows for the business; only its name, address and category when the full listing cannot be read. */
export async function loadListing(place: Place): Promise<Listing> {
  const r = await getListing(place.placeId, place.name, place.address).catch(() => ({ ok: false as const, error: "The full details could not be loaded." }));
  if (!r.ok) {
    const category = place.category ?? "";
    return {
      fields: toFields({
        cid: cidFromPlaceId(place.placeId) ?? "", name: place.name, address: place.address, category, categories: category ? [category] : [],
        city: "", phone: "", website: "", rating: null, reviews: null, hours: [], description: "", lat: null, lng: null,
      }),
      note: `${r.error} Only the name, address and category were filled in for ${place.name}.`,
    };
  }
  const p = r.place, split = p.hours.some((h) => h.text.includes(","));
  const missing = Object.entries({ phone: p.phone, website: p.website, city: p.city, "opening hours": weekHours(p.hours), description: p.description }).filter(([, v]) => !v).map(([k]) => k);
  return {
    fields: toFields(p),
    note: `Filled from Google Maps for ${p.name}.${missing.length ? ` Not found on the listing: ${missing.join(", ")}.` : ""}${split ? " Some days have a break, so check the opening hours." : ""}`,
  };
}
