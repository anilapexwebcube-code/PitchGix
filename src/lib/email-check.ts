// Does the recipient's domain accept email at all? Checked before sending so obvious bounces never go out
// (many bounces get a Gmail account blocked from sending for up to 24 hours).
// Follows RFC 5321 section 5.1: MX records first; with none, the domain's own A/AAAA address is used.
// A "null MX" (RFC 7505: one MX record with exchange ".") means the domain says it takes no mail.
import { promises as dns } from "node:dns";

export type MailCheck = "yes" | "no" | "unknown";
const cache = new Map<string, { v: MailCheck; at: number }>();
const TTL_MS = 6 * 3600_000;

const code = (e: unknown) => (e as { code?: string })?.code || "";
const missing = (e: unknown) => ["ENOTFOUND", "ENODATA", "NXDOMAIN"].includes(code(e));

async function lookup(domain: string): Promise<MailCheck> {
  try {
    const mx = await dns.resolveMx(domain);
    const real = mx.filter((r) => r.exchange && r.exchange !== ".");
    if (real.length) return "yes";
    if (mx.length) return "no"; // null MX
  } catch (e) {
    if (!missing(e)) return "unknown"; // timeout / server failure: do not block on it
  }
  // no MX: the A/AAAA record is the implicit mail server
  for (const resolve of [dns.resolve4, dns.resolve6]) {
    try {
      if ((await resolve(domain)).length) return "yes";
    } catch (e) {
      if (!missing(e)) return "unknown";
    }
  }
  return "no";
}

export async function domainAcceptsMail(domain: string): Promise<MailCheck> {
  const d = domain.trim().toLowerCase();
  if (!d || !d.includes(".")) return "no";
  const hit = cache.get(d);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.v;
  const v = await lookup(d);
  if (v !== "unknown") cache.set(d, { v, at: Date.now() });
  return v;
}

/** Checks many domains, a few at a time. */
export async function checkDomains(domains: string[], concurrency = 8): Promise<Map<string, MailCheck>> {
  const out = new Map<string, MailCheck>();
  const queue = [...new Set(domains.map((d) => d.toLowerCase()))];
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let d = queue.shift(); d !== undefined; d = queue.shift()) out.set(d, await domainAcceptsMail(d));
  }));
  return out;
}
