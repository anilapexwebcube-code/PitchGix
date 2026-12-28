// A site audit as the PDF maker opens it: only with a link signed a few minutes earlier by /api/gmb/site-pdf, after its own access check.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { reportMeta } from "@/lib/report-brand/meta";
import { preparedBy } from "@/lib/report-brand/rules";
import { reportBy } from "@/lib/report-brand/store";
import { loadDone, sitePrintValid } from "@/lib/site-audit/access";
import { BrandBar, BrandStyle, OfferBlock } from "@/components/report-brand";
import { ClientReport } from "@/components/site-audit/client-report";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/site-print/[id]">) {
  const { id } = await params, sp = await searchParams;
  return reportMeta("Website audit", "site", sitePrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? "")) ? { id } : {});
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!sitePrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const l = await loadDone(id);
  if (!l) notFound();
  const by = await reportBy(l.project.createdBy);
  const date = (l.run.finishedAt ?? l.run.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <BrandStyle by={by} />
      <BrandBar by={by} />
      <header className="mb-8 border-b border-line pb-5">
        <p className="text-xs text-slate-500">Website audit · {date}{preparedBy(by)}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.project.settings.businessName || l.project.domain}</h1>
        <p className="mt-1 text-sm text-slate-600">{l.project.domain} · {l.run.pagesCrawled} pages read{l.run.truncated ? " (partial crawl)" : ""}</p>
      </header>
      <ClientReport run={l.run} print domain={l.project.domain} business={l.project.settings.businessName} />
      <OfferBlock by={by} kind="site" className="mt-8" />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/site-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
