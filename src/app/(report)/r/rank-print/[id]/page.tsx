// The rankings report as the PDF maker opens it: only with a link signed a few minutes earlier by /api/gmb/rank-pdf, after its own access check.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { buildReport, rankPrintValid, trackerById } from "@/lib/gmb/rank/report";
import { RankReportView } from "@/components/gmb/rank/report-view";
import { reportMeta } from "@/lib/report-brand/meta";
import { BrandBar, BrandStyle, OfferBlock } from "@/components/report-brand";
import { preparedBy } from "@/lib/report-brand/rules";
import { dayText } from "@/components/gmb/business-parts";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/rank-print/[id]">) {
  const { id } = await params, sp = await searchParams;
  return reportMeta("Google rankings", "rank", rankPrintValid(id, String(sp.days ?? ""), String(sp.exp ?? ""), String(sp.sig ?? "")) ? { id } : {});
}
export const maxDuration = 60;

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams, days = String(sp.days ?? "");
  if (!rankPrintValid(id, days, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const tr = await trackerById(id);
  if (!tr) notFound();
  const r = await buildReport(tr, Number(days));
  return (
    <>
      <BrandStyle by={r.by} />
      <BrandBar by={r.by} />
      <header className="mb-6 border-b border-line pb-5"><p className="text-xs text-slate-500">Google rankings · {r.date}{preparedBy(r.by)}</p><h1 className="mt-1 text-2xl font-semibold text-slate-900">{r.title}</h1><p className="mt-1 text-sm text-slate-600">{r.site} · {r.where} · {dayText(r.from, "UTC")} to {dayText(r.to, "UTC")}</p></header>
      <RankReportView r={r} print />
      <OfferBlock by={r.by} kind="rank" className="mt-8" />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/rank-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
