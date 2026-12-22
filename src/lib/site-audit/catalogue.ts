// Every check the site audit runs: what it is called, why it matters, how to fix it and where the rule comes from.
// Severity follows from the evidence tier: confirmed problems that stop a page being found are critical, other
// confirmed ones high (a few medium), "appearance" medium, "hygiene" low. Disputed checks are shown apart and never counted.
import type { Category, Severity, Tier } from "./types";

export type Owner = "Web developer" | "Content team" | "SEO team";
export type IssueDef = {
  title: string;
  category: Category;
  tier: Tier;
  plain: string;
  steps: string[];
  owner: Owner;
  source: string;
  url: string;
  sitewide?: boolean;
  /** needs data we do not collect: listed as "not checked" with this reason */
  needs?: string;
};

const G = "https://developers.google.com/search/docs";
const CANON = `${G}/crawling-indexing/consolidate-duplicate-urls`;
const SITEMAPS = `${G}/crawling-indexing/sitemaps/build-sitemap`;

export const ISSUES: Record<string, IssueDef> = {
  // ----- crawling & indexing -----
  HOMEPAGE_BLOCKED: { title: "The home page turned our crawler away", category: "crawl", tier: "confirmed", sitewide: true, owner: "Web developer",
    plain: "The home page answered with an access error, so nothing else in this report can be trusted as a full picture. Google may be turned away the same way.",
    steps: ["Open the firewall or security plugin (Cloudflare, Wordfence, the host's panel) and look for blocked requests.", "Allow ordinary crawlers, including PitchGixBot, to read the site.", "Crawl again."], source: "Google Search Central", url: `${G}/crawling-indexing/http-network-errors` },
  SERVER_ERROR: { title: "Page returns a server error", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The server answered with a 5xx error. Google cannot index a page it cannot fetch, and repeated errors slow down how often it visits.",
    steps: ["Open the page yourself and check the server's error log at that time.", "Fix the code, plugin or hosting limit behind the error.", "Make sure the page answers 200."], source: "Google Search Central", url: `${G}/crawling-indexing/http-network-errors` },
  UNREACHABLE: { title: "Page could not be reached", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The page did not answer at all (timeout or broken connection). To Google this is the same as a server error.",
    steps: ["Check the hosting is up and not overloaded.", "Check DNS and the security certificate for this address.", "Open the page from another network to confirm it loads."], source: "Google Search Central", url: `${G}/crawling-indexing/http-network-errors` },
  ROBOTS_ERROR: { title: "robots.txt answers with a server error", category: "crawl", tier: "confirmed", sitewide: true, owner: "Web developer",
    plain: "When robots.txt itself errors, Google may stop crawling the whole site until it can read it again.",
    steps: ["Open /robots.txt in a browser.", "Make it answer 200 with the file, or 404 if you have none.", "Never let it answer 5xx."], source: "Google Search Central", url: `${G}/crawling-indexing/robots/robots_txt` },
  NOINDEX_IN_SITEMAP: { title: "Listed in the sitemap but marked noindex", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The sitemap asks Google to index the page while the page itself says not to. It will stay out of Google.",
    steps: ["Decide whether the page should appear in Google.", "If yes, remove the noindex tag or header.", "If no, take it out of the sitemap.", "Check the SEO plugin settings that add noindex automatically."], source: "Google Search Central", url: `${G}/crawling-indexing/robots-meta-tag` },
  BLOCKED_IN_SITEMAP: { title: "Listed in the sitemap but blocked by robots.txt", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The sitemap lists the page but robots.txt forbids Google to fetch it, so Google cannot read what is on it.",
    steps: ["Find the robots.txt rule that matches this address.", "Remove or narrow the rule if the page should rank.", "Otherwise remove the page from the sitemap."], source: "Google Search Central", url: `${G}/crawling-indexing/robots/intro` },
  CANONICAL_TO_BROKEN: { title: "Canonical points at a page that does not work", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The canonical tag tells Google which address is the real one. Here that address errors, so the page's signals go nowhere.",
    steps: ["Open the canonical address and confirm it errors.", "Point the canonical at a live page, usually the page itself.", "Crawl again."], source: "Google Search Central", url: CANON },
  CANONICAL_TO_REDIRECT: { title: "Canonical points at an address that redirects", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "Google may ignore a canonical that sends it through a redirect.",
    steps: ["Follow the redirect to the final address.", "Write that final address in the canonical tag.", "Crawl again."], source: "Google Search Central", url: CANON },
  CANONICAL_TO_NOINDEX: { title: "Canonical points at a page marked noindex", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The page says 'the real version is over there', and over there says 'do not index me'. Google gets two opposite instructions.",
    steps: ["Pick the page that should rank.", "Make the canonical point to an indexable page.", "Remove the noindex if the target should rank."], source: "Google Search Central", url: CANON },
  CANONICAL_CROSS_DOMAIN: { title: "Canonical points at another website", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The page hands its credit to a different domain. This is usually a copied theme or a staging address left in the template.",
    steps: ["Check whether this was meant (syndicated content is the only usual reason).", "If not, change the canonical to this site's own address.", "Check the theme or SEO plugin that writes it."], source: "Google Search Central", url: CANON },
  REDIRECT_CHAIN: { title: "Redirect chain longer than three hops", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "Links reach the page only after more than three redirects. Each hop slows visitors and Google may stop following.",
    steps: ["List the hops for this address.", "Redirect the first address straight to the final page.", "Update links that point at the old addresses."], source: "Google Search Central", url: `${G}/crawling-indexing/301-redirects` },
  JS_DEPENDENT_SITE: { title: "Content is built by JavaScript", category: "crawl", tier: "confirmed", sitewide: true, owner: "Web developer",
    plain: "The HTML the server sends is almost empty; the words appear only after JavaScript runs. Google renders later and most AI crawlers never do.",
    steps: ["Turn on server-side rendering or pre-rendering in the site's framework.", "Check the HTML source (Ctrl+U) shows the page text.", "Crawl again."], source: "Google Search Central", url: `${G}/crawling-indexing/javascript/javascript-seo-basics` },
  JS_NAVIGATION: { title: "Menu links are built by JavaScript", category: "crawl", tier: "confirmed", sitewide: true, owner: "Web developer",
    plain: "The home page has almost no plain links in its HTML, so a crawler following links reaches very few pages.",
    steps: ["Render the main menu as normal <a href> links in the HTML.", "Link the key service pages from the home page.", "Crawl again."], source: "Google Search Central", url: `${G}/crawling-indexing/links-crawlable` },
  VIEWPORT_MISSING: { title: "No mobile viewport tag", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "Without the viewport tag phones show a shrunken desktop page, which is a poor mobile experience.",
    steps: ['Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the <head>.', "Check the page on a phone.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/page-experience` },
  SITEMAP_URL_NOT_FOUND: { title: "Sitemap lists a page that no longer exists", category: "crawl", tier: "confirmed", owner: "Web developer",
    plain: "The sitemap sends Google to an address that answers with an error.",
    steps: ["Restore the page if it was removed by mistake.", "Otherwise remove it from the sitemap.", "Resubmit the sitemap in Search Console."], source: "Google Search Central", url: SITEMAPS },
  SITEMAP_MISSING: { title: "No sitemap found", category: "crawl", tier: "hygiene", sitewide: true, owner: "Web developer",
    plain: "No sitemap was listed in robots.txt or found at /sitemap.xml. Small, well-linked sites do fine without one, but it helps Google find new pages.",
    steps: ["Turn on the sitemap in the SEO plugin or CMS.", "Add a Sitemap: line to robots.txt.", "Submit it in Search Console."], source: "Google Search Central", url: `${G}/crawling-indexing/sitemaps/overview` },
  SITEMAP_URL_REDIRECTS: { title: "Sitemap lists an address that redirects", category: "crawl", tier: "hygiene", owner: "Web developer",
    plain: "A sitemap should list final addresses only.",
    steps: ["Replace each redirecting address with where it ends up.", "Regenerate the sitemap."], source: "Google Search Central", url: SITEMAPS },
  SITEMAP_LASTMOD_BAD: { title: "Sitemap dates are badly formed", category: "crawl", tier: "hygiene", sitewide: true, owner: "Web developer",
    plain: "Some lastmod dates cannot be read or are in the future, so Google learns to ignore them.",
    steps: ["Write dates in W3C format, e.g. 2026-12-01.", "Use the real date the page last changed.", "Regenerate the sitemap."], source: "Google Search Central", url: SITEMAPS },
  SITEMAP_MIXED_HOSTS: { title: "Sitemap mixes www and non-www, or http and https", category: "crawl", tier: "hygiene", sitewide: true, owner: "Web developer",
    plain: "The sitemap lists the same site under more than one form of its address.",
    steps: ["Pick one address form (the one the site redirects to).", "List only that form in the sitemap.", "Regenerate the sitemap."], source: "Google Search Central", url: SITEMAPS },
  SITEMAP_FILE_ERROR: { title: "A sitemap file could not be read", category: "crawl", tier: "hygiene", sitewide: true, owner: "Web developer",
    plain: "robots.txt names a sitemap that errors or is not valid XML.",
    steps: ["Open the sitemap address in a browser.", "Serve it with status 200 and valid XML.", "Remove dead sitemap lines from robots.txt."], source: "Google Search Central", url: SITEMAPS },
  CANONICAL_MISSING: { title: "No canonical tag", category: "crawl", tier: "hygiene", owner: "Web developer",
    plain: "A self-referencing canonical protects the page from copies made by tracking parameters and other address forms.",
    steps: ["Add <link rel=\"canonical\" href=\"(this page's full address)\"> to the <head>.", "Most SEO plugins can add it to every page."], source: "Google Search Central", url: CANON },
  CANONICAL_RELATIVE: { title: "Canonical written as a relative address", category: "crawl", tier: "hygiene", owner: "Web developer",
    plain: "A canonical like /page/ instead of https://site.com/page/ works, but is easy to break when the site moves.",
    steps: ["Write the full https:// address in the canonical.", "Fix it in the template so every page gets it.", "Crawl again."], source: "Google Search Central", url: CANON },
  FOUR_OH_FOUR_PAGES: { title: "Pages that answer 404", category: "crawl", tier: "disputed", owner: "Web developer",
    plain: "Other tools list every 404 as an error. A removed page answering 404 is correct behaviour; only links pointing at it matter, and those are under broken internal links.",
    steps: ["Nothing to do for the 404 itself."], source: "Google Search Central", url: `${G}/crawling-indexing/http-network-errors` },
  // ----- links & structure -----
  ORPHAN_PAGE: { title: "Nothing on the site links to this page", category: "structure", tier: "confirmed", owner: "SEO team",
    plain: "The page is in the sitemap but no page we read links to it. Google treats pages nobody links to as unimportant.",
    steps: ["Find a related page (a service, area or blog page).", "Add a normal text link to this page from it.", "Crawl again."], source: "Google SEO starter guide", url: `${G}/fundamentals/seo-starter-guide` },
  DEEP_PAGE: { title: "More than three clicks from the home page", category: "structure", tier: "confirmed", owner: "SEO team",
    plain: "Pages buried deep get crawled less often and look less important.",
    steps: ["Link it from a menu, hub or category page nearer the top.", "Keep important pages within three clicks of home.", "Crawl again."], source: "Google SEO starter guide", url: `${G}/fundamentals/seo-starter-guide` },
  BROKEN_INTERNAL_LINK: { title: "Links to a page on your site that errors", category: "structure", tier: "hygiene", owner: "Web developer",
    plain: "Visitors who click these links land on an error page.",
    steps: ["Open the linking page and find the link.", "Point it at the right live page, or remove it.", "Add a redirect if the old address had visitors."], source: "Google Search Central", url: `${G}/crawling-indexing/links-crawlable` },
  INTERNAL_LINK_TO_REDIRECT: { title: "Internal links point at an address that redirects", category: "structure", tier: "hygiene", owner: "Web developer",
    plain: "Your own links send visitors and Google through a redirect first.",
    steps: ["Find the links (listed under each address).", "Change them to the final address.", "Crawl again."], source: "Google Search Central", url: `${G}/crawling-indexing/301-redirects` },
  INTERNAL_NOFOLLOW: { title: "Nofollow on links to your own pages", category: "structure", tier: "hygiene", owner: "Web developer",
    plain: "rel=nofollow tells Google not to pass value through the link. On your own pages it only weakens them.",
    steps: ["Find the nofollow links on these pages.", "Remove rel=\"nofollow\" from internal links.", "Check theme or plugin settings that add it."], source: "Google Search Central", url: `${G}/crawling-indexing/qualify-outbound-links` },
  MIXED_HOST_LINKS: { title: "Internal links mix www and non-www, or http and https", category: "structure", tier: "hygiene", owner: "Web developer",
    plain: "Some links use another form of the site's address, which adds a redirect and splits signals.",
    steps: ["Use the address form the site redirects to in every link.", "Search the content for the other form and replace it.", "Crawl again."], source: "Google Search Central", url: CANON },
  TRACKING_PARAMS_INTERNAL: { title: "Internal links carry tracking parameters", category: "structure", tier: "hygiene", owner: "Web developer",
    plain: "utm_ or click-id parameters on your own links create duplicate addresses and break analytics sessions.",
    steps: ["Remove the parameters from internal links.", "Keep tracking parameters for links from other sites and ads only."], source: "Google Analytics Help", url: "https://support.google.com/analytics/answer/10917952" },
  // ----- titles & tags -----
  TITLE_MISSING: { title: "Page has no title", category: "onpage", tier: "appearance", owner: "Content team",
    plain: "Without a <title>, Google writes its own headline for the result.",
    steps: ["Write a title that says what the page offers and where.", "Keep it under about 60 characters.", "Put the business name at the end."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  TITLE_LENGTH: { title: "Title longer than 65 characters", category: "onpage", tier: "appearance", owner: "Content team",
    plain: "Long titles get cut off or rewritten by Google.",
    steps: ["Put the main words first.", "Cut the title to 65 characters or fewer.", "Drop repeated words and long brand slogans."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  DUPLICATE_TITLE: { title: "Same title on two or more pages", category: "onpage", tier: "appearance", owner: "Content team",
    plain: "Pages sharing a title look like the same page in Google, which then rewrites or picks one.",
    steps: ["Write a title for each page that names what is different about it.", "Check the CMS is not using one default title.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  TITLE_BOILERPLATE: { title: "One title used on many pages", category: "onpage", tier: "appearance", owner: "Content team",
    plain: "Five or more pages carry exactly the same title, usually a template default. Google rewrites titles like these and cannot tell the pages apart.",
    steps: ["Find the template or CMS setting that fills in this title.", "Give each page its own title that names what is on it.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  META_DESCRIPTION_MISSING: { title: "No meta description", category: "onpage", tier: "appearance", owner: "Content team",
    plain: "Not a ranking factor, but on key pages a written description often becomes the text under the result.",
    steps: ["Write one or two sentences that say what the page offers.", "Mention the area and a reason to click.", "Start with the pages that get the most visits."], source: "Google Search Central", url: `${G}/appearance/snippet` },
  H1_MISSING: { title: "No main heading (H1)", category: "onpage", tier: "appearance", owner: "Web developer",
    plain: "The H1 tells visitors and Google what the page is about, and Google may use it for the result's title.",
    steps: ["Add one H1 near the top that names the page's topic.", "Check the theme is not showing the heading as plain text.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  DUPLICATE_META_DESCRIPTION: { title: "Same meta description on two or more pages", category: "onpage", tier: "hygiene", owner: "Content team",
    plain: "A shared description gives Google nothing to tell the pages apart, so it usually ignores it.",
    steps: ["Write a description for each page.", "Or leave it empty and let Google choose text from the page.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/snippet` },
  DUPLICATE_H1: { title: "Same main heading on two or more pages", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Headings that repeat across pages do not say what is different about each.",
    steps: ["Name what is on each page in its H1.", "Check the template is not using the site name as the H1.", "Crawl again."], source: "Google Search Central", url: `${G}/fundamentals/seo-starter-guide` },
  MULTIPLE_H1: { title: "More than one H1", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Google says several H1s are fine for ranking; one clear H1 is still tidier for visitors and screen readers.",
    steps: ["Keep one H1 for the page's topic.", "Turn the others into H2s.", "Crawl again."], source: "Google Search Central", url: `${G}/fundamentals/seo-starter-guide` },
  EMPTY_HEADING: { title: "Heading with no text", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Empty heading tags confuse screen readers and add nothing.",
    steps: ["Find the empty heading in the page builder.", "Remove it or give it text.", "Crawl again."], source: "WebAIM", url: "https://webaim.org/techniques/semanticstructure/" },
  SKIPPED_HEADING_LEVEL: { title: "Heading levels skip a step", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Jumping from H1 to H3 breaks the outline screen-reader users rely on.",
    steps: ["Step the levels one at a time (H1, H2, H3).", "Use CSS for size instead of picking a heading level for looks.", "Crawl again."], source: "WebAIM", url: "https://webaim.org/techniques/semanticstructure/" },
  MISSING_LANG: { title: "No language declared", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "The lang attribute helps screen readers pronounce the page. Google does not rely on it.",
    steps: ['Add lang to the <html> tag, e.g. <html lang="en-IN">.', "Set it once in the theme."], source: "MDN", url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/lang" },
  IMG_MISSING_ALT: { title: "Images without alt text", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Alt text describes images to screen readers and to Google Images.",
    steps: ["Describe what each picture shows in a few words.", "Use alt=\"\" for decorative images.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/google-images` },
  IMG_MISSING_DIMENSIONS: { title: "Images without width and height", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Without a size, the page jumps as images load (layout shift).",
    steps: ["Set width and height on each <img>.", "Let CSS keep them responsive.", "Crawl again."], source: "web.dev", url: "https://web.dev/articles/optimize-cls" },
  BROKEN_IMAGE: { title: "Image that does not load", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "The image address answers with an error, so visitors see a broken picture.",
    steps: ["Open the image address.", "Upload the image again or fix the address.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/google-images` },
  OG_MISSING: { title: "No share preview tags", category: "onpage", tier: "hygiene", owner: "Web developer",
    plain: "Without Open Graph tags, links shared on WhatsApp, Facebook or LinkedIn show a poor preview.",
    steps: ["Add og:title, og:description and og:image.", "Most SEO plugins add them for every page.", "Test a link in WhatsApp."], source: "The Open Graph protocol", url: "https://ogp.me/" },
  META_DESCRIPTION_LENGTH: { title: "Meta description too long or too short", category: "onpage", tier: "disputed", owner: "Content team",
    plain: "Other tools flag description length. Google cuts snippets by pixel width and often writes its own, so length is not a problem to fix.",
    steps: ["Nothing to do."], source: "Google Search Central", url: `${G}/appearance/snippet` },
  MISSING_STRUCTURED_DATA: { title: "No structured data (as a ranking problem)", category: "onpage", tier: "disputed", owner: "Web developer",
    plain: "Other tools call missing schema an error. Structured data can earn rich results but is not a ranking factor by itself.",
    steps: ["Nothing to do for ranking. Add LocalBusiness schema if you want richer results."], source: "Google Search Central", url: `${G}/appearance/structured-data/intro-structured-data` },
  FAQ_SCHEMA_OBSOLETE: { title: "FAQ or HowTo schema Google no longer shows", category: "onpage", tier: "disputed", owner: "Web developer",
    plain: "Google stopped showing FAQ and HowTo rich results for most sites. The markup does no harm.",
    steps: ["Optional: remove it during the next template clean-up."], source: "Google Search Central", url: `${G}/appearance/structured-data/faqpage` },
  TITLE_H1_MISMATCH: { title: "Title and H1 differ", category: "onpage", tier: "disputed", owner: "Content team",
    plain: "Other tools flag this. Google does not need the title and the H1 to match.",
    steps: ["Nothing to do."], source: "Google Search Central", url: `${G}/appearance/title-link` },
  MULTIPLE_H1_DISPUTED: { title: "Several H1s (as a ranking problem)", category: "onpage", tier: "disputed", owner: "Web developer",
    plain: "Other tools call several H1s a ranking error. Google has said many times that it is not.",
    steps: ["Nothing to do for ranking."], source: "Google Search Central", url: `${G}/fundamentals/seo-starter-guide` },
  // ----- content -----
  EXACT_DUPLICATE_PAGES: { title: "Pages with identical content", category: "content", tier: "confirmed", owner: "Web developer",
    plain: "Several addresses serve exactly the same text. Google picks one and the others waste crawling.",
    steps: ["Pick the address that should rank.", "Redirect or canonicalise the copies to it.", "Crawl again."], source: "Google Search Central", url: CANON },
  NEAR_DUPLICATE_PAGES: { title: "Pages that are near copies of each other", category: "content", tier: "confirmed", owner: "Content team",
    plain: "The wording on these pages is almost the same. Google may treat them as one page or as thin content.",
    steps: ["Give each page content only it has (details, photos, prices, local facts).", "Merge pages that do not need to be separate.", "Crawl again."], source: "Google spam policies", url: "https://developers.google.com/search/docs/essentials/spam-policies" },
  TEMPLATED_LOCATION_PAGES: { title: "Location pages that are one template with the city swapped", category: "content", tier: "confirmed", owner: "Content team",
    plain: "These pages read almost the same, and their addresses and titles differ only in a place name. Google treats pages like this as thin doorway pages.",
    steps: ["Write what is true for each place: jobs done there, local photos, reviews, prices, travel time.", "Merge places that have nothing of their own into one service-area page.", "Crawl again."], source: "Google spam policies", url: "https://developers.google.com/search/docs/essentials/spam-policies#doorways" },
  HARD_TO_READ: { title: "Page reads at college level", category: "content", tier: "hygiene", owner: "Content team",
    plain: "Reading grade 15 or more. Customers skim; service pages work best around grade 8. This is not a ranking factor.",
    steps: ["Shorten long sentences.", "Swap jargon for everyday words.", "Put the answer first."], source: "Nielsen Norman Group", url: "https://www.nngroup.com/articles/how-little-do-users-read/" },
  WALL_OF_TEXT: { title: "Long page with almost no headings or lists", category: "content", tier: "hygiene", owner: "Content team",
    plain: "Hundreds of words without subheadings or lists are hard to scan.",
    steps: ["Break it up with H2 subheadings every few paragraphs.", "Turn steps and features into lists.", "Crawl again."], source: "Nielsen Norman Group", url: "https://www.nngroup.com/articles/how-users-read-on-the-web/" },
  STALE_CONTENT_HINT: { title: "Page says it was last updated over two years ago", category: "content", tier: "hygiene", owner: "Content team",
    plain: "An old date tells visitors the information may be out of date.",
    steps: ["Check the facts, prices and photos on the page.", "Update what changed and the date.", "Crawl again."], source: "Google Search Central", url: `${G}/appearance/publication-dates` },
  LOW_WORD_COUNT: { title: "Pages under 300 words", category: "content", tier: "disputed", owner: "Content team",
    plain: "Other tools flag short pages. Word count is not a ranking factor; a short page that answers the question is fine.",
    steps: ["Nothing to do."], source: "Google Search Central", url: `${G}/fundamentals/creating-helpful-content` },
  // ----- speed, security, AI -----
  SLOW_RESPONSE: { title: "Server takes over two seconds to answer", category: "speed", tier: "hygiene", owner: "Web developer",
    plain: "Over two seconds before the first byte. Everything else on the page waits for it.",
    steps: ["Turn on page caching.", "Check the hosting plan and slow plugins.", "Use a CDN for visitors far from the server."], source: "web.dev", url: "https://web.dev/articles/ttfb" },
  HTTP_ON_HTTPS_SITE: { title: "Page loads files over plain HTTP", category: "security", tier: "confirmed", owner: "Web developer",
    plain: "The page is on HTTPS but loads images, scripts or styles over http://, so browsers warn or block them.",
    steps: ["Change the http:// addresses to https://.", "Turn on 'force HTTPS' in the CMS or host.", "Crawl again."], source: "Google Search Central", url: "https://developers.google.com/search/blog/2014/08/https-as-ranking-signal" },
  AI_CRAWLERS_BLOCKED: { title: "AI answer engines are blocked", category: "ai", tier: "confirmed", sitewide: true, owner: "Web developer",
    plain: "When we fetched the home page as AI crawlers (ChatGPT, Claude, Perplexity and others), some were turned away, so those assistants cannot read or cite the site.",
    steps: ["Check robots.txt for rules that block these crawlers.", "In the firewall (Cloudflare: Security → Bots → AI bots), allow answer-engine crawlers.", "Crawl again."], source: "Live access test, this crawl", url: "https://developers.cloudflare.com/bots/concepts/bot/" },
  // ----- need Search Console (not collected) -----
  GSC_NO_IMPRESSIONS: { title: "Google has not shown this page in 90 days", category: "content", tier: "confirmed", owner: "Web developer", plain: "Google has not shown this page in search once in 90 days, though it can be indexed. Either Google left it out or nobody searches for what it covers.", steps: ["Open the page in Search Console's URL Inspection and check it is indexed.", "Link to it from related pages.", "If it serves no search, merge it or set it to noindex."], source: "Google Search Console", url: "https://support.google.com/webmasters/answer/7042828", needs: "needs Search Console" },
  GSC_CANONICAL_OVERRIDDEN: { title: "Google ignores this page's canonical", category: "crawl", tier: "confirmed", owner: "Web developer", plain: "Search Console says Google chose a different main address than the one this page names. Signals go to Google's choice.", steps: ["Check the canonical tag points to the address you want.", "Make internal links and the sitemap use that same address.", "Remove near copies that compete with it."], source: "Google Search Console", url: CANON, needs: "needs Search Console" },
  GSC_QUERY_CANNIBALISATION: { title: "Two pages compete for the same search", category: "content", tier: "confirmed", owner: "Content team", plain: "Two or more pages each get a real share of the views for the same search, so they compete and neither ranks as well as one would.", steps: ["Pick the page that should rank for this search.", "Merge the other page into it or make it cover something else.", "Link from the other page to the chosen one."], source: "Google Search Console", url: "https://support.google.com/webmasters/answer/7042828", needs: "needs Search Console" },
  GSC_LOW_CTR: { title: "Shown often, clicked rarely", category: "onpage", tier: "appearance", owner: "Content team", plain: "Google shows this page often near the top, but people click it far less than usual for that position. The title and description are the usual cause.", steps: ["Rewrite the title to match what people search for.", "Write a description that gives a reason to click.", "Compare clicks again after four weeks."], source: "Google Search Console", url: "https://support.google.com/webmasters/answer/7042828", needs: "needs Search Console" },
};

/** Problems that stop a page being found at all: critical, and first in the fix plan. */
const BLOCKING = new Set(["HOMEPAGE_BLOCKED", "SERVER_ERROR", "UNREACHABLE", "ROBOTS_ERROR", "NOINDEX_IN_SITEMAP", "BLOCKED_IN_SITEMAP", "CANONICAL_TO_BROKEN"]);
const MEDIUM_CONFIRMED = new Set(["GSC_NO_IMPRESSIONS", "GSC_CANONICAL_OVERRIDDEN", "GSC_QUERY_CANNIBALISATION", "AI_CRAWLERS_BLOCKED"]);

export const issue = (code: string): IssueDef => ISSUES[code] ?? { title: code.toLowerCase().replace(/_/g, " "), category: "crawl", tier: "hygiene", plain: "", steps: [], owner: "Web developer", source: "", url: "" };

export function severityOf(code: string): Severity | null {
  const d = issue(code);
  if (d.tier === "disputed") return null;
  if (d.tier === "confirmed") return BLOCKING.has(code) ? "critical" : MEDIUM_CONFIRMED.has(code) ? "medium" : "high";
  return d.tier === "appearance" ? "medium" : "low";
}

export type Priority = "P1" | "P2" | "P3";
export function priorityOf(code: string): Priority | null {
  const d = issue(code);
  if (d.tier === "disputed") return null;
  if (d.tier === "confirmed" && BLOCKING.has(code)) return "P1";
  return d.tier === "hygiene" ? "P3" : "P2";
}
export const PRIORITY_LABEL: Record<Priority, string> = { P1: "Fix first", P2: "Plan next", P3: "Tidy up over time" };

export const SEVERITY: Record<Severity, { label: string; means: string; weight: number }> = {
  critical: { label: "Critical", means: "Pages cannot be found or read at all. Fix these first.", weight: 45 },
  high: { label: "High", means: "Costs traffic on pages that otherwise work.", weight: 25 },
  medium: { label: "Medium", means: "Changes how the result looks or how often it shows.", weight: 10 },
  low: { label: "Low", means: "Worth tidying, but not why the site is stuck.", weight: 4 },
};
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

export const TIER: Record<Tier, { label: string; blurb: string }> = {
  confirmed: { label: "Confirmed", blurb: "Evidence says these cost visibility. Only these move the health score." },
  appearance: { label: "Appearance", blurb: "Change how the result looks in Google, not where it ranks." },
  hygiene: { label: "Hygiene", blurb: "Worth tidying for visitors and accessibility; no ranking evidence." },
  disputed: { label: "What other tools would flag", blurb: "Other tools call these errors; the evidence says they do little, so they are kept out of the counts." },
};

export const CATEGORY: Record<Category | "visibility", { label: string; hint: string }> = {
  crawl: { label: "Crawling & indexing", hint: "Can Google reach and index every page" },
  structure: { label: "Links & structure", hint: "How pages connect and how deep they sit" },
  onpage: { label: "Titles & tags", hint: "Titles, descriptions, headings, alt text" },
  content: { label: "Content", hint: "Duplicates, readability, freshness" },
  speed: { label: "Speed", hint: "Lab speed test and server response" },
  security: { label: "Security", hint: "HTTPS, certificate, security headers" },
  ai: { label: "AI readiness", hint: "Can ChatGPT and the others read the site" },
  visibility: { label: "Search visibility", hint: "Needs Search Console: not collected yet" },
};
export const CATEGORIES: Category[] = ["crawl", "structure", "onpage", "content", "speed", "security", "ai"];

export const CLOSING_STEP = "When it is done, press Crawl again: the finding moves to \"Fixed since the last crawl\" on its own.";
