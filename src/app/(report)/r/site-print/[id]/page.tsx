// A site audit as the PDF maker opens it: only with a link signed a few minutes earlier by /api/gmb/site-pdf, after its own access check.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { loadDone, sitePrintValid } from "@/lib/site-audit/access";
import { ClientReport } from "@/components/site-audit/client-report";

export const metadata: Metadata = { title: "Website audit", robots: { index: false, follow: false } };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params, sp = await searchParams;
  if (!sitePrintValid(id, String(sp.exp ?? ""), String(sp.sig ?? ""))) notFound();
  const l = await loadDone(id);
  if (!l) notFound();
  const s = await getSettings();
  const date = (l.run.finishedAt ?? l.run.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <header className="mb-8 border-b border-line pb-5">
        <p className="text-xs text-slate-500">Website audit · {date} · Prepared by {s.companyName || s.appName}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.project.settings.businessName || l.project.domain}</h1>
        <p className="mt-1 text-sm text-slate-600">{l.project.domain} · {l.run.pagesCrawled} pages read{l.run.truncated ? " (partial crawl)" : ""}</p>
      </header>
      <ClientReport run={l.run} print domain={l.project.domain} business={l.project.settings.businessName} />
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/r/site-print/[id]">) {
  return <main className="mx-auto max-w-[900px] bg-white p-8"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
