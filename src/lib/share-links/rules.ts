// The addresses of client links, and which of them a report domain answers. No server code: the proxy uses it too.
export const LINK_KINDS = ["audit", "deep", "grid", "site", "rank"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export const LINK_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/** Where a report opens on PitchGix itself: /r/<token> or /r/grid/<token>. */
export const linkPath = (kind: LinkKind, token: string) => (kind === "audit" ? `/r/${token}` : `/r/${kind}/${token}`);

/** "Joe's Plumbing & Co" becomes joes-plumbing-co. Only for people to read: the token after it opens the report. */
export const slugOf = (name: string) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "report";

/** Where it opens on a report domain: /joes-plumbing/a<token>, with a letter for the kind of report. */
export const domainPath = (kind: LinkKind, token: string, name: string) => `/${slugOf(name)}/${kind[0]}${token}`;
/** The PitchGix page behind an address of a report domain, or null. */
export function readDomainPath(path: string): string | null {
  const m = /^\/[a-z0-9-]{1,60}\/([adgsr])([A-Za-z0-9_-]{20,64})\/?$/.exec(path), kind = m && LINK_KINDS.find((k) => k[0] === m[1]);
  return kind ? linkPath(kind, m![2]) : null;
}
/** What a report domain answers besides that: the report pages, their files and the check that it works. Never the app. */
export const ON_REPORT_DOMAIN = /^\/(r\/[\w./-]+|api\/gmb\/(pdf|docx|grid-pdf|grid-csv|deep-pdf|deep-docx|site-pdf|site-docx|rank-pdf|rank-docx)|api\/brand\/logo|api\/report-domain|robots\.txt)$/;

/** "https://www.agency.com/x" becomes report.agency.com. A name that already starts with report. or reports. is kept. null = not a domain. */
export function reportHost(typed: string): string | null {
  const s = typed.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[/?#].*$/, "").replace(/^[^@]*@/, "").replace(/:\d+$/, "").replace(/\.$/, "").replace(/^www\./, "");
  const host = /^reports?\./.test(s) ? s : `report.${s}`, parts = host.split(".");
  if (host.length > 200 || parts.length < 3 || !/^([a-z]{2,}|xn--[a-z0-9-]+)$/.test(parts.at(-1)!)) return null;
  if (/\.(local|localhost|internal|test|invalid|example|lan|home)$/.test(host)) return null;
  return parts.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) ? host : null;
}

/** A person's report domain. dns: its record is not right yet; https: waiting for the certificate; live: links use it. */
export type ReportDomain = { host: string; state: "dns" | "https" | "live"; note: string; addedAt: string; checkedAt: string | null };
/** One client link as its card shows it. `fresh`: a new password can still be looked at, once. `ends`: its last day, YYYY-MM-DD. */
export type LinkInfo = { url: string; pass: boolean; fresh: boolean; ends: string | null; ended: boolean };

/** Whether a link with this last day has ended; it still works on the day itself. */
export const linkEnded = (ends: string | null, today: string) => !!ends && ends < today;
