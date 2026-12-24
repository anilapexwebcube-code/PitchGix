// Looks at a published page: is it there, does it link to the target, and with which anchor text and rel?
import { FetchError, safeGet } from "@/lib/gmb/safe-fetch";
import { decode, pageText } from "@/lib/gmb/site-check";
import type { LinkModuleKind } from "@/db/schema";

export type PageCheck = {
  /** HTTP status; 0 = no answer */
  http: number;
  title: string;
  /** exact: links to the target page. domain: only to another page of the same website. */
  found: "exact" | "domain" | "none";
  anchor: string; rel: string[]; noindex: boolean;
  /** images on the page, and those without alt text */
  images: number; noAlt: number;
  /** what is wrong or worth knowing, in words */
  notes: string[];
};
export type Health = "ok" | "warning" | "broken";

const lower = (s: string) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase()); // keeps the length
/** Every opening tag of a name, with the HTML up to its closing tag. One pass with indexOf: the page comes from a stranger. */
function tags(html: string, name: string, paired: boolean): { tag: string; inner: string }[] {
  const low = lower(html), out: { tag: string; inner: string }[] = [];
  for (let at = low.indexOf(`<${name}`); at >= 0; at = low.indexOf(`<${name}`, at + 1)) {
    if (/[\w-]/.test(low[at + name.length + 1] ?? "")) continue;
    const end = html.indexOf(">", at);
    if (end < 0) break;
    const close = paired ? low.indexOf(`</${name}`, end) : end;
    if (close < 0) break;
    out.push({ tag: html.slice(at, Math.min(end + 1, at + 10_000)), inner: paired ? html.slice(end + 1, close) : "" });
    at = close;
  }
  return out;
}
function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "").trim() : null;
}

const host = (u: URL) => u.hostname.replace(/^www\./, "");
/** The same page, whatever the protocol, www, #part or slash at the end. */
const page = (u: URL) => `${host(u)}${u.pathname.replace(/\/+$/, "")}${u.search}`;
/** The database refuses text with a NUL or half a character in it. */
const plain = (s: string, max: number) => s.replaceAll("\0", "").slice(0, max).toWellFormed();
const words = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The page without its comments: a link in a comment is not on the page. Also one pass. */
function withoutComments(html: string): string {
  let out = "", at = 0;
  for (let open = html.indexOf("<!--"); open >= 0; open = html.indexOf("<!--", at)) {
    out += html.slice(at, open);
    const close = html.indexOf("-->", open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
  return out + html.slice(at);
}

/** Reads the page. `expected` is the anchor text the link should have, if any. */
export function readPage(source: string, at: string, target: string, expected: string | null, kind: LinkModuleKind, robotsHeader = ""): { check: Omit<PageCheck, "http">; health: Health } {
  const html = withoutComments(source), want = new URL(target), links = tags(html, "a", true).flatMap((a) => {
    const href = attr(a.tag, "href");
    try { return href ? [{ ...a, url: new URL(href, at) }] : []; } catch { return []; }
  });
  const exact = links.filter((l) => page(l.url) === page(want)), same = links.filter((l) => host(l.url) === host(want));
  const text = (l: (typeof links)[number]) => pageText(l.inner) || tags(l.inner, "img", false).map((i) => attr(i.tag, "alt")).filter(Boolean).join(" ");
  // of several links to the target, the one with the right words counts
  const best = exact.find((l) => expected && words(text(l)) === words(expected)) ?? exact[0] ?? same[0];
  const images = tags(html, "img", false);
  const robots = [robotsHeader, ...tags(html, "meta", false).filter((m) => /^(robots|googlebot)$/i.test(attr(m.tag, "name") ?? "")).map((m) => attr(m.tag, "content") ?? "")].join(",");
  const check: Omit<PageCheck, "http"> = {
    title: plain(pageText(tags(html, "title", true)[0]?.inner ?? ""), 300),
    found: exact.length ? "exact" : same.length ? "domain" : "none",
    anchor: best ? plain(text(best), 300) : "",
    rel: best ? (attr(best.tag, "rel") ?? "").toLowerCase().split(/\s+/).filter((r) => ["nofollow", "sponsored", "ugc"].includes(r)) : [],
    noindex: /\b(noindex|none)\b/i.test(robots),
    images: images.length, noAlt: images.filter((i) => !attr(i.tag, "alt")).length, notes: [],
  };
  let health: Health = "ok";
  const warn = (text: string) => { check.notes.push(text); if (health === "ok") health = "warning"; };
  if (check.found === "none") { health = "broken"; check.notes.push("The page does not link to the target website."); }
  if (check.found === "domain") warn(`It links to ${plain(best.url.href, 200)}, not to the target page.`);
  if (best && expected && words(check.anchor) !== words(expected)) warn(check.anchor ? `The anchor text is "${check.anchor}", not "${expected}".` : "The link has no anchor text.");
  // directories normally use nofollow, so it is only worth a note for a citation
  if (check.rel.length) { const say = `The link is marked ${check.rel.join(", ")}.`; if (kind === "citation") check.notes.push(say); else warn(say); }
  if (check.noindex) warn("The page asks search engines not to list it (noindex).");
  if (check.noAlt) check.notes.push(`${check.noAlt} of ${check.images} images on the page have no alt text.`);
  return { check, health };
}

/** Opens the published page and reads it. Never throws for a page that is missing or does not answer. */
export async function checkPage(url: string, target: string, expected: string | null, kind: LinkModuleKind): Promise<{ check: PageCheck; health: Health }> {
  const nothing = (http: number, note: string, health: Health) => ({ check: { http, title: "", found: "none" as const, anchor: "", rel: [], noindex: false, images: 0, noAlt: 0, notes: [note] }, health });
  try {
    const r = await safeGet(url, { timeoutMs: 12_000 });
    if ([401, 403, 429, 503].includes(r.status)) return nothing(r.status, `The website refuses automated checks (${r.status}). Open the page yourself.`, "warning");
    if (r.status >= 400) return nothing(r.status, `The page is not there (${r.status}).`, "broken");
    if (!/html/i.test(String(r.headers["content-type"] ?? "html"))) return nothing(r.status, "This address is a file, not a web page.", "warning");
    const read = readPage(r.body, r.url, target, expected, kind, String(r.headers["x-robots-tag"] ?? ""));
    return { check: { http: r.status, ...read.check }, health: read.health };
  } catch (e) {
    if (e instanceof FetchError) return nothing(0, e.message, "broken");
    throw e;
  }
}
