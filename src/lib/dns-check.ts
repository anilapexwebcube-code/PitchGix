// Sending-domain health: MX, SPF, DKIM and DMARC records, read live from DNS.
import dns from "node:dns/promises";

export type Check = { name: string; status: "pass" | "warn" | "fail"; detail: string; records?: string[] };

const COMMON_DKIM_SELECTORS = ["google", "selector1", "selector2", "default", "zoho", "zmail", "s1", "s2", "k1", "mail", "dkim", "hostingermail1", "hostingermail2"];

async function txt(name: string): Promise<string[]> {
  try {
    return (await dns.resolveTxt(name)).map((parts) => parts.join(""));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND" || code === "ENODATA") return [];
    throw e;
  }
}

export async function checkDomain(domain: string, extraSelector?: string): Promise<Check[]> {
  const d = domain.trim().toLowerCase();
  const out: Check[] = [];

  try {
    const mx = await dns.resolveMx(d);
    out.push(mx.length
      ? { name: "MX", status: "pass", detail: "The domain can receive mail (needed for replies and bounces).", records: mx.sort((a, b) => a.priority - b.priority).map((m) => `${m.priority} ${m.exchange}`) }
      : { name: "MX", status: "fail", detail: "No MX record - replies to this domain cannot be delivered." });
  } catch {
    out.push({ name: "MX", status: "fail", detail: "No MX record found." });
  }

  const spf = (await txt(d)).filter((r) => /^v=spf1\b/i.test(r));
  if (spf.length === 0) out.push({ name: "SPF", status: "fail", detail: "No SPF record. Add the TXT record your email provider gives you (e.g. Google Workspace: v=spf1 include:_spf.google.com ~all)." });
  else if (spf.length > 1) out.push({ name: "SPF", status: "fail", detail: "More than one SPF record - receivers treat this as an error. Merge them into one.", records: spf });
  else out.push({ name: "SPF", status: /[~-]all\b/i.test(spf[0]) ? "pass" : "warn", detail: /[~-]all\b/i.test(spf[0]) ? "SPF record found." : "SPF record found, but it does not end in ~all or -all.", records: spf });

  const selectors = [...new Set([...(extraSelector ? [extraSelector.trim()] : []), ...COMMON_DKIM_SELECTORS])].filter(Boolean);
  const found: string[] = [];
  await Promise.all(selectors.map(async (s) => {
    const recs = (await txt(`${s}._domainkey.${d}`).catch(() => [])).filter((r) => /v=DKIM1|p=/i.test(r));
    if (recs.length) found.push(s);
  }));
  out.push(found.length
    ? { name: "DKIM", status: "pass", detail: `DKIM key published (selector: ${found.join(", ")}).` }
    : { name: "DKIM", status: "warn", detail: `No DKIM key found for the common selectors${extraSelector ? ` or "${extraSelector}"` : ""}. This does not prove it is missing - enter the selector your provider uses (shown in its DKIM setup) to check it.` });

  const dmarc = (await txt(`_dmarc.${d}`)).filter((r) => /^v=DMARC1/i.test(r));
  if (!dmarc.length) out.push({ name: "DMARC", status: "fail", detail: "No DMARC record. Google requires DMARC for bulk senders; a starting record is: v=DMARC1; p=none; rua=mailto:dmarc@" + d });
  else {
    const p = /\bp=(\w+)/i.exec(dmarc[0])?.[1]?.toLowerCase() || "?";
    out.push({ name: "DMARC", status: "pass", detail: `DMARC record found (policy p=${p}).`, records: dmarc });
  }
  return out;
}
