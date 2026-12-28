// A person's own name, website, logo and colour on the reports they send. Safe to import from client components.
// Anything left empty keeps what the workspace shows: its company name and its theme colour.
import { DEFAULT_THEMES, colourVars, isHex, type Look, type Vars } from "@/lib/look/theme";
import type { ToolKey } from "@/lib/tools";

export type Brand = {
  name: string; website: string; /** #rrggbb, or "" for the workspace's colour */ accent: string;
  /** never fall back to the workspace's name, and leave its icon off the browser tab */ hide: boolean;
};
export type BrandLogo = { src: string; width: number; height: number };
/**
 * Who a report is from, as every report shows it. `name`: their own, else the workspace's, else "" when that one is
 * hidden. `agency`: only their own name. `own`: the person set a name, website or logo.
 */
export type ReportBy = Brand & { logo: BrandLogo | null; own: boolean; agency: string; offer: Offer | null };
/** " · Prepared by Acme", or nothing when there is no name to show. */
export const preparedBy = (by: { name: string }, before = " · ") => (by.name ? `${before}Prepared by ${by.name}` : "");

/** What the person sells, shown at the end of the reports they pick. */
export type Offer = { service: string; price: string; includes: string[]; url: string; button: string; contact: string; on: OfferReport[] };
export const OFFER_REPORTS = [
  { key: "audit", label: "Business Profile audits" }, { key: "deep", label: "Deep audits" }, { key: "site", label: "Site audits" },
  { key: "grid", label: "Map rank scans" }, { key: "rank", label: "Ranking reports" },
] as const;
export type OfferReport = (typeof OFFER_REPORTS)[number]["key"];
export const NO_OFFER: Offer = { service: "", price: "", includes: [], url: "", button: "", contact: "", on: ["audit", "deep", "site"] };
export const OFFER_MAX = { service: 80, price: 80, line: 120, lines: 10, url: 300, button: 30, contact: 200 };
/** The offer when it is meant for this kind of report. Without a service name there is nothing to offer. */
export const offerFor = (by: { offer: Offer | null }, kind: OfferReport) => (by.offer?.service && by.offer.on.includes(kind) ? by.offer : null);
export const offerButton = (o: Offer) => o.button || (o.url.startsWith("mailto:") ? "Email us" : "Book a call");

/** The offer's button: a web page, or an email address with or without mailto:. null = neither. */
export function cleanBooking(typed: string): string | null {
  const s = typed.trim(), mail = s.replace(/^mailto:/i, "");
  if (!s) return "";
  if (/^[^\s@<>"'?&:/]+@[^\s@<>"'?&/]+\.[a-z]{2,}$/i.test(mail)) return mail.length <= 200 ? `mailto:${mail}` : null;
  return /^mailto:/i.test(s) ? null : cleanWebsite(s, OFFER_MAX.url);
}
export function readOffer(saved: unknown): Offer {
  const v = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const text = (x: unknown, max: number) => (typeof x === "string" ? cleanName(x).slice(0, max) : ""), M = OFFER_MAX;
  return {
    service: text(v.service, M.service), price: text(v.price, M.price), contact: text(v.contact, M.contact), button: text(v.button, M.button),
    includes: (Array.isArray(v.includes) ? v.includes : []).map((x) => text(x, M.line)).filter(Boolean).slice(0, M.lines),
    url: cleanBooking(typeof v.url === "string" ? v.url : "") ?? "",
    on: Array.isArray(v.on) ? OFFER_REPORTS.map((r) => r.key).filter((k) => (v.on as unknown[]).includes(k)) : NO_OFFER.on,
  };
}

/** Where the branding goes besides the reports themselves. All off until the person turns it on. */
export type BrandUse = {
  /** a random password on every new client link */ passwords: boolean;
  /** campaign link reports in PDF and Word carry the person's branding */ campaigns: boolean;
  /** emails to clients go out from this mailbox under this name */ send: { on: boolean; name: string; mailboxId: string };
};
export const NO_USE: BrandUse = { passwords: false, campaigns: false, send: { on: false, name: "", mailboxId: "" } };
export function readUse(saved: unknown): BrandUse {
  const v = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>, s = (v.send && typeof v.send === "object" ? v.send : {}) as Record<string, unknown>;
  const box = typeof s.mailboxId === "string" ? s.mailboxId : "";
  return { passwords: v.passwords === true, campaigns: v.campaigns === true, send: { on: s.on === true && !!box, name: typeof s.name === "string" ? cleanName(s.name).slice(0, NAME_MAX) : "", mailboxId: box } };
}

export const NO_BRAND: Brand = { name: "", website: "", accent: "", hide: false };
export const NAME_MAX = 60, WEBSITE_MAX = 200;

/** The tools that make a report for a client. Someone with none of them has nothing to brand. */
export const REPORT_TOOLS: readonly ToolKey[] = ["gmb_audit", "gmb_deep_audit", "gmb_audit_widget", "gmb_grid_scan", "gmb_site_audit", "gmb_rank_alerts", "link_building"];
export const makesReports = (tools: readonly ToolKey[]) => REPORT_TOOLS.some((k) => tools.includes(k));
/** Has a tool with client links: only then a report domain and link passwords mean anything. Link Building has files only. */
export const hasClientLinks = (tools: readonly ToolKey[]) => REPORT_TOOLS.some((k) => k !== "link_building" && tools.includes(k));

/** One line, no control or direction-changing characters: a name must not be able to disguise itself. */
export const cleanName = (s: string) => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();

/** "agency.com" becomes https://agency.com. Only a normal web address is taken, since clients click it; null = not one. */
export function cleanWebsite(typed: string, max = WEBSITE_MAX): string | null {
  const s = typed.trim();
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/^[^.]+(\.[^.]+)+$/.test(u.hostname)) return null;
    const href = u.pathname === "/" && !u.search && !u.hash ? u.origin : u.href;
    return href.length <= max ? href : null;
  } catch { return null; }
}
/** The address as people read it: agency.com */
export const siteLabel = (website: string) => { try { return new URL(website).host.replace(/^www\./, ""); } catch { return ""; } };

/** Checked again on the way out: a row changed by hand can break nothing. */
export function readBrand(saved: unknown): Brand {
  const v = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const text = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const accent = text("accent").toLowerCase();
  return { name: cleanName(text("name")).slice(0, NAME_MAX), website: cleanWebsite(text("website")) ?? "", accent: isHex(accent) ? accent : "", hide: v.hide === true };
}

/** What the colour changes in the report's theme, for light or dark mode. The side menu is not part of a report. */
export function brandVars(look: Look, accent: string, dark: boolean): Vars {
  const was = colourVars(look, dark), now = colourVars({ ...look, accent }, dark);
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => !k.startsWith("--pgx-side") && was[k as keyof Vars] !== v));
}
/** Laid over the workspace's own style sheet (lookCss) by one more :root. Made only from a checked colour. */
export function brandCss(look: Look, accent: string): string {
  if (!isHex(accent)) return "";
  const rule = (dark: boolean) => `html:root:root:root${dark ? ".dark" : ""}{${Object.entries(brandVars(look, accent, dark)).map(([k, v]) => `${k}:${v}`).join(";")}}`;
  return rule(false) + rule(true);
}
/** The dark cover of the audit report, the same in light and dark mode. */
export const coverVars = (accent: string): Vars =>
  Object.fromEntries(Object.entries(colourVars({ ...DEFAULT_THEMES[0], accent }, false)).filter(([k]) => k.startsWith("--pgx-cover")));

/** The picture's size inside a box, never larger than it is. */
export function fitLogo(logo: { width: number; height: number }, maxW: number, maxH: number) {
  const k = Math.min(1, maxW / logo.width, maxH / logo.height);
  return { width: Math.max(1, Math.round(logo.width * k)), height: Math.max(1, Math.round(logo.height * k)) };
}
