// Plain-words lines for a finding's evidence, shared by the report and the exports.

/** The address without the scheme and host, for tight rows. */
export function pathOf(url: string): string {
  try { const u = new URL(url); return (u.pathname + u.search) || "/"; } catch { return url; }
}

/** One line from a finding's detail, in plain words. */
export function detailText(code: string, d?: Record<string, string | number>): string {
  if (!d) return "";
  switch (code) {
    case "SERVER_ERROR": case "SITEMAP_URL_NOT_FOUND": case "FOUR_OH_FOUR_PAGES": return `HTTP ${d.status}`;
    case "UNREACHABLE": return String(d.error ?? "");
    case "HOMEPAGE_BLOCKED": return d.status === "robots.txt" ? "robots.txt forbids it" : `HTTP ${d.status}`;
    case "ROBOTS_ERROR": return `robots.txt: HTTP ${d.status}`;
    case "REDIRECT_CHAIN": return `${d.hops} redirects, ends at ${pathOf(String(d.to))}`;
    case "INTERNAL_LINK_TO_REDIRECT": return `Linked from ${d.linkedFrom} ${Number(d.linkedFrom) === 1 ? "page" : "pages"}, goes to ${pathOf(String(d.to))}`;
    case "SITEMAP_URL_REDIRECTS": return d.to ? `Goes to ${pathOf(String(d.to))}` : "";
    case "CANONICAL_TO_BROKEN": case "CANONICAL_TO_REDIRECT": case "CANONICAL_TO_NOINDEX": case "CANONICAL_CROSS_DOMAIN": case "CANONICAL_RELATIVE": return `Canonical: ${d.canonical}`;
    case "DEEP_PAGE": return `${d.depth} clicks from home`;
    case "BROKEN_INTERNAL_LINK": return `${d.count} broken ${Number(d.count) === 1 ? "link" : "links"}`;
    case "INTERNAL_NOFOLLOW": case "MIXED_HOST_LINKS": case "TRACKING_PARAMS_INTERNAL": return `${d.count} ${Number(d.count) === 1 ? "link" : "links"}`;
    case "TITLE_LENGTH": return `${d.length} characters: “${d.title}”`;
    case "META_DESCRIPTION_LENGTH": return `${d.length} characters`;
    case "MULTIPLE_H1": return `${d.h1Count} H1s`;
    case "EMPTY_HEADING": return `${d.count} empty`;
    case "SKIPPED_HEADING_LEVEL": return `H${d.from} to H${d.to}`;
    case "IMG_MISSING_ALT": case "IMG_MISSING_DIMENSIONS": return `${d.missing} of ${d.total} images`;
    case "BROKEN_IMAGE": return `${pathOf(String(d.image))}${d.status ? ` · HTTP ${d.status}` : " · no answer"}`;
    case "DUPLICATE_TITLE": case "TITLE_BOILERPLATE": case "DUPLICATE_META_DESCRIPTION": case "DUPLICATE_H1": return `Shared by ${d.sharedBy} pages`;
    case "TEMPLATED_LOCATION_PAGES": return `${d.similarity}% the same as a page for another place`;
    case "TITLE_H1_MISMATCH": return `H1: ${d.h1}`;
    case "EXACT_DUPLICATE_PAGES": return `${d.groupSize} identical pages`;
    case "NEAR_DUPLICATE_PAGES": return `${d.similarity}% the same as another page`;
    case "HARD_TO_READ": return `Reading grade ${d.grade}, sentences average ${d.avgSentence} words`;
    case "WALL_OF_TEXT": return `${d.words} words, ${d.headingsPer1k} headings per 1,000 words`;
    case "STALE_CONTENT_HINT": return `${d.yearsOld} years old`;
    case "LOW_WORD_COUNT": return `${d.words} words`;
    case "SLOW_RESPONSE": return `${d.ms} ms`;
    case "HTTP_ON_HTTPS_SITE": return Number(d.count) ? `${d.count} http:// files` : "Served over http://";
    case "AI_CRAWLERS_BLOCKED": return `${d.blocked} of ${d.tested} AI crawlers blocked`;
    case "SITEMAP_LASTMOD_BAD": return `${d.count} bad dates`;
    case "SITEMAP_FILE_ERROR": return `${d.count} ${Number(d.count) === 1 ? "file" : "files"}`;
    case "JS_NAVIGATION": return `${d.links} plain links on the home page`;
    case "GSC_NO_IMPRESSIONS": return `0 views in ${d.days} days`;
    case "GSC_QUERY_CANNIBALISATION": return `“${d.query}”: ${d.pages} pages share ${d.impressions} views`;
    case "GSC_LOW_CTR": return `Shown ${d.impressions} times at position ${d.position}, clicked ${d.ctr}% (about ${d.usual}% is usual there)`;
    case "GSC_CANONICAL_OVERRIDDEN": return `Google chose ${d.canonical}`;
    default: return "";
  }
}
