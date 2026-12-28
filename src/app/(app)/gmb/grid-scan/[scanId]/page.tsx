// One grid scan: its progress while it runs, then the report.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { requireTool } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { linkInfo } from "@/lib/share-links/store";
import { getSettings } from "@/lib/settings";
import { UUID } from "@/lib/gmb/grid/access";
import { reportProps } from "@/lib/gmb/grid/report-data";
import { fillPhoto, loadScan, ownMailbox } from "@/lib/gmb/grid/run";
import { defaultRule, timeZones } from "@/lib/gmb/grid/zones";
import { Downloads } from "@/components/gmb/grid/downloads";
import { GridReport } from "@/components/gmb/grid/report";
import { InlineAction } from "@/components/forms";
import { Card, LinkButton, Notice, PanelSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { deleteAction, rerunAction, summaryAction } from "../actions";
import { ScanHeader } from "../scan-header";
import { OwnerNote } from "@/components/owner";
import { BoostMenu, ScheduleButton, ShareButton } from "./toolbar";
import { ScanRunner } from "./runner";

export const metadata = { title: "Grid scan" };
// the report page searches a few points per request, and writes the AI summary
export const maxDuration = 60;

async function Body({ params }: { params: Promise<{ scanId: string }> }) {
  const u = await requireTool("gmb_grid_scan");
  const { scanId } = await params;
  // only the user's own scan (an admin: any)
  const row = UUID.test(scanId) ? await loadScan(scanId, u) : null;
  if (!row) notFound();
  const { scan, results } = row, total = scan.config.points.length, done = scan.status === "done";
  const ready = results.some((r) => r.done === total);
  const failed = done ? results.reduce((n, r) => n + r.data.points.filter((p) => p.s !== 1).length, 0) : 0;
  // an older scan has no profile picture yet: look it up once, and do not hold the page for a slow answer
  if (ready) {
    const photo = fillPhoto(row);
    after(() => photo);
    await Promise.race([photo, new Promise((r) => setTimeout(r, 2500))]);
  }
  const [aiOn, settings, mb, props] = await Promise.all([aiEnabled(), getSettings(), ownMailbox(u.id), ready ? reportProps(row) : null]);
  const campaigns = u.tools.includes("outreach");

  const manage = (
    <>
      <InlineAction action={rerunAction} fields={{ id: scan.id }} label="Run this grid again" pendingText="Starting…"
        confirm={{ title: "Run the same grid again?", message: `A new scan with the same points and keywords. It uses ${total * results.length} grid credits. This one is kept, so you can compare them.`, confirmLabel: "Run again" }} />
      <InlineAction action={deleteAction} fields={{ id: scan.id, back: "1" }} label="Delete scan" variant="danger"
        confirm={{ title: "Delete this scan?", message: "The scan, its AI summaries and its client link are deleted. This cannot be undone.", confirmLabel: "Delete scan", tone: "danger" }} />
    </>
  );

  return (
    <div className="pgx-fit lg:-mb-16 lg:-mt-7 lg:py-4">
      <ScanHeader title={scan.config.business.name} note={scan.config.business.address || "Address hidden on Google"} by={<OwnerNote viewer={u} by={[["Run by", scan.createdBy]]} />}
        actions={
          <>
            <LinkButton href={`/gmb/grid-scan/new?from=${scan.id}`} variant="secondary"><Icon name="plus" size={16} /> New scan</LinkButton>
            {done && (
              <>
                <ShareButton id={scan.id} link={await linkInfo("grid", scan.shareToken, scan.config.business.name, scan.createdBy)} />
                <ScheduleButton id={scan.id} zones={timeZones(settings.timezone)} rule={defaultRule(settings.timezone)} mailbox={mb?.email ?? null} credits={total * results.length} />
                <Downloads query={`scan=${scan.id}`} />
                <BoostMenu items={[
                  ...(u.tools.includes("gmb_audit") ? [{ href: "/gmb/audit", label: "Audit the Business Profile", note: "Find what holds the profile back" }] : []),
                  ...(campaigns ? [{ href: "/campaigns/new", label: "Start an outreach campaign", note: "Ask local websites for links" }] : []),
                ]} />
              </>
            )}
          </>
        } />
      {!done && <ScanRunner id={scan.id} keywords={results.map((r) => r.keyword)} start={{ status: "running", keywords: results.map((r) => ({ done: r.done, total })), wait: 0 }} />}
      {failed > 0 && <Notice tone="amber">{failed} of {total * results.length} searches have no result, because the scan was stopped or Google did not answer. The numbers below cover the measured points only.</Notice>}
      {props && <GridReport {...props} summarise={summaryAction} aiOn={aiOn} campaignHref={campaigns ? "/campaigns/new" : undefined} manage={done && manage} />}
      {done && !props && <Card><p className="mb-3 text-sm text-slate-600">No keyword of this scan was finished.</p><div className="flex gap-2">{manage}</div></Card>}
    </div>
  );
}

export default function Page({ params }: PageProps<"/gmb/grid-scan/[scanId]">) {
  return <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>;
}
