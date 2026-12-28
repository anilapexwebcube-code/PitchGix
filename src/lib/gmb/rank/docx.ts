import "server-only";
// The rankings report as a Word file (.docx): the same sections as the page and the PDF, as editable text and tables.
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { brandEnd, brandTop, wordColour } from "@/lib/report-brand/docx";
import { preparedBy } from "@/lib/report-brand/rules";
import { AGAINST, change, type Sum } from "./overview-rules";
import { GROUPS, shown, type Move } from "./rules";
import type { RankReport } from "./report";

const INK = "0F172A", MUTED = "64748B", LINE = "CBD5E1", HEAD = "EEF2F9", GOOD = "047857", BAD = "B91C1C", FONT = "Calibri";
const t = (text: string, o: { bold?: boolean; color?: string; size?: number } = {}) => new TextRun({ text, bold: o.bold, color: o.color, size: o.size, font: FONT });
const p = (kids: string | ParagraphChild[], after = 120) => new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, spacing: { after } });
const muted = (text: string) => p([t(text, { color: MUTED, size: 19 })]);
const h1 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 320, after: 100 }, children: [t(text)] });
const border = { style: BorderStyle.SINGLE, size: 4, color: LINE }, borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
type Cell = string | { text: string; bold?: boolean; color?: string };
function table(head: string[], rows: Cell[][], widths: number[]) {
  const cell = (c: Cell, i: number, header: boolean) => {
    const o = typeof c === "string" ? { text: c } : c;
    return new TableCell({
      children: [new Paragraph({ children: [t(o.text, { bold: header || o.bold, color: header ? MUTED : o.color, size: header ? 18 : 20 })] })], margins: { top: 60, bottom: 60, left: 100, right: 100 },
      shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD } : undefined, width: { size: widths[i], type: WidthType.PERCENTAGE },
    });
  };
  return new Table({ rows: [head, ...rows].map((r, n) => new TableRow({ children: r.map((c, i) => cell(c, i, n === 0)), tableHeader: n === 0, cantSplit: true })), width: { size: 100, type: WidthType.PERCENTAGE }, borders });
}
const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const day = (d: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const path = (u: string) => { try { const x = new URL(u); return decodeURI(x.pathname + x.search) || "/"; } catch { return u; } };
const moveCell = (m: Move): Cell => (!m ? { text: "–", color: MUTED } : !m.by ? { text: "0", color: MUTED } : { text: `${Math.abs(m.by)} ${m.by > 0 ? "up" : "down"}`, bold: true, color: m.by > 0 ? GOOD : BAD });
const pctCell = (now: number, was: number | undefined): Cell => { const c = was == null ? null : change(now, was); return c == null ? { text: "–", color: MUTED } : { text: `${c > 0 ? "+" : ""}${c}%`, bold: true, color: c > 0 ? GOOD : c < 0 ? BAD : MUTED }; };

export async function rankDocx(r: RankReport): Promise<Buffer> {
  const { view: v, over: o } = r, out: (Paragraph | Table)[] = [
    ...brandTop(r.by),
    p([t("Google rankings", { color: wordColour(r.by), bold: true, size: 22 })], 60),
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 80 }, children: [t(r.title, { bold: true, size: 44, color: INK })] }),
    muted(`${r.site} · ${r.where} · ${day(r.from)} to ${day(r.to)}`), muted(`${r.date}${preparedBy(r.by)}`),
  ];
  if (o) {
    const x = o.periods, s = x.now.sum!, row = (label: string, f: (s: Sum) => number, text: (s: Sum) => string): Cell[] => [label, { text: text(s), bold: true }, ...AGAINST.map(([k]) => pctCell(f(s), x[k].sum ? f(x[k].sum!) : undefined))];
    const place = (k: (typeof AGAINST)[number][0]): Cell => { const b = x[k].sum?.position; if (b == null || s.position == null) return { text: "–", color: MUTED }; const d = Math.round((b - s.position) * 10) / 10; return { text: d ? `${Math.abs(d)} ${d > 0 ? "higher" : "lower"}` : "same", bold: !!d, color: d > 0 ? GOOD : d < 0 ? BAD : MUTED }; };
    out.push(h1("The website in Google search"), table(["", "This period", ...AGAINST.map(([, l]) => `Against ${l.toLowerCase()}`)], [
      row("Clicks", (a) => a.clicks, (a) => num(a.clicks)), row("Views", (a) => a.impressions, (a) => num(a.impressions)), row("Clicks for every 100 views", (a) => a.ctr, (a) => (a.ctr * 100).toFixed(1)),
      ["Average position", { text: shown(s.position), bold: true }, ...AGAINST.map(([k]) => place(k))],
    ], [28, 18, 18, 18, 18]));
  }
  out.push(h1("Keywords we follow"), muted(`${num(v.rows.length)} keywords. Average position ${shown(v.average)}${v.averageBefore == null ? "" : `, ${shown(v.averageBefore)} a week before`}. In 7 days ${v.moved.up} moved up, ${v.moved.down} moved down and ${v.moved.same} stayed.`));
  const last = v.bands.at(-1);
  if (last) out.push(table([...GROUPS.map((g) => g.label), "No position"], [[...last.counts.map(String), String(last.none)]], [14, 14, 14, 15, 15, 14, 14]), p("", 60));
  const rows = v.rows.toSorted((a, b) => (a.position ?? 999) - (b.position ?? 999)).slice(0, 200), maps = v.rows.some((x) => x.map);
  if (rows.length) out.push(table(["Keyword", "Position", "7 days", "30 days", ...(maps ? ["Map rank"] : []), "Page"], rows.map((x) => [
    { text: x.keyword, bold: true }, shown(x.position), moveCell(x.d7), moveCell(x.d30), ...(maps ? [x.map?.avg == null ? "–" : `${x.map.avg.toFixed(1)}, top 3 on ${x.map.top3}%`] : []), x.page ? path(x.page) : "–",
  ]), maps ? [30, 11, 11, 11, 16, 21] : [34, 12, 13, 13, 28]));
  if (v.rows.length > rows.length) out.push(muted(`The best ${rows.length} of ${v.rows.length} keywords.`));
  if (o) {
    const mover = (title: string, list: { key: string; now: number; before: number }[], up: boolean) => list.length ? [h1(title), table(["Search", "Clicks now", "Before", "Change"], list.map((m) => [{ text: m.key, bold: true }, num(m.now), m.before ? num(m.before) : "new", { text: `${up ? "+" : "−"}${num(Math.abs(m.now - m.before))}`, bold: true, color: up ? GOOD : BAD }]), [52, 16, 16, 16])] : [];
    out.push(...mover("Searches that gained clicks", o.movers.searches.clicks.up, true), ...mover("Searches that lost clicks", o.movers.searches.clicks.down, false));
    if (o.pages.length) out.push(h1("Pages people found"), table(["Page", "Clicks", "Views", "Position", "Top search"], o.pages.slice(0, 15).map((x) => [{ text: path(x.key), bold: true }, num(x.clicks), num(x.impressions), shown(x.position), x.top || "–"]), [40, 12, 14, 12, 22]));
  }
  if (r.notes.length || r.updates.length) out.push(h1("What happened in this time"), table(["Day", "What"], [
    ...r.notes.map((n) => [n.day, day(n.day), n.text]), ...r.updates.map((u) => [u.from, `${day(u.from)} to ${u.to ? day(u.to) : "now"}`, `Google: ${u.name}`]),
  ].sort((a, b) => b[0].localeCompare(a[0])).map(([, d, text]) => [d, text]), [30, 70]));
  if (r.alerts.length) out.push(h1("Changes that held"), table(["Day", "Keyword", "What happened"], r.alerts.map((a) => [day(a.day), { text: a.keyword, bold: true }, { text: a.text, color: a.up ? GOOD : a.up === false ? BAD : undefined }]), [20, 32, 48]));
  out.push(p("", 60), muted("Positions, clicks and views are Google's own numbers from Search Console. A position is the average for the day. Google publishes them two to three days late."));

  const doc = new Document({
    creator: r.by.name, title: `Google rankings: ${r.title}`,
    styles: { default: {
      document: { run: { font: FONT, size: 22, color: INK } }, heading1: { run: { font: FONT, size: 28, bold: true, color: INK } },
    } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(`Google rankings · ${r.title} · `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], color: MUTED, size: 16, font: FONT })] })] }) },
      children: [...out, ...brandEnd(r.by, "rank")],
    }],
  });
  return Packer.toBuffer(doc);
}
