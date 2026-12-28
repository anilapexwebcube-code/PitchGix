// A website's rankings for the client: anyone with the link sees this one report with the newest numbers (not
// listed, not indexed), and can save it as PDF or Word.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { periodOf } from "@/lib/gmb/rank/overview";
import { PERIODS } from "@/lib/gmb/rank/overview-rules";
import { buildReport, trackerByToken } from "@/lib/gmb/rank/report";
import { RankReportView } from "@/components/gmb/rank/report-view";
import { dayText } from "@/components/gmb/business-parts";
import { reportMeta } from "@/lib/report-brand/meta";
import { reportBy } from "@/lib/report-brand/store";
import { BrandBar, BrandStyle, ByName, OfferBlock } from "@/components/report-brand";
import { linkWall, noReport } from "@/components/share/link-wall";
import { PanelSkeleton } from "@/components/ui";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export const generateMetadata = async ({ params }: PageProps<"/r/rank/[token]">) => reportMeta("Google rankings", "rank", { token: (await params).token });
export const maxDuration = 60;

async function Body({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { token } = await params, days = periodOf((await searchParams).days), tr = await trackerByToken(token);
  if (!tr) return noReport();
  const wall = await linkWall(token, await reportBy(tr.ownerId));
  if (wall) return wall;
  const r = await buildReport(tr, days);
  return (
    <>
      <BrandStyle by={r.by} />
      <BrandBar by={r.by} />
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0"><p className="text-xs text-slate-500">Google rankings{r.by.name && <> · Prepared by <ByName by={r.by} /></>}</p><h1 className="mt-1 break-words text-2xl font-semibold text-slate-900">{r.title}</h1><p className="mt-1 text-sm text-slate-600">{r.site} · {r.where} · {dayText(r.from, "UTC")} to {dayText(r.to, "UTC")}</p></div>
        <div className="flex flex-wrap items-center gap-3"><nav aria-label="Time" className="pgx-seg">{PERIODS.map((d) => <Link key={d} href={`/r/rank/${token}?days=${d}`} aria-current={d === days ? "true" : undefined}>{d} days</Link>)}</nav><ReportDownloads query={`token=${encodeURIComponent(token)}&days=${days}`} paths={{ pdf: "/api/gmb/rank-pdf", docx: "/api/gmb/rank-docx" }} fallbackName="Google rankings" /></div>
      </header>
      <RankReportView r={r} />
      <OfferBlock by={r.by} kind="rank" className="mt-8" />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/rank/[token]">) {
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
