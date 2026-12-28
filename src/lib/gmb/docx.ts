import "server-only";
// The Business Profile audit as a Word file (.docx): the same sections as the client report, as
// editable text and tables, with the map grid as a picture. Built with the `docx` package.
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { GRADE, PILLARS, SEVERITY_ORDER, band, checkCode, checkDef, gainIfFixed, mergedProfile, pillarLabel, ratingSteps, scoreIfFixed } from "./checks";
import { brandEnd, brandTop, wordColour } from "@/lib/report-brand/docx";
import { preparedBy } from "@/lib/report-brand/rules";
import type { ReportBy } from "@/lib/report-brand/rules";
import { benchmark, gridStats } from "./visibility";
import { headline, schemaFor } from "./report-text";
import type { AuditResults, AuditSummary, CheckOutcome, ProfileEntry, Severity, StepResult } from "./types";

export type DocxAudit = {
  kind: "first" | "followup"; website: string; keywords: string[]; profile: ProfileEntry; results: AuditResults;
  summary: AuditSummary | null; createdAt: Date; finishedAt: Date | null;
};
export type DocxClient = { name: string; address: string; city: string; mapsUrl: string };

const TZ = "Asia/Kolkata";
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const shortDay = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: TZ });
const time = (d: Date | string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const fmt = (v: number | null | undefined, digits = 0) => (v == null ? "–" : v.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const ok = <T,>(r: StepResult<T> | undefined): T | null => (r?.ok ? r.data : null);
const ms = (v: number | null) => (v == null ? "–" : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const posLabel = (p: number | null) => (p == null ? "20+" : `#${p}`);
const SEV: Record<Severity, string> = { critical: "Critical", warning: "Important", minor: "Minor" };
const MARK = { pass: "✓", fail: "✗", na: "–" } as const;

// ---------- styling ----------
const INK = "0F172A", MUTED = "64748B", LINE = "E2E8F0", HEAD = "F1F5F9";
const GOOD = "047857", BAD = "B91C1C";
const FONT = "Calibri";

const t = (text: string, o: { bold?: boolean; color?: string; size?: number; italics?: boolean; font?: string } = {}) =>
  new TextRun({ text, bold: o.bold, color: o.color, size: o.size, italics: o.italics, font: o.font });
const p = (kids: string | ParagraphChild[], o: { after?: number; before?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; keepNext?: boolean } = {}) =>
  new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, spacing: { after: o.after ?? 120, before: o.before ?? 0 }, alignment: o.align, keepNext: o.keepNext });
const muted = (text: string, after = 120) => p([t(text, { color: MUTED, size: 19 })], { after });
const h1In = (color: string) => (n: string, text: string, pageBreak = false) =>
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: pageBreak, keepNext: true, spacing: { before: 280, after: 100 }, children: [t(`${n}  `, { color }), t(text)] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 200, after: 80 }, children: [t(text)] });
const bullet = (kids: string | ParagraphChild[]) => new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, numbering: { reference: "dots", level: 0 }, spacing: { after: 60 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };

type Cell = string | ParagraphChild[] | { text: string | ParagraphChild[]; bold?: boolean; color?: string; align?: "right" | "center"; fill?: string };
function cell(c: Cell, header: boolean, width?: number) {
  const o = typeof c === "object" && !Array.isArray(c) ? c : { text: c };
  const kids = typeof o.text === "string" ? [t(o.text, { bold: header || o.bold, color: header ? MUTED : o.color, size: header ? 18 : 20 })] : o.text;
  return new TableCell({
    children: [new Paragraph({ children: kids, alignment: o.align === "right" ? AlignmentType.RIGHT : o.align === "center" ? AlignmentType.CENTER : undefined })],
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD } : o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
  });
}
/** A full-width table; the first row is the header when `head` is given. Widths are percentages. */
function table(rows: Cell[][], o: { head?: Cell[]; widths?: number[] } = {}) {
  const all = [...(o.head ? [o.head.map((c, i) => cell(c, true, o.widths?.[i]))] : []), ...rows.map((r) => r.map((c, i) => cell(c, false, o.widths?.[i])))];
  return new Table({ rows: all.map((cells, i) => new TableRow({ children: cells, tableHeader: !!o.head && i === 0, cantSplit: true })), width: { size: 100, type: WidthType.PERCENTAGE }, borders });
}
const mark = (s: "pass" | "fail" | "na" | undefined) => ({ text: MARK[s ?? "na"], bold: true, color: s === "pass" ? GOOD : s === "fail" ? BAD : MUTED, align: "center" as const });

/** The report as a .docx file. `mapPng` is the picture of the grid map (or null). */
export async function auditDocx(a: DocxAudit, c: DocxClient, previous: DocxAudit | null, by: ReportBy, mapPng: Uint8Array | null): Promise<Buffer> {
  const s = a.summary;
  if (!s) throw new Error("This audit has no results yet.");
  const BRAND = wordColour(by), h1 = h1In(BRAND);
  const OWNER = { team: by.agency || "Our team", client: "You (the owner)", both: "Together" };
  const pr = mergedProfile(a.profile, a.results);
  const listing = ok(a.results.listing);
  const rank = ok(a.results.rank);
  const grid = ok(a.results.grid);
  const site = ok(a.results.website);
  const mob = ok(a.results.speed_mobile);
  const desk = ok(a.results.speed_desktop);
  const ai = ok(a.results.ai);
  const gs = grid ? gridStats(grid) : null;
  const main = rank?.keywords[0] ?? null;
  const bench = main ? benchmark(main, null) : null;
  const mapsUrl = c.mapsUrl || listing?.mapsUrl || "";
  const name = pr.businessName || c.name;
  const status = new Map(s.checks.map((x) => [x.key, x]));
  const st = (k: string) => status.get(k)?.status;
  const failed = s.checks.filter((x) => x.status === "fail")
    .sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity] || gainIfFixed(s, y.key) - gainIfFixed(s, x.key));
  const passed = s.checks.filter((x) => x.status === "pass");
  const measured = s.checks.filter((x) => x.status !== "na").length;
  const done = new Date(a.finishedAt ?? a.createdAt);
  const prev = previous?.summary ? previous : null;
  let n = 0;
  const num = () => String(++n).padStart(2, "0");
  const out: (Paragraph | Table)[] = [];

  // ---------- cover ----------
  out.push(
    ...brandTop(by),
    p([t("LOCAL SEO AUDIT", { bold: true, color: BRAND, size: 18 })], { after: 60 }),
    new Paragraph({ heading: HeadingLevel.TITLE, children: [t(name)], spacing: { after: 80 } }),
    muted([pr.address || c.address, pr.primaryCategory].filter(Boolean).join(" · ")),
    muted(`${day(done)}${preparedBy(by)}`, 240),
    table([[
      { text: [t(`${s.score ?? "–"}`, { bold: true, size: 56, color: INK }), t(" / 100", { color: MUTED })] },
      { text: [t(s.score != null ? `Grade ${GRADE(s.score)}` : "Not scored", { bold: true, size: 32 })] },
      { text: [t(`${measured} of ${s.checks.length} checks measured`, { color: MUTED }), t(` · ${s.coverage}% coverage`, { color: MUTED })] },
    ]], { widths: [30, 30, 40] }),
    p(headline(name, s, failed), { before: 200, after: 200 }),
  );
  const aiReady = ai ? Math.round((ai.crawlers.filter((x) => x.canRead).length / ai.crawlers.length) * 100) : null;
  out.push(table([
    ["Rating", pr.rating != null ? `${pr.rating.toFixed(1)} ★` : "–", pr.rating != null ? "On Google Maps" : "Not read"],
    ["Reviews", fmt(pr.reviews), bench?.avgReviews != null ? `Others here: ${fmt(bench.avgReviews)} on average` : "On Google"],
    ["Rank at address", main ? posLabel(main.position) : "–", main ? `"${main.keyword}"` : "Not measured"],
    ["Map share", gs ? `${fmt(gs.solv, 1)}%` : "–", gs ? `Top 3 at ${gs.top3} of ${gs.measured} points` : "Not measured"],
    ["Mobile speed", mob?.performance != null ? String(mob.performance) : "–", mob?.performance != null ? band(mob.performance) : "Not measured"],
    ["AI ready", aiReady != null ? `${aiReady}%` : "–", ai ? `${ai.crawlers.filter((x) => x.canRead).length} of ${ai.crawlers.length} crawlers can read` : "Not measured"],
  ].map(([k, v, note]) => [k, { text: v, bold: true }, { text: note, color: MUTED }]), { head: ["Measure", "Value", "Note"], widths: [28, 20, 52] }));

  // ---------- at a glance ----------
  out.push(h1(num(), "At a glance", true), muted("How each part of the audit scored."));
  out.push(table(PILLARS.map((pl) => {
    const x = s.pillars.find((y) => y.pillar === pl.key);
    return [pl.label, { text: x?.score != null ? String(x.score) : "–", bold: true, align: "right" as const }, { text: `${x?.measured ?? 0} of ${x?.total ?? 0} checks measured · weight ${pl.weight}%`, color: MUTED }];
  }), { head: ["Area", "Score", "Measured"], widths: [30, 14, 56] }));
  out.push(h2("Working in your favour"));
  for (const x of passed.slice(0, 8)) out.push(bullet([t(x.label), t(` · ${x.evidence}`, { color: MUTED, size: 19 })]));
  if (!passed.length) out.push(muted("Nothing measured passed yet."));
  out.push(h2("Holding you back"));
  for (const x of failed.slice(0, 8)) out.push(bullet([t(x.label), t(` · ${x.evidence}`, { color: MUTED, size: 19 })]));
  if (!failed.length) out.push(muted("Nothing measured failed."));

  // ---------- fix first ----------
  out.push(h1(num(), "Fix these first", true));
  out.push(muted(failed.length ? `${failed.length} problems found, most important first. "+ points" is how much the score rises when that one item is fixed.` : "Every measured check passed."));
  for (const x of failed) {
    const d = checkDef(x.key)!;
    const g = gainIfFixed(s, x.key);
    out.push(
      p([t(`${checkCode(x.key)} · ${SEV[x.severity]} · ${pillarLabel(x.pillar)} · ${OWNER[d.owner]}`, { color: MUTED, size: 18 }), ...(g > 0 ? [t(`   +${g} ${g === 1 ? "point" : "points"}`, { bold: true, color: GOOD, size: 18 })] : [])], { before: 160, after: 40, keepNext: true }),
      p([t(x.label, { bold: true, size: 24 })], { after: 40, keepNext: true }),
      p([t("Found: ", { bold: true }), t(x.evidence)], { after: 40, keepNext: true }),
      p([t(d.why, { color: MUTED })], { after: 40, keepNext: true }),
      p([t("Fix: ", { bold: true, color: BRAND }), t(d.steps[0])], { after: 120 }),
    );
  }

  // ---------- compare ----------
  if (prev?.summary) {
    const ps = prev.summary;
    out.push(h1(num(), "What changed since the last audit"));
    out.push(muted(`${day(prev.finishedAt ?? prev.createdAt)} compared with ${day(done)}.`));
    out.push(table([
      ["Total score", fmt(ps.score), fmt(s.score), s.score != null && ps.score != null ? `${s.score - ps.score >= 0 ? "+" : ""}${s.score - ps.score}` : "–"],
      ...PILLARS.map((pl) => {
        const b = ps.pillars.find((x) => x.pillar === pl.key)?.score ?? null;
        const af = s.pillars.find((x) => x.pillar === pl.key)?.score ?? null;
        return [pl.label, fmt(b), fmt(af), b != null && af != null ? `${af - b >= 0 ? "+" : ""}${af - b}` : "–"];
      }),
    ], { head: ["", "Before", "Now", "Change"], widths: [40, 20, 20, 20] }));
  }

  // ---------- profile ----------
  const yn = (v: string) => (v === "yes" ? "Yes" : v === "no" ? "No" : v === "na" ? "Not used" : "Not checked");
  out.push(h1(num(), "Your Google Business Profile", true));
  out.push(muted(`Read from the ${pr.source === "dashboard" ? "owner's Business Profile dashboard" : "public Google Maps listing"} on ${day(pr.readOn)}${listing ? `, and from Google Maps when the audit ran (${time(a.results.listing!.at)})` : ""}.`));
  out.push(table(([
    ["Business name", pr.businessName || "Not read", undefined],
    ["Verified (claimed)", yn(pr.verified), st("verified")],
    ["Main category", pr.primaryCategory || "Not read", undefined],
    ["Other categories", listing?.categories.length ? listing.categories.slice(1).join(", ") || "None" : pr.additionalCategories != null ? String(pr.additionalCategories) : "Not read", st("categories")],
    ["Phone", pr.phone || "None", st("phone")],
    ["Website link", pr.websiteLink || "None", st("website_link")],
    ["Tracking on the link", status.get("utm")?.evidence ?? "–", st("utm")],
    ["Address", pr.address || "Not read", undefined],
    ["Opening hours", listing?.hoursPerWeek != null ? `${listing.hoursPerWeek} hours a week` : yn(pr.hoursSet), st("hours")],
    ["Photos", pr.photos != null ? String(pr.photos) : "Not read", st("photos")],
    ["Services listed", pr.services != null ? String(pr.services) : "Not read", st("services")],
    ["Posts, last 30 days", pr.postsLast30 != null ? String(pr.postsLast30) : "Not read", st("posts")],
    ["Booking link", yn(pr.bookingLink), st("booking")],
    ["Rating", pr.rating != null ? `${pr.rating.toFixed(1)} from ${fmt(pr.reviews)} reviews` : "Not read", st("rating")],
  ] as [string, string, "pass" | "fail" | "na" | undefined][]).map(([k, v, m]) => [m ? mark(m) : "", { text: k, color: MUTED }, v]), { widths: [6, 30, 64] }));
  const desc = pr.description.trim();
  out.push(h2("Description"));
  if (desc) {
    out.push(p(desc), muted(`${desc.length} of 750 characters · ${desc.split(/\s+/).length} words${status.get("description_keyword") ? ` · ${status.get("description_keyword")!.evidence}` : ""}`));
  } else out.push(muted("No description. Google allows 750 characters: what you do, where, for whom, and why you."));
  out.push(h2("Opening hours"));
  if (listing?.hours.length) out.push(table(listing.hours.map((h) => [{ text: h.day, color: MUTED }, h.text || "–"]), { widths: [30, 70] }));
  else out.push(muted(pr.hoursSet === "yes" ? "Set on the profile (day-by-day hours not read)." : pr.hoursSet === "no" ? "No opening hours on the profile." : "Not read."));
  if (listing && (listing.highlights.length || listing.attributes.length)) {
    out.push(h2("Highlights and attributes shown on Google"));
    if (listing.highlights.length) out.push(p([t("Highlights: ", { bold: true }), t(listing.highlights.join(", "))]));
    const on = listing.attributes.filter((x) => x.on).map((x) => x.label);
    const off = listing.attributes.filter((x) => !x.on).map((x) => x.label);
    if (on.length) out.push(p([t("Shown: ", { bold: true, color: GOOD }), t(on.join(", "))]));
    if (off.length) out.push(p([t("Set to no: ", { bold: true, color: BAD }), t(off.join(", "))]));
    out.push(muted("Attributes answer customers' questions before they call. Set every one that is true under Edit profile, More."));
  }
  const link = pr.websiteLink || a.website;
  if (link && !/[?&]utm_source=/i.test(link)) {
    out.push(h2("Website link with tracking, ready to paste in the profile"));
    out.push(p([t(`${link}${link.includes("?") ? "&" : "?"}utm_source=google&utm_medium=organic&utm_campaign=gbp`, { font: "Consolas", size: 18, color: BRAND })]));
    out.push(muted("Visits from Google Maps then show up separately in Google Analytics."));
  }

  // ---------- reviews ----------
  if (pr.hasProfile === "yes") {
    const stars = pr.stars.every((x) => x != null) ? (pr.stars as number[]) : null;
    const total = stars ? stars.reduce((x, y) => x + y, 0) : 0;
    const i = pr.reviewInsights;
    out.push(h1(num(), "Reviews"));
    out.push(p([t(pr.rating != null ? pr.rating.toFixed(1) : "–", { bold: true, size: 44 }), t(`  ${pr.reviews != null ? `${fmt(pr.reviews)} reviews` : "Number of reviews not read"}`, { color: MUTED })]));
    if (bench?.avgReviews != null && pr.reviews != null) {
      out.push(p([t(`The other ${bench.count} businesses in your map results average ${fmt(bench.avgReviews)} reviews${bench.avgRating != null ? ` and ${bench.avgRating.toFixed(1)} stars` : ""}. `),
        pr.reviews < bench.avgReviews ? t(`You are ${fmt(bench.avgReviews - pr.reviews)} behind.`, { bold: true, color: BAD }) : t(`You are ${fmt(pr.reviews - bench.avgReviews)} ahead.`, { bold: true, color: GOOD })]));
    }
    if (stars) {
      out.push(h2("Star breakdown"));
      out.push(table(stars.map((cnt, k) => [`${5 - k} ★`, { text: fmt(cnt), align: "right" as const }, { text: `${total ? Math.round((cnt / total) * 100) : 0}%`, align: "right" as const }]), { head: ["Stars", "Reviews", "Share"], widths: [30, 35, 35] }));
      const steps = ratingSteps(pr.stars, 3);
      if (steps.length) {
        out.push(h2("Five-star reviews needed (in a row)"));
        out.push(table(steps.map((x) => [x.target.toFixed(1), `after ${fmt(x.needed)} more`]), { head: ["Rating", "Five-star reviews"], widths: [30, 70] }));
        out.push(muted(`From the exact average today (${steps[0].current.toFixed(2)}).`));
      }
    } else out.push(muted("Star counts not read. The browser extension reads them from the listing."));
    if (i) {
      out.push(h2("Review activity"));
      out.push(muted(`${i.complete ? `All ${i.total}` : `${i.read} of ${i.total}`} public reviews read on ${day(i.readAt)}. Times are Google's own labels.`));
      out.push(table([
        ["Owner replied", `${i.read ? Math.round((i.replied / i.read) * 100) : 0}% (${i.replied} of ${i.read})`],
        ["Newest review", i.newestAgo || "–"],
        ["New reviews, last 30 days", i.last30 != null ? String(i.last30) : "–"],
        ["New reviews, last 90 days", i.last90 != null ? String(i.last90) : "–"],
      ].map(([k, v]) => [{ text: k, color: MUTED }, v]), { widths: [45, 55] }));
      if (i.toAnswer.length) {
        out.push(h2(`1–2 star reviews still waiting for a reply (${i.negativeUnreplied})`));
        for (const r of i.toAnswer) out.push(p([t(`${r.author || "Google user"} · ${"★".repeat(r.stars)} · ${r.ago}`, { bold: true }), t(r.text ? ` · ${r.text}` : " · Rating only, no text.", { color: MUTED })]));
      }
    }
  }

  // ---------- market ----------
  out.push(h1(num(), "You and the businesses Google shows next to you", true));
  if (main && bench) {
    out.push(muted(`Google Maps results for "${main.keyword}", searched from your address on ${time(a.results.rank!.at)}.`));
    const you = {
      reviews: pr.reviews ?? bench.you?.reviews ?? null,
      rating: pr.rating ?? bench.you?.rating ?? null,
      categories: listing?.categories.length || (pr.additionalCategories != null ? pr.additionalCategories + 1 : bench.you?.categories ?? null),
      hours: listing?.hoursPerWeek ?? bench.you?.hoursPerWeek ?? null,
    };
    const rows: [string, number | null, number | null, number | null, number][] = [
      ["Reviews", you.reviews, bench.avgReviews, bench.maxReviews, 0],
      ["Rating", you.rating, bench.avgRating, bench.leader?.rating ?? null, 1],
      ["Categories", you.categories, bench.avgCategories, bench.leader?.categories ?? null, 1],
      ["Hours open a week", you.hours, bench.avgHours, bench.leader?.hoursPerWeek ?? null, 0],
    ];
    out.push(table(rows.map(([k, y, avg, lead, dg]) => {
      const diff = y != null && avg ? Math.round(((y - avg) / avg) * 100) : null;
      return [k, { text: fmt(y, k === "Rating" ? 1 : 0), bold: true, align: "right" as const }, { text: fmt(avg, dg), align: "right" as const }, { text: fmt(lead, k === "Rating" ? 1 : 0), align: "right" as const },
        { text: diff == null ? "–" : `${diff > 0 ? "+" : ""}${diff}%`, bold: true, color: diff == null ? MUTED : diff >= 0 ? GOOD : BAD, align: "right" as const }];
    }), { head: ["Measure", "You", `Average of ${bench.count}`, "Most / #1", "You vs average"], widths: [30, 15, 20, 17, 18] }));
    if (bench.open247 != null) out.push(muted(`${bench.open247}% of them show "Open 24 hours". List only the hours you really answer calls: Google shows "Closed" to customers outside them.`));
    out.push(h2(`The top ${Math.min(10, main.results.length)} in Google Maps`));
    out.push(table(main.results.slice(0, 10).map((r, k) => [String(k + 1), { text: `${r.name}${r.you ? " (you)" : ""}`, bold: r.you, color: r.you ? BRAND : undefined }, { text: `${r.category}${r.categories > 1 ? ` + ${r.categories - 1}` : ""}`, color: MUTED },
      { text: r.rating != null ? `${r.rating.toFixed(1)} ★` : "No rating", align: "right" as const }, { text: fmt(r.reviews ?? 0), align: "right" as const }]), { head: ["#", "Business", "Category", "Rating", "Reviews"], widths: [6, 40, 28, 13, 13] }));
    if (main.position == null) out.push(p([t("You are not in the top 20 for this search at your own address.", { color: BAD })]));
    else if (main.position > 10) out.push(muted(`You are #${main.position} in this list.`));
  } else out.push(muted(a.results.rank && !a.results.rank.ok ? `Not measured this time: ${a.results.rank.error}` : "Not measured in this audit. Needs the client's search terms and the listing."));

  // ---------- rank at address ----------
  out.push(h1(num(), "Where you rank at your own address"));
  if (rank) {
    out.push(muted("A search from the business address itself, one per search term. If you are not here, Google does not yet connect you with that search."));
    out.push(table(rank.keywords.map((k) => [`"${k.keyword}"`, { text: posLabel(k.position), bold: true, color: k.position != null && k.position <= 3 ? GOOD : k.position == null ? BAD : undefined, align: "center" as const },
      { text: k.results.slice(0, 3).map((r, i) => `${i + 1}. ${r.name}${r.you ? " (you)" : ""}`).join("   "), color: MUTED }]), { head: ["Search term", "You", "The top 3"], widths: [24, 10, 66] }));
  } else out.push(muted("Not measured in this audit."));

  // ---------- grid ----------
  out.push(h1(num(), "How far your visibility reaches", true));
  if (grid && gs) {
    out.push(muted(`"${grid.keyword}" searched from ${grid.points.length} points, ${fmt(grid.spacingM / 1000, 1)} km apart, around your address (${time(a.results.grid!.at)}).`));
    if (mapPng) {
      out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new ImageRun({ type: "png", data: mapPng, transformation: { width: 440, height: 440 }, altText: { name: "Rank grid map", description: `Map of ${grid.points.length} search points coloured by rank`, title: "Rank grid" } })] }));
      out.push(muted("Green = top 3 · lime = 4–5 · yellow = 6–10 · orange = 11–15 · red = 16–20 · dark grey = not in the top 20 · light grey = not measured. Dashed ring = the business address. Map © OpenStreetMap contributors."));
    }
    out.push(table([
      ["Map share", `${fmt(gs.solv, 1)}%`, "0 = invisible, 100 = #1 everywhere"],
      ["Top 3", `${gs.top3} of ${gs.measured}`, "points"],
      ["Average rank", gs.arp != null ? fmt(gs.arp, 1) : "–", "where you show"],
      ["All points", fmt(gs.atrp, 1), "absent = 21"],
      ["Top 20", `${Math.round((gs.top20 / (gs.measured || 1)) * 100)}%`, `${gs.top20} of ${gs.measured} points`],
      ["Top-3 reach", gs.top3ReachKm != null ? `${gs.top3ReachKm} km` : "–", "from the address"],
    ].map(([k, v, note]) => [k, { text: v, bold: true }, { text: note, color: MUTED }]), { widths: [30, 25, 45] }));
    out.push(p(gs.top20 === 0
      ? `You do not show up in the top 20 anywhere on this map. Google needs more reasons to link ${name} with "${grid.keyword}": the right category, the words on the profile and website, citations and reviews.`
      : `You are in the top 3 at ${gs.top3} of ${gs.measured} points and in the top 20 at ${gs.top20}. ${gs.top3 === 0 ? "Customers near you see other businesses first." : gs.top3ReachKm != null && gs.top3ReachKm > 0 ? `You stay in the top 3 up to ${gs.top3ReachKm} km from your address.` : "Your top-3 spot holds only right at your address."}`, { before: 120 }));
  } else out.push(muted(a.results.grid && !a.results.grid.ok ? `Not measured this time: ${a.results.grid.error}` : "Not measured in this audit. Needs the client's main search term and the listing's location."));

  // ---------- website ----------
  out.push(h1(num(), "Your website", true));
  if (site) {
    out.push(muted(`${site.finalUrl || site.requestedUrl} · checked ${time(a.results.website!.at)}`));
    out.push(table(([
      ["Secure (https)", site.https ? "Yes" : "No", st("https")],
      ["Page title", site.title || "None", st("title_keyword")],
      ["City in the title", status.get("title_city")?.evidence ?? "–", st("title_city")],
      ["Main heading (H1)", site.h1.length ? site.h1.slice(0, 2).join(" · ") : "None", st("h1")],
      ["Meta description", site.metaDescription ? `${site.metaDescription.length} characters` : "None", st("meta_description")],
      ["Business data (schema)", site.localBusinessSchema ? "LocalBusiness found" : site.schemaTypes.length ? `Only ${site.schemaTypes.slice(0, 4).join(", ")}` : "None", st("local_schema")],
      ["Linked to Google Maps", site.schemaHasMapsLink ? "Yes" : "No", st("schema_maps_link")],
      ["Name, address, phone", ([["name", site.napName], ["phone", site.napPhone], ["postcode", site.napAddress]] as const).map(([k, v]) => `${k} ${v === null ? "not checked" : v ? "found" : "missing"}`).join(" · "), st("nap")],
      ["Social links", site.socials.length ? site.socials.join(", ") : "None", st("socials")],
      ["Sitemap", site.sitemapUrlCount === null ? "Not found" : `${site.sitemapUrlCount.toLocaleString("en-IN")} pages`, st("sitemap")],
    ] as [string, string, "pass" | "fail" | "na" | undefined][]).map(([k, v, m]) => [mark(m), { text: k, color: MUTED }, v]), { widths: [6, 30, 64] }));
    if (site.keywordPages.length && site.sitemapUrlCount !== null) {
      out.push(h2("A page for each search term (from the sitemap)"));
      out.push(table(site.keywordPages.map((k) => [mark(k.url ? "pass" : "fail"), k.keyword, { text: k.url ? new URL(k.url).pathname : "no page whose address has these words", color: MUTED }]), { widths: [6, 30, 64] }));
    }
  } else out.push(muted(a.results.website && !a.results.website.ok ? `Not checked this time: ${a.results.website.error}` : a.website ? "Not checked." : "No website was given."));
  out.push(h2("Ready-to-paste business details for search engines and AI"));
  out.push(muted("LocalBusiness structured data built from the profile and Google Maps (location and opening hours). Your developer adds it to the home page HTML."));
  for (const line of schemaFor(a, c, pr, listing, mapsUrl).split("\n")) {
    out.push(new Paragraph({ spacing: { after: 0 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: "0F172A" }, children: [t(line || " ", { font: "Consolas", size: 16, color: "E2E8F0" })] }));
  }

  // ---------- speed ----------
  out.push(h1(num(), "Website speed"));
  if (a.results.speed_mobile || a.results.speed_desktop) {
    if (mob || desk) out.push(muted("Google PageSpeed Insights lab test. Scores move a few points from run to run."));
    const col = (d: typeof mob, r: StepResult<unknown> | undefined) => (d ? null : r && !r.ok ? `Not measured: ${r.error}` : "Not measured");
    const rows: [string, (d: NonNullable<typeof mob>) => string][] = [
      ["Performance score", (d) => (d.performance != null ? `${d.performance} (${band(d.performance)})` : "–")],
      ["Main content shows (LCP, good ≤ 2.5 s)", (d) => ms(d.lcpMs)],
      ["First content (FCP, good ≤ 1.8 s)", (d) => ms(d.fcpMs)],
      ["Page blocked (TBT, good ≤ 200 ms)", (d) => ms(d.tbtMs)],
      ["Layout jumps (CLS, good ≤ 0.1)", (d) => (d.cls == null ? "–" : d.cls.toFixed(3))],
      ["SEO · Best practices", (d) => `${d.seo ?? "–"} · ${d.bestPractices ?? "–"}`],
    ];
    const mNote = col(mob, a.results.speed_mobile), dNote = col(desk, a.results.speed_desktop);
    if (!mob && !desk) out.push(muted(mNote === dNote ? mNote! : `Phone: ${mNote} Computer: ${dNote}`));
    else out.push(table(rows.map(([k, f], i) => [{ text: k, color: MUTED }, mob ? f(mob) : i === 0 ? (mNote ?? "–") : "", desk ? f(desk) : i === 0 ? (dNote ?? "–") : ""]), { head: ["", "Phone", "Computer"], widths: [40, 30, 30] }));
  } else out.push(muted(a.website ? "Not measured." : "No website was given."));

  // ---------- AI ----------
  out.push(h1(num(), "Can AI assistants find and read you?"));
  out.push(muted("ChatGPT, Perplexity, Claude and Copilot answer \"who is the best … near me\" from websites they can read and from business details they can trust."));
  if (ai) {
    out.push(table(ai.crawlers.map((x) => [mark(x.canRead ? "pass" : "fail"), x.name, { text: x.note, color: MUTED }]), { head: ["", `Crawlers: ${ai.crawlers.filter((x) => x.canRead).length} of ${ai.crawlers.length} can read the site`, "Result"], widths: [6, 50, 44] }));
    out.push(muted(`robots.txt ${ai.robotsTxtFound ? "found and read" : "not found, so nothing is blocked"}. Each crawler's name was used to load the home page (${time(a.results.ai!.at)}).`));
    out.push(muted("Copilot and ChatGPT search lean on Bing: claiming the free Bing Places listing with the same details helps them find you."));
  } else out.push(muted(a.results.ai && !a.results.ai.ok ? `Not measured: ${a.results.ai.error}` : a.website ? "Not measured." : "No website was given."));

  // ---------- action plan ----------
  out.push(h1(num(), "Your action plan", true));
  if (failed.length) {
    const week = failed.filter((x) => checkDef(x.key)?.when === "week");
    const month = failed.filter((x) => checkDef(x.key)?.when === "month");
    const afterWeek = scoreIfFixed(s, week.map((x) => x.key));
    const afterAll = scoreIfFixed(s, failed.map((x) => x.key));
    const due = (days: number) => shortDay(new Date(done.getTime() + days * 86_400_000));
    out.push(muted("What to do and who does it. The score after each stage is worked out from the same checks, not guessed."));
    out.push(table([[
      { text: [t("Today  ", { color: MUTED }), t(fmt(s.score), { bold: true, size: 28 }), t(s.score != null ? `  Grade ${GRADE(s.score)}` : "", { color: MUTED })] },
      { text: [t("After week 1  ", { color: MUTED }), t(fmt(afterWeek), { bold: true, size: 28 }), t(afterWeek != null ? `  Grade ${GRADE(afterWeek)}` : "", { color: MUTED })] },
      { text: [t("After month 1  ", { color: MUTED }), t(fmt(afterAll), { bold: true, size: 28 }), t(afterAll != null ? `  Grade ${GRADE(afterAll)}` : "", { color: MUTED })] },
    ]], { widths: [33, 33, 34] }));
    for (const [title, items, d] of [["This week", week, 7], ["This month", month, 30]] as const) {
      out.push(h2(`${title} · by ${due(d)}`));
      if (!items.length) { out.push(muted("Nothing for this stage.")); continue; }
      out.push(table(items.map((x) => {
        const g = gainIfFixed(s, x.key);
        return [{ text: checkCode(x.key), color: MUTED }, x.label, { text: OWNER[checkDef(x.key)!.owner], color: MUTED }, { text: g > 0 ? `+${g}` : "", bold: true, color: GOOD, align: "right" as const }];
      }), { head: ["Code", "What", "Who", "Points"], widths: [9, 55, 24, 12] }));
    }
    out.push(h2("Your next three moves"));
    [...failed].sort((x, y) => gainIfFixed(s, y.key) - gainIfFixed(s, x.key)).slice(0, 3)
      .forEach((x, i) => out.push(p([t(`${i + 1}. ${x.label}: `, { bold: true }), t(checkDef(x.key)!.steps[0])])));
  } else out.push(p("Every measured check passed. Keep reviews and posts coming, and run a follow-up audit next month."));

  // ---------- method ----------
  out.push(h1(num(), "How this audit works"));
  out.push(bullet(`Profile details: ${a.profile.source === "dashboard" ? "read by our team from the owner's Business Profile dashboard" : a.profile.source === "maps" ? "read from the public Google Maps listing" : "no profile found"} on ${day(a.profile.readOn)}${listing ? "; gaps filled from the listing as Google Maps showed it during the audit" : ""}.`));
  if (a.profile.reviewInsights) out.push(bullet(`Reviews: read from the public Google reviews by our browser extension (${a.profile.reviewInsights.complete ? "every review" : `${a.profile.reviewInsights.read} of ${a.profile.reviewInsights.total}`}).`));
  if (rank) out.push(bullet(`Ranks: Google Maps results for each search term, with the map centred on the address and about ${rank.span / 1000} km across. Results change with the searcher's place and over time; every audit uses the same settings so they compare.`));
  out.push(bullet("Website, sitemap and robots.txt: loaded by our server at the times shown. Speed: Google PageSpeed Insights."));
  out.push(bullet(`Scoring: critical checks count 3 points, important 2, minor 1. The total weighs ${PILLARS.map((x) => `${x.label} ${x.weight}%`).join(", ")}. A check without data is left out, never counted as zero. These weights are our own.`));
  for (const [k, v] of [
    ["Map share", "How much of the map you hold, 0–100. Each search point gives full marks for #1, about half for #10, almost nothing for #20 and zero outside the top 20."],
    ["Average rank", "Your average position at the points where you show up. \"All points\" counts every absence as 21."],
    ["Top-3 reach", "How far from your address you are still in the top 3, where most customers choose."],
    ["Coverage", "The share of checks that could be measured. Not measured is shown as –, never as a fail."],
  ]) out.push(p([t(`${k}: `, { bold: true }), t(v, { color: MUTED })], { after: 60 }));

  // ---------- every check ----------
  out.push(h1(num(), "Every check", true));
  out.push(muted(`${measured} of ${s.checks.length} measured. The result of each check and what it was based on.`));
  for (const pl of PILLARS) {
    const mine = s.checks.filter((x) => x.pillar === pl.key);
    const ps = s.pillars.find((x) => x.pillar === pl.key);
    out.push(h2(`${pl.label} · ${ps?.score ?? "–"} · ${ps?.measured ?? 0}/${ps?.total ?? 0} measured`));
    out.push(table(mine.map((x: CheckOutcome) => [mark(x.status), { text: checkCode(x.key), color: MUTED }, x.label, { text: x.evidence, color: MUTED }]), { widths: [6, 8, 42, 44] }));
  }

  const doc = new Document({
    creator: by.name,
    title: `Local SEO audit · ${name}`,
    description: `Google Business Profile audit of ${name}`,
    styles: {
      default: { document: { run: { font: FONT, size: 21, color: INK } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", run: { size: 52, bold: true, color: INK, font: FONT } },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, color: INK, font: FONT } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 24, bold: true, color: INK, font: FONT } },
      ],
    },
    numbering: { config: [{ reference: "dots", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: {
        default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(`Local SEO audit · ${name} · page `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT], color: MUTED, size: 16 }), t(" of ", { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.TOTAL_PAGES], color: MUTED, size: 16 })] })] }),
      },
      children: [...out, ...brandEnd(by, "audit")],
    }],
  });
  return Packer.toBuffer(doc);
}

