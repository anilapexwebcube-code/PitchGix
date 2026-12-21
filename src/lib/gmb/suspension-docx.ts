import "server-only";
// The suspension check as a Word file (.docx): the same sections as the screen and the PDF, as
// editable text and tables. Built with the `docx` package, like the audit's Word file.
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { siteName } from "./suspension-html";
import {
  AREA_LABEL, AREA_ORDER, COUNT_LABEL, LEVEL_LABEL, SOFT_HARD, STATE_NOTE, VERDICT_LABEL, sourceNote,
  type CheckResult, type Level, type SuspensionReport, type Verdict,
} from "./suspension";

const INK = "0F172A", MUTED = "64748B", BRAND = "0B5CD5", LINE = "E2E8F0", HEAD = "F8FAFC";
const FONT = "Calibri";
const LEVEL_INK: Record<Level, string> = { low: "047857", moderate: "B45309", high: "C2410C", severe: "B91C1C" };
const VERDICT_TONE: Record<Verdict, { ink: string; fill: string }> = {
  risk: { ink: "B91C1C", fill: "FEF2F2" },
  warn: { ink: "92400E", fill: "FFFBEB" },
  info: { ink: "0369A1", fill: "F0F9FF" },
  unknown: { ink: "475569", fill: "F8FAFC" },
  pass: { ink: "047857", fill: "ECFDF5" },
};

type Run = { bold?: boolean; color?: string; size?: number; italics?: boolean };
const t = (text: string, o: Run = {}) => new TextRun({ text, bold: o.bold, color: o.color, size: o.size, italics: o.italics });
const p = (kids: string | ParagraphChild[], o: { after?: number; before?: number; keepNext?: boolean } = {}) =>
  new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, spacing: { after: o.after ?? 100, before: o.before ?? 0 }, keepNext: o.keepNext });
const muted = (text: string, after = 100) => p([t(text, { color: MUTED, size: 19 })], { after });
const h1 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 280, after: 100 }, children: [t(text)] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 200, after: 60 }, children: [t(text, { color: MUTED })] });
const bullet = (kids: string | ParagraphChild[], ref = "dots") =>
  new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, numbering: { reference: ref, level: 0 }, spacing: { after: 50 } });
const link = (text: string, url: string, size?: number) =>
  /^https?:\/\//i.test(url) ? new ExternalHyperlink({ link: url, children: [new TextRun({ text, style: "Hyperlink", size })] }) : t(text, { size });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
const cell = (children: Paragraph[], o: { fill?: string; width: number }) => new TableCell({
  children, margins: { top: 80, bottom: 80, left: 120, right: 120 }, width: { size: o.width, type: WidthType.PERCENTAGE },
  shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
});

/** One row per check: the verdict, then what was found, the rule, what to do, the sources and the limits. */
function checkRow(c: CheckResult) {
  const tone = VERDICT_TONE[c.verdict];
  const act = (c.verdict === "risk" || c.verdict === "warn" || c.verdict === "info") && c.fix.length > 0;
  const body: Paragraph[] = [
    p([t(c.title, { bold: true })], { after: 40 }),
    p(c.found, { after: 60 }),
    p([t("Google’s rule: ", { bold: true, size: 19 }), t(c.rule, { size: 19 })], { after: 60 }),
  ];
  if (act) {
    body.push(p([t("What to do", { bold: true, size: 19 })], { after: 30, keepNext: true }));
    for (const f of c.fix) body.push(bullet([t(f, { size: 19 })]));
  }
  if (c.basis.length) {
    const kids: ParagraphChild[] = [t("Based on: ", { bold: true, size: 17, color: MUTED })];
    c.basis.forEach((b, i) => {
      if (i) kids.push(t("  ·  ", { size: 17, color: MUTED }));
      kids.push(t(b.kind === "google" ? "[Google] " : "[Industry] ", { size: 17, bold: true, color: b.kind === "google" ? BRAND : "6D28D9" }), link(b.label, b.url, 17));
    });
    body.push(p(kids, { before: 40, after: 40 }));
  }
  body.push(p([t("What this can’t see: ", { bold: true, size: 17, color: MUTED }), t(c.limits, { size: 17, color: MUTED })], { after: 0 }));
  return new TableRow({
    cantSplit: true,
    children: [
      cell([p([t(VERDICT_LABEL[c.verdict], { bold: true, color: tone.ink, size: 19 })], { after: 0 })], { fill: tone.fill, width: 16 }),
      cell(body, { width: 84 }),
    ],
  });
}

/** The report as a .docx file. `again` opens the same check again. */
export async function suspensionDocx(r: SuspensionReport, again: string): Promise<Buffer> {
  const b = r.business;
  const name = b.name || "This business";
  const checked = new Date(r.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const out: (Paragraph | Table)[] = [];

  out.push(p([t("GOOGLE BUSINESS PROFILE SUSPENSION CHECK", { bold: true, color: BRAND, size: 18 })], { after: 60 }));
  out.push(new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 60 }, children: [t(name)] }));
  out.push(muted([b.category, b.address, `Checked ${checked}`].filter(Boolean).join(" · "), 200));

  // the score
  const counts = (["risk", "warn", "pass", "info", "unknown"] as const).filter((k) => r.counts[k]);
  const facts = [
    b.rating != null ? `★ ${b.rating.toFixed(1)}${b.reviews != null ? ` · ${b.reviews.toLocaleString("en-IN")} reviews` : ""}` : "",
    b.phone, b.website ? siteName(b.website) : "",
  ].filter(Boolean).join(" · ");
  out.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders,
    rows: [new TableRow({
      children: [
        cell([
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [t(String(r.score), { bold: true, size: 64, color: LEVEL_INK[r.level] })] }),
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [t("RISK / 100", { size: 16, color: MUTED })] }),
        ], { fill: HEAD, width: 22 }),
        cell([
          p([t(LEVEL_LABEL[r.level], { bold: true, color: LEVEL_INK[r.level], size: 20 })], { after: 40 }),
          p([t(r.headline, { bold: true, size: 26 })], { after: 60 }),
          p([t(r.summary, { color: "475569" })], { after: 80 }),
          p(counts.flatMap((k, i) => [...(i ? [t("   ")] : []), t(`${r.counts[k]} ${COUNT_LABEL[k]}`, { bold: true, size: 18, color: VERDICT_TONE[k].ink })]), { after: 60 }),
          ...(facts || b.mapsUrl ? [p([...(facts ? [t(facts, { size: 18, color: MUTED })] : []), ...(b.mapsUrl ? [t(facts ? "   " : ""), link("Open on Google Maps", b.mapsUrl, 18)] : [])], { after: 0 })] : []),
        ], { width: 78 }),
      ],
    })],
  }));

  const note = STATE_NOTE[r.state];
  if (note) {
    const tone = note.tone === "red" ? VERDICT_TONE.risk : VERDICT_TONE.warn;
    out.push(p("", { after: 0 }));
    out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: [new TableRow({ children: [cell([p([t(note.text, { color: tone.ink })], { after: 0 })], { fill: tone.fill, width: 100 })] })] }));
  }

  const plan = recovery(r);
  if (r.recovery.urgent) out.push(...plan);

  out.push(h1(`${r.checks.length} checks against Google’s rules`));
  for (const area of AREA_ORDER) {
    const list = r.checks.filter((c) => c.area === area);
    if (!list.length) continue;
    out.push(h2(AREA_LABEL[area]));
    out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: list.map(checkRow) }));
  }

  if (!r.recovery.urgent) out.push(...plan);

  out.push(p("", { after: 0 }));
  out.push(muted(sourceNote(r), 60));
  if (/^https?:\/\//i.test(again)) out.push(p([t("Run this check again: ", { size: 19, color: MUTED }), link(again, again, 19)]));

  const doc = new Document({
    creator: "PitchGix",
    title: `Suspension check · ${name}`,
    description: `Google Business Profile suspension check of ${name}`,
    styles: {
      default: { document: { run: { font: FONT, size: 21, color: INK } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", run: { size: 48, bold: true, color: INK, font: FONT } },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 30, bold: true, color: INK, font: FONT } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 19, bold: true, color: MUTED, font: FONT, allCaps: true } },
      ],
    },
    numbering: {
      config: [
        { reference: "dots", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] },
        { reference: "steps", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] },
        { reference: "fixfirst", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] },
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: {
        default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(`Suspension check · ${name} · page `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT], color: MUTED, size: 16 }), t(" of ", { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.TOTAL_PAGES], color: MUTED, size: 16 })] })] }),
      },
      children: out,
    }],
  });
  return Packer.toBuffer(doc);
}

function recovery(r: SuspensionReport): (Paragraph | Table)[] {
  const x = r.recovery;
  const out: (Paragraph | Table)[] = [
    h1(x.urgent ? "Fix and appeal plan" : "If this profile is ever suspended"),
    muted("What to fix, what evidence to prepare, and Google’s appeal steps."),
  ];
  if (x.fixFirst.length) {
    out.push(h2("Fix these before you appeal"));
    for (const f of x.fixFirst.slice(0, 8)) out.push(bullet(f, "fixfirst"));
  }
  out.push(h2("The reinstatement path"));
  for (const s of x.steps) {
    out.push(bullet([t(`${s.title}. `, { bold: true }), t(s.text), ...(s.url ? [t(" "), link("Google’s page", s.url)] : [])], "steps"));
  }
  out.push(h2("Evidence Google accepts"));
  for (const e of x.evidence) out.push(new Paragraph({ children: [t(`☐  ${e}`)], indent: { left: 160 }, spacing: { after: 50 } }));
  out.push(h2("Don’t"));
  for (const d of x.dont) out.push(bullet([t(d, { color: "991B1B" })]));
  out.push(h2("Soft or hard suspension?"));
  out.push(p([t(SOFT_HARD, { color: "475569" })]));
  return out;
}
