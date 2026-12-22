// A finished site audit as CSV: every page, every finding (one row per affected page), or the fix plan.
// Signed-in owners and admins only; the client link does not export raw page data.
import { connection } from "next/server";
import { siteFile, siteForDownload } from "@/lib/site-audit/access";
import { runPages } from "@/lib/site-audit/run";
import { issue, PRIORITY_LABEL, SEVERITY, severityOf } from "@/lib/site-audit/catalogue";
import { active, pageRows, tasksOf } from "@/lib/site-audit/rows";
import { detailText } from "@/lib/site-audit/detail";

export const maxDuration = 60;

// Leading = + - @ would start a formula in Excel: prefix a quote so a page title cannot run one
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][]) => "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  if (url.searchParams.has("token")) return Response.json({ error: "Not available on a client link." }, { status: 404 });
  const l = await siteForDownload(url);
  if (!l) return Response.json({ error: "This audit is not finished, or you cannot open it." }, { status: 404 });
  const kind = url.searchParams.get("kind");
  let rows: unknown[][];
  if (kind === "pages") {
    const list = pageRows(await runPages(l.run.id), l.run.findings);
    rows = [["URL", "Status", "Indexable", "Title", "Title length", "Meta description", "Meta length", "H1", "H1 count", "H2", "H3", "Words", "Depth", "Links in", "In sitemap", "Response ms", "Images without alt", "Errors", "Warnings", "Canonical", "Redirects to"],
      ...list.map((r) => [r.url, r.status, r.read ? (r.indexable ? `No: ${r.indexable}` : "Yes") : "", r.title, r.titleLen, r.meta, r.metaLen, r.h1, r.h1Count, r.h2, r.h3, r.words, r.depth ?? "", r.inbound, r.inSitemap ? "Yes" : "No", r.ms, r.noAlt, r.errors, r.warnings, r.canonical, r.redirectTo])];
  } else if (kind === "plan") {
    rows = [["Priority", "Issue", "Severity", "Pages", "Owner", "Why it matters", "Steps", "Source"],
      ...tasksOf(l.run.findings).map((t) => { const d = issue(t.code); return [`${t.priority} ${PRIORITY_LABEL[t.priority]}`, d.title, SEVERITY[severityOf(t.code)!].label, d.sitewide ? "Whole site" : t.finding.count, d.owner, d.plain, d.steps.map((s, i) => `${i + 1}. ${s}`).join(" "), d.url ?? ""]; })];
  } else {
    rows = [["Issue", "Severity", "URL", "Detail"]];
    for (const f of active(l.run.findings)) for (const u of f.urls) rows.push([issue(f.code).title, SEVERITY[severityOf(f.code)!].label, u.url, detailText(f.code, u.detail) ?? ""]);
  }
  const name = siteFile(l, "csv").replace(/\.csv/g, `-${kind === "pages" || kind === "plan" ? kind : "issues"}.csv`);
  return new Response(csv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": name, "cache-control": "private, no-store" } });
}
