// A deep audit as the PDF maker opens it: only with a link signed a few minutes earlier by
// /api/gmb/deep-pdf or /api/gmb/deep-docx, after their own access check.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { deepPrintValid } from "@/lib/gmb/deep/access";
import { deepProgress, loadDeep, reportOf } from "@/lib/gmb/deep/run";
import { GOALS } from "@/lib/gmb/deep/types";
import { DeepReportView } from "@/components/gmb/deep-report";

export const metadata: Metadata = { title: "Deep GBP audit", robots: { index: false, follow: false } };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!deepPrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const l = await loadDeep(id, null);
  if (!l?.scan || !deepProgress(l).done) notFound();
  const r = reportOf(l), s = await getSettings();
  if (!r) notFound();
  const goal = GOALS.find((g) => g.key === l.deep.goal)?.label;
  const summary = l.audit?.summary;
  const date = (l.deep.finishedAt ?? l.deep.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <header className="mb-8 border-b border-line pb-5">
        <p className="text-xs text-slate-500">Deep GBP audit · {date} · Prepared by {s.companyName || s.appName}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.deep.name || l.client.name}</h1>
        <p className="mt-1 text-sm text-slate-600">{[l.client.address, gridLabel(l.scan.config), goal && `Goal: ${goal}`].filter(Boolean).join(" · ")}</p>
      </header>
      <DeepReportView r={r} config={l.scan.config} rivals={l.deep.rivals} notes={l.deep.notes} print auditHref={null} scanHref={null}
        audit={l.audit && summary ? { results: l.audit.results, checks: summary.checks } : null} />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/deep-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
