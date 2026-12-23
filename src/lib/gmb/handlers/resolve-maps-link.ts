// POST /api/gmb/resolve-maps-link: finds the Place ID behind a Google Maps link, or tests where a review link leads.
// Every request is fetched only from Google's own https hosts (isGoogleHost), one redirect at a time.
import "server-only";
import { z } from "zod";
import { isTestableReviewUrl, testReviewDestination } from "@/lib/gmb/listing-lookup";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";
import {
  cidFromGoogleUrl,
  generateGoogleReviewLink,
  isGoogleHost,
  isGooglePlaceId,
  isGoogleMapsUrl,
  isGoogleMapsShortUrl,
  isGPageUrl,
  parseFeatureId,
  placeIdFromGoogleUrl,
  searchQueryFromGoogleMapsUrl,
  unwrapGoogleUrl,
} from "@/lib/gmb/review-link";

const MAX_BODY_BYTES = 2_048;

// Checked in this order: a body with both fields is a test.
const LinkBody = z.union([
  // `made`: the first test of a link just generated, with the business it is for
  z.object({ testUrl: z.string().max(MAX_BODY_BYTES), made: z.string().max(300).optional() }),
  z.object({ url: z.string().max(MAX_BODY_BYTES) }),
]);
const MAX_RESPONSE_BYTES = 256 * 1_024;
const MAX_REDIRECTS = 5;
const RESOLVE_TIMEOUT_MS = 12_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class ResolveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ResolveError";
  }
}

function isAllowedGoogleUrl(url: URL) {
  return url.protocol === "https:"
    && !url.username
    && !url.password
    && !url.port
    && isGoogleHost(url.hostname.toLowerCase());
}

async function readLimitedResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let length = 0;
  while (length < MAX_RESPONSE_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    const available = MAX_RESPONSE_BYTES - length;
    const chunk = value.byteLength > available ? value.slice(0, available) : value;
    chunks.push(chunk);
    length += chunk.byteLength;
    if (chunk.byteLength < value.byteLength) {
      await reader.cancel();
      break;
    }
  }

  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function searchQueryFromHtml(html: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (!title) return null;
  const query = title
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s*-\s*Google Maps\s*$/i, "")
    .trim();
  const isErrorPage = /^(?:google maps|google|google search|error\b.*|sign in\b.*|before you continue\b.*|.*\bnot found\b.*|.*dynamic link.*)$/i.test(query);
  return query.length >= 2 && !isErrorPage ? query.slice(0, 200) : null;
}

/** Feature IDs on a listing page all name that listing. Several different ones mean a results page. */
function featureFromHtml(html: string) {
  const values = new Set((html.match(/0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}(?![0-9a-f])/gi) ?? []).map((value) => value.toLowerCase()));
  return values.size === 1 ? parseFeatureId([...values][0]) : null;
}

function searchQueryFromUrl(url: URL) {
  const fromMaps = searchQueryFromGoogleMapsUrl(url);
  if (fromMaps || !/^\/search\/?$/i.test(url.pathname)) return fromMaps;
  const query = url.searchParams.get("q")?.trim() ?? "";
  return query.length >= 2 ? query.slice(0, 200) : null;
}

const brokenShortLink = () => new ResolveError(
  "That short link has expired or wasn’t copied completely. Open the business on Google Maps, choose Share, and copy a new link.",
  404,
);
const blockedByGoogle = () => new ResolveError(
  "Google is temporarily limiting requests from this server. Wait a few minutes, or type the business name and city instead.",
  503,
);

/** g.page and share.google send dead links to a generic page instead of returning an error. */
function isDeadEnd(url: URL) {
  return (url.hostname === "share.google" && url.pathname === "/error")
    || (/^(?:www\.)?google\.com$/.test(url.hostname) && url.pathname === "/");
}

function htmlAttribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function redirectUrlFromHtml(html: string) {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    if (htmlAttribute(tag, "http-equiv")?.toLowerCase() !== "refresh") continue;
    const content = htmlAttribute(tag, "content");
    const target = content?.match(/(?:^|;)\s*url\s*=\s*["']?([^"']+?)["']?\s*$/i)?.[1];
    if (target) return target.replace(/&amp;/gi, "&").trim();
  }

  return html.match(/(?:\bwindow\.)?\blocation(?:\.href)?\s*=\s*["']([^"']+)["']/i)?.[1]
    ?? html.match(/(?:\bwindow\.)?\blocation\.replace\(\s*["']([^"']+)["']/i)?.[1]
    ?? null;
}

type Resolved = { placeId: string } | { cid: string } | { searchQuery: string };

async function resolvePlaceId(inputUrl: string): Promise<Resolved> {
  let currentUrl: URL;
  try {
    currentUrl = new URL(inputUrl.trim());
  } catch {
    throw new ResolveError("Provide a valid Google Maps URL.", 400);
  }

  const isShortUrl = isGoogleMapsShortUrl(inputUrl) || isGPageUrl(currentUrl);
  if (!isShortUrl && !isGoogleMapsUrl(currentUrl)) {
    throw new ResolveError("Only supported Google Maps URLs can be resolved.", 400);
  }
  if (!isAllowedGoogleUrl(currentUrl)) {
    throw new ResolveError("Only secure Google Maps URLs can be resolved.", 400);
  }

  const directPlaceId = placeIdFromGoogleUrl(currentUrl);
  if (directPlaceId) return { placeId: directPlaceId };

  const fallbackQuery = searchQueryFromGoogleMapsUrl(currentUrl);
  const inputCid = cidFromGoogleUrl(currentUrl);
  if (!isShortUrl && /^\/maps\/@/i.test(currentUrl.pathname) && fallbackQuery) {
    return { searchQuery: fallbackQuery };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const response = await fetch(currentUrl, {
        cache: "no-store",
        headers: { accept: "text/html,application/xhtml+xml" },
        redirect: "manual",
        signal: controller.signal,
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) throw new ResolveError("Google Maps returned an incomplete redirect.", 502);
        if (redirects === MAX_REDIRECTS) {
          throw new ResolveError("Google Maps redirected too many times to resolve this link.", 422);
        }
        currentUrl = new URL(location, currentUrl);
        if (!isAllowedGoogleUrl(currentUrl)) {
          throw new ResolveError("Google Maps redirected to an unsupported destination.", 422);
        }
        if (/^\/sorry(?:\/|$)/.test(currentUrl.pathname)) throw blockedByGoogle();
        currentUrl = unwrapGoogleUrl(currentUrl);
        if (!isAllowedGoogleUrl(currentUrl)) {
          throw new ResolveError("Google Maps redirected to an unsupported destination.", 422);
        }
        if (isShortUrl && isDeadEnd(currentUrl)) throw brokenShortLink();
        // The redirect target usually names the listing, so the (large) Maps page isn't needed.
        const redirectedId = placeIdFromGoogleUrl(currentUrl);
        if (redirectedId) return { placeId: redirectedId };
        const redirectedCid = cidFromGoogleUrl(currentUrl);
        if (redirectedCid) return { cid: redirectedCid };
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        if (inputCid) return { cid: inputCid };
        if (response.status === 429) throw blockedByGoogle();
        if (isShortUrl && (response.status === 404 || response.status === 410)) throw brokenShortLink();
        if (fallbackQuery) return { searchQuery: fallbackQuery };
        throw new ResolveError("Google Maps couldn’t open that link. Check that it still works and try again.", 422);
      }

      const fromUrl = placeIdFromGoogleUrl(currentUrl);
      if (fromUrl) return { placeId: fromUrl };

      const html = await readLimitedResponse(response);
      const match = html.match(/(?:!1s(?!0x)|placeid["']?\s*[:=]\s*["']?|place_id["']?\s*[:=]\s*["']?)([A-Za-z0-9_-]{10,})(?=!|[/?#"'&\s]|$)/i);
      if (match && isGooglePlaceId(match[1])) return { placeId: match[1] };
      const cid = cidFromGoogleUrl(currentUrl) ?? inputCid;
      const feature = featureFromHtml(html);
      if (feature?.placeId && (!cid || feature.cid === cid)) return { placeId: feature.placeId };
      if (cid) return { cid };

      const htmlRedirect = redirectUrlFromHtml(html);
      if (htmlRedirect) {
        if (redirects === MAX_REDIRECTS) {
          throw new ResolveError("Google Maps redirected too many times to resolve this link.", 422);
        }
        currentUrl = new URL(htmlRedirect, currentUrl);
        if (!isAllowedGoogleUrl(currentUrl)) {
          throw new ResolveError("Google Maps redirected to an unsupported destination.", 422);
        }
        continue;
      }

      const searchQuery = searchQueryFromUrl(currentUrl) ?? fallbackQuery ?? searchQueryFromHtml(html);
      if (searchQuery) return { searchQuery };

      throw new ResolveError("Google Maps opened the link, but no business name or Place ID could be identified. Paste the business name and city to search for it.", 422);
    }
  } catch (error) {
    if (inputCid && !(error instanceof ResolveError && error.status === 404)) return { cid: inputCid };
    if (error instanceof ResolveError) throw error;
    if (fallbackQuery) return { searchQuery: fallbackQuery };
    if (controller.signal.aborted) {
      throw new ResolveError("Google Maps took too long to resolve that link. Please try again.", 504);
    }
    throw new ResolveError(
      isShortUrl
        ? `The server couldn’t connect to ${currentUrl.hostname} to open this short link. Open it in your browser, then copy the full address from the address bar and paste that here.`
        : "The server couldn’t connect to Google Maps to resolve this link. Try again, or paste the business name or Place ID.",
      502,
    );
  } finally {
    clearTimeout(timeout);
  }

  throw new ResolveError("Google Maps couldn’t resolve that link. Please try again.", 502);
}

async function testDestination(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ResolveError("Provide a valid review link to test.", 400);
  }
  if (!isTestableReviewUrl(url)) throw new ResolveError("Only Google review links can be tested.", 400);
  return testReviewDestination(url);
}

/**
 * `spend` takes one use of the caller's allowance (or throws); it runs only for a well-formed request.
 * `onMade` hears about a new review link: who made it, and for which business.
 */
export async function handleResolveMapsLink<S>(request: Request, spend: () => Promise<S>, onMade?: (spender: S, made: { business: string; url: string }) => Promise<void>): Promise<Response> {
  try {
    const parsed = LinkBody.safeParse(await readJson(request, MAX_BODY_BYTES));
    if (!parsed.success) throw new ResolveError("Provide the Google Maps URL in the url field.", 400);
    const body = parsed.data;
    const spender = await spend();
    if ("testUrl" in body) {
      const tested = await testDestination(body.testUrl);
      if (body.made !== undefined) await onMade?.(spender, { business: body.made, url: body.testUrl });
      return jsonOk(tested);
    }
    const result = await resolvePlaceId(body.url);
    if ("placeId" in result) return jsonOk({ placeId: result.placeId, reviewUrl: generateGoogleReviewLink(result.placeId) });
    return jsonOk(result);
  } catch (error) {
    if (error instanceof ToolRequestError || error instanceof ResolveError) return jsonError(error.message, error.status);
    console.error("[gmb/resolve-maps-link]", error);
    return jsonError("The Google Maps link could not be resolved.", 500);
  }
}
