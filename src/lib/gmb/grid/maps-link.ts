import "server-only";
// Reads a pasted Google Maps link (for businesses that hide their address and so do not come up by name).
import { searchPlaces, type PlaceDetails } from "../places";

const HOST = /^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$|^maps\.app\.goo\.gl$|^goo\.gl$|^g\.page$|^share\.google$/i;
export const looksLikeMapsLink = (s: string) => /^https?:\/\//i.test(s.trim());

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Follows short links, only ever to Google's own addresses. */
async function follow(link: string): Promise<URL> {
  let u: URL;
  try { u = new URL(link.trim()); } catch { throw new Error("That is not a valid link."); }
  for (let i = 0; i < 6; i++) {
    if (u.hostname === "consent.google.com" && u.searchParams.get("continue")) u = new URL(u.searchParams.get("continue")!);
    if (u.protocol !== "https:" || u.port || !HOST.test(u.hostname)) throw new Error("Paste a Google Maps link (google.com/maps… or maps.app.goo.gl/…).");
    if (/\/maps\/place\//.test(u.pathname)) return u;
    const res = await fetch(u, { redirect: "manual", headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    void res.body?.cancel();
    const to = res.headers.get("location");
    if (!to) return u;
    u = new URL(to, u);
  }
  return u;
}

export async function placeFromLink(link: string): Promise<PlaceDetails> {
  const u = await follow(link);
  const full = decodeURIComponent(u.pathname.replace(/\+/g, " ") + u.search);
  const name = /\/maps\/place\/([^/@]+)/.exec(full)?.[1]?.trim() ?? "";
  if (!name) throw new Error("This link has no business name in it. Open the business in Google Maps, press Share, then Copy link, and paste that.");
  const hex = /!1s0x[0-9a-f]+:(0x[0-9a-f]+)/i.exec(full)?.[1];
  const cid = hex ? BigInt(hex).toString() : "";
  const spot = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(full) ?? /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(full);
  const found = await searchPlaces(name).catch(() => [] as PlaceDetails[]);
  const match = found.find((p) => cid && p.cid === cid) ?? (!cid && found.length === 1 ? found[0] : undefined);
  if (match) return match;
  if (!cid) throw new Error("Google Maps did not return this business. On the listing press Share, then Copy link, and try that one.");
  return {
    placeId: "", cid, name: name.slice(0, 200), address: "", city: "", phone: "", website: "", mapsUrl: `https://www.google.com/maps?cid=${cid}`,
    category: "", categories: [], additionalCategories: null, rating: null, reviews: null, hoursSet: false, hours: [], hoursPerWeek: null,
    description: "", attributes: [], highlights: [], lat: spot ? Number(spot[1]) : null, lng: spot ? Number(spot[2]) : null, country: "",
  };
}
