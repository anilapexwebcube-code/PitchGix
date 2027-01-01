// A Google listing's details turned into the fields of Step 1 of the campaign wizard. The wizard and the assistant both use it.
import type { DayHours, PlaceDetails } from "@/lib/gmb/places";
import { DAYS, EMPTY, buildSchema, slugify, type BusinessSetup, type Hours } from "./wizard-data";

/** What a listing fills in. */
export type Fields = Partial<BusinessSetup> & { name: string };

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

export function weekHours(days: DayHours[]): Hours[] | null {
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
export function toFields(p: Details): Fields {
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
