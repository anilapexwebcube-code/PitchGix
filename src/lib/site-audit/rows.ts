// Plain data views of a finished run, shared by the report, the CSV export and the Word file.
import { SEVERITIES, issue, priorityOf, severityOf, type Priority } from "./catalogue";
import { isBroken, isRead, linkGraph, notIndexableReason, type CheckPage } from "./checks";
import type { Finding } from "./types";

export const active = (fs: Finding[]) => fs.filter((f) => f.count > 0 && severityOf(f.code));

export type Task = { code: string; priority: Priority; finding: Finding };
export function tasksOf(findings: Finding[]): Task[] {
  return active(findings).map((f) => ({ code: f.code, priority: priorityOf(f.code)!, finding: f }))
    .sort((a, b) => a.priority.localeCompare(b.priority) || SEVERITIES.indexOf(severityOf(a.code)!) - SEVERITIES.indexOf(severityOf(b.code)!) || b.finding.count - a.finding.count);
}
/** One row per address for the pages table and its CSV. */
export function pageRows(pages: CheckPage[], findings: Finding[]) {
  const { inbound } = linkGraph(pages);
  const errs = new Map<string, { e: number; w: number }>();
  for (const f of active(findings)) {
    if (issue(f.code).sitewide) continue;
    const sev = severityOf(f.code)!;
    for (const u of f.urls) { const x = errs.get(u.hash) ?? { e: 0, w: 0 }; if (sev === "critical" || sev === "high") x.e++; else x.w++; errs.set(u.hash, x); }
  }
  return pages.map((p) => {
    const d = p.data, r = isRead(d);
    return {
      url: p.url, hash: p.hash, status: d?.blocked ? "Blocked" : d?.status == null ? "No answer" : String(d.status),
      broken: isBroken(d), title: r ? d!.title ?? "" : "", titleLen: r ? (d!.title ?? "").length : 0, meta: r ? d!.metaDescription ?? "" : "", metaLen: r ? (d!.metaDescription ?? "").length : 0,
      h1: r ? d!.h1s?.[0] ?? "" : "", h1Count: r ? d!.headings?.[0] ?? 0 : 0, h2: r ? d!.headings?.[1] ?? 0 : 0, h3: r ? d!.headings?.[2] ?? 0 : 0,
      words: r ? d!.words ?? 0 : 0, depth: p.depth, inbound: inbound.get(p.url) ?? 0, indexable: notIndexableReason(p), inSitemap: p.inSitemap,
      ms: d?.responseMs ?? 0, noAlt: r ? d!.imgMissingAlt ?? 0 : 0, errors: errs.get(p.hash)?.e ?? 0, warnings: errs.get(p.hash)?.w ?? 0,
      canonical: r ? d!.canonicalUrl ?? "" : "", redirectTo: d?.redirectTo ?? "", read: r,
    };
  });
}
export type PageRow = ReturnType<typeof pageRows>[number];
