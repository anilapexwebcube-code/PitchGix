import "server-only";
// The branding of a Word report: the logo or name at its top, and the colour of its headings.
import { BorderStyle, ExternalHyperlink, ImageRun, Paragraph, TextRun, type ParagraphChild } from "docx";
import { DEFAULT_THEMES } from "@/lib/look/theme";
import { brandVars, fitLogo, offerButton, offerFor, siteLabel, type OfferReport, type ReportBy } from "./rules";

/** The colour as Word writes it, a deeper shade when it would not read on white paper. */
export const wordColour = (by: ReportBy): string =>
  (by.accent && brandVars(DEFAULT_THEMES[0], by.accent, false)["--color-brand-600"]?.slice(1).toUpperCase()) || "0B5CD5";

/** Nothing when the person set no name, website or logo: the file then starts as it always did. */
export function brandTop(by: ReportBy): Paragraph[] {
  if (!by.own) return [];
  const linked = (kids: ParagraphChild[]) => (by.website ? [new ExternalHyperlink({ link: by.website, children: kids })] : kids);
  const text = (s: string, o: { bold?: boolean; size: number; color: string }) => new TextRun({ text: s, font: "Calibri", ...o });
  const head = by.logo
    ? new ImageRun({ type: "png", data: Buffer.from(by.logo.src.slice(by.logo.src.indexOf(",") + 1), "base64"), transformation: fitLogo(by.logo, 180, 56), altText: { name: "Logo", title: by.name || "Logo", description: by.name ? `Logo of ${by.name}` : "Logo" } })
    : text(by.name, { bold: true, size: 28, color: "0F172A" });
  return [
    ...(by.logo || by.name ? [new Paragraph({ spacing: { after: by.website ? 40 : 280 }, children: linked([head]) })] : []),
    ...(by.website ? [new Paragraph({ spacing: { after: 280 }, children: linked([text(siteLabel(by.website), { size: 18, color: "64748B" })]) })] : []),
  ];
}

/** The sender's offer as the last part of the file; nothing unless they wrote one for this kind of report. */
export function brandEnd(by: ReportBy, kind: OfferReport): Paragraph[] {
  const o = offerFor(by, kind), colour = wordColour(by);
  if (!o) return [];
  const text = (s: string, x: { bold?: boolean; size?: number; color?: string } = {}) => new TextRun({ text: s, font: "Calibri", size: 22, color: "0F172A", ...x });
  const p = (kids: ParagraphChild[], after = 100, before = 0, last = false) => new Paragraph({ spacing: { before, after }, keepNext: !last, children: kids });
  return [
    new Paragraph({ spacing: { before: 480, after: 60 }, keepNext: true, border: { top: { style: BorderStyle.SINGLE, size: 12, color: colour, space: 12 } }, children: [text("Next step", { bold: true, size: 18, color: colour })] }),
    p([text(o.service, { bold: true, size: 32 })], 60),
    ...(o.price ? [p([text(o.price, { bold: true, size: 24 })])] : []),
    ...o.includes.map((x) => p([text(`✓  ${x}`)], 40)),
    ...(o.url ? [p([new ExternalHyperlink({ link: o.url, children: [text(offerButton(o), { bold: true, color: colour, size: 24 })] })], 60, 160)] : []),
    p(o.contact ? [text(o.contact, { color: "64748B" })] : [], 0, 0, true),
  ];
}
