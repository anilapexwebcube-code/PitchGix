// Place IDs are case-sensitive. "ChIJ" IDs are map features (businesses), "GhIJ" IDs are bare
// coordinates and "Ei"-style IDs are street addresses; only the first kind can collect reviews.
const FEATURE_PLACE_ID = /^ChIJ[A-Za-z0-9_-]{23,}$/;
const COORDINATE_PLACE_ID = /^GhIJ[A-Za-z0-9_-]{10,}$/;
const ADDRESS_PLACE_ID = /^(?=.*\d)E[h-p][A-Za-z0-9_-]{24,}$/;
const FEATURE_PLACE_ID_LENGTH = 27;
const MAX_CID = BigInt("18446744073709551615");
const REVIEW_LINK_BASE = "https://search.google.com/local/writereview";

export type ReviewLinkErrorCode =
  | "empty"
  | "invalid_url"
  | "unsupported_url"
  | "invalid_place_id"
  | "not_a_business"
  | "not_found"
  | "unavailable"
  | "invalid_input";

export class ReviewLinkInputError extends Error {
  constructor(message: string, readonly code: ReviewLinkErrorCode = "invalid_input") {
    super(message);
    this.name = "ReviewLinkInputError";
  }
}

function base64UrlToBytes(value: string) {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function readUint64(bytes: Uint8Array, offset: number) {
  return new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(offset, true);
}

/** A 27-character "ChIJ" ID is the bytes 0a 12 09 <cell id> 11 <CID>, so typos in the fixed bytes show up. */
function featurePlaceIdBytes(value: string) {
  if (value.length !== FEATURE_PLACE_ID_LENGTH || !FEATURE_PLACE_ID.test(value)) return null;
  const bytes = base64UrlToBytes(value);
  return bytes?.length === 20 && bytes[11] === 0x11 ? bytes : null;
}

/** The CID (the number in maps.google.com/?cid=…) that is stored inside a business Place ID. */
export function cidFromPlaceId(placeId: string) {
  const bytes = featurePlaceIdBytes(placeId);
  return bytes ? readUint64(bytes, 12).toString() : null;
}

export function isGoogleCid(value: string) {
  return /^\d{1,20}$/.test(value) && BigInt(value) > BigInt(0) && BigInt(value) <= MAX_CID;
}

/** Splits a Maps feature ID (0x<cell>:0x<cid>). The Place ID is null when Google left out the cell half. */
export function parseFeatureId(value: string): { placeId: string | null; cid: string } | null {
  const match = value.trim().match(/^0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})$/i);
  if (!match) return null;
  const cell = BigInt(`0x${match[1]}`);
  const cid = BigInt(`0x${match[2]}`);
  if (cid === BigInt(0)) return null;
  if (cell === BigInt(0)) return { placeId: null, cid: cid.toString() };

  const bytes = new Uint8Array(20);
  bytes.set([0x0a, 0x12, 0x09]);
  bytes[11] = 0x11;
  const view = new DataView(bytes.buffer);
  view.setBigUint64(3, cell, true);
  view.setBigUint64(12, cid, true);
  return { placeId: bytesToBase64Url(bytes), cid: cid.toString() };
}

function decodedHref(url: URL) {
  try {
    return decodeURIComponent(url.href);
  } catch {
    return url.href; // Malformed percent-encoding: use the URL as it is.
  }
}

/** The last feature ID wins: directions links list their stops in order and end at the destination. */
export function featureFromGoogleUrl(url: URL) {
  const matches = decodedHref(url).match(/0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}(?![0-9a-f])/gi) ?? [];
  for (const value of matches.reverse()) {
    const feature = parseFeatureId(value);
    if (feature) return feature;
  }
  return null;
}

/** Codes in g.page/r/<code> links are the bytes 09 <CID> followed by a share-type marker. */
function cidFromGPagePath(pathname: string) {
  const code = pathname.match(/^\/r\/([A-Za-z0-9_-]{12,})(?:\/|$)/)?.[1];
  const bytes = code ? base64UrlToBytes(code) : null;
  if (!bytes || bytes.length < 9 || bytes[0] !== 0x09) return null;
  const cid = readUint64(bytes, 1).toString();
  return isGoogleCid(cid) ? cid : null;
}

export function cidFromGoogleUrl(url: URL) {
  for (const key of ["cid", "ludocid"]) {
    const value = url.searchParams.get(key)?.trim() ?? "";
    if (isGoogleCid(value)) return value;
  }
  if (url.hostname.toLowerCase() === "g.page") return cidFromGPagePath(url.pathname);
  return featureFromGoogleUrl(url)?.cid ?? null;
}

export function isGoogleHost(hostname: string) {
  return hostname === "g.page"
    || hostname === "share.google"
    || hostname === "maps.app.goo.gl"
    || hostname === "goo.gl"
    // google.com, google.com.au, google.co.uk, google.de…: two-letter country domains only, so a look-alike
    // such as google.xyz (not Google's) is never fetched from the server.
    || /(^|\.)google\.(?:com(?:\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/i.test(hostname);
}

export function isGooglePlaceId(value: string) {
  if (value.length > 300) return false;
  if (value.length === FEATURE_PLACE_ID_LENGTH && FEATURE_PLACE_ID.test(value)) return featurePlaceIdBytes(value) !== null;
  return FEATURE_PLACE_ID.test(value) || COORDINATE_PLACE_ID.test(value) || ADDRESS_PLACE_ID.test(value);
}

/** True for Place IDs that can belong to a business, false for address and coordinate IDs. */
export function isBusinessPlaceId(value: string) {
  return isGooglePlaceId(value) && value.startsWith("ChIJ");
}

export function isGoogleMapsShortUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return (host === "maps.app.goo.gl" && /^\/[A-Za-z0-9_-]{1,256}\/?$/.test(url.pathname))
      || (host === "goo.gl" && /^\/maps\/[A-Za-z0-9_-]{1,256}\/?$/.test(url.pathname))
      || (host === "share.google" && /^\/[A-Za-z0-9_-]{1,256}\/?$/.test(url.pathname));
  } catch {
    return false;
  }
}

function validPlaceId(value: string) {
  if (!isGooglePlaceId(value)) {
    throw new ReviewLinkInputError(
      "That Place ID is invalid or unsupported. Google Place IDs contain letters, numbers, underscores, or hyphens.",
      "invalid_place_id",
    );
  }
  return value;
}

export function isGoogleMapsUrl(url: URL) {
  const host = url.hostname.toLowerCase();
  return url.protocol === "https:"
    && isGoogleHost(host)
    && (host.startsWith("maps.google.")
      || /^\/maps(?:\/|$)/i.test(url.pathname) && /(^|\.)google\./i.test(host));
}

function decodeMapValue(value: string) {
  try {
    return decodeURIComponent(value.replace(/\+/g, " ")).trim();
  } catch {
    return value.replace(/\+/g, " ").trim();
  }
}

export function searchQueryFromGoogleMapsUrl(url: URL) {
  if (!isGoogleMapsUrl(url)) return null;

  const rawQuery = url.searchParams.get("query")
    ?? url.searchParams.get("q")
    ?? url.searchParams.get("destination");
  if (rawQuery) {
    const query = rawQuery.replace(/^\s*place[_ ]?id\s*[:=]\s*[A-Za-z0-9_-]+\s*$/i, "").trim();
    if (query.length >= 2) return query.slice(0, 200);
  }

  const pathMatch = url.pathname.match(/^\/maps\/(?:search|place)\/([^/]+)/i);
  if (pathMatch) {
    const query = decodeMapValue(pathMatch[1]);
    return query.length >= 2 ? query.slice(0, 200) : null;
  }

  const coordinates = url.pathname.match(/^\/maps\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/i);
  if (!coordinates) return null;
  const latitude = Number(coordinates[1]);
  const longitude = Number(coordinates[2]);
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return `business near ${latitude}, ${longitude}`;
}

export function placeIdFromGoogleUrl(url: URL) {
  const queryId = url.searchParams.get("placeid")
    ?? url.searchParams.get("query_place_id")
    ?? url.searchParams.get("place_id");
  if (queryId && isGooglePlaceId(queryId)) return queryId;

  for (const key of ["q", "query"]) {
    const query = url.searchParams.get(key) ?? "";
    const match = query.match(/(?:placeid|place_id)\s*[:=]\s*([A-Za-z0-9_-]+)/i);
    if (match && isGooglePlaceId(match[1])) return match[1];
  }

  const dataId = decodedHref(url).match(/!1s(?!0x)([A-Za-z0-9_-]{10,})(?=!|[/?#]|$)/i)?.[1] ?? null;
  if (dataId && isGooglePlaceId(dataId)) return dataId;

  // Most listing URLs carry the feature ID instead, which holds the same information as the Place ID.
  return featureFromGoogleUrl(url)?.placeId ?? null;
}

function reviewUrlForPlaceId(placeId: string) {
  const url = new URL(REVIEW_LINK_BASE);
  url.searchParams.set("placeid", validPlaceId(placeId));
  return url.toString();
}

export function generateGoogleReviewLink(input: string): string {
  const value = input.trim();
  if (!value) {
    throw new ReviewLinkInputError("Enter a Google Maps URL, Place ID, or existing review link.");
  }

  if (isGooglePlaceId(value)) {
    return reviewUrlForPlaceId(value);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ReviewLinkInputError(
      "That URL is not valid. Paste a complete Google Maps or Google review URL, including https://.",
    );
  }

  if (url.protocol !== "https:" || url.username || url.password || !isGoogleHost(url.hostname)) {
    throw new ReviewLinkInputError(
      "Use a secure Google Maps URL or Google review link. Other websites and non-HTTPS links aren’t supported.",
    );
  }

  const host = url.hostname.toLowerCase();
  const isShortReviewLink = host === "g.page" && /^\/r\/[^/]+\/review\/?$/.test(url.pathname);
  if (isShortReviewLink) return url.toString();

  const isReviewPage = host === "search.google.com"
    && /^\/local\/writereview\/?$/i.test(url.pathname);
  const isMapsUrl = isGoogleMapsUrl(url);

  if (isGoogleMapsShortUrl(value)) {
    throw new ReviewLinkInputError(
      "This shortened Google Maps link hides its Place ID. Open it in Google Maps, copy the full business listing URL or Place ID, and try again.",
    );
  }

  if (!isReviewPage && !isMapsUrl) {
    throw new ReviewLinkInputError(
      "That Google URL isn’t a review link or Google Maps listing. Paste a Maps listing URL or a g.page review link.",
    );
  }

  const placeId = placeIdFromGoogleUrl(url);
  if (placeId) return reviewUrlForPlaceId(placeId);

  if (isReviewPage) {
    throw new ReviewLinkInputError(
      "This review URL doesn’t include a readable Place ID. Paste its Google Maps listing URL or the Place ID instead.",
    );
  }

  throw new ReviewLinkInputError(
    "This Google Maps URL doesn’t include a Place ID, so a direct review form can’t be created from it. Paste the business’s Place ID or a Maps URL that contains one.",
  );
}

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

function urlFromText(text: string) {
  // Covers plain links, "Share" text such as "Business name https://maps.app.goo.gl/…" and embed code.
  const link = text.match(/https?:\/\/[^\s"'<>]+/i)?.[0];
  if (link) return link.replace(/&amp;/gi, "&").replace(/[),.;]+$/, "");
  if (/\s/.test(text)) return null;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) return text;
  const isDomainWithPath = /^(?:[a-z\d-]+\.)+[a-z]{2,}\/\S*$/i.test(text);
  return isDomainWithPath || /^(?:www\.|maps\.)google\.[a-z.]+/i.test(text) ? `https://${text}` : null;
}

/** Google wraps links in consent, sign-in and click-tracking pages; this returns the address inside. */
export function unwrapGoogleUrl(url: URL) {
  let current = url;
  for (let depth = 0; depth < 3; depth++) {
    const host = current.hostname.toLowerCase();
    const isWrapper = host === "consent.google.com" || host === "accounts.google.com" || /^\/sorry(?:\/|$)/.test(current.pathname);
    const inner = isGoogleHost(host)
      ? isWrapper
        ? current.searchParams.get("continue")
        : current.pathname === "/url" ? current.searchParams.get("q") ?? current.searchParams.get("url") : null
      : null;
    if (!inner) break;
    try {
      current = new URL(inner);
    } catch {
      break;
    }
  }
  return current;
}

export function isGPageUrl(url: URL) {
  return url.protocol === "https:" && url.hostname.toLowerCase() === "g.page" && url.pathname.length > 1;
}

function isGPageReviewUrl(url: URL) {
  return isGPageUrl(url) && /^\/r\/[^/]+\/review\/?$/.test(url.pathname);
}

function requireBusinessPlaceId(value: string) {
  if (isBusinessPlaceId(value)) return value;
  if (isGooglePlaceId(value)) {
    throw new ReviewLinkInputError(
      "That Place ID belongs to a street address or map point, not a business, so it can’t collect reviews. Search for the business name instead.",
      "not_a_business",
    );
  }
  if (/^chij/i.test(value) && !value.startsWith("ChIJ")) {
    throw new ReviewLinkInputError(
      "That Place ID has the wrong capital letters. Place IDs are case-sensitive and start with “ChIJ”. Copy it again without changing it.",
      "invalid_place_id",
    );
  }
  if (value.startsWith("ChIJ") && value.length < FEATURE_PLACE_ID_LENGTH) {
    throw new ReviewLinkInputError(
      `That Place ID looks cut off: it has ${value.length} characters, and business Place IDs have ${FEATURE_PLACE_ID_LENGTH}. Copy the whole ID and try again.`,
      "invalid_place_id",
    );
  }
  throw new ReviewLinkInputError(
    "That Place ID isn’t valid. Business Place IDs start with “ChIJ” and contain only letters, numbers, hyphens, and underscores.",
    "invalid_place_id",
  );
}

export type ParsedReviewInput =
  | { kind: "listing"; placeId: string | null; cid: string | null }
  | { kind: "resolve"; url: string; reviewUrl: string | null }
  | { kind: "search"; query: string };

function parseText(text: string): ParsedReviewInput {
  const placeIdLabel = text.match(/^place[\s_-]*id\s*[:=]\s*(\S+)$/i);
  if (placeIdLabel) return { kind: "listing", placeId: requireBusinessPlaceId(placeIdLabel[1]), cid: null };
  if (/^(?:chij|ghij)\S*$/i.test(text) || isGooglePlaceId(text)) {
    return { kind: "listing", placeId: requireBusinessPlaceId(text), cid: null };
  }

  const feature = parseFeatureId(text);
  if (feature) return { kind: "listing", ...feature };

  const cid = text.match(/^cid\s*[:=]\s*(\d+)$/i)?.[1] ?? text.match(/^\d{15,20}$/)?.[0];
  if (cid) {
    if (!isGoogleCid(cid)) throw new ReviewLinkInputError("That Google CID isn’t valid. Copy the number again and try once more.", "invalid_input");
    return { kind: "listing", placeId: null, cid };
  }

  const query = text.replace(/\s+/g, " ");
  if (query.length < 2) {
    throw new ReviewLinkInputError("Enter at least two characters of the business name, and add its city if you can.");
  }
  return { kind: "search", query: query.slice(0, 200) };
}

const OTHER_SITES: [RegExp, string][] = [
  [/(^|\.)apple\.com$|(^|\.)maps\.apple$/, "Apple Maps"],
  [/(^|\.)bing\.com$/, "Bing Maps"],
  [/(^|\.)yelp\.[a-z.]+$/, "Yelp"],
  [/(^|\.)(?:facebook\.com|fb\.com|fb\.me)$/, "Facebook"],
  [/(^|\.)tripadvisor\.[a-z.]+$/, "Tripadvisor"],
  [/(^|\.)waze\.com$/, "Waze"],
];

function parseGoogleUrl(raw: string): ParsedReviewInput {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ReviewLinkInputError("That link is incomplete or broken. Copy the full address from Google Maps and paste it again.", "invalid_url");
  }

  const otherSite = OTHER_SITES.find(([pattern]) => pattern.test(url.hostname.toLowerCase()))?.[1];
  if (otherSite) {
    throw new ReviewLinkInputError(`That link is from ${otherSite}. This tool needs the Google listing: find the business on Google Maps and paste that link, or type its name and city.`, "unsupported_url");
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || !isGoogleHost(url.hostname.toLowerCase())) {
    throw new ReviewLinkInputError("That isn’t a Google link. Paste a Google Maps link, a Google review link, or a Place ID, or type the business name and city.", "unsupported_url");
  }
  url.protocol = "https:";
  url = unwrapGoogleUrl(url);
  if (url.protocol === "http:") url.protocol = "https:";
  const host = url.hostname.toLowerCase();
  if (!isGoogleHost(host)) {
    throw new ReviewLinkInputError("That Google link leads to another website, not to a business on Google Maps.", "unsupported_url");
  }

  if (host === "business.google.com") {
    throw new ReviewLinkInputError("That’s a private Business Profile dashboard link, which customers can’t open. Use “Get more reviews” in the profile to copy the review link, or paste the public Google Maps link.", "unsupported_url");
  }
  if (isGPageUrl(url)) {
    return { kind: "resolve", url: url.toString(), reviewUrl: isGPageReviewUrl(url) ? url.toString() : null };
  }
  if (isGoogleMapsShortUrl(url.toString())) return { kind: "resolve", url: url.toString(), reviewUrl: null };
  if (/^\/maps\/d(?:\/|$)/i.test(url.pathname)) {
    throw new ReviewLinkInputError("That’s a custom map made with Google My Maps, not a business listing. Open the business itself on Google Maps and copy that link.", "unsupported_url");
  }

  const placeId = placeIdFromGoogleUrl(url);
  if (placeId) return { kind: "listing", placeId: requireBusinessPlaceId(placeId), cid: null };
  const writtenId = url.searchParams.get("placeid") ?? url.searchParams.get("query_place_id") ?? url.searchParams.get("place_id")
    ?? url.searchParams.get("q")?.match(/^place_?id\s*[:=]\s*(\S+)$/i)?.[1];
  if (writtenId) requireBusinessPlaceId(writtenId);

  const cid = cidFromGoogleUrl(url);
  if (cid) return { kind: "listing", placeId: null, cid };

  if (/^\/maps\/dir(?:\/|$)/i.test(url.pathname) && !url.searchParams.get("destination")) {
    throw new ReviewLinkInputError("That’s a directions link, and it doesn’t say which business it leads to. Open the business on Google Maps, choose Share, and paste that link.", "unsupported_url");
  }
  if (isGoogleMapsUrl(url)) {
    if (/^\/(?:maps\/?)?$/i.test(url.pathname) && !url.search) {
      throw new ReviewLinkInputError("That link opens Google Maps but no business. Open the business first, then copy the link.", "unsupported_url");
    }
    return { kind: "resolve", url: url.toString(), reviewUrl: null };
  }
  const searchText = /^\/search\/?$/i.test(url.pathname) ? url.searchParams.get("q")?.trim() : null;
  if (searchText && searchText.length >= 2) return { kind: "search", query: searchText.slice(0, 200) };

  throw new ReviewLinkInputError("That Google link doesn’t point to a business. Open the business on Google Maps, choose Share, and paste that link.", "unsupported_url");
}

/** Works out what was pasted: something that names one listing, a link Google has to expand, or search text. */
export function parseReviewInput(input: string): ParsedReviewInput {
  const text = input.replace(ZERO_WIDTH, "").trim();
  if (!text) {
    throw new ReviewLinkInputError("Enter a Google Maps URL, Place ID, existing review link, or business name.", "empty");
  }
  const link = urlFromText(text);
  return link ? parseGoogleUrl(link) : parseText(text);
}

/** The public Google Maps page of a listing. */
export function mapsUrlForListing(placeId: string, cid: string | null) {
  return cid
    ? `https://maps.google.com/?cid=${cid}`
    : `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${encodeURIComponent(placeId)}`;
}
