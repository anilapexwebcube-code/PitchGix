import "server-only";
// The site audit as a Word file (.docx): the same sections as the client report, as editable text and tables.
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { brandEnd, brandTop, wordColour } from "@/lib/report-brand/docx";
import { preparedBy } from "@/lib/report-brand/rules";
import type { ReportBy } from "@/lib/report-brand/rules";
import { CATEGORY, CLOSING_STEP, PRIORITY_LABEL, SEVERITY, issue, severityOf } from "./catalogue";
import { detailText, pathOf } from "./detail";
import { active, tasksOf } from "./rows";
import type { DoneRun } from "./access";
import type { Severity } from "./types";

const TZ = "Asia/Kolkata";
const INK = "0F172A", MUTED = "64748B", LINE = "CBD5E1", HEAD = "EEF2F9", GOOD = "047857", BAD = "B91C1C", WARN = "B45309";
const FONT = "Calibri";
const SEV_COLOR: Record<Severity, string> = { critical: BAD, high: "C2410C", medium: WARN, low: MUTED };

const t = (text: string, o: { bold?: boolean; color?: string; size?: number } = {}) => new TextRun({ text, bold: o.bold, color: o.color, size: o.size, font: FONT });
const p = (kids: string | ParagraphChild[], after = 120) => new Paragraph({ children: typeof kids === "string" ? [t(kids)] : kids, spacing: { after } });
const muted = (text: string) => p([t(text, { color: MUTED, size: 19 })]);
const h1In = (color: string) => (n: number, text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 320, after: 100 }, children: [t(`${String(n).padStart(2, "0")}  `, { color }), t(text)] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 200, after: 80 }, children: [t(text)] });
const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
type Cell = string | { text: string; bold?: boolean; color?: string };
function cell(c: Cell, header: boolean, width?: number) {
  const o = typeof c === "string" ? { text: c } : c;
  return new TableCell({
    children: [new Paragraph({ children: [t(o.text, { bold: header || o.bold, color: header ? MUTED : o.color, size: header ? 18 : 20 })] })],
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD } : undefined,
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
  });
}
function table(head: Cell[], rows: Cell[][], widths?: number[]) {
  const all = [head.map((c, i) => cell(c, true, widths?.[i])), ...rows.map((r) => r.map((c, i) => cell(c, false, widths?.[i])))];
  return new Table({ rows: all.map((cells, i) => new TableRow({ children: cells, tableHeader: i === 0, cantSplit: true })), width: { size: 100, type: WidthType.PERCENTAGE }, borders });
}
const tone = (n: number | null) => (n === null ? MUTED : n >= 80 ? GOOD : n >= 60 ? WARN : BAD);
const num = (n: number) => n.toLocaleString("en-IN");

export async function siteDocx(l: DoneRun, by: ReportBy): Promise<Buffer> {
  const { run, project } = l;
  const BRAND = wordColour(by), h1 = h1In(BRAND);
  const s = run.summary;
  const title = project.settings.businessName || project.domain;
  const date = (run.finishedAt ?? run.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
  const list = active(run.findings);
  const out: (Paragraph | Table)[] = [];
  let n = 0;

  out.push(
    ...brandTop(by),
    p([t("Website audit", { color: BRAND, bold: true, size: 22 })], 60),
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 80 }, children: [t(title, { bold: true, size: 44, color: INK })] }),
    muted(`${project.domain} · ${num(run.pagesCrawled)} pages read${run.truncated ? " (partial crawl)" : ""}`),
    muted(`${date}${preparedBy(by)}`),
  );

  out.push(h1(++n, "The short version"),
    p([t(`Health ${run.score ?? "not assessed"}`, { bold: true, size: 40, color: tone(run.score) }), t(run.score === null ? "" : " / 100", { color: MUTED })], 80),
    muted("Share of the pages we read with no confirmed problem on them."),
    p(s?.headline ?? ""));
  if (run.delta?.prevScore != null && run.score !== null) {
    const d = run.score - run.delta.prevScore;
    out.push(p([t(`${d >= 0 ? "+" : ""}${d} since the last crawl`, { bold: true, color: d >= 0 ? GOOD : BAD })]));
  }
  if (s) {
    out.push(h2("The crawl at a glance"), table(["Measure", "Value"], [
      ["Pages read", num(run.pagesCrawled)], ["Pages that loaded fine", num(s.pages200)], ["Broken pages", num(s.broken)],
      ["Pages with errors (critical or high)", num(s.errorsPages)], ["Pages with warnings only", num(s.warningPages)],
      ["Indexable pages", num(s.indexable)], ["Orphan pages", num(s.orphans)], ["Average words per page", num(s.avgWords)], ["Average response", `${num(s.avgResponse)} ms`],
    ], [60, 40]));
    out.push(h2("Grades by area"), table(["Area", "Grade", "Checks", "Pages"], s.grades.map((g) => [
      CATEGORY[g.key].label, { text: g.score === null ? "–" : String(g.score), bold: true, color: tone(g.score) }, String(g.checks), String(g.pages),
    ]), [46, 18, 18, 18]));
  }

  out.push(h1(++n, "The action plan"), muted("In the order it costs you: what stops pages being found first, then what costs traffic, then tidying. Owners are suggestions."));
  const tasks = tasksOf(run.findings);
  if (!tasks.length) out.push(p("No problems to fix on the pages we read."));
  for (const tk of tasks) {
    const d = issue(tk.code), sev = severityOf(tk.code)!;
    out.push(
      p([t(`${tk.priority} · ${PRIORITY_LABEL[tk.priority]}   `, { bold: true, color: BRAND, size: 18 }), t(d.title, { bold: true }),
        t(`   ${SEVERITY[sev].label} · ${d.sitewide ? "whole site" : `${num(tk.finding.count)} ${tk.finding.count === 1 ? "page" : "pages"}`} · ${d.owner}`, { color: SEV_COLOR[sev], size: 18 })], 40),
      p([t("Why: ", { color: MUTED, size: 19 }), t(d.plain, { size: 19 })], 40),
      ...[...d.steps, CLOSING_STEP].map((st, i) => p([t(`${i + 1}. `, { color: BRAND, bold: true, size: 19 }), t(st, { size: 19 })], 20)),
      p("", 120),
    );
  }

  const sec = run.extras.security, sp = run.extras.speed, ai = run.extras.ai;
  out.push(h1(++n, "Speed, security and AI access"));
  if (sp && "performance" in sp) out.push(table(["Mobile speed (lab)", "Value"], [["Performance score", String(sp.performance)], ["Largest paint (LCP)", sp.lcp == null ? "–" : `${(sp.lcp / 1000).toFixed(1)} s`], ["Blocking time (TBT)", sp.tbt == null ? "–" : `${Math.round(sp.tbt)} ms`], ["Layout shift (CLS)", sp.cls == null ? "–" : sp.cls.toFixed(2)]], [60, 40]));
  else out.push(muted("Mobile speed was not measured on this crawl."));
  if (sec) {
    const yes = (v: boolean | null | undefined, a = "Set", b = "Missing") => (v ? a : b);
    out.push(p("", 60), table(["Security check", "Result"], [
      ["HTTPS", yes(sec.https, "On", "Off")], ["Certificate", sec.certDaysLeft === null ? "Could not read" : `${sec.certDaysLeft} days left`],
      ["HSTS", yes(sec.headers.hsts)], ["Clickjacking protection", yes(sec.headers.xFrame)], ["Content-type sniffing blocked", yes(sec.headers.xContentType, "Yes", "No")],
      ["Content Security Policy", yes(sec.headers.csp)], ["Referrer policy", yes(sec.headers.referrerPolicy)], ["Permissions policy", yes(sec.headers.permissionsPolicy)],
    ], [60, 40]));
  }
  if (ai && "open" in ai) out.push(p("", 60), p(`AI crawlers that could read the home page: ${ai.open} of ${ai.total}.${ai.blocked.length ? ` Blocked: ${ai.blocked.join(", ")}.` : ""} llms.txt: ${ai.llmsTxt ? "present" : "not found"}.`));

  // Search Console, Analytics, AI mentions and paid data: only the parts that hold data
  const { gsc, ga, aiMentions: am, market } = run.extras;
  const fmt = (v: number) => Math.round(v).toLocaleString("en-IN");
  if ((gsc && "queries" in gsc) || (ga && "totals" in ga) || (am && "questions" in am) || (market && "provider" in market)) {
    out.push(h1(++n, "Search, visits and AI"));
    if (gsc && "queries" in gsc) {
      out.push(h2(`Google Search Console, ${gsc.from} to ${gsc.to}`), table(["Measure", "Last 28 days", "28 days before"], [
        ["Clicks", fmt(gsc.totals.clicks), fmt(gsc.before.clicks)], ["Times shown", fmt(gsc.totals.impressions), fmt(gsc.before.impressions)],
        ["Click rate", `${(gsc.totals.ctr * 100).toFixed(1)}%`, `${(gsc.before.ctr * 100).toFixed(1)}%`], ["Average position", String(gsc.totals.position || "–"), String(gsc.before.position || "–")],
      ], [40, 30, 30]));
      if (gsc.queries.length) out.push(p("", 60), table(["Top search", "Clicks", "Shown", "Position (before)"], gsc.queries.slice(0, 15).map((q) => [q.key, fmt(q.clicks), fmt(q.impressions), `${q.position}${q.prevPosition !== null ? ` (${q.prevPosition})` : ""}`]), [46, 14, 14, 26]));
    }
    if (ga && "totals" in ga) {
      out.push(h2("Google Analytics, last 28 days"), table(["Measure", "Last 28 days", "28 days before"], [
        ["Visits", fmt(ga.totals.sessions), fmt(ga.before.sessions)], ["Visitors", fmt(ga.totals.users), fmt(ga.before.users)], ["Key events", fmt(ga.totals.conversions), "–"],
      ], [40, 30, 30]));
      if (ga.channels.length) out.push(p("", 60), table(["Where visits come from", "Visits"], ga.channels.map((c) => [c.name, fmt(c.sessions)]), [70, 30]));
    }
    if (am && "questions" in am) {
      out.push(h2("Does ChatGPT name the business?"), table(["Question", "Named?", "Recommended"], am.questions.map((q) => [q.q, q.mentioned ? `Yes, #${q.position}` : "No", q.named.slice(0, 4).join(", ")]), [46, 14, 40]),
        muted(`Asked with OpenAI ${am.model}, from the model's own knowledge (no live web search).`));
    }
    if (market && "provider" in market) {
      out.push(h2(`Rankings and backlinks (${market.provider})`));
      if (market.backlinks) out.push(table(["Measure", "Value"], [["Backlinks", fmt(market.backlinks.backlinks)], ["Linking sites", fmt(market.backlinks.referringDomains)], ["Domain rank (of 100)", String(market.backlinks.rank ?? "–")], ["Broken backlinks", fmt(market.backlinks.broken)]], [60, 40]));
      if (market.serp?.length) out.push(p("", 60), table(["Search", "Site's rank", "Top result"], market.serp.map((x) => [x.keyword, x.ownRank ? `#${x.ownRank}` : "not in top 20", x.top[0]?.domain ?? "–"]), [46, 20, 34]));
    }
  }

  out.push(h1(++n, "The evidence, check by check"));
  if (!list.length) out.push(p("Every check that ran came back clean."));
  for (const f of list) {
    const d = issue(f.code), sev = severityOf(f.code)!;
    out.push(h2(d.title), p([t(`${SEVERITY[sev].label} · `, { bold: true, color: SEV_COLOR[sev], size: 18 }), t(d.plain, { size: 19 })], 80));
    if (!d.sitewide && f.urls.length) {
      out.push(table(["Page", "Detail"], f.urls.slice(0, 25).map((u) => [pathOf(u.url), detailText(f.code, u.detail) || ""]), [55, 45]));
      if (f.count > 25) out.push(muted(`First 25 of ${num(f.count)} shown. The CSV export lists every page.`));
    }
  }

  const doc = new Document({
    creator: by.name, title: `Website audit · ${title}`,
    styles: { default: { document: { run: { font: FONT, size: 21, color: INK } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(`Website audit · ${project.domain} · page `, { color: MUTED, size: 16 }), new TextRun({ children: [PageNumber.CURRENT], color: MUTED, size: 16, font: FONT })] })] }) },
      children: [...out, ...brandEnd(by, "site")],
    }],
  });
  return Packer.toBuffer(doc);
}
