// A campaign report for the client, as PDF and Word: read from the saved lines of the CSV report, so all three say the same.
import "server-only";
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { sign, verify } from "@/lib/crypto";
import { brandTop, wordColour } from "@/lib/report-brand/docx";
import { preparedBy, type ReportBy } from "@/lib/report-brand/rules";
import { isUuid } from "@/lib/scope";

/** Links written out in a PDF or Word file; the CSV has them all. */
const MOST = 1_000;
export type ReportLink = { type: string; status: string; date: string; url: string; target: string; anchor: string };
export type LinkReport = ReturnType<typeof reportView>;

export function reportView(name: string, rows: string[][], createdAt: Date) {
  const [head = [], ...lines] = rows, at = (row: string[] | undefined, column: string) => row?.[head.indexOf(column)] ?? "";
  const links: ReportLink[] = lines.map((r) => ({ type: at(r, "Link type"), status: at(r, "Status"), date: at(r, "Date"), url: at(r, "URL"), target: at(r, "Links to"), anchor: at(r, "Anchor text") }));
  const count = (s: string) => links.filter((l) => l.status === s).length;
  const types = [...new Set(links.map((l) => l.type))].map((type) => ({ type, live: links.filter((l) => l.type === type && l.status === "Live").length, all: links.filter((l) => l.type === type).length }));
  return {
    name, title: at(lines[0], "Business") || at(lines[0], "Campaign") || name, campaign: at(lines[0], "Campaign"), total: links.length, live: count("Live"), planned: count("Planned"), lost: count("Lost"), types,
    // live links first: they are what the client paid for
    links: links.toSorted((a, b) => Number(b.status === "Live") - Number(a.status === "Live") || b.date.localeCompare(a.date)).slice(0, MOST), more: Math.max(0, links.length - MOST),
    date: createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
  };
}
export const showLinkDay = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : d);

export async function reportById(id: string) {
  const r = t.linkReports, c = t.linkCampaigns;
  const [x] = isUuid(id) ? await db.select({ name: r.name, rows: r.rows, createdAt: r.createdAt, ownerId: c.ownerId }).from(r).innerJoin(c, eq(c.id, r.campaignId)).where(eq(r.id, id)) : [];
  return x ?? null;
}

// the short-lived signed address headless Chrome opens to make the PDF
const PURPOSE = "links-pdf";
export function linksPrintLink(origin: string, id: string): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${origin}/r/links-print/${id}?exp=${exp}&sig=${sign(`${id}.${exp}`, PURPOSE)}`;
}
export const linksPrintValid = (id: string, exp: string, sig: string) =>
  isUuid(id) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${id}.${exp}`, PURPOSE, sig);

const INK = "0F172A", MUTED = "64748B", LINE = "CBD5E1", FONT = "Calibri";
const web = (u: string) => /^https?:\/\//i.test(u);
export async function linksDocx(v: LinkReport, by: ReportBy): Promise<Buffer> {
  const text = (s: string, o: { bold?: boolean; color?: string; size?: number } = {}) => new TextRun({ text: s, font: FONT, size: 20, color: INK, ...o });
  const p = (kids: ParagraphChild[], after = 120) => new Paragraph({ spacing: { after }, children: kids });
  const h1 = (s: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 320, after: 100 }, children: [text(s, { bold: true, size: 28, color: wordColour(by) })] });
  const border = { style: BorderStyle.SINGLE, size: 4, color: LINE }, borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
  const cell = (kids: ParagraphChild[][], w: number, head = false) => new TableCell({
    children: kids.map((k) => new Paragraph({ children: k })), margins: { top: 60, bottom: 60, left: 100, right: 100 }, width: { size: w, type: WidthType.PERCENTAGE },
    shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: "EEF2F9" } : undefined,
  });
  const table = (head: string[], rows: ParagraphChild[][][][], w: number[]) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders,
    rows: [new TableRow({ tableHeader: true, children: head.map((x, i) => cell([[text(x, { bold: true, color: MUTED, size: 18 })]], w[i], true)) }), ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, w[i])) }))],
  });
  const link = (u: string) => (web(u) ? new ExternalHyperlink({ link: u, children: [text(u, { color: wordColour(by), size: 18 })] }) : text(u || "–", { color: MUTED, size: 18 }));
  const doc = new Document({
    creator: by.name, title: `Link building report: ${v.title}`,
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [text(`Link building report · ${v.title} · page `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: MUTED })] })] }) },
      children: [
        ...brandTop(by),
        p([text("Link building report", { bold: true, size: 22, color: wordColour(by) })], 60),
        new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 80 }, children: [text(v.title, { bold: true, size: 44 })] }),
        p([text(`${v.campaign ? `${v.campaign} · ` : ""}${v.date}${preparedBy(by)}`, { color: MUTED })]),
        h1("Summary"),
        table(["Links", "Live", "Planned", "Lost"], [[v.total, v.live, v.planned, v.lost].map((n) => [[text(n.toLocaleString("en-IN"), { bold: true, size: 26 })]])], [25, 25, 25, 25]),
        p([], 60),
        table(["Type", "Live", "All"], v.types.map((x) => [[[text(x.type, { bold: true })]], [[text(String(x.live))]], [[text(String(x.all))]]]), [60, 20, 20]),
        h1("The links"),
        table(["Type", "Status", "Published page", "Links to"], v.links.map((l) => [
          [[text(l.type, { bold: true, size: 18 })]], [[text(l.status, { size: 18, color: l.status === "Live" ? "047857" : l.status === "Lost" ? "B91C1C" : MUTED })], [text(showLinkDay(l.date), { size: 16, color: MUTED })]],
          [[l.url ? link(l.url) : text("Not published yet", { color: MUTED, size: 18 })]], [[link(l.target)], ...(l.anchor ? [[text(l.anchor, { size: 18 })]] : [])],
        ]), [16, 14, 36, 34]),
        ...(v.more ? [p([text(`The first ${MOST.toLocaleString("en-IN")} links are written out here. The CSV file has the other ${v.more.toLocaleString("en-IN")} too.`, { color: MUTED })])] : []),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}
