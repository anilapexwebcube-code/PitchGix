import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { getSettings } from "@/lib/settings";
import { previousAudit } from "@/lib/gmb/audits";
import { AuditReport } from "@/components/gmb/audit-report";
import { PanelSkeleton } from "@/components/ui";
import { PrintButton } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export const metadata: Metadata = { title: "Local SEO audit", robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const [row] = await db.select({ audit: t.gmbAudits, client: t.gmbClients }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
    .where(and(eq(t.gmbAudits.shareToken, token), eq(t.gmbAudits.status, "done"))).limit(1);
  if (!row) notFound();
  const { audit: a, client } = row;
  const [previous, s] = await Promise.all([previousAudit(a), getSettings()]);
  const by = s.companyName || s.appName;
  const date = (a.finishedAt ?? a.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Local SEO audit{a.kind === "followup" ? " · progress report" : ""} · {date}</p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-[-0.02em] text-slate-900">{client.name}</h1>
          <p className="mt-1 text-sm text-slate-600">{[client.address, a.keywords.length ? `Search terms: ${a.keywords.join(", ")}` : ""].filter(Boolean).join(" · ")}</p>
        </div>
        <PrintButton />
      </header>
      <AuditReport audit={a} client={client} previous={previous} />
      <footer className="mt-8 border-t border-line pt-4 text-xs text-slate-500">Prepared by {by}.</footer>
    </>
  );
}

export default function Page({ params }: PageProps<"/r/[token]">) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>
    </main>
  );
}
