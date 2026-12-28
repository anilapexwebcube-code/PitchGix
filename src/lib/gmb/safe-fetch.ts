import "server-only";
// Fetches a public web page for the audit. Refuses private, local and cloud-metadata addresses
// (checked when the connection is made, so a DNS answer cannot switch to one after the check),
// follows at most 5 redirects, stops after a size and time limit.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import { pipeline } from "node:stream";

const blocked = new net.BlockList();
for (const [a, p] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(a, p, "ipv4");
// Also the IPv4-compatible (::/96), translation (64:ff9b::/96, 64:ff9b:1::/48), discard (100::/64), Teredo and other
// IETF (2001::/23) and 6to4 (2002::/16) ranges, which can carry a private IPv4 address inside.
for (const [a, p] of [["::", 96], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) blocked.addSubnet(a, p, "ipv6");

export function isBlockedIp(ip: string): boolean {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (m) return isBlockedIp(m[1]);
  const v = net.isIP(ip);
  if (!v) return true;
  return blocked.check(ip, v === 6 ? "ipv6" : "ipv4");
}

type Addr = { address: string; family: number };
// Used by http(s).request in place of dns.lookup: every address of the name must be public.
function safeLookup(host: string, opts: { all?: boolean }, cb: (err: Error | null, a: string | Addr[], f?: number) => void) {
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err, "", 4);
    if (!addrs.length || addrs.some((x) => isBlockedIp(x.address))) return cb(new Error("That address is not a public website."), "", 4);
    if (opts?.all) cb(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
}

export class FetchError extends Error {}

export type Fetched = { status: number; url: string; headers: http.IncomingHttpHeaders; body: string };
/** The same with the body as it came. `cut`: it was longer than allowed. */
export type FetchedFile = Omit<Fetched, "body"> & { bytes: Buffer; cut: boolean };

/** Turns what a person typed ("example.com", "http://x.com/a") into a checked https/http URL. */
export function normalizeUrl(input: string): URL {
  let s = input.trim();
  if (!s) throw new FetchError("No website address.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  let u: URL;
  try { u = new URL(s); } catch { throw new FetchError("That is not a website address."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new FetchError("Only http and https addresses can be checked.");
  if (u.username || u.password) throw new FetchError("Addresses with a user name or password are not checked.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new FetchError("Only websites on the normal ports (80, 443) are checked.");
  if (net.isIP(u.hostname.replace(/^\[|\]$/g, ""))) throw new FetchError("Use the website's name, not an IP address.");
  if (!u.hostname.includes(".") || /\.(local|localhost|internal|test)$/i.test(u.hostname)) throw new FetchError("That is not a public website.");
  u.hash = "";
  return u;
}

/** `timeoutMs` = longest silence; `deadline` (ms epoch) = the end of the whole request, however slowly data drips in. */
function onceFile(u: URL, ua: string, timeoutMs: number, deadline: number, maxBytes: number): Promise<FetchedFile> {
  return new Promise((done, reject) => {
    const resolve = (f: FetchedFile) => { clearTimeout(timer); done(f); };
    const fail = (e: Error) => { clearTimeout(timer); reject(e); req.destroy(); };
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, {
      method: "GET",
      lookup: safeLookup as unknown as net.LookupFunction,
      headers: {
        "user-agent": ua,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
        "accept-encoding": "gzip, deflate, br",
        "accept-language": "en-IN,en;q=0.9",
      },
      timeout: timeoutMs,
    }, (res) => {
      const enc = String(res.headers["content-encoding"] || "").toLowerCase();
      const unreadable = (e: Error) => fail(new FetchError(`The page could not be read (${e.message}).`));
      const unzip = enc === "gzip" ? zlib.createGunzip() : enc === "deflate" ? zlib.createInflate() : enc === "br" ? zlib.createBrotliDecompress() : null;
      // pipeline (not pipe) so a connection that breaks halfway ends the unzipping too
      const stream = unzip ? pipeline(res, unzip, (e) => { if (e) unreadable(e); }) : res;
      const chunks: Buffer[] = [];
      let size = 0;
      stream.on("data", (c: Buffer) => {
        size += c.length;
        if (size > maxBytes) { resolve({ status: res.statusCode || 0, url: u.toString(), headers: res.headers, bytes: Buffer.concat(chunks), cut: true }); req.destroy(); stream.destroy(); return; }
        chunks.push(c);
      });
      stream.on("end", () => resolve({ status: res.statusCode || 0, url: u.toString(), headers: res.headers, bytes: Buffer.concat(chunks), cut: false }));
      stream.on("error", unreadable);
    });
    req.on("timeout", () => req.destroy(new FetchError(`No answer within ${Math.round(timeoutMs / 1000)} seconds.`)));
    req.on("error", (e) => fail(e instanceof FetchError ? e : new FetchError(plainError(e))));
    const timer = setTimeout(() => fail(new FetchError("The website took too long to answer.")), Math.max(0, deadline - Date.now()));
    req.end();
  });
}

const once = async (...a: Parameters<typeof onceFile>): Promise<Fetched> => {
  const { status, url, headers, bytes } = await onceFile(...a);
  return { status, url, headers, body: bytes.toString("utf8") };
};

function plainError(e: Error & { code?: string }): string {
  if (e.code === "ENOTFOUND") return "The website's name does not exist (DNS).";
  if (e.code === "ECONNREFUSED") return "The website refused the connection.";
  if (e.code === "ECONNRESET") return "The website closed the connection.";
  if (/certificate|SSL|TLS/i.test(e.message)) return "The website's security certificate is not valid.";
  return e.message || "The website could not be reached.";
}

export const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** One request, no redirects followed: the site audit records each hop itself. Same address checks and limits as safeGet. */
export async function safeGetOnce(input: string | URL, opts: { ua?: string; timeoutMs?: number; maxBytes?: number } = {}): Promise<Fetched> {
  const u = typeof input === "string" ? normalizeUrl(input) : input;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  return once(u, opts.ua || BROWSER_UA, timeoutMs, Date.now() + timeoutMs * 2, opts.maxBytes ?? 3_000_000);
}

/** GET a public page, following redirects (each hop checked again). */
export async function safeGet(input: string | URL, opts: { ua?: string; timeoutMs?: number; maxBytes?: number } = {}): Promise<Fetched> {
  const { status, url, headers, bytes } = await safeGetFile(input, opts);
  return { status, url, headers, body: bytes.toString("utf8") };
}
/** The same for a file, such as a picture. */
export async function safeGetFile(input: string | URL, opts: { ua?: string; timeoutMs?: number; maxBytes?: number } = {}): Promise<FetchedFile> {
  let u = typeof input === "string" ? normalizeUrl(input) : input;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const deadline = Date.now() + timeoutMs * 2; // for all redirects together
  for (let hop = 0; hop <= 5; hop++) {
    const r = await onceFile(u, opts.ua || BROWSER_UA, timeoutMs, deadline, opts.maxBytes ?? 3_000_000);
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      u = normalizeUrl(new URL(String(r.headers.location), u).toString());
      continue;
    }
    return r;
  }
  throw new FetchError("Too many redirects.");
}
