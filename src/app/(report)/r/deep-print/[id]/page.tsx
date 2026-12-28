// A deep audit as the PDF maker opens it: only with a link signed a few minutes earlier by
// /api/gmb/deep-pdf or /api/gmb/deep-docx, after their own access check.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { reportMeta } from "@/lib/report-brand/meta";
import { preparedBy } from "@/lib/report-brand/rules";
import { reportBy } from "@/lib/report-brand/store";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { deepPrintValid } from "@/lib/gmb/deep/access";
import { deepProgress, loadDeep, reportOf } from "@/lib/gmb/deep/run";
import { GOALS } from "@/lib/gmb/deep/types";
import { BrandBar, BrandStyle, OfferBlock } from "@/components/report-brand";
import { DeepReportView } from "@/components/gmb/deep-report";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/deep-print/[id]">) {
  const { id } = await params, sp = await searchParams;
  return reportMeta("Deep GBP audit", "deep", deepPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? "")) ? { id } : {});
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!deepPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const l = await loadDeep(id, null);
  if (!l?.scan || !deepProgress(l).done) notFound();
  const r = reportOf(l), by = await reportBy(l.deep.createdBy);
  if (!r) notFound();
  const goal = GOALS.find((g) => g.key === l.deep.goal)?.label;
  const summary = l.audit?.summary;
  const date = (l.deep.finishedAt ?? l.deep.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <BrandStyle by={by} />
      <BrandBar by={by} />
      <header className="mb-8 border-b border-line pb-5">
        <p className="text-xs text-slate-500">Deep GBP audit · {date}{preparedBy(by)}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.deep.name || l.client.name}</h1>
        <p className="mt-1 text-sm text-slate-600">{[l.client.address, gridLabel(l.scan.config), goal && `Goal: ${goal}`].filter(Boolean).join(" · ")}</p>
      </header>
      <DeepReportView r={r} config={l.scan.config} rivals={l.deep.rivals} notes={l.deep.notes} print auditHref={null} scanHref={null}
        audit={l.audit && summary ? { results: l.audit.results, checks: summary.checks } : null} />
      <OfferBlock by={by} kind="deep" className="mt-8" />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/deep-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
