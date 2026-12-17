import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { UUID } from "@/lib/gmb/grid/access";
import { credits } from "@/lib/gmb/grid/credits";
import { loadScan, ownMailbox } from "@/lib/gmb/grid/run";
import { timeZones, defaultRule } from "@/lib/gmb/grid/zones";
import { getSettings } from "@/lib/settings";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { CreditsLine } from "../credits-line";
import { GridBuilder } from "../builder";

export const metadata = { title: "New grid scan" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_grid_scan");
  const from = String((await searchParams).from ?? "");
  const [c, s, mb, old] = await Promise.all([credits(), getSettings(), ownMailbox(u.id), UUID.test(from) ? loadScan(from) : null]);
  return (
    <div className="space-y-4">
      <CreditsLine />
      <GridBuilder initial={old?.scan.config ?? null} creditsLeft={c.left} zones={timeZones(s.timezone)} rule={defaultRule(s.timezone)} mailbox={mb?.email ?? null} />
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/grid-scan/new">) {
  return (
    <>
      <PageHeader title="New grid scan" back={{ href: "/gmb/grid-scan", label: "All scans" }} description="Pick a business and keywords, then place the points to search from." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
