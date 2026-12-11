// Tracking URLs (open pixel, click redirect, unsubscribe) and the HTML changes that add them.
import { sign } from "./crypto";
import { env } from "./env";

export const trackingBase = (configured: string) => (configured || env.appUrl).replace(/\/+$/, "");

/**
 * True when recipients on the internet can reach this address. Tracking links and unsubscribe links on
 * localhost, private networks or .local/.test names would be broken in real email, so they are not added.
 */
export function isPublicBase(base: string): boolean {
  let host: string;
  try { host = new URL(base).hostname.toLowerCase().replace(/^\[|\]$/g, ""); } catch { return false; }
  if (!host.includes(".") || host === "::1") return false;
  if (/(^|\.)(localhost|local|test|internal|invalid|example|lan|home)$/.test(host)) return false;
  const v4 = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return false;
  }
  return true;
}

export const openPixelUrl = (base: string, messageId: string) => `${base}/t/o/${messageId}`;
export const clickUrl = (base: string, messageId: string, url: string) =>
  `${base}/t/c/${messageId}?u=${Buffer.from(url, "utf8").toString("base64url")}&s=${sign(messageId + "|" + url, "click")}`;
export const unsubscribeUrl = (base: string, messageId: string) =>
  `${base}/u/${messageId}?s=${sign(messageId, "unsub")}`;

/** Rewrites http(s) links for click tracking. Links marked data-om-skip (the unsubscribe link) stay as they are. */
export function rewriteLinks(html: string, toTracked: (url: string) => string): string {
  return html.replace(/<a\b([^>]*?)\bhref\s*=\s*(["'])(.*?)\2([^>]*)>/gi, (whole, pre: string, q: string, href: string, post: string) => {
    if (/data-om-skip/i.test(pre + post)) return whole;
    const url = href.replace(/&amp;/g, "&").trim();
    if (!/^https?:\/\//i.test(url)) return whole;
    return `<a${pre}href=${q}${toTracked(url).replace(/&/g, "&amp;")}${q}${post}>`;
  });
}

export function appendPixel(html: string, pixelUrl: string): string {
  const img = `<img src="${pixelUrl}" alt="" width="1" height="1" style="width:1px;height:1px;border:0;margin:0;padding:0" />`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, img + "</body>") : html + img;
}

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
export function pixelResponse() {
  return new Response(new Uint8Array(GIF), {
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(GIF.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

// ---- Bot / proxy detection (best effort - an open or click is never 100% certain) ----
const SCANNER_UA = /(barracuda|proofpoint|mimecast|symantec|messagelabs|trendmicro|forcepoint|sophos|fortinet|cisco|ironport|safelinks|microsoft office protection|bitdefender|zscaler|python-requests|curl\/|wget|go-http-client|okhttp|headless|phantomjs|bot\b|crawler|spider|preview)/i;

export type BotVerdict = { isBot: boolean; reason: string | null };

export function judgeOpen(ua: string, secondsSinceSend: number, botWindowSeconds: number): BotVerdict {
  if (!ua) return { isBot: true, reason: "No user agent" };
  if (SCANNER_UA.test(ua)) return { isBot: true, reason: "Security scanner / automated client" };
  if (secondsSinceSend >= 0 && secondsSinceSend < botWindowSeconds)
    return { isBot: true, reason: `Opened ${Math.round(secondsSinceSend)}s after sending (likely a server pre-loading images)` };
  if (ua.trim() === "Mozilla/5.0") return { isBot: true, reason: "Possible Apple Mail Privacy Protection pre-load" };
  return { isBot: false, reason: null };
}

export function judgeClick(ua: string, method: string, secondsSinceSend: number, botWindowSeconds: number): BotVerdict {
  if (method === "HEAD") return { isBot: true, reason: "HEAD request (link scanner)" };
  if (!ua) return { isBot: true, reason: "No user agent" };
  if (SCANNER_UA.test(ua)) return { isBot: true, reason: "Security scanner / automated client" };
  if (secondsSinceSend >= 0 && secondsSinceSend < botWindowSeconds)
    return { isBot: true, reason: `Clicked ${Math.round(secondsSinceSend)}s after sending (likely a link scanner)` };
  return { isBot: false, reason: null };
}
