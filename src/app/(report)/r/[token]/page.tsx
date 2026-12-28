import { Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { reportMeta } from "@/lib/report-brand/meta";
import { reportBy } from "@/lib/report-brand/store";
import { previousAudit } from "@/lib/gmb/audits";
import { rivalRanks, type RivalRank } from "@/lib/gmb/widget/rivals";
import { AuditReport } from "@/components/gmb/audit-report";
import { BrandStyle, OfferBlock, PreparedBy } from "@/components/report-brand";
import { linkWall, noReport } from "@/components/share/link-wall";
import { PanelSkeleton } from "@/components/ui";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export const generateMetadata = async ({ params }: PageProps<"/r/[token]">) => reportMeta("Local SEO audit", "audit", { token: (await params).token });

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return noReport();
  const [row] = await db.select({ audit: t.gmbAudits, client: t.gmbClients }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
    .where(and(eq(t.gmbAudits.shareToken, token), eq(t.gmbAudits.status, "done"))).limit(1);
  if (!row) return noReport();
  const { audit: a, client } = row, by = await reportBy(client.createdBy);
  const wall = await linkWall(token, by);
  if (wall) return wall;
  const [previous, [lead]] = await Promise.all([
    previousAudit(a),
    // asked for through the audit widget: the competitors the person picked
    db.select({ options: t.auditRequests.options, business: t.auditRequests.business }).from(t.auditRequests)
      .where(eq(t.auditRequests.auditId, a.id)).orderBy(desc(t.auditRequests.createdAt)).limit(1),
  ]);
  const ranks = lead ? rivalRanks(a.results.rank?.ok ? a.results.rank.data : null, lead.business, lead.options.competitors) : [];
  return (
    <>
      <BrandStyle by={by} />
      <div className="mb-4 flex justify-end print:hidden"><ReportDownloads query={`token=${encodeURIComponent(token)}`} /></div>
      {ranks.length > 0 && <Rivals ranks={ranks} name={client.name} />}
      <AuditReport audit={a} client={client} previous={previous} by={by} />
      <OfferBlock by={by} kind="audit" className="mt-6" />
      {by.name && <footer className="mt-8 border-t border-line pt-4 text-xs text-slate-500"><PreparedBy by={by} /></footer>}
    </>
  );
}

const at = (p: number | null) => (p ? `#${p}` : "Not in top 20");

/** Where the business and the competitors the person picked rank in the same search, from the business's address. */
function Rivals({ ranks, name }: { ranks: RivalRank[]; name: string }) {
  const rivals = ranks[0]?.rivals.map((r) => r.name) ?? [];
  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-lg font-semibold text-slate-900">You and your competitors</h2>
      <p className="mt-1 text-sm text-slate-600">Google Maps results for each search, from your business’s address. The top 3 get most of the calls.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="border-b border-line text-left text-xs text-slate-500">
            <th className="py-2 pr-3 font-medium">Search</th><th className="py-2 pr-3 font-medium">{name}</th>
            {rivals.map((r) => <th key={r} className="py-2 pr-3 font-medium">{r}</th>)}<th className="py-2 font-medium">Top 3 now</th>
          </tr></thead>
          <tbody>
            {ranks.map((k) => (
              <tr key={k.keyword} className="border-b border-line last:border-0 align-top">
                <td className="py-2.5 pr-3 font-medium text-slate-900">{k.keyword}</td>
                <td className={`py-2.5 pr-3 font-semibold tabular-nums ${k.you && k.you <= 3 ? "text-emerald-700" : "text-slate-900"}`}>{at(k.you)}</td>
                {k.rivals.map((r) => <td key={r.name} className="py-2.5 pr-3 tabular-nums text-slate-700">{at(r.position)}</td>)}
                <td className="py-2.5 text-xs leading-5 text-slate-600">{k.top3.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Page({ params }: PageProps<"/r/[token]">) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>
    </main>
  );
}
