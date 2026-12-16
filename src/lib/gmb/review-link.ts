const PLACE_ID_PATTERN = /^(?:ChI|Ei|GhIJ)[A-Za-z0-9_-]{10,}$/i;
const REVIEW_LINK_BASE = "https://search.google.com/local/writereview";

export class ReviewLinkInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewLinkInputError";
  }
}

export function isGoogleHost(hostname: string) {
  return hostname === "g.page"
    || hostname === "share.google"
    || hostname === "maps.app.goo.gl"
    || hostname === "goo.gl"
    || /(^|\.)google\.(?:com(?:\.[a-z]{2})?|[a-z]{2,3}|co\.[a-z]{2})$/i.test(hostname);
}

export function isGooglePlaceId(value: string) {
  return value.length <= 300 && PLACE_ID_PATTERN.test(value);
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

  let decodedUrl = url.href;
  try {
    decodedUrl = decodeURIComponent(decodedUrl);
  } catch {
    // Keep the original URL when it contains malformed percent-encoding.
  }
  const dataId = decodedUrl.match(/!1s(?!0x)([A-Za-z0-9_-]{10,})(?=!|[/?#]|$)/i)?.[1] ?? null;
  return dataId && isGooglePlaceId(dataId) ? dataId : null;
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
