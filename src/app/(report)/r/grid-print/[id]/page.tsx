// A grid scan as the PDF maker opens it: only with a link signed a few minutes earlier by /api/gmb/grid-pdf.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { gridPrintValid } from "@/lib/gmb/grid/access";
import { reportProps } from "@/lib/gmb/grid/report-data";
import { loadScan } from "@/lib/gmb/grid/run";
import { PrintReport } from "@/components/gmb/grid/print-report";

export const metadata: Metadata = { title: "Map rank report", robots: { index: false, follow: false } };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!gridPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  // the signed link was made by /api/gmb/grid-pdf after its own access check
  const row = await loadScan(id, null);
  if (row?.scan.status !== "done") notFound();
  const [{ grid, date, keywords }, s] = await Promise.all([reportProps(row), getSettings()]);
  return <PrintReport grid={grid} date={date} keywords={keywords} preparedBy={s.companyName || s.appName} />;
}

export default function Page({ params, searchParams }: PageProps<"/r/grid-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
