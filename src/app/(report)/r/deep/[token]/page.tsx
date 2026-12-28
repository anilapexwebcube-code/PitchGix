// A finished deep audit for the person it was made for: the report link the audit widget emails.
// Anyone with the link sees this one report (it is not listed anywhere), with its PDF and Word files.
import { Suspense } from "react";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { reportMeta } from "@/lib/report-brand/meta";
import { preparedBy } from "@/lib/report-brand/rules";
import { reportBy } from "@/lib/report-brand/store";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { deepProgress, loadDeep, reportOf } from "@/lib/gmb/deep/run";
import { GOALS } from "@/lib/gmb/deep/types";
import { DeepReportView } from "@/components/gmb/deep-report";
import { BrandBar, BrandStyle, OfferBlock, PreparedBy } from "@/components/report-brand";
import { linkWall, noReport } from "@/components/share/link-wall";
import { PanelSkeleton } from "@/components/ui";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export const generateMetadata = async ({ params }: PageProps<"/r/deep/[token]">) => reportMeta("Local SEO audit", "deep", { token: (await params).token });

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return noReport();
  const [row] = await db.select({ id: t.gmbDeepAudits.id }).from(t.gmbDeepAudits).where(eq(t.gmbDeepAudits.shareToken, token)).limit(1);
  const l = row ? await loadDeep(row.id, null) : null;
  if (!l?.scan || !deepProgress(l).done) return noReport();
  const r = reportOf(l), by = await reportBy(l.deep.createdBy);
  if (!r) return noReport();
  const wall = await linkWall(token, by);
  if (wall) return wall;
  const goal = GOALS.find((g) => g.key === l.deep.goal)?.label;
  const summary = l.audit?.summary;
  const date = (l.deep.finishedAt ?? l.deep.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <BrandStyle by={by} />
      <BrandBar by={by} />
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Local SEO audit · {date}{preparedBy(by)}</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.client.name}</h1>
          <p className="mt-1 text-sm text-slate-600">{[l.client.address, gridLabel(l.scan.config), goal && `Goal: ${goal}`].filter(Boolean).join(" · ")}</p>
        </div>
        <ReportDownloads query={`token=${encodeURIComponent(token)}`} paths={{ pdf: "/api/gmb/deep-pdf", docx: "/api/gmb/deep-docx" }} fallbackName="Local SEO audit" />
      </header>
      <DeepReportView r={r} config={l.scan.config} rivals={l.deep.rivals} notes="" auditHref={null} scanHref={null}
        audit={l.audit && summary ? { results: l.audit.results, checks: summary.checks } : null} />
      <OfferBlock by={by} kind="deep" className="mt-8" />
      {by.name && <footer className="mt-8 border-t border-line pt-4 text-xs text-slate-500"><PreparedBy by={by} /></footer>}
    </>
  );
}

export default function Page({ params }: PageProps<"/r/deep/[token]">) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>
    </main>
  );
}
