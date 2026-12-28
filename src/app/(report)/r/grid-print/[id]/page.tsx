// A grid scan as the PDF maker opens it: only with a link signed a few minutes earlier by /api/gmb/grid-pdf.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { reportMeta } from "@/lib/report-brand/meta";
import { reportBy } from "@/lib/report-brand/store";
import { gridPrintValid } from "@/lib/gmb/grid/access";
import { reportProps } from "@/lib/gmb/grid/report-data";
import { loadScan } from "@/lib/gmb/grid/run";
import { BrandBar, BrandStyle, OfferBlock } from "@/components/report-brand";
import { PrintReport } from "@/components/gmb/grid/print-report";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/grid-print/[id]">) {
  const { id } = await params, sp = await searchParams;
  return reportMeta("Map rank report", "grid", gridPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? "")) ? { id } : {});
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!gridPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  // the signed link was made by /api/gmb/grid-pdf after its own access check
  const row = await loadScan(id, null);
  if (row?.scan.status !== "done") notFound();
  const [{ grid, date, keywords }, by] = await Promise.all([reportProps(row), reportBy(row.scan.createdBy)]);
  return <><BrandStyle by={by} /><BrandBar by={by} /><PrintReport grid={grid} date={date} keywords={keywords} preparedBy={by.name} /><OfferBlock by={by} kind="grid" className="mt-8" /></>;
}

export default function Page({ params, searchParams }: PageProps<"/r/grid-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
