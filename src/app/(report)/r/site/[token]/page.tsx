// A finished site audit for the client: anyone with the link sees this one report (not listed, not indexed),
// with its PDF and Word files. No page table, settings or raw exports.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { getSettings } from "@/lib/settings";
import { loadDone } from "@/lib/site-audit/access";
import { ClientReport } from "@/components/site-audit/client-report";
import { PanelSkeleton } from "@/components/ui";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export const metadata: Metadata = { title: "Website audit", robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const [row] = await db.select({ id: t.siteRuns.id }).from(t.siteRuns).where(eq(t.siteRuns.shareToken, token)).limit(1);
  const l = row ? await loadDone(row.id) : null;
  if (!l) notFound();
  const s = await getSettings();
  const by = s.companyName || s.appName;
  const date = (l.run.finishedAt ?? l.run.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Website audit · {date} · Prepared by {by}</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{l.project.settings.businessName || l.project.domain}</h1>
          <p className="mt-1 text-sm text-slate-600">{l.project.domain} · {l.run.pagesCrawled} pages read{l.run.truncated ? " (partial crawl)" : ""}</p>
        </div>
        <ReportDownloads query={`token=${encodeURIComponent(token)}`} paths={{ pdf: "/api/gmb/site-pdf", docx: "/api/gmb/site-docx" }} fallbackName="Website audit" />
      </header>
      <ClientReport run={l.run} domain={l.project.domain} business={l.project.settings.businessName} />
      <footer className="mt-8 border-t border-line pt-4 text-xs text-slate-500">Prepared by {by}.</footer>
    </>
  );
}

export default function Page({ params }: PageProps<"/r/site/[token]">) {
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense></main>;
}
