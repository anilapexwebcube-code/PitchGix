import "server-only";
// The deep audit as a Word file (.docx): the same sections as the report, as editable text and
// tables, with each keyword's rank map as a picture. Built with the `docx` package.
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { brandEnd, brandTop, wordColour } from "@/lib/report-brand/docx";
import { preparedBy } from "@/lib/report-brand/rules";
import type { ReportBy } from "@/lib/report-brand/rules";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { pillarLabel } from "@/lib/gmb/checks";
import type { Severity } from "@/lib/gmb/types";
import type { FieldBiz, PlanItem } from "./analysis";
import { reportOf, type LoadedDeep } from "./run";
import { GOALS } from "./types";

const TZ = "Asia/Kolkata";
const INK = "0F172A", MUTED = "64748B", LINE = "CBD5E1", HEAD = "EEF2F9", GOOD = "047857", BAD = "B91C1C", WARN = "B45309";
const FONT = "Calibri";
const SEV: Record<Severity, string> = { critical: "Critical", warning: "Important", minor: "Minor" };
const SEV_COLOR: Record<Severity, string> = { critical: BAD, warning: WARN, minor: MUTED };

const n0 = (v: number | null | undefined) => (v == null ? "–" : v.toLocaleString("en-IN"));
const avgText = (v: number | null) => (v == null ? "–" : v >= 20.5 ? "20+" : v.toFixed(1));
const t = (text: string, o: { bold?: boolean; color?: string; size?: number; italics?: boolean } = {}) =>
  new TextRun({ text, bold: o.bold, color: o.color, size: o.size, italics: o.italics, font: FONT });
const p = (kids: string | ParagraphChild[], after = 120) => new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, spacing: { after } });
const muted = (text: string) => p([t(text, { color: MUTED, size: 19 })]);
const h1In = (color: string) => (n: number, text: string) =>
  new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 320, after: 100 }, children: [t(`${String(n).padStart(2, "0")}  `, { color }), t(text)] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 200, after: 80 }, children: [t(text)] });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
type Cell = string | { text: string; bold?: boolean; color?: string; fill?: string };
function cell(c: Cell, header: boolean, width?: number) {
  const o = typeof c === "string" ? { text: c } : c;
  return new TableCell({
    children: [new Paragraph({ children: [t(o.text, { bold: header || o.bold, color: header ? MUTED : o.color, size: header ? 18 : 20 })] })],
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD } : o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
  });
}
function table(head: Cell[], rows: Cell[][], widths?: number[]) {
  const all = [head.map((c, i) => cell(c, true, widths?.[i])), ...rows.map((r) => r.map((c, i) => cell(c, false, widths?.[i])))];
  return new Table({ rows: all.map((cells, i) => new TableRow({ children: cells, tableHeader: i === 0, cantSplit: true })), width: { size: 100, type: WidthType.PERCENTAGE }, borders });
}
const space = () => p("", 80);

function planList(items: PlanItem[]) {
  if (!items.length) return [muted("Nothing here.")];
  return items.flatMap((i) => [
    p([t(`${SEV[i.severity]}  `, { bold: true, color: SEV_COLOR[i.severity], size: 18 }), t(i.title, { bold: true }), ...(i.points ? [t(`   +${i.points} pts`, { color: GOOD, bold: true, size: 18 })] : [])], 40),
    p([t("Found: ", { color: MUTED, size: 19 }), t(i.found, { size: 19 })], 40),
    p([t("Fix: ", { color: MUTED, size: 19 }), t(i.fix, { size: 19 })], 160),
  ]);
}

/** `maps`: a picture of each keyword's rank map, in keyword order (null where it could not be taken). */
export async function deepDocx(l: LoadedDeep, by: ReportBy, maps: (Uint8Array | null)[]): Promise<Buffer> {
  const r = reportOf(l);
  if (!r || !l.scan) throw new Error("The rank grid of this audit is missing.");
  const BRAND = wordColour(by), h1 = h1In(BRAND);
  const config = l.scan.config;
  const title = l.deep.name || l.client.name;
  const date = (l.deep.finishedAt ?? l.deep.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
  const goal = GOALS.find((g) => g.key === l.deep.goal)?.label;
  const checks = l.audit?.summary?.checks ?? [];
  const picked = r.field.filter((b) => b.picked);
  const out: (Paragraph | Table)[] = [];
  let n = 0;

  // cover
  out.push(
    ...brandTop(by),
    p([t("Deep GBP audit", { color: BRAND, bold: true, size: 22 })], 60),
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 80 }, children: [t(title, { bold: true, size: 44, color: INK })] }),
    muted([l.client.address, gridLabel(config), goal && `Goal: ${goal}`].filter(Boolean).join(" · ")),
    muted(`${date}${preparedBy(by)}`),
  );

  // 01 score
  out.push(h1(++n, "Score and grade"),
    p([t(`${r.score ?? "–"}`, { bold: true, size: 56, color: BRAND }), t(" / 100   ", { color: MUTED }), t(`Grade ${r.grade}`, { bold: true, size: 32 })], 80),
    muted(`${r.coverage}% of checks measured.${r.plan.projected != null ? ` About ${r.plan.projected} once the failed checks are fixed.` : ""} What could not be measured is left out, never counted as zero.`),
    table(["Pillar", "Score"], r.pillars.map((x) => [x.label, { text: x.score == null ? "N/A" : String(x.score), bold: true, color: x.score == null ? MUTED : x.score >= 75 ? GOOD : x.score >= 50 ? WARN : BAD }]), [70, 30]),
    space(),
    table(["Rating", "Reviews", "Top-3 searches", "Average map rank"], [[
      r.you.rating == null ? "–" : `★ ${r.you.rating}`, n0(r.you.reviews), `${r.you.sharePct}%`, avgText(r.you.avg),
    ]]));

  // 02 problems
  out.push(h1(++n, "What holds it back"), muted("The biggest problems first."));
  if (r.findings.length) for (const f of r.findings) out.push(
    p([t(`${SEV[f.severity]}  `, { bold: true, color: SEV_COLOR[f.severity], size: 18 }), t(f.title, { bold: true })], 40),
    p([t(f.detail, { size: 19 })], 40), p([t("Fix: ", { color: MUTED, size: 19 }), t(f.fix, { size: 19 })], 160));
  else out.push(muted("No big problem found in what was measured."));

  // 03 maps
  out.push(h1(++n, "Google Maps rank, keyword by keyword"), muted(`Each pin is a real Google Maps search from that spot: ${n0(r.searches.measured)} of ${n0(r.searches.total)} searches measured.`));
  r.keywords.forEach((k, i) => {
    out.push(h2(`“${k.keyword}”`),
      p([t(`Top 3 at ${k.stats.top3Pct}% · shown at ${k.stats.visiblePct}% of points · average rank ${avgText(k.stats.avg)}`, { size: 19 }),
        ...(k.leader && !k.leader.you ? [t(` · leader: ${k.leader.name}`, { size: 19, color: MUTED })] : [])], 80));
    const png = maps[i];
    if (png) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new ImageRun({ type: "png", data: png, transformation: { width: 600, height: 352 } })] }));
  });

  // 04 where you can win
  out.push(h1(++n, "Where you can win"), muted("Held: you are in the top 3. Soft: a business in the top 3 there has fewer reviews than you, so a push can overtake it. Hard: the top 3 are all stronger on reviews."),
    table(["Keyword", "Held", "Soft", "Hard"], r.keywords.map((k) => [k.keyword, ...(["hold", "soft", "hard"] as const).map((s) => String(k.soft.filter((x) => x === s).length))]), [55, 15, 15, 15]));

  // 05 share
  const row = (b: FieldBiz): Cell[] => [
    { text: `${b.name}${b.you ? " (you)" : b.target ? " (the one to beat)" : ""}`, bold: b.you || b.target, fill: b.you ? "EEF5FF" : undefined },
    `${b.sharePct}%`, avgText(b.avg), b.rating == null ? "–" : `★ ${b.rating}`, n0(b.reviews),
  ];
  out.push(h1(++n, "Share of the map pack"), muted("How often each business was in the top 3, over every point and keyword."),
    table(["Business", "Top 3", "Avg rank", "Rating", "Reviews"], r.field.slice(0, 12).map(row), [44, 12, 14, 14, 16]));

  // 06 head-to-head
  if (picked.length) {
    const cols = [{ name: `${l.client.name} (you)`, details: null as null | NonNullable<(typeof l.deep.rivals)[number]["details"]>, site: null as null | NonNullable<(typeof l.deep.rivals)[number]["site"]>, rating: r.you.rating, reviews: r.you.reviews, category: config.business.category },
      ...l.deep.rivals.map((x) => ({ name: x.name + (x.target ? " ★" : ""), details: x.details, site: x.site, rating: x.rating, reviews: x.reviews, category: x.category }))];
    const yes = (v: boolean | null | undefined) => (v == null ? "–" : v ? "Yes" : "No");
    out.push(h1(++n, "Head-to-head"), muted("Your listing and website next to the competitors you picked."),
      table(["", ...cols.map((c) => c.name)], [
        ["Rating and reviews", ...cols.map((c) => `${c.rating == null ? "–" : `★ ${c.rating}`} (${n0(c.reviews)})`)],
        ["Main category", ...cols.map((c) => c.category || "–")],
        ["Hours open a week", ...cols.map((c) => n0(c.details?.hoursPerWeek))],
        ["Description (characters)", ...cols.map((c) => n0(c.details?.description))],
        ["Website on HTTPS", ...cols.map((c) => yes(c.site?.https))],
        ["LocalBusiness structured data", ...cols.map((c) => yes(c.site?.localBusinessSchema))],
      ]));
  }

  // 07 market
  out.push(h1(++n, "Reviews and categories against the market"), muted("The market is every business that won a top-3 spot on the grid."),
    table(["", "You", "Market median", "Leader"], [
      ["Reviews", n0(r.you.reviews), n0(r.market.medianReviews), n0(r.market.leader?.reviews)],
      ["Rating", r.you.rating == null ? "–" : String(r.you.rating), r.market.medianRating == null ? "–" : String(r.market.medianRating), r.market.leader?.rating == null ? "–" : String(r.market.leader.rating)],
    ]), space(),
    table(["Category the top 3 use", "Share of wins", "Yours"], r.categories.slice(0, 8).map((c) => [c.name, `${c.sharePct}%`, { text: c.yours ? "Yes" : "No", color: c.yours ? GOOD : MUTED }]), [60, 20, 20]));

  // 08 plan
  out.push(h1(++n, "The fix plan"), muted("Ordered by the goal of this audit. Points show how much the score rises when that check passes."),
    h2(`This week (${r.plan.week.length})`), ...planList(r.plan.week), h2(`This month (${r.plan.month.length})`), ...planList(r.plan.month));

  // 09 evidence
  if (checks.length) {
    out.push(h1(++n, "Every check, with what was found"),
      table(["Check", "Area", "Result", "Found"], checks.map((c) => [
        c.label, pillarLabel(c.pillar),
        { text: c.status === "pass" ? "Pass" : c.status === "fail" ? "Fail" : "N/A", bold: true, color: c.status === "pass" ? GOOD : c.status === "fail" ? BAD : MUTED },
        c.evidence || "–",
      ]), [34, 14, 10, 42]));
  }
  out.push(space(), muted("Not measured here: backlinks, search volumes and listings on other directories. They need paid data, so they are left out rather than guessed."));
  if (l.deep.notes) out.push(h2("Notes"), p(l.deep.notes));

  const doc = new Document({
    creator: by.name, title: `Deep GBP audit · ${title}`,
    styles: { default: { document: { run: { font: FONT, size: 21, color: INK } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(`Deep GBP audit · ${title} · page `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT], color: MUTED, size: 16, font: FONT })] })] }) },
      children: [...out, ...brandEnd(by, "deep")],
    }],
  });
  return Packer.toBuffer(doc);
}
