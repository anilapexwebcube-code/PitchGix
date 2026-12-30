import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireTool } from "@/lib/auth";
import { UUID } from "@/lib/gmb/grid/access";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { deepProgress, loadDeep, reportOf } from "@/lib/gmb/deep/run";
import { GOALS } from "@/lib/gmb/deep/types";
import { InlineAction } from "@/components/forms";
import { Notice, PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { OwnerNote } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { DeepReportView } from "@/components/gmb/deep-report";
import { DeepRunner } from "./runner";
import { ReportDownloads } from "../../audit/report/[auditId]/print-button";
import { deleteDeep, rerunDeep } from "../actions";

export const metadata = { title: "Deep audit" };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireTool("gmb_deep_audit");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const l = await loadDeep(id, u);
  if (!l) notFound();
  const p = deepProgress(l);
  const r = reportOf(l);
  const title = l.deep.name || l.client.name;
  const goal = GOALS.find((g) => g.key === l.deep.goal)?.label;
  const summary = l.audit?.summary;
  return (
    <div>
      <PageHeader eyebrow="Deep audit" by={<OwnerNote viewer={u} by={[["Run by", l.deep.createdBy]]} />} back={{ href: "/gmb/deep-audit", label: "Deep audits" }} title={<BrandGradient>{title}</BrandGradient>}
        description={[l.deep.name ? l.client.name : l.client.address, l.scan && gridLabel(l.scan.config), goal && `Goal: ${goal}`, dayText(l.deep.createdAt)].filter(Boolean).join(" · ")}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {p.done && <ReportDownloads query={`deep=${id}`} paths={{ pdf: "/api/gmb/deep-pdf", docx: "/api/gmb/deep-docx" }} fallbackName="Deep GBP audit" />}
            <InlineAction action={rerunDeep} fields={{ id }} label="Run again" variant="secondary"
              confirm={{ title: "Run this audit again?", message: "The same business, keywords, grid and competitors are measured again, and the grid credits and the audit credit are used again. This report stays as it is.", confirmLabel: "Run again" }} />
            <InlineAction action={deleteDeep} fields={{ id }} label="Delete" variant="danger"
              confirm={{ title: "Delete this deep audit?", message: "The report, its profile audit and its rank grid are deleted. This cannot be undone.", confirmLabel: "Delete", tone: "danger" }} />
          </div>
        } />
      {!p.done && <div className="mb-8 print:hidden"><DeepRunner id={id} start={p} /></div>}
      {!l.scan && <Notice tone="amber">The rank grid of this audit was deleted, so the map sections cannot be shown.</Notice>}
      {r && (
        <DeepReportView r={r} config={l.scan!.config} rivals={l.deep.rivals} notes={l.deep.notes}
          audit={l.audit && summary ? { results: l.audit.results, checks: summary.checks } : null}
          auditHref={l.audit && u.tools.includes("gmb_audit") ? `/gmb/audit/report/${l.audit.id}` : null}
          scanHref={l.scan && u.tools.includes("gmb_grid_scan") ? `/gmb/grid-scan/${l.scan.id}` : null}
          maps={Object.fromEntries(l.results.map((x) => [x.keyword, x.data]))} />
      )}
    </div>
  );
}

export default function Page({ params }: PageProps<"/gmb/deep-audit/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
