// The client report as the PDF maker opens it: no sign-in, but only with a link signed by the
// PDF route a few minutes earlier (/api/gmb/pdf), so the address alone is useless.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { printLinkValid } from "@/lib/gmb/print-link";
import { reportMeta } from "@/lib/report-brand/meta";
import { reportBy } from "@/lib/report-brand/store";
import { loadAudit, previousAudit } from "@/lib/gmb/audits";
import { BrandStyle, OfferBlock } from "@/components/report-brand";
import { AuditReport } from "@/components/gmb/audit-report";

export async function generateMetadata({ params, searchParams }: PageProps<"/r/print/[auditId]">) {
  const { auditId } = await params, sp = await searchParams;
  return reportMeta("Local SEO audit", "audit", printLinkValid(auditId, String(sp.exp ?? ""), String(sp.sig ?? "")) ? { id: auditId } : {});
}

async function Body({ params, searchParams }: { params: Promise<{ auditId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { auditId } = await params;
  const sp = await searchParams;
  const exp = String(sp.exp ?? ""), sig = String(sp.sig ?? "");
  if (!printLinkValid(auditId, exp, sig)) notFound();
  // the signed link was made by /api/gmb/pdf or /api/gmb/docx after their own access check
  const row = await loadAudit(auditId, null);
  if (!row || row.audit.status !== "done") notFound();
  const [previous, by] = await Promise.all([previousAudit(row.audit), reportBy(row.client.createdBy)]);
  return <><BrandStyle by={by} /><AuditReport audit={row.audit} client={row.client} previous={previous} by={by} forPrint /><OfferBlock by={by} kind="audit" className="mt-8" /></>;
}

export default function Page({ params, searchParams }: PageProps<"/r/print/[auditId]">) {
  return (
    <main className="mx-auto max-w-[900px] bg-white">
      <Suspense><Body params={params} searchParams={searchParams} /></Suspense>
    </main>
  );
}
